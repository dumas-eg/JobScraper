"""Recupera una publicación para el CV desde la caché o desde su portal autorizado."""

import asyncio
import json
import re
from collections import OrderedDict
from dataclasses import dataclass
from time import monotonic
from typing import Annotated, Literal
from urllib.parse import unquote, urljoin, urlsplit, urlunsplit

import httpx
from bs4 import BeautifulSoup
from pydantic import BaseModel, StringConstraints

from backend.api.routes import all_cached_jobs
from backend.config import HEADERS
from backend.scraper import retry_after_seconds
from backend.scraper.engine import defer_source, source_cooldown
from backend.scraper.publication import publication_identity

OFFER_LIMIT = 12000
PAGE_LIMIT = 1_500_000
SOURCE_FOR_HOST = {"pe.computrabajo.com": "Computrabajo", "www.linkedin.com": "LinkedIn"}
LINK = re.compile(r"(?:[a-z][a-z0-9+.-]*://|www\.)[^\s<>]+", re.IGNORECASE)
IMPORTANT = re.compile(
    r"\b(requisit|competenc|responsabil|funciones|habilidad|conocimiento|experienc|dominio|manejo|formaci)",
    re.IGNORECASE,
)


class Vacancy(BaseModel):
    source: Literal["Computrabajo", "LinkedIn", "manual"]
    title: Annotated[str, StringConstraints(max_length=300)] = ""
    company: Annotated[str, StringConstraints(max_length=300)] = ""
    description: Annotated[str, StringConstraints(min_length=1, max_length=OFFER_LIMIT)]


def find_link(text: str) -> str | None:
    match = LINK.search(text)
    if match and len(text[:match.start()] + text[match.end():]) <= 350:
        return match.group().rstrip(".,;!?)]}>\x22\x27")
    return None


def allowed_url(value: str) -> str | None:
    if len(value) > 2048 or any(ord(char) < 33 or char == "\\" for char in value):
        return None
    if value.lower().startswith("www."):
        value = f"https://{value}"
    try:
        url = urlsplit(value)
        host = url.hostname
        if url.scheme not in {"http", "https"} or url.username or url.password or url.port:
            return None
        if url.netloc.lower() not in {*SOURCE_FOR_HOST, "linkedin.com", "pe.linkedin.com"}:
            return None
        host = "www.linkedin.com" if host in {"linkedin.com", "pe.linkedin.com"} else host
        path = unquote(url.path)
        if not re.fullmatch(r"/[\w./-]+", path) or "//" in path or ".." in path:
            return None
        canonical = urlunsplit(("https", host, path, "", ""))
        identity = publication_identity(canonical)
        if not identity:
            return None
        return canonical
    except ValueError:
        return None


def compact_offer(text: str) -> str:
    normalized = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    if len(normalized) <= OFFER_LIMIT:
        return normalized
    # En descripciones extensas conserva la introducción y el cierre, y reserva
    # la parte central para pasajes cercanos a requisitos y responsabilidades.
    windows = [(0, 2200), (max(0, len(normalized) - 1800), len(normalized))]
    matches = sorted(IMPORTANT.finditer(normalized, 2200, len(normalized) - 1800), key=lambda match:
                     match[1].lower() not in {"requisit", "competenc", "responsabil", "funciones", "dominio"})
    for match in matches:
        start, end = max(0, match.start() - 140), min(len(normalized), match.end() + 1100)
        if any(left <= match.start() and match.end() <= right for left, right in windows):
            continue
        if sum(right - left for left, right in windows) + end - start > OFFER_LIMIT - 200:
            break
        windows.append((start, end))
    spare = OFFER_LIMIT - 200 - sum(right - left for left, right in windows)
    windows[0] = (0, 2200 + spare)
    merged = []
    for start, end in sorted(windows):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
        else:
            merged.append((start, end))
    return "\n[…]\n".join(normalized[start:end] for start, end in merged)[:OFFER_LIMIT]


def vacancy(source, title: str, company: str, description: str) -> Vacancy | None:
    description = compact_offer(description)
    if not description or (source != "manual" and len(description) < 90):
        return None
    return Vacancy(source=source, title=title[:300], company=company[:300], description=description)


