# Realiza web scraping en el portal LinkedIn usando su API de búsqueda pública (guest).

import re
import time
import requests
from bs4 import BeautifulSoup
from backend.config import HEADERS, REQUEST_TIMEOUT, DELAY_BETWEEN_REQUESTS
from backend.scraper import SourceResult
from backend.scraper.publication import publication_identity
from backend.scraper.cleaner import clean_text, normalize_modality

LINKEDIN_SEARCH = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"


def scrape(query: str, location: str = "Peru", max_pages: int = 2) -> SourceResult:
    result = SourceResult()
    with requests.Session() as session:
        session.headers.update(HEADERS)
        for page in range(max_pages):
            params = {"keywords": query, "location": location, "start": page * 25, "f_TPR": "r604800"}
            try:
                response = session.get(LINKEDIN_SEARCH, params=params, timeout=REQUEST_TIMEOUT)
                response.raise_for_status()
            except requests.RequestException as error:
                result.record_failure(error)
                break

            soup = BeautifulSoup(response.text, "lxml")
            cards = soup.find_all("div", class_="base-card")
            if not cards:
                break
            result.jobs.extend(job for card in cards if (job := parse_card(card)))
            if page + 1 < max_pages:
                time.sleep(DELAY_BETWEEN_REQUESTS * 2)

    return result


# Extrae los datos de un contenedor HTML de oferta de LinkedIn
def parse_card(card) -> dict | None:
    try:
        title_el = card.find("h3", class_="base-search-card__title")
        company_el = card.find("h4", class_="base-search-card__subtitle")
        location_el = card.find("span", class_="job-search-card__location")
        metadata_el = card.find("ul", class_="job-search-card__benefits")

        link_el = card.find("a", class_="base-card__full-link")
        job_url = link_el["href"].split("?")[0] if link_el else None
        identity = publication_identity(job_url)
        urn = re.fullmatch(r"urn:li:jobPosting:(\d+)", card.get("data-entity-urn", ""))
        job_id = identity[1] if identity and identity[0] == "linkedin.com" else (urn[1] if urn else None)
        if not job_id:
            return None

        metadata_text = clean_text(metadata_el.get_text()) if metadata_el else ""

        # Retorna la información formateada. LinkedIn Guest no muestra salarios directamente.
        return {
            "id": f"linkedin_{job_id}",
            "source": "LinkedIn",
            "title": clean_text(title_el.get_text()) if title_el else None,
            "company": clean_text(company_el.get_text()) if company_el else None,
            "location": clean_text(location_el.get_text()) if location_el else None,
            "salary_raw": "",
            "salary": {"min": None, "max": None, "currency": "PEN", "period": None},
            "modality": normalize_modality(metadata_text),
            "summary": None,
            "url": job_url,
            "score": 0,
        }
    except Exception as e:
        print(f"[LinkedIn] Error parseando card: {e}")
        return None
