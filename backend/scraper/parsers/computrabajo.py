# Realiza web scraping en el portal Computrabajo Perú

import re
import time
from collections import OrderedDict
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup
from backend.config import BASE_URLS, HEADERS, REQUEST_TIMEOUT, DELAY_BETWEEN_REQUESTS
from backend.scraper import SourceResult
from backend.scraper.publication import publication_identity
from backend.scraper.cleaner import clean_text, normalize_salary, normalize_modality, normalize_experience


NO_CONTRACT = "No especificado"
DETAIL_TIMEOUT = 10
DETAIL_REQUEST_DELAY = 0.25
CONTRACT_TTL = 600
CONTRACT_CACHE_LIMIT = 512


@dataclass(frozen=True)
class OfferDetails:
    contract: str
    text: str
    canonical_url: str | None

    def apply(self, job: dict) -> None:
        job["contract"] = self.contract
        if self.text:
            job["details"] = self.text
        if self.canonical_url:
            job["canonical_url"] = self.canonical_url


_contracts: OrderedDict[str, tuple[float, OfferDetails]] = OrderedDict()


def contract_from_tags(tags) -> str:
    labels = [clean_text(tag).casefold() for tag in tags]
    # El convenio distingue una práctica incluso si tiene jornada completa.
    agreement = set()
    schedules = set()
    for label in labels:
        if label in {"prácticas", "practicas", "convenio de prácticas", "convenio de practicas",
                     "contrato de prácticas", "contrato de practicas", "beca/prácticas", "beca/practicas"}:
            agreement.add("Prácticas")
        elif label in {"freelance", "freelancer", "contrato freelance", "contrato de freelance"}:
            agreement.add("Freelance")
        elif label == "tiempo completo":
            schedules.add("Tiempo completo")
        elif label in {"medio tiempo", "tiempo parcial", "part time", "part-time"}:
            schedules.add("Medio tiempo")
        elif label == "por horas":
            schedules.add("Por horas")

    confirmed = agreement or schedules
    return next(iter(confirmed)) if len(confirmed) == 1 else NO_CONTRACT


def scrape(query: str, location: str = "", max_pages: int = 3) -> SourceResult:
    result = SourceResult()
    slug = query.replace(" ", "-").lower()
    url = f"{BASE_URLS['computrabajo']}-{slug}" if slug else "https://pe.computrabajo.com/empleos"
    with requests.Session() as session:
        session.headers.update(HEADERS)
        for page in range(1, max_pages + 1):
            try:
                response = session.get(url, params={"p": page}, timeout=REQUEST_TIMEOUT)
                response.raise_for_status()
            except requests.RequestException as error:
                result.record_failure(error)
                break

            soup = BeautifulSoup(response.text, "lxml")
            cards = soup.find_all("article", class_="box_offer")
            if not cards:
                break
            result.jobs.extend(job for card in cards if (job := parse_card(card)))
            if page < max_pages:
                time.sleep(DELAY_BETWEEN_REQUESTS)

        complete_contracts(session, result)

    return result


def complete_contracts(session: requests.Session, result: SourceResult) -> None:
    last_request = None
    attempted = set()
    for job in result.jobs:
        url = job["url"]
        if not url:
            continue
        now = time.monotonic()
        cached = _contracts.get(url)
        if cached and cached[0] > now:
            cached[1].apply(job)
            _contracts.move_to_end(url)
            continue
        if result.retry_after or url in attempted:
            continue
        attempted.add(url)
        if last_request is not None:
            delay = DETAIL_REQUEST_DELAY - (now - last_request)
            if delay > 0:
                time.sleep(delay)
        last_request = time.monotonic()
        try:
            response = session.get(url, timeout=DETAIL_TIMEOUT)
            response.raise_for_status()
        except requests.RequestException as error:
            result.record_failure(error, contract_detail=True)
            continue

        details = parse_detail(response.text, url)
        details.apply(job)
        if details.contract == NO_CONTRACT:
            continue
        _contracts[url] = (time.monotonic() + CONTRACT_TTL, details)
        _contracts.move_to_end(url)
        if len(_contracts) > CONTRACT_CACHE_LIMIT:
            _contracts.popitem(last=False)

    result.pending_contracts = len({job["id"] for job in result.jobs if job["contract"] == NO_CONTRACT})
    if result.pending_contracts and not result.issue:
        result.issue = "contracts"