def page_vacancy(html: bytes, source: str) -> Vacancy | None:
    soup = BeautifulSoup(html, "lxml")
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.string or "")
        except (ValueError, RecursionError):
            continue
        entries = data if isinstance(data, list) else [data]
        for entry in entries[:20]:
            if not isinstance(entry, dict):
                continue
            graph = entry.get("@graph")
            for item in ([entry] + (graph[:20] if isinstance(graph, list) else [])):
                if not isinstance(item, dict) or item.get("@type") != "JobPosting":
                    continue
                raw_description = item.get("description")
                if not isinstance(raw_description, str):
                    continue
                content = BeautifulSoup(raw_description + "\n" + "\n".join(
                    value for key in ("qualifications", "responsibilities", "skills")
                    if isinstance(value := item.get(key), str)
                ), "lxml").get_text("\n", strip=True)
                company = item.get("hiringOrganization")
                found = vacancy(source, str(item.get("title") or ""),
                                str(company.get("name") or "") if isinstance(company, dict) else "", content)
                if found:
                    return found

    if source == "Computrabajo":
        offer = soup.select_one('div[div-link="oferta"]')
        if not offer:
            return None
        title = offer.select_one("h2")
        description = offer.select(":scope > p.mbB, :scope > ul.disc")
    else:
        title = soup.select_one(".top-card-layout__title, h1.topcard__title")
        description = soup.select(".show-more-less-html__markup")
    return vacancy(source, title.get_text(" ", strip=True) if title else "", "",
                   "\n".join(part.get_text("\n", strip=True) for part in description))


@dataclass(frozen=True)
class Lookup:
    vacancy: Vacancy | None
    outcome: str


class OfferResolver:
    def __init__(self) -> None:
        self.cache = OrderedDict()
        self.lock = asyncio.Lock()

    async def resolve(self, url: str, client: httpx.AsyncClient) -> Lookup:
        identity = publication_identity(url)
        source = SOURCE_FOR_HOST[urlsplit(url).hostname]
        for job in all_cached_jobs():
            if identity not in {publication_identity(job.get("url")), publication_identity(job.get("canonical_url"))}:
                continue
            known = vacancy(source, job.get("title") or "", job.get("company") or "",
                            job.get("details") or job.get("description") or "")
            if known:
                return Lookup(known, "search_cache")

        try:
            async with asyncio.timeout(14):
                async with self.lock:
                    cached = self.cache.get(identity)
                    if cached and cached[0] > monotonic():
                        self.cache.move_to_end(identity)
                        return cached[1]
                    if source_cooldown(source)[0]:
                        return Lookup(None, "portal_cooldown")
                    result = await self.fetch(url, identity, source, client)
                    self.cache[identity] = (monotonic() + (600 if result.vacancy else 60), result)
                    self.cache.move_to_end(identity)
                    if len(self.cache) > 64:
                        self.cache.popitem(last=False)
                    return result
        except (TimeoutError, httpx.TimeoutException):
            return Lookup(None, "portal_timeout")
        except httpx.RequestError:
            return Lookup(None, "portal_connection")

    @staticmethod
    async def fetch(url, identity, source, client):
        for hop in range(2):
            async with client.stream("GET", url, headers=HEADERS, follow_redirects=False) as response:
                if response.is_redirect:
                    redirect = allowed_url(urljoin(url, response.headers.get("Location", "")))
                    if not redirect or publication_identity(redirect) != identity or hop != 0:
                        return Lookup(None, "portal_redirect")
                    url = redirect
                    continue
                if response.status_code in {403, 429}:
                    defer_source(source, max(60, retry_after_seconds(response.headers.get("Retry-After", ""))),
                                 response.status_code)
                if response.status_code != 200:
                    return Lookup(None, f"portal_http_{response.status_code}")
                if "text/html" not in response.headers.get("Content-Type", "").lower():
                    return Lookup(None, "portal_content")
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(data) + len(chunk) > PAGE_LIMIT:
                        return Lookup(None, "portal_size")
                    data.extend(chunk)
            offer = await asyncio.to_thread(page_vacancy, bytes(data), source)
            return Lookup(offer, "portal" if offer else "portal_insufficient")
        return Lookup(None, "portal_redirect")
