import asyncio
import io
import json
import os
import unittest
from contextlib import asynccontextmanager, redirect_stdout
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient

from backend import cv_smoke
from backend.api import cv_offers, routes
from backend.api.cv_gemini import API_URL
from backend.api.main import app

CT_URL = "https://pe.computrabajo.com/ofertas-de-trabajo/oferta-de-trabajo-python-en-lima-" + "A1" * 16
LI_URL = "https://www.linkedin.com/jobs/view/practicante-de-datos-1234567890/"
PROFILE = {
    "fullName": "Ana Paredes", "email": "ana@example.test", "education": "Ingeniería de Sistemas",
    "projects": "Sistema e-commerce de ferretería", "skills": "Java, SQL",
}
REQUIREMENTS = (
    "Apoyo en desarrollo de software, mantenimiento de sistemas y documentación. "
    "Requisitos: Java, SQL y pruebas de aplicaciones."
)


def model_catalog(*names):
    return httpx.Response(200, json={"models": [
        {"name": f"models/{name}", "supportedGenerationMethods": ["generateContent"]} for name in names
    ]})


def candidate(reply, *, stage=4, ready=True, cv=None, finish="STOP"):
    return httpx.Response(200, json={"candidates": [{
        "finishReason": finish,
        "content": {"parts": [{"thought": True, "text": "internal"}, {"text": json.dumps({
            "reply": reply, "stage": stage, "cvReady": ready,
            "cv": cv if cv is not None else {"projects": "Sistema e-commerce de ferretería — desarrollo en Java"},
        })}]},
    }]})


def payload(request):
    body = json.loads(request.content)
    state = json.loads(body["contents"][0]["parts"][0]["text"].split("\n", 1)[1])
    return body, state


