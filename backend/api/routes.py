import asyncio
from collections import OrderedDict
from dataclasses import dataclass
from time import monotonic

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from backend.analyzer.scorer import score_jobs
from backend.config import MAX_PAGES
from backend.database.models import DatabaseUnavailable, create_table, get_all_jobs, save_jobs
from backend.scraper import SourceResult
from backend.scraper.engine import SCRAPERS, run_all
from backend.scraper.publication import publication_identity

router = APIRouter(prefix="/api")
SearchKey = tuple[str, str, int]


@dataclass
class CachedSource:
    result: SourceResult
    expires: float


_cache: OrderedDict[SearchKey, dict[str, CachedSource]] = OrderedDict()
_active: dict[SearchKey, asyncio.Task] = {}
_cache_epoch = 0


class SearchRequest(BaseModel):
    query: str = Field(max_length=200)
    location: str = Field(default="Lima", max_length=160)
    max_pages: int = Field(default=2, ge=1, le=MAX_PAGES)

    def key(self) -> SearchKey:
        return (" ".join(self.query.lower().split()), " ".join(self.location.lower().split()), self.max_pages)


class UserProfile(BaseModel):
    title: str
    salary_min: int | None = None
    salary_max: int | None = None
    modality: str | None = None
    location: str | None = "Lima"
    experience: int | None = 0
    keywords: list[str] = Field(default_factory=list)


class ScrapeRequest(BaseModel):
    search: SearchRequest
    profile: UserProfile


def unique_jobs(results) -> list[dict]:
    jobs: dict[str, dict] = {}
    publications: dict[tuple[str, str], str] = {}
    aliases: dict[str, str] = {}
    for result in results:
        for job in result.jobs:
            if not (job_id := job.get("id")):
                continue
            identity = publication_identity(job.get("canonical_url") or job.get("url"))
            key = aliases.get(job_id) or publications.get(identity) or job_id
            current = jobs.get(key)
            if current is None or (
                current.get("contract") in {None, "No especificado"}
                and job.get("contract") not in {None, "No especificado"}
            ):
                jobs[key] = {**job, "id": key}
            aliases[job_id] = key
            if identity:
                publications[identity] = key
    return list(jobs.values())


async def refresh_sources(search: SearchRequest, key: SearchKey, previous, names: list[str], epoch: int):
    try:
        results = await run_in_threadpool(
            run_all, search.query.strip(), search.location.strip(), search.max_pages, names
        )
        cached = previous.copy()
        now = monotonic()
        for name, result in results.items():
            wait = max(30, result.retry_after) if result.issue else 300
            cached[name] = CachedSource(result, now + wait)
        if epoch == _cache_epoch:
            _cache[key] = cached
            _cache.move_to_end(key)
            if len(_cache) > 32:
                _cache.popitem(last=False)
        return cached
    finally:
        _active.pop(key, None)


@router.post("/scrape")
async def scrape_jobs(req: ScrapeRequest):
    key = req.search.key()
    cached = _cache.get(key, {})
    now = monotonic()
    pending = _active.get(key)
    expired = [name for name in SCRAPERS if name not in cached or cached[name].expires <= now]
    if not pending and expired:
        # Una búsqueda nueva a la vez; la misma consulta comparte las peticiones en curso.
        if _active:
            raise HTTPException(503, "Hay otra búsqueda en curso. Intenta de nuevo en unos segundos.")
        pending = asyncio.create_task(refresh_sources(req.search, key, cached, expired, _cache_epoch))
        _active[key] = pending
    if pending:
        cached = await asyncio.shield(pending)
    else:
        _cache.move_to_end(key)

    jobs = score_jobs(unique_jobs(entry.result for entry in cached.values()), req.profile.model_dump())
    issues = []
    for name, entry in cached.items():
        result = entry.result
        if result.issue and result.issue != "contracts":
            issue = {"source": name, "reason": result.issue}
            if result.http_status is not None:
                issue["http_status"] = result.http_status
            issues.append(issue)
        if result.pending_contracts:
            issue = {"source": name, "reason": "contracts", "count": result.pending_contracts}
            if result.issue == "contracts" and result.http_status in {403, 429}:
                issue["http_status"] = result.http_status
            issues.append(issue)

    return {
        "jobs": jobs,
        "total": len(jobs),
        "sources": sorted({job["source"] for job in jobs}),
        "issues": issues,
        "from_cache": not pending,
    }


def all_cached_jobs() -> list[dict]:
    return unique_jobs(entry.result for search in _cache.values() for entry in search.values())


@router.get("/jobs")
async def get_cached_jobs():
    jobs = all_cached_jobs()
    return {"jobs": jobs, "total": len(jobs)}


@router.get("/jobs/saved")
def get_saved_jobs():
    try:
        jobs = get_all_jobs()
    except DatabaseUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    return {"jobs": jobs, "total": len(jobs)}


@router.post("/compare")
async def compare_jobs(job_ids: list[str]):
    # Los IDs de una selección pueden venir de búsquedas distintas.
    jobs = {
        job["id"]: job
        for search in _cache.values() for entry in search.values() for job in entry.result.jobs
        if job.get("id")
    }
    selected = unique_jobs(SourceResult([jobs[job_id]]) for job_id in dict.fromkeys(job_ids) if job_id in jobs)
    if not selected:
        raise HTTPException(404, "No se encontraron las ofertas indicadas")
    return {"jobs": selected}


class ExportRequest(BaseModel):
    search: SearchRequest
    profile: UserProfile
    job_ids: list[str] | None = None


@router.post("/export")
async def export_jobs(req: ExportRequest):
    cached = _cache.get(req.search.key(), {})
    jobs = unique_jobs(entry.result for entry in cached.values())
    if not jobs:
        raise HTTPException(404, "No hay resultados para exportar. Haz una búsqueda primero.")

    if req.job_ids is not None:
        selected = set(req.job_ids)
        jobs = [job for job in jobs if job["id"] in selected]
    ranked = score_jobs(jobs, req.profile.model_dump())
    try:
        await run_in_threadpool(create_table)
        await run_in_threadpool(save_jobs, ranked, req.search.query)
    except DatabaseUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    return {"message": f"{len(ranked)} ofertas exportadas"}


@router.delete("/cache")
async def clear_cache():
    global _cache_epoch
    _cache_epoch += 1
    _cache.clear()
    return {"message": "Cache eliminado"}
