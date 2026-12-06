import asyncio
import io
import json
import os
import unittest
from contextlib import asynccontextmanager, redirect_stdout
from unittest.mock import patch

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

    def transport(self, name, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        self.enterContext(patch.object(app.state, name, client))
        self.addCleanup(self.client.portal.call, client.aclose)

    def send(self, text=None):
        if text is not None:
            self.messages.append({"sender": "user", "text": text})
        response = self.client.post("/api/cv/chat", json={
            "messages": self.messages[-12:], "profile": PROFILE, "currentCv": self.cv,
            "stage": self.stage, "offer": self.offer, "awaitingDescription": self.awaiting, "cvReady": self.ready,
        })
        body = response.json()
        if "offer" in body:
            self.offer = body["offer"]
        if "awaitingDescription" in body:
            self.awaiting = body["awaitingDescription"]
        if response.is_success:
            self.stage = body["stage"]
            self.cv.update(body.get("cv", {}))
            self.ready = self.ready or body.get("cvReady", False)
            self.messages.append({"sender": "assistant", "text": body["reply"]})
        return response

    def test_confirmation_cached_computrabajo_generates_without_extra_question(self):
        calls = []

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-2.5-flash-lite", "gemini-2.5-flash")
            calls.append(request.url.path)
            body, state = payload(request)
            self.assertEqual(state["offer"]["description"], REQUIREMENTS)
            self.assertEqual(state["currentCv"]["projects"], PROFILE["projects"])
            self.assertEqual(state["currentCv"]["skills"], "Java, SQL")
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
        self.assertTrue(self.send("Aquí está el enlace: " + CT_URL + ".").json()["cvReady"])
        self.assertEqual(self.stage, 4)
        self.assertEqual(self.offer["source"], "Computrabajo")
        self.assertIn("catálogo en Java", self.cv["projects"])
        self.assertEqual(self.cv["email"], PROFILE["email"])

    def test_offer_with_missing_identity_asks_only_what_is_missing(self):
        self.cv["fullName"] = ""
        self.stage = 2

        def gemini(request):
            if request.method == "GET":
                return model_catalog("gemini-3.5-flash")
            body, state = payload(request)
            self.assertEqual(body["generationConfig"]["thinkingConfig"], {"thinkingLevel": "LOW"})
            self.assertEqual(state["currentCv"]["projects"], PROFILE["projects"])
            self.assertEqual(state["offer"]["source"], "manual")
            last = body["contents"][-1]["parts"][-1]["text"]
            if "Ana Ejemplo" not in last:
                return candidate("¿Qué nombre quieres que figure en el CV?", stage=4, ready=True, cv={})
            return candidate("", stage=1, ready=False, cv={"full_name": "Ana Ejemplo", "projects": ["Catálogo en Java"]})

        self.transport("gemini_http", gemini)
        self.awaiting = True
        first = self.send(REQUIREMENTS)
        self.assertEqual(first.status_code, 200, first.text)
        self.assertFalse(first.json()["cvReady"])
        self.assertEqual(self.stage, 2)
        self.assertIn("nombre", first.json()["reply"])
        self.assertTrue(self.send("Ana Ejemplo.").json()["cvReady"])
        self.assertEqual(self.stage, 4)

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
            self.assertEqual(state["currentCv"]["fullName"], "Ana García")
            self.assertNotIn("fullName", state["profile"])
            self.assertEqual(state["offer"]["source"], "LinkedIn")
            return candidate("Tu CV está listo.")

        self.transport("gemini_http", gemini)
        self.transport("cv_offer_http", portal)
        self.assertEqual(self.send("Mi nombre correcto es Ana García.").status_code, 200)
        self.assertTrue(self.send(LI_URL + "?trk=example").json()["cvReady"])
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
            self.assertIn("descripción manual", body["contents"][-1]["parts"][-1]["text"])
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
        failed = self.send(text)
        self.assertEqual(failed.status_code, 502)
        self.assertIn("temporal", failed.json()["detail"])
        self.assertEqual(self.offer["source"], "manual")
        self.assertEqual(len(attempts), 2)
        self.assertTrue(self.send().json()["cvReady"])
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
        first = self.send("Requisitos: Java y SQL para desarrollar aplicaciones.")
        self.assertEqual(first.status_code, 504)
        self.assertFalse(self.ready)
        self.assertTrue(self.send().json()["cvReady"])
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
            response = self.send("Requisitos: Java y SQL para desarrollar el catálogo.")
        self.assertTrue(response.json()["cvReady"])
        self.assertEqual(response.json()["stage"], 4)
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
            response = self.send("Requisitos: Java y SQL para desarrollar el catálogo.")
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
            self.assertEqual(state["currentCv"], cv_smoke.PROFILE)
            return httpx.Response(200, json={"candidates": [{
                "finishReason": "STOP", "content": {"parts": [{
                    "text": '{"projects":"Catálogo de un prototipo académico desarrollado en Java", "skills":"Java y SQL"}',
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