class TestCvStability(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app))
        self.enterContext(patch.dict(os.environ, {
            "GEMINI_API_KEY": "cv-fixture-key", "GEMINI_CHAT_MODEL": "", "GEMINI_CV_MODEL": "",
        }))
        self.enterContext(patch("backend.api.cv_gemini.RETRY_PAUSE", 0))
        self.client.delete("/api/cache")
        self.messages = []
        self.cv = PROFILE.copy()
        self.stage = 1
        self.offer = None
        self.awaiting = False
        self.ready = False
        self.confirmed = None
        self.adaptation = {}

    def transport(self, name, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        self.enterContext(patch.object(app.state, name, client))
        self.addCleanup(self.client.portal.call, client.aclose)

    def send(self, text=None, *, skip=False):
        if text is not None:
            self.messages.append({"sender": "user", "text": text})
        response = self.client.post("/api/cv/chat", json={
            "messages": self.messages[-12:], "profile": PROFILE, "currentCv": self.cv,
            "stage": self.stage, "offer": self.offer, "awaitingDescription": self.awaiting, "cvReady": self.ready,
            "confirmedCv": self.confirmed, "adaptation": self.adaptation, "action": "skip" if skip else None,
        })
        body = response.json()
        if "offer" in body:
            self.offer = body["offer"]
        if "awaitingDescription" in body:
            self.awaiting = body["awaitingDescription"]
        if response.is_success:
            self.stage = body["stage"]
            self.cv.update(body.get("cv", {}))
            self.ready = body["cvReady"]
            self.confirmed = body.get("confirmedCv") or self.confirmed
            self.adaptation = body.get("adaptation") or self.adaptation
            self.messages.append({"sender": "assistant", "text": body["reply"]})
        return response

    def test_confirmation_cached_computrabajo_allows_skipping_questions(self):
        calls = []

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-2.5-flash-lite", "gemini-2.5-flash")
            calls.append(request.url.path)
            body, state = payload(request)
            self.assertEqual(state["offer"]["description"], REQUIREMENTS)
            self.assertEqual(state["confirmedFacts"]["projects"], PROFILE["projects"])
            self.assertEqual(state["confirmedFacts"]["skills"], "Java, SQL")
            self.assertNotIn(CT_URL, body["contents"][-1]["parts"][-1]["text"])
            self.assertNotIn("stage", body["generationConfig"]["responseSchema"]["properties"])
            return httpx.Response(200, json={"candidates": [{
                "finishReason": "STOP", "content": {"parts": [
                    {"text": 'Aquí tienes el CV:\n```json\n{"projects": [{"title": "Sistema e-commerce", '},
                    {"text": '"description": "Implementación del catálogo en Java"}], "skills": ["Java", "SQL"]}\n```'},
                ]},
            }]})

        def unreachable(request):
            self.fail("La vacante estaba disponible en la caché de búsqueda")

        self.transport("gemini_http", gemini)
        self.transport("cv_offer_http", unreachable)
        with patch.object(routes, "run_all", return_value={"Computrabajo": routes.SourceResult([{
            "id": "ct-fixture", "source": "Computrabajo", "url": CT_URL,
            "title": "Prácticas de Python", "details": REQUIREMENTS,
        }])}):
            self.assertEqual(self.client.post("/api/scrape", json={
                "search": {"query": "Python"}, "profile": {"title": "Python"},
            }).status_code, 200)
        response = self.send("Confirmo.")
        self.assertIn("enlace", response.json()["reply"])
        self.assertEqual(self.stage, 3)
        self.assertEqual(calls, [])
        question = self.send("Aquí está el enlace: " + CT_URL + ".").json()
        self.assertFalse(question["cvReady"])
        self.assertEqual(question["adaptation"]["question"], "interest")
        self.assertEqual(calls, [])
        partial = self.send("Omitir.", skip=True).json()
        self.assertTrue(partial["cvReady"])
        self.assertEqual(partial["draftStatus"], "basic")
        self.assertEqual(self.stage, 4)
        self.assertEqual(self.offer["source"], "Computrabajo")
        self.assertEqual(self.cv["projects"], PROFILE["projects"])
        self.assertEqual(self.cv["email"], PROFILE["email"])

    def test_offer_with_missing_identity_asks_only_what_is_missing(self):
        self.cv["fullName"] = ""
        self.stage = 2

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-3.5-flash")
            body, state = payload(request)
            self.assertEqual(body["generationConfig"]["thinkingConfig"], {"thinkingLevel": "LOW"})
            self.assertEqual(state["confirmedFacts"]["projects"], PROFILE["projects"])
            self.assertEqual(state["offer"]["source"], "manual")
            last = body["contents"][-1]["parts"][-1]["text"]
            if state["confirmedFacts"]["fullName"] == "Ana Ejemplo":
                return candidate("", cv={"skills": "Java, SQL"})
            if "Ana Ejemplo" not in last:
                return candidate("¿Qué nombre quieres que figure en el CV?", stage=4, ready=True, cv={})
            return candidate("", stage=1, ready=False, cv={"full_name": "Ana Ejemplo"})

        self.transport("gemini_http", gemini)
        self.awaiting = True
        first = self.send(REQUIREMENTS)
        self.assertEqual(first.status_code, 200, first.text)
        self.assertFalse(first.json()["cvReady"])
        self.assertEqual(self.stage, 2)
        self.assertIn("nombre", first.json()["reply"])
        self.assertFalse(self.send("Ana Ejemplo.").json()["cvReady"])
        self.assertTrue(self.send("Omitir.", skip=True).json()["cvReady"])
        self.assertEqual(self.stage, 4)

    def test_same_profile_adapts_to_software_and_data_using_original_facts(self):
        software = cv_offers.Vacancy(
            source="Computrabajo", title="Prácticas de desarrollo de software",
            description="Funciones: mantener el portal de matrícula. Requisitos: Java, Git y Docker.",
        )
        data = cv_offers.Vacancy(
            source="LinkedIn", title="Prácticas de análisis de datos",
            description="Funciones: crear tableros de retención. Requisitos: Power BI, Excel avanzado y R.",
        )
        lookup = self.enterContext(patch.object(app.state.cv_offers, "resolve", AsyncMock(side_effect=[
            cv_offers.Lookup(software, "search_cache"),
            cv_offers.Lookup(data, "search_cache"),
        ])))
        original_projects = "Portal de matrícula\nTablero de retención — Visualicé asistencia con Power BI"
        self.cv.update(projects=original_projects, skills="Power BI, Java, Excel, Git")
        calls = []

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-3.5-flash")
            _, state = payload(request)
            calls.append(state)
            self.assertEqual(state["skillEntries"], {"H1": "Power BI", "H2": "Java", "H3": "Excel", "H4": "Git"})
            self.assertEqual(state["confirmedInterest"], "Crear herramientas para mejorar servicios universitarios")
            match state["offer"]["source"]:
                case "Computrabajo":
                    plan = {
                        "criteria": [
                            {"kind": "requirement", "quote": "Java"},
                            {"kind": "function", "quote": "mantener el portal de matrícula",
                             "evidence": "Implementé el acceso con Java", "projectIds": ["P1", "P2", "P99"]},
                            {"kind": "requirement", "quote": "Git"},
                            {"kind": "requirement", "quote": "Docker"},
                        ],
                        "skillGroups": [{"label": "Desarrollo", "skillIds": ["H2", "H4", "H99"]}],
                    }
                case "LinkedIn":
                    self.assertEqual(state["projectEntries"]["P2"], original_projects.splitlines()[1])
                    plan = {
                        "criteria": [
                            {"kind": "requirement", "quote": "Power BI", "projectIds": ["P2"]},
                            {"kind": "function", "quote": "crear tableros de retención",
                             "evidence": "Visualicé asistencia con Power BI", "projectIds": ["P2"]},
                            {"kind": "requirement", "quote": "Excel avanzado"},
                            {"kind": "requirement", "quote": "R"},
                            {"kind": "requirement", "quote": "Git"},
                        ],
                        "skillGroups": [{"label": "Análisis y visualización", "skillIds": ["H3", "H1"]}],
                    }
            return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(plan)}]}}]})

        self.transport("gemini_http", gemini)
        self.send("Confirmo.")
        first = self.send(CT_URL).json()
        self.assertIn("desarrollo de software", first["reply"])
        self.assertEqual(first["adaptation"]["question"], "interest")
        second = self.send("Crear herramientas para mejorar servicios universitarios").json()
        self.assertEqual(second["adaptation"]["question"], "project")
        self.assertIn("Portal de matrícula", second["reply"])
        self.assertEqual(calls, [])
        first_draft = self.send("Implementé el acceso con Java").json()
        self.assertEqual(first_draft["draftStatus"], "adapted")
        self.assertEqual(first_draft["cv"]["projects"], "Portal de matrícula — Implementé el acceso con Java")
        self.assertTrue(first_draft["cv"]["skills"].startswith("Desarrollo: Java, Git"))
        self.assertIn("Docker", first_draft["reply"])
        self.assertNotIn("Docker", first_draft["professionalProfile"])
        self.assertIn("mejorar servicios universitarios", first_draft["professionalProfile"])

        self.cv.update(skills="Kubernetes", projects="Reto editado para otro contexto")
        second_draft = self.send(LI_URL).json()
        self.assertEqual(second_draft["draftStatus"], "adapted")
        self.assertEqual(second_draft["cv"]["projects"], original_projects.splitlines()[1])
        self.assertTrue(second_draft["cv"]["skills"].startswith("Análisis y visualización: Power BI, Excel"))
        self.assertIn("«Excel avanzado», «R»", second_draft["reply"])
        self.assertNotIn("Docker", second_draft["reply"])
        self.assertNotIn("Kubernetes", second_draft["cv"]["skills"])
        self.assertIn("análisis de datos", second_draft["professionalProfile"])
        self.assertNotEqual(first_draft["professionalProfile"], second_draft["professionalProfile"])
        self.assertEqual(lookup.await_count, 2)
        self.assertEqual(len(calls), 2)

    def test_profile_correction_is_retained_and_honored_with_linkedin_offer(self):
        downloads = []

        def portal(request):
            self.assertNotIn("x-goog-api-key", request.headers)
            downloads.append(str(request.url))
            if len(downloads) == 1:
                return httpx.Response(302, headers={"Location": "/jobs/view/practicas-de-software-1234567890/"})
            return httpx.Response(200, headers={"Content-Type": "text/html; charset=utf-8"},
                                  text=f'<h1 class="topcard__title">Prácticas de software</h1>'
                                       f'<div class="show-more-less-html__markup">{REQUIREMENTS}</div>')

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-2.5-flash")
            body, state = payload(request)
            if not state.get("offer"):
                self.assertIn("Ana García", body["contents"][-1]["parts"][-1]["text"])
                return candidate("Actualicé tu nombre. Comparte el enlace.", stage=3, ready=False, cv={"fullName": "Ana García"})
            self.assertEqual(state["confirmedFacts"]["fullName"], "Ana García")
            self.assertEqual(state["offer"]["source"], "LinkedIn")
            return candidate("Tu CV está listo.")

        self.transport("gemini_http", gemini)
        self.transport("cv_offer_http", portal)
        self.assertEqual(self.send("Mi nombre correcto es Ana García.").status_code, 200)
        self.assertFalse(self.send(LI_URL + "?trk=example").json()["cvReady"])
        self.assertTrue(self.send("Omitir.", skip=True).json()["cvReady"])
        self.assertTrue(self.send(LI_URL).json()["cvReady"])
        self.assertEqual(len(downloads), 2)
        self.assertTrue(all("trk=" not in url for url in downloads))

    def test_unavailable_link_long_manual_description_and_retry_keep_the_offer(self):
        attempts = []

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-2.5-flash")
            body, state = payload(request)
            offer = state["offer"]
            self.assertEqual(offer["source"], "manual")
            self.assertIn("Dominio de Java y SQL", offer["description"])
            self.assertLessEqual(len(offer["description"]), 12000)
            self.assertNotIn("Información adicional.", body["contents"][-1]["parts"][-1]["text"])
            attempts.append(state)
            if len(attempts) <= 2:
                return httpx.Response(503)
            return candidate("CV adaptado.")

        self.transport("gemini_http", gemini)
        self.transport("cv_offer_http", lambda request: httpx.Response(404))
        self.send("Confirmo.")
        fallback = self.send(CT_URL)
        self.assertTrue(fallback.json()["awaitingDescription"])
        self.assertEqual(attempts, [])
        text = "Descripción de la vacante\n" + "Información adicional. " * 650 + "\nRequisitos: Dominio de Java y SQL.\n" + "Detalles. " * 650
        self.assertEqual(self.send(text).json()["adaptation"]["question"], "interest")
        failed = self.send("Omitir.", skip=True)
        self.assertEqual(failed.status_code, 502)
        self.assertIn("temporal", failed.json()["detail"])
        self.assertEqual(self.offer["source"], "manual")
        self.assertEqual(len(attempts), 2)
        self.assertTrue(self.send(skip=True).json()["cvReady"])
        self.assertEqual(attempts[-1]["offer"], attempts[0]["offer"])
        self.assertEqual(sum(message["text"] == text for message in self.messages), 1)

    def test_rejects_internal_addresses_and_redirects(self):
        requests = []

        def portal(request):
            requests.append(str(request.url))
            return httpx.Response(302, headers={"Location": "http://127.0.0.1:8000/health"})

        self.transport("cv_offer_http", portal)
        self.send("Confirmo.")
        for address in ("http://127.0.0.1/health", "https://evil.test/" + CT_URL,
                        "https://www.linkedin.com.evil.test/jobs/view/1234/",
                        "https://www.linkedin.com@evil.test/jobs/view/1234/",
                        "https://www.linkedin.com:8000/jobs/view/1234/",
                        "https://www.linkedin.com/jobs/view/%2e%2e/1234/"):
            self.assertTrue(self.send(address).json()["awaitingDescription"])
        self.assertEqual(requests, [])
        self.assertTrue(self.send(LI_URL).json()["awaitingDescription"])
        self.assertEqual(requests, [LI_URL])

    def test_timeout_invalid_output_then_success_and_no_duplicate_messages(self):
        attempts = []
        draft_tokens = []

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-2.5-flash")
            body, state = payload(request)
            attempts.append(state)
            draft_tokens.append(body["generationConfig"]["maxOutputTokens"])
            if len(attempts) <= 2:
                raise httpx.ReadTimeout("simulation", request=request)
            if len(attempts) == 3:
                return httpx.Response(200, json={
                    "candidates": [{"finishReason": "MAX_TOKENS", "content": {"parts": [{"thought": True, "text": "private"}]}}],
                    "usageMetadata": {"promptTokenCount": 400, "thoughtsTokenCount": 16380, "totalTokenCount": 16780},
                })
            return candidate("Borrador listo.")

        self.transport("gemini_http", gemini)
        self.send("Confirmo.")
        first = self.send("Requisitos: Java y SQL para desarrollar aplicaciones.", skip=True)
        self.assertEqual(first.status_code, 504)
        self.assertFalse(self.ready)
        self.assertTrue(self.send(skip=True).json()["cvReady"])
        self.assertEqual(len(attempts), 4)
        self.assertGreater(draft_tokens[-1], draft_tokens[-2])
        self.assertEqual(sum(message["sender"] == "user" for message in self.messages), 2)

    def test_quota_cooldown_and_authentication_have_no_automatic_retry(self):
        calls = []

        def gemini(request):
            calls.append(str(request.url))
            if request.method == "GET":
                return model_catalog("gemini-2.5-flash")
            return httpx.Response(429, headers={"Retry-After": "90"}, json={"error": {"message": "provider-private"}})

        self.transport("gemini_http", gemini)
        result = self.send("Quiero corregir mi correo.")
        self.assertEqual(result.status_code, 429)
        self.assertEqual(result.headers["Retry-After"], "90")
        self.assertNotIn("provider-private", result.text)
        self.assertEqual(self.send().status_code, 429)
        self.assertEqual(len(calls), 2)

        app.state.gemini_models.quota_until = 0

        def auth(request):
            calls.append(str(request.url))
            return httpx.Response(400, json={"error": {"details": [{"reason": "API_KEY_INVALID"}]}})

        self.transport("gemini_http", auth)
        result = self.send()
        self.assertEqual(result.status_code, 503)
        self.assertIn("credencial", result.json()["detail"])
        self.assertEqual(len(calls), 3)

    def test_reproduces_timeout_then_accepts_flat_realistic_gemini_envelope(self):
        attempts = []

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-3.5-flash")
            body, state = payload(request)
            self.assertEqual(state["offer"]["source"], "manual")
            self.assertNotIn("required", body["generationConfig"]["responseSchema"])
            attempts.append(body)
            if len(attempts) == 1:
                raise httpx.ReadTimeout("private transport diagnostic", request=request)
            return httpx.Response(200, json={
                "candidates": [{"finishReason": "MAX_TOKENS", "content": {"role": "model", "parts": [
                    {"thought": True, "text": "private reasoning"},
                    {"text": '{"projects":"Redacción del catálogo en Java", "skills":["Java","SQL"]}'},
                ]}}],
                "usageMetadata": {"promptTokenCount": 1096, "thoughtsTokenCount": 16200,
                                  "candidatesTokenCount": 91, "totalTokenCount": 17387},
            })

        self.transport("gemini_http", gemini)
        self.send("Confirmo.")
        with self.assertLogs("uvicorn.error", level="INFO") as logs:
            response = self.send("Requisitos: Java y SQL para desarrollar el catálogo.", skip=True)
        self.assertTrue(response.json()["cvReady"])
        self.assertEqual(response.json()["stage"], 4)
        self.assertEqual(response.json()["draftStatus"], "basic")
        self.assertEqual(response.json()["cv"]["skills"], "Java, SQL")
        output = "\n".join(logs.output)
        for field in ("reason=provider_read_timeout", "finishReason=MAX_TOKENS", "thoughts_tokens=16200", "output_tokens=91"):
            self.assertIn(field, output)
        for sensitive in ("private reasoning", "private transport diagnostic", PROFILE["email"], "cv-fixture-key"):
            self.assertNotIn(sensitive, output)

    def test_invalid_draft_reports_the_exact_reason_and_does_not_publish_partial_json(self):
        attempts = []

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-3.5-flash")
            body, _ = payload(request)
            attempts.append(body["generationConfig"])
            if len(attempts) == 1:
                return httpx.Response(200, json={"candidates": [{"finishReason": "STOP", "content": {
                    "parts": [{"text": '{"reply":"Borrador listo","cvReady":true,"cv":{}}'}],
                }}]})
            return httpx.Response(200, json={"candidates": [{"finishReason": "MAX_TOKENS", "content": {
                "parts": [{"text": '{"cv":{"projects":"Contenido válido pero envuelto en JSON sin cerrar"}'}],
            }}]})

        self.transport("gemini_http", gemini)
        self.send("Confirmo.")
        with self.assertLogs("uvicorn.error", level="INFO") as logs:
            response = self.send("Requisitos: Java y SQL para desarrollar el catálogo.", skip=True)
        self.assertEqual(response.status_code, 502)
        self.assertFalse(self.ready)
        self.assertEqual(response.json()["diagnostic"]["reason"], "truncated_json")
        self.assertIn("reason=no_draft_sections", "\n".join(logs.output))
        self.assertIn("reason=truncated_json", "\n".join(logs.output))
        self.assertIn("responseSchema", attempts[0])
        self.assertNotIn("responseMimeType", attempts[1])

    def test_schema_fallback_and_stale_model_reselection_are_bounded(self):
        modes = []

        def gemini(request):
            if str(request.url).startswith(f"{API_URL}/models?"):
                return model_catalog("gemini-3-flash", "gemini-2.5-flash")
            body, _ = payload(request)
            modes.append(body["generationConfig"])
            if len(modes) == 1:
                return httpx.Response(400, json={"error": {"message": "error in response_schema"}})
            return candidate("Comparte el enlace.", stage=3, ready=False, cv={})

        self.transport("gemini_http", gemini)
        self.assertEqual(self.send("Tengo un proyecto registrado.").status_code, 200)
        self.assertEqual(len(modes), 2)
        self.assertIn("responseSchema", modes[0])
        self.assertNotIn("responseSchema", modes[1])
        self.assertNotIn("thinkingConfig", modes[1])

        called = []

        def retired(request):
            if request.method == "GET":
                return model_catalog("gemini-3-flash", "gemini-2.5-flash")
            called.append(request.url.path)
            if "gemini-3-flash:" in request.url.path:
                return httpx.Response(404)
            return candidate("Respuesta con el modelo de respaldo.", stage=3, ready=False, cv={})

        self.transport("gemini_http", retired)
        self.assertEqual(self.send("Terminé mi proyecto con Java.").status_code, 200)
        self.assertEqual(len(called), 2)
        self.assertIn("gemini-2.5-flash:", called[-1])


