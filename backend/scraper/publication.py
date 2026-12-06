"""Identidades publicadas por los portales. El contenido de la vacante no es un identificador."""

import re
from urllib.parse import urlsplit

_POSTING_PATHS = {
    "pe.computrabajo.com": re.compile(r"^/ofertas-de-trabajo/[^/]+-([a-fA-F0-9]{32})/?$"),
    "www.linkedin.com": re.compile(r"^/jobs/view/(?:[^/]+-)?(\d+)/?$"),
    "linkedin.com": re.compile(r"^/jobs/view/(?:[^/]+-)?(\d+)/?$"),
}


def publication_identity(url: str | None) -> tuple[str, str] | None:
    if not url:
        return None
    try:
        parsed = urlsplit(url)
    except ValueError:
        return None
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return None
    pattern = _POSTING_PATHS.get(parsed.netloc.lower())
    match = pattern.fullmatch(parsed.path) if pattern else None
    if match:
        return parsed.netloc.lower().removeprefix("www."), match[1].lower()
    return None
