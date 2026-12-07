import json
import os
import unittest
from unittest.mock import patch

from bs4 import BeautifulSoup

import httpx
import requests
from fastapi.testclient import TestClient

from backend.api import routes
from backend.api.main import app
from backend.scraper import SourceResult
from backend.scraper.parsers import computrabajo, linkedin


def job(job_id, source="Computrabajo"):
    return {
        "id": job_id, "source": source, "title": "Prácticas de Python",
        "location": "Lima", "modality": "Remoto", "summary": "",
    }


def chat(text="Quiero preparar mi CV.", stage=2):
    return {
        "messages": [{"sender": "user", "text": text}],
        "currentCv": {"fullName": "Ana Ejemplo", "projects": "Prototipo de energía", "skills": "Python"},
        "profile": {"email": "ana@example.test", "skills": "Python"},
        "stage": stage,
    }


class TestApi(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app))
        self.enterContext(patch.dict(os.environ, {
            "GEMINI_API_KEY": "", "GEMINI_CHAT_MODEL": "", "GEMINI_CV_MODEL": "", "DATABASE_URL": "",
        }))
        self.client.delete("/api/cache")

    def test_without_optional_services_and_link_never_opened(self):
        self.assertEqual(self.client.get("/health").status_code, 200)
        self.assertEqual(self.client.get("/api/jobs/saved").status_code, 503)
        self.assertEqual(self.client.post("/api/cv/chat", json=chat()).status_code, 503)
        result = self.client.post("/api/cv/chat", json=chat("https://example.test/vacante", 3))
        self.assertEqual(result.status_code, 200)
        self.assertFalse(result.json()["cvReady"])
        self.assertIn("Computrabajo o LinkedIn", result.json()["reply"])
        self.assertTrue(result.json()["awaitingDescription"])

    def supply_gemini(self, handler):
        self.enterContext(patch.dict(os.environ, {"GEMINI_API_KEY": "fake-key-for-tests"}))
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        self.enterContext(patch.object(app.state, "gemini_http", client))
        self.addCleanup(self.client.portal.call, client.aclose)

    def test_gemini_profile_and_model_cache(self):
        calls = []

        def provider(request):
            self.assertEqual(request.headers["x-goog-api-key"], "fake-key-for-tests")
            self.assertNotIn("fake-key-for-tests", str(request.url))
            calls.append(request.url.path)
            if request.method == "GET":
                return httpx.Response(200, json={"models": [
                    {"name": f"models/{name}", "supportedGenerationMethods": ["generateContent"]}
                    for name in ("gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-audio-preview")
                ]})
            body = json.loads(request.content)
            state = json.loads(body["contents"][0]["parts"][0]["text"].split("\n", 1)[1])
            self.assertIn("Prototipo de energía", state["confirmedFacts"]["projects"])
            self.assertEqual(state["confirmedFacts"]["email"], "ana@example.test")
            self.assertIn("No inventes", body["systemInstruction"]["parts"][0]["text"])
            final = state["stage"] == 3
            self.assertIn("flash:generateContent", request.url.path)
            self.assertNotIn("thinkingConfig", body["generationConfig"])
            self.assertEqual(body["generationConfig"]["responseMimeType"], "application/json")
            answer = {
                "reply": "Borrador listo." if final else "Copia y pega el enlace.",
                "stage": 4 if final else 3, "cvReady": final,
                "cv": {"projects": "Prototipo de energía"},
            }
            return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(answer)}]}}]})

        self.supply_gemini(provider)
        for payload in (chat(), chat(), chat("Requisitos: Python y SQL.", 3)):
            if payload["stage"] == 3:
                payload["action"] = "skip"
            response = self.client.post("/api/cv/chat", json=payload)
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["cvReady"], payload["stage"] == 3)
        self.assertEqual(calls.count("/v1beta/models"), 1)

    def test_gemini_quota_reported_without_leaking_provider_error(self):
        def provider(request):
            return httpx.Response(429, json={"error": {"message": "private diagnostic"}})

        self.supply_gemini(provider)
        result = self.client.post("/api/cv/chat", json=chat())
        self.assertEqual(result.status_code, 429)
        self.assertNotIn("private diagnostic", result.text)

    def test_gemini_timeout_and_missing_model(self):
        def provider(request):
            if request.method == "GET":
                return httpx.Response(200, json={"models": [{
                    "name": "models/gemini-2.5-flash",
                    "supportedGenerationMethods": ["generateContent"],
                }]})
            raise httpx.ReadTimeout("simulated timeout", request=request)

        self.supply_gemini(provider)
        self.assertEqual(self.client.post("/api/cv/chat", json=chat()).status_code, 504)
        with patch.dict(os.environ, {"GEMINI_CHAT_MODEL": "gemini-missing"}):
            result = self.client.post("/api/cv/chat", json=chat())
        self.assertEqual(result.status_code, 503)
        self.assertIn("modelo de Gemini", result.json()["detail"])

    def test_search_partial_cache_and_export(self):
        request = {"search": {"query": "Python", "location": "Lima"}, "profile": {"title": "Python"}}
        with patch.object(routes, "run_all", return_value={
            "Computrabajo": SourceResult([job("ct-1"), job("ct-2")], issue="contracts", pending_contracts=1),
            "LinkedIn": SourceResult(issue="access", retry_after=60, http_status=429),
        }) as scrape:
            result = self.client.post("/api/scrape", json=request)
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(result.json()["total"], 2)
            self.assertEqual(result.json()["issues"], [
                {"source": "Computrabajo", "reason": "contracts", "count": 1},
                {"source": "LinkedIn", "reason": "access", "http_status": 429},
            ])
            request["search"]["query"] = " PYTHON "
            warm = self.client.post("/api/scrape", json=request)
            self.assertTrue(warm.json()["from_cache"])
            scrape.assert_called_once()

        comparison = self.client.post("/api/compare", json=["ct-2", "ct-1", "ct-1"])
        self.assertEqual([offer["id"] for offer in comparison.json()["jobs"]], ["ct-2", "ct-1"])
        export = {**request, "job_ids": ["ct-2"]}
        self.assertEqual(self.client.post("/api/export", json=export).status_code, 503)
        with patch.object(routes, "create_table"), patch.object(routes, "save_jobs") as save:
            response = self.client.post("/api/export", json=export)
            self.assertEqual(response.status_code, 200)
            self.assertEqual([offer["id"] for offer in save.call_args.args[0]], ["ct-2"])
        self.assertEqual(self.client.get("/api/jobs").json()["total"], 2)

    def test_cache_distinguishes_effective_search_and_rescores_for_profile(self):
        def scrape(query, location, pages, sources):
            systems = {
                **job("sistemas"), "title": "Practicante de soporte TI",
                "details": "Ingeniería de Sistemas. Programación en Python.",
                "contract": "Prácticas",
            }
            industrial = {
                **job("industrial"), "title": "Practicante de logística",
                "details": "Ingeniería Industrial. Excel.", "contract": "Prácticas",
            }
            return {
                "Computrabajo": SourceResult([systems, industrial]),
                "LinkedIn": SourceResult(),
            }

        systems_profile = {"title": "Ingeniería de Sistemas", "keywords": ["Python"], "location": "Lima"}
        industrial_profile = {"title": "Ingeniería Industrial", "keywords": ["Excel"], "location": "Lima"}

        def search(query, profile):
            response = self.client.post("/api/scrape", json={
                "search": {"query": query, "location": "Lima"}, "profile": profile,
            })
            self.assertEqual(response.status_code, 200, response.text)
            return response.json()

        with patch.object(routes, "run_all", side_effect=scrape) as run:
            first = search("practicas sistemas", systems_profile)
            second = search("practicas industrial", systems_profile)
            third = search("practicas sistemas", industrial_profile)
            self.assertEqual(run.call_count, 2)
            self.assertFalse(first["from_cache"])
            self.assertFalse(second["from_cache"])
            self.assertTrue(third["from_cache"])
            self.assertEqual(
                {offer["id"]: offer["score"] for offer in first["jobs"]},
                {offer["id"]: offer["score"] for offer in second["jobs"]},
            )
            self.assertEqual(first["jobs"][0]["id"], "sistemas")
            self.assertEqual(third["jobs"][0]["id"], "industrial")

    def test_dedup_keeps_similar_posts_with_distinct_publisher_ids(self):
        path = "https://pe.computrabajo.com/ofertas-de-trabajo/"
        first_id = "A1" * 16
        second_id = "B2" * 16
        original = {**job("ct-1"), "url": f"{path}titulo-{first_id}?tracking=first"}
        indeterminate = {**job("ct-2"), "url": f"{path}titulo-{second_id}"}
        alias = {
            **job("ct-3"), "url": "https://pe.computrabajo.com/redireccion/abc",
            "canonical_url": f"{path}titulo-actualizado-{first_id}#lista",
            "contract": "Prácticas",
        }
        offers = routes.unique_jobs([SourceResult([original, indeterminate, alias])])
        self.assertEqual([offer["id"] for offer in offers], ["ct-1", "ct-2"])
        self.assertEqual(offers[0]["contract"], "Prácticas")


