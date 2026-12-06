from concurrent.futures import ThreadPoolExecutor
from time import monotonic

from backend.scraper import SourceResult
from backend.scraper.parsers import computrabajo, linkedin

SCRAPERS = {
    "Computrabajo": computrabajo.scrape,
    "LinkedIn": linkedin.scrape,
}
_retry_at: dict[str, tuple[float, int | None]] = {}


def run_all(query: str, location: str, max_pages: int, sources: list[str]) -> dict[str, SourceResult]:
    def run_scraper(name: str) -> SourceResult:
        retry_time, http_status = _retry_at.get(name, (0, None))
        remaining = retry_time - monotonic()
        if remaining > 0:
            return SourceResult(issue="access", retry_after=remaining, http_status=http_status)
        try:
            result = SCRAPERS[name](query=query, location=location, max_pages=max_pages)
        except Exception:
            return SourceResult(issue="unavailable")
        if result.retry_after:
            _retry_at[name] = (monotonic() + result.retry_after, result.http_status)
        return result

    with ThreadPoolExecutor(max_workers=len(sources)) as executor:
        return dict(zip(sources, executor.map(run_scraper, sources)))