def parse_detail(html: str, url: str) -> OfferDetails:
    soup = BeautifulSoup(html, "lxml")
    offer = soup.select_one('div[div-link="oferta"]')
    tags = (offer.select("div.mbB span.tag") if offer else []) or soup.select("div.mbB span.tag")
    contract = contract_from_tags(tag.get_text(" ", strip=True) for tag in tags)
    paragraphs = offer.select(":scope > p.mbB, :scope > ul.disc") if offer else []
    text = " ".join(clean_text(part.get_text(" ", strip=True)) for part in paragraphs)[:5000]
    canonical = soup.select_one('link[rel="canonical"][href]')
    canonical_url = urljoin(url, canonical["href"]) if canonical else None
    identity = publication_identity(canonical_url)
    if not identity or identity[0] != "pe.computrabajo.com":
        canonical_url = None
    return OfferDetails(contract, text, canonical_url)


# Extrae los datos detallados de un contenedor de oferta de Computrabajo
def parse_card(card) -> dict | None:
    try:
        title_el = card.find("h2")
        company_el = card.find("p", class_="dFlex")
        location_el = card.find("p", class_="fs16 fc_base mt5")
        detail_el = card.find("p", class_="fs13 fc_aux mt15")

        link_el = (title_el and title_el.find("a", href=True)) or card.find("a", href=True)
        job_id = card.get("data-id")
        if not job_id and link_el:
            clean_href = link_el["href"].split("#")[0].split("?")[0]
            job_id = clean_href.split("/")[-1]

        job_url = None
        if link_el:
            clean_href = link_el["href"].split("#")[0].split("?")[0]
            url = urljoin(BASE_URLS["computrabajo"], clean_href)
            parsed = urlsplit(url)
            if parsed.scheme == "https" and parsed.netloc == "pe.computrabajo.com":
                job_url = url

        raw_detail = clean_text(detail_el.get_text()) if detail_el else ""

        # Extrae información del salario y la modalidad de los elementos span
        raw_salary = ""
        raw_modality = ""
        for span in card.find_all("span", class_="dIB"):
            span_text = clean_text(span.get_text())
            if span.find(class_="i_salary") or "s/." in span_text.lower():
                raw_salary = span_text
            elif span.find(class_="i_home_office") or any(
                kw in span_text.lower()
                for kw in [
                    "remoto", "presencial", "híbrido", "hibrido",
                    "mixto", "casa", "oficina", "teletrabajo",
                ]
            ):
                raw_modality = span_text

        title_text = ""
        if title_el:
            title_link = title_el.find("a")
            title_text = title_link.get_text() if title_link else title_el.get_text()

            # Limpia palabras residuales del título ("postulado", "vista")
            for badge in ["postulado", "vista"]:
                title_text = re.sub(
                    rf"\b{badge}\b", "", title_text, flags=re.IGNORECASE
                ).strip()

            # Remueve espacios
            title_text = re.sub(r"\s+", " ", title_text).strip()

        # Retorna los datos de la oferta
        return {
            "id": f"computrabajo_{job_id}" if job_id else None,
            "source": "Computrabajo",
            "title": clean_text(title_text) if title_text else None,
            "company": clean_text(company_el.get_text()) if company_el else None,
            "location": clean_text(location_el.get_text()) if location_el else None,
            "salary_raw": raw_salary,
            "salary": normalize_salary(raw_salary),
            "modality": normalize_modality(raw_modality),
            "contract": NO_CONTRACT,
            "experience_years": normalize_experience(raw_detail),
            "summary": raw_detail,
            "url": job_url,
            "score": 0,
        }
    except Exception as e:
        print(f"[Computrabajo] Error parseando card: {e}")
        return None