class TestCvSmoke(unittest.TestCase):
    def test_command_runs_full_draft_path_without_printing_profile(self):
        original = cv_smoke.lifespan

        def provider(request):
            if request.method == "GET":
                return model_catalog("gemini-3.5-flash")
            _, state = payload(request)
            self.assertEqual(state["offer"]["source"], "manual")
            self.assertEqual(state["confirmedFacts"], cv_smoke.PROFILE)
            return httpx.Response(200, json={"candidates": [{
                "finishReason": "STOP", "content": {"parts": [{
                    "text": '{"criteria":[{"quote":"Java","kind":"requirement","projectIds":["P1"]}]}',
                }]},
            }]})

        @asynccontextmanager
        async def lifespan_with_simulation(app):
            async with original(app):
                async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as simulated:
                    app.state.gemini_http = simulated
                    yield

        output = io.StringIO()
        with patch.dict(os.environ, {"GEMINI_API_KEY": "cv-fixture-key", "GEMINI_CV_MODEL": "gemini-3.5-flash"}):
            with patch.object(cv_smoke, "lifespan", lifespan_with_simulation), redirect_stdout(output):
                self.assertEqual(asyncio.run(cv_smoke.run()), 0)
        self.assertIn("CV estructurado generado correctamente", output.getvalue())
        self.assertNotIn(cv_smoke.PROFILE["email"], output.getvalue())
        self.assertNotIn("cv-fixture-key", output.getvalue())