class TestScrapers(unittest.TestCase):
    def test_linkedin_stops_after_rate_limit_without_sleep(self):
        response = requests.Response()
        response.status_code = 429
        response.headers["Retry-After"] = "120"
        with patch.object(requests.Session, "get", return_value=response) as fetch, patch.object(linkedin.time, "sleep") as sleep:
            result = linkedin.scrape("Python")
        self.assertEqual(result.retry_after, 120)
        self.assertEqual(result.issue, "access")
        fetch.assert_called_once()
        sleep.assert_not_called()

    @staticmethod
    def response(html="", status=200, retry_after=None):
        response = requests.Response()
        response.status_code = status
        response.encoding = "utf-8"
        response._content = html.encode()
        if retry_after:
            response.headers["Retry-After"] = retry_after
        return response

    def test_computrabajo_confirms_using_detail_and_reuses_confirmed_cache(self):
        listing = self.response("""
            <article class="box_offer" data-id="1">
              <a href="/otra-seccion">Otro enlace</a>
              <h2><a href="https://pe.computrabajo.com/oferta/1">Python freelance</a></h2>
              <span class="tag">Tiempo completo</span>
            </article>
            <article class="box_offer" data-id="2"><h2><a href="/oferta/2">Java</a></h2></article>""")
        detail = self.response("""
            <div class="mbB">
              <span class="tag">Tiempo completo</span><span class="tag">Convenio de Prácticas</span>
            </div>""")
        by_hour = self.response('<div class="mbB"><span class="tag">Por horas</span></div>')
        with patch.dict(computrabajo._contracts, clear=True), patch.object(
            requests.Session, "get", side_effect=[listing, detail, by_hour, listing]
        ) as fetch:
            for _ in range(2):
                result = computrabajo.scrape("Python", max_pages=1)
                self.assertIsNone(result.issue)
                self.assertEqual(result.pending_contracts, 0)
                self.assertEqual([offer["contract"] for offer in result.jobs], ["Prácticas", "Por horas"])
            self.assertEqual(fetch.call_count, 4)
            self.assertEqual(fetch.call_args_list[1].args[0], "https://pe.computrabajo.com/oferta/1")
            self.assertEqual(fetch.call_args_list[1].kwargs["timeout"], 10)

    def test_computrabajo_detail_reuses_public_requirements_and_trusted_canonical(self):
        url = "https://pe.computrabajo.com/ofertas-de-trabajo/detalle-" + "A1" * 16
        html = f"""
            <link rel="canonical" href="{url}">
            <div div-link="oferta">
              <div class="mbB"><span class="tag">Convenio de Prácticas</span></div>
              <p class="mbB">Soporte de sistemas.</p>
              <ul class="disc"><li>Ingeniería de Sistemas o carreras afines.</li></ul>
              <div class="box_ok"><p>Interfaz del portal.</p></div>
            </div>
        """
        detail = computrabajo.parse_detail(html, url)
        self.assertEqual(detail.contract, "Prácticas")
        self.assertIn("Ingeniería de Sistemas o carreras afines.", detail.text)
        self.assertNotIn("Interfaz", detail.text)
        self.assertEqual(detail.canonical_url, url)
        self.assertIsNone(computrabajo.parse_detail(html.replace(url, "https://example.com"), url).canonical_url)

    def test_computrabajo_retries_unconfirmed_details_without_classifying_titles(self):
        listing = self.response("""
            <article class="box_offer" data-id="1">
              <h2><a href="/oferta/1">Oferta para practicantes</a></h2>
              <span class="tag">Tiempo completo</span>
            </article>""")
        empty_detail = self.response("<div>Sin datos de contrato</div>")
        recovered = self.response('<div class="mbB"><span class="tag">Tiempo parcial</span></div>')
        with patch.dict(computrabajo._contracts, clear=True), patch.object(
            requests.Session, "get", side_effect=[listing, empty_detail, listing, recovered]
        ):
            first = computrabajo.scrape("practicas", max_pages=1)
            self.assertEqual(first.issue, "contracts")
            self.assertEqual(first.pending_contracts, 1)
            self.assertEqual(first.jobs[0]["contract"], "No especificado")
            second = computrabajo.scrape("practicas", max_pages=1)
            self.assertIsNone(second.issue)
            self.assertEqual(second.jobs[0]["contract"], "Medio tiempo")

    def test_computrabajo_completes_details_beyond_the_former_deadline(self):
        html = """
            <article class="box_offer" data-id="{id}">
              <h2><a href="/oferta/{id}">Practicante</a></h2>
            </article>"""
        cards = BeautifulSoup(html.format(id=1) + html.format(id=2), "lxml")
        result = SourceResult([computrabajo.parse_card(card) for card in cards.find_all("article")])
        detail = self.response('<div class="mbB"><span class="tag">Convenio de Prácticas</span></div>')
        clock = 0

        def slow_detail(*args, **kwargs):
            nonlocal clock
            clock += 9
            return detail

        with patch.dict(computrabajo._contracts, clear=True), patch.object(
            computrabajo, "time"
        ) as time, patch.object(requests.Session, "get", side_effect=slow_detail) as fetch:
            time.monotonic.side_effect = lambda: clock
            computrabajo.complete_contracts(requests.Session(), result)
        self.assertEqual(fetch.call_count, 2)
        self.assertEqual(result.pending_contracts, 0)

    def test_computrabajo_stops_detail_requests_after_rate_limit(self):
        listing = self.response("""
            <article class="box_offer" data-id="1"><h2><a href="/oferta/1">Python</a></h2></article>
            <article class="box_offer" data-id="2"><h2><a href="/oferta/2">Java</a></h2></article>""")
        limited = self.response(status=429, retry_after="90")
        with patch.dict(computrabajo._contracts, clear=True), patch.object(
            requests.Session, "get", side_effect=[listing, limited]
        ) as fetch:
            result = computrabajo.scrape("practicas", max_pages=1)
        self.assertEqual(fetch.call_count, 2)
        self.assertEqual(result.pending_contracts, 2)
        self.assertEqual(result.issue, "contracts")
        self.assertEqual(result.http_status, 429)
        self.assertEqual(result.retry_after, 90)


if __name__ == "__main__":
    unittest.main()
