from concurrent.futures import ThreadPoolExecutor
from time import monotonic

from backend.scraper import SourceResult
from backend.scraper.parsers import computrabajo, linkedin

SCRAPERS = {
    "Computrabajo": computrabajo.scrape,
    "LinkedIn": linkedin.scrape,
}
_retry_at: dict[str, tuple[float, int | None]] = {}


def source_cooldown(name: str) -> tuple[float, int | None]:
    retry_time, status = _retry_at.get(name, (0, None))
    return max(0, retry_time - monotonic()), status


def defer_source(name: str, seconds: float, status: int | None) -> None:
    retry_time = monotonic() + seconds
    if retry_time > _retry_at.get(name, (0, None))[0]:
        _retry_at[name] = (retry_time, status)


def run_all(query: str, location: str, max_pages: int, sources: list[str]) -> dict[str, SourceResult]:
    def run_scraper(name: str) -> SourceResult:
        remaining, http_status = source_cooldown(name)
        if remaining > 0:
            return SourceResult(issue="access", retry_after=remaining, http_status=http_status)
        try:
            result = SCRAPERS[name](query=query, location=location, max_pages=max_pages)
        except Exception:
            return SourceResult(issue="unavailable")
        if result.retry_after:
            defer_source(name, result.retry_after, result.http_status)
        return result

    with ThreadPoolExecutor(max_workers=len(sources)) as executor:
        return dict(zip(sources, executor.map(run_scraper, sources)))
