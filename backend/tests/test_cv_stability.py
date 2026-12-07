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
from backend.api.main import app

CT_URL = "https://pe.computrabajo.com/ofertas-de-trabajo/oferta-de-trabajo-full-stack-en-lima-" + "A1" * 16
LI_URL = "https://www.linkedin.com/jobs/view/practicante-de-datos-1234567890/"
PROFILE = {
    "fullName": "Ana Paredes", "email": "ana@example.test", "phone": "+51 999 555 555",
    "linkedin": "https://www.linkedin.com/in/ana-fixture", "academicTitle": "Ingeniería de Sistemas",
    "about": "Me interesa crear software para servicios estudiantiles y analizar el uso de esos servicios.",
    "education": "Ingeniería de Sistemas",
    "projects": "Plataforma de reservas de aulas\nDashboard empresarial — Visualicé datos de demanda en Power BI",
    "skills": "React, Java, SQL, Power BI, Excel",
}
SOFTWARE = "Funciones: desarrollar y mantener aplicaciones web. Requisitos: React, Java y SQL."
DATA = "Funciones: preparar indicadores y presentar hallazgos. Requisitos: Excel, Power BI y SQL."


def catalog(*names):
    return httpx.Response(200, json={"models": [
        {"name": f"models/{name}", "supportedGenerationMethods": ["generateContent"]} for name in names
    ]})


def envelope(content, *, finish="STOP", usage=None):
    text = content if isinstance(content, str) else json.dumps(content)
    return httpx.Response(200, json={
        "candidates": [{"finishReason": finish, "content": {"parts": [
            {"thought": True, "text": "internal"}, {"text": text},
        ]}}],
        "usageMetadata": usage or {},
    })


def provider_input(request):
    body = json.loads(request.content)
    return body, json.loads(body["contents"][0]["parts"][0]["text"])


def adaptation_plan(data=False):
    if data:
        return {
            "about": "Estudio Ingeniería de Sistemas y me interesa entender cómo se usan los servicios estudiantiles. En un dashboard empresarial visualicé datos de demanda con Power BI. Me interesa aplicar ese enfoque, junto con mis conocimientos de Excel y SQL, a la preparación de indicadores y la comunicación de hallazgos.",
            "projects": [{"id": "P2", "description": "Visualicé datos de demanda con Power BI en un tablero empresarial."}],
            "skills": [{"label": "Visualización y análisis", "ids": ["H4", "H5"]},
                       {"label": "Bases de datos", "ids": ["H3"]}],
            "focus": ["H4", "H5", "H3"],
        }
    return {
        "about": "Estudio Ingeniería de Sistemas y me interesa crear software para servicios estudiantiles. Mi proyecto académico de reservas de aulas me permitió trabajar en ese tipo de problema. Quiero aplicar mis conocimientos de React, Java y SQL al desarrollo de aplicaciones web orientadas a esos servicios.",
        "projects": [{"id": "P1", "description": "Proyecto académico orientado a la reserva de aulas."},
                     {"id": "P99", "description": "Proyecto inventado"}],
        "skills": [{"label": "Frontend", "ids": ["H1", "H99"]}, {"label": "Backend", "ids": ["H2"]},
                   {"label": "Bases de datos", "ids": ["H3"]}],
        "focus": ["H1", "H2", "H3"],
    }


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
        self.state = {"stage": 1}

    def transport(self, name, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        self.enterContext(patch.object(app.state, name, client))
        self.addCleanup(self.client.portal.call, client.aclose)

    def send(self, text=None):
        if text is not None:
            self.messages.append({"sender": "user", "text": text})
        response = self.client.post("/api/cv/chat", json={
            "messages": self.messages[-12:], "profile": PROFILE, "currentCv": self.cv, **self.state,
        })
        if response.is_success:
            body = response.json()
            for key in ("stage", "confirmedCv", "offer", "offerUrl", "awaitingDescription", "adaptationNote", "cvReady"):
                if key in body:
                    self.state[key] = body[key]
            self.cv.update(body.get("cv", {}))
            self.messages.append({"sender": "assistant", "text": body["reply"]})
        return response

    def manual_offer(self, text="Requisitos: Java, React y SQL. Funciones: mantener aplicaciones web."):
        self.assertEqual(self.send("¡Sí, CONFIRMO!").json()["stage"], 2)
        response = self.send(text)
        self.assertEqual(response.json()["stage"], 3, response.text)

    def test_same_profile_two_offers_and_one_question_per_offer(self):
        calls = []
        software_link = CT_URL + "?origen=explorador#detalle"
        data_link = LI_URL + "?trackingId=prueba#descripcion"

        def provider(request):
            if request.method == "GET":
                return catalog("gemini-3.5-flash")
            body, state = provider_input(request)
            calls.append(state)
            self.assertNotIn("offerUrl", state)
            self.assertNotIn(software_link, body["contents"][0]["parts"][0]["text"])
            self.assertNotIn(data_link, body["contents"][0]["parts"][0]["text"])
            self.assertEqual(state["projects"], PROFILE["projects"].splitlines())
            self.assertEqual(state["skills"], PROFILE["skills"].split(", "))
            for key in ("fullName", "email", "phone", "linkedin"):
                self.assertNotIn(PROFILE[key], body["contents"][0]["parts"][0]["text"])
            self.assertEqual(state["profile"]["about"], PROFILE["about"])
            data = "datos" in state["offer"]["title"].lower()
            result = adaptation_plan(data=data)
            if not data:
                self.assertEqual(state["confirmedSupplement"], "Preparé el formulario de reserva con React.")
                result["projects"][0]["description"] = "Preparé el formulario de reserva de aulas con React."
            else:
                self.assertEqual(state["confirmedSupplement"], "")
            return envelope(result)

        self.transport("gemini_http", provider)
        lookup = self.enterContext(patch.object(app.state.cv_offers, "resolve", AsyncMock(side_effect=[
            cv_offers.Lookup(cv_offers.Vacancy(source="Computrabajo", title="Prácticas de desarrollo Full Stack",
                                               description=SOFTWARE), "search_cache"),
            cv_offers.Lookup(cv_offers.Vacancy(source="LinkedIn", title="Prácticas de análisis de datos",
                                               description=DATA), "search_cache"),
        ])))
        self.assertEqual(self.send("¡Sí, confirmo mis datos!").json()["stage"], 2)
        question = self.send(software_link).json()
        self.assertEqual(question["stage"], 3)
        self.assertEqual(question["offerUrl"], software_link)
        self.assertIn("Full Stack", question["reply"])
        self.assertIn("GENERAR CV", question["reply"])
        self.assertFalse(calls)
        software = self.send("Preparé el formulario de reserva con React.").json()
        self.assertEqual(software["stage"], 4)
        self.assertEqual(software["offerUrl"], software_link)
        self.assertEqual(software["draftStatus"], "adapted")
        self.assertIn("formulario de reserva de aulas con React", software["cv"]["projects"])
        self.assertNotIn("Dashboard", software["cv"]["projects"])
        self.assertTrue(software["cv"]["skills"].startswith("Frontend: React"))
        self.assertLess(len(software["reply"].split()), 42)
        self.assertNotIn("?", software["reply"])

        self.cv.update(projects="Proyecto cambiado en el editor", skills="Habilidad editada", about="Texto editado")
        self.assertEqual(self.send(data_link).json()["stage"], 3)
        data = self.send("¿Generar el CV?").json()
        self.assertEqual(data["draftStatus"], "adapted")
        self.assertEqual(data["offerUrl"], data_link)
        self.assertTrue(data["cv"]["projects"].startswith("Dashboard empresarial —"))
        self.assertNotIn("Plataforma de reservas", data["cv"]["projects"])
        self.assertTrue(data["cv"]["skills"].startswith("Visualización y análisis: Power BI, Excel"))
        self.assertNotEqual(data["cv"]["about"], software["cv"]["about"])
        self.assertNotEqual(data["reply"], software["reply"])
        self.assertEqual(data["confirmedCv"]["projects"], PROFILE["projects"])
        self.assertEqual(data["confirmedCv"]["about"], PROFILE["about"])
        self.assertEqual(lookup.await_count, 2)
        self.assertEqual([call.args[0] for call in lookup.await_args_list], [CT_URL, LI_URL])
        self.assertEqual(len(calls), 2)

    def test_corrections_keep_stage_one_and_contact_stays_local(self):
        calls = []
        def provider(request):
            if request.method == "GET":
                return catalog("gemini-2.5-flash")
            _, state = provider_input(request)
            calls.append(state)
            self.assertNotIn("contacto@example.test", json.dumps(state))
            return envelope({"reply": "Corrección aplicada.", "stage": 4, "cv": {"education": "Ingeniería de Software"}})

        self.transport("gemini_http", provider)
        correction = self.send("Correo: contacto@example.test").json()
        self.assertEqual(correction["stage"], 1)
        self.assertEqual(correction["confirmedCv"]["email"], "contacto@example.test")
        corrected = self.send("Mi carrera es Ingeniería de Software. Mi correo es contacto@example.test.").json()
        self.assertEqual(corrected["stage"], 1)
        self.assertIn("Escribe CONFIRMO", corrected["reply"])
        self.assertEqual(corrected["confirmedCv"]["education"], "Ingeniería de Software")
        self.assertEqual(self.send("De acuerdo.").json()["stage"], 2)
        self.assertEqual(len(calls), 1)

    def test_search_cache_and_link_fallback_preserve_portal_behavior(self):
        self.transport("gemini_http", lambda request: catalog("gemini-2.5-flash") if request.method == "GET"
                       else envelope(adaptation_plan()))
        fetched = []
        def portal(request):
            self.assertNotIn("x-goog-api-key", request.headers)
            fetched.append(str(request.url))
            return httpx.Response(404)
        self.transport("cv_offer_http", portal)
        with patch.object(routes, "run_all", return_value={"Computrabajo": routes.SourceResult([{
            "id": "ct-fixture", "source": "Computrabajo", "url": CT_URL, "title": "Full Stack",
            "details": SOFTWARE + " Documentar los cambios con el equipo de desarrollo.",
        }])}):
            self.assertEqual(self.client.post("/api/scrape", json={"search": {"query": "Full Stack"}, "profile": {"title": "Full Stack"}}).status_code, 200)
        self.send("CONFIRMO")
        self.assertIn("Full Stack", self.send(CT_URL).json()["reply"])
        self.assertEqual(fetched, [])
        self.assertTrue(self.send(LI_URL).json()["awaitingDescription"])
        text = "Descripción\n" + "Información adicional. " * 650 + "\nRequisitos: React y Java.\n" + "Detalles. " * 650
        fallback = self.send(text).json()
        self.assertEqual(fallback["stage"], 3)
        self.assertLessEqual(len(fallback["offer"]["description"]), 12000)
        self.assertIn("React y Java", fallback["offer"]["description"])
        draft = self.send("Omitir pregunta").json()
        self.assertTrue(draft["cvReady"])
        self.assertEqual(draft["adaptationNote"], "")
        self.assertEqual(draft["offerUrl"], LI_URL)

        manual = self.send("Descripción de la oferta: mantenimiento de aplicaciones web con React.").json()
        self.assertIsNone(manual["offerUrl"])
        self.assertIsNone(self.send("GENERAR CV").json()["offerUrl"])

    def test_rejects_internal_addresses_and_redirects(self):
        requested = []
        def portal(request):
            requested.append(str(request.url))
            return httpx.Response(302, headers={"Location": "http://127.0.0.1:8000/health"})
        self.transport("cv_offer_http", portal)
        self.send("Confirmo.")
        for address in ("http://127.0.0.1/health", "https://evil.test/" + CT_URL,
                        "https://www.linkedin.com.evil.test/jobs/view/1234/",
                        "https://www.linkedin.com@evil.test/jobs/view/1234/",
                        "https://www.linkedin.com:8000/jobs/view/1234/",
                        "https://www.linkedin.com/jobs/view/%2e%2e/1234/"):
            result = self.send(address).json()
            self.assertTrue(result["awaitingDescription"])
            self.assertIsNone(result["offerUrl"])
        self.assertEqual(requested, [])
        self.assertTrue(self.send(LI_URL).json()["awaitingDescription"])
        self.assertEqual(requested, [LI_URL])
        http_offer = self.send(LI_URL.replace("https://", "http://")).json()
        self.assertTrue(http_offer["awaitingDescription"])
        self.assertIsNone(http_offer["offerUrl"])

    def test_timeout_truncation_and_retry_of_supplement(self):
        attempts = []
        def provider(request):
            if request.method == "GET":
                return catalog("gemini-3.5-flash")
            body, state = provider_input(request)
            attempts.append(body["generationConfig"])
            self.assertEqual(state["confirmedSupplement"], "Preparé un formulario de reserva.")
            if len(attempts) <= 2:
                raise httpx.ReadTimeout("private transport diagnostic", request=request)
            if len(attempts) == 3:
                return envelope('{"about":"Una respuesta', finish="MAX_TOKENS",
                                usage={"thoughtsTokenCount": 16366, "candidatesTokenCount": 18})
            return envelope(adaptation_plan())
        self.transport("gemini_http", provider)
        self.manual_offer()
        note = "Preparé un formulario de reserva."
        with self.assertLogs("uvicorn.error", level="INFO") as logs:
            self.assertEqual(self.send(note).status_code, 504)
            self.assertEqual(self.state["stage"], 3)
            draft = self.send().json()
        self.assertTrue(draft["cvReady"])
        self.assertEqual(draft["adaptationNote"], note)
        self.assertEqual(self.messages.count({"sender": "user", "text": note}), 1)
        self.assertGreater(attempts[-1]["maxOutputTokens"], attempts[-2]["maxOutputTokens"])
        self.assertIn("reason=truncated_json", "\n".join(logs.output))
        self.assertIn("thoughts_tokens=16366", "\n".join(logs.output))
        self.assertNotIn("private transport diagnostic", "\n".join(logs.output))
        self.assertNotIn(PROFILE["email"], "\n".join(logs.output))
        self.assertNotIn(note, "\n".join(logs.output))

    def test_partial_named_plan_prioritizes_confirmed_requirements(self):
        requests = []

        def provider(request):
            if request.method == "GET":
                return catalog("gemini-3.5-flash", "gemini-3.5-flash-lite")
            requests.append(request.url.path)
            return envelope({
                "about": "Estudio Ingeniería de Sistemas. Me interesa analizar el uso de los servicios y aplicar mi práctica de visualización a la preparación de indicadores.",
                "projects": ["dashboard empresarial — Visualicé los datos de demanda con Power BI.",
                             "Dashboard empresarial alternativo — Diseñé un sistema de indicadores."],
            })

        self.transport("gemini_http", provider)
        self.manual_offer("Descripción de la oferta: preparar indicadores. Requisitos: Power BI, Excel y SQL.")
        result = self.send("GENERAR CV").json()
        self.assertEqual(result["draftStatus"], "adapted")
        self.assertEqual(result["cv"]["projects"], "Dashboard empresarial — Visualicé los datos de demanda con Power BI.")
        self.assertTrue(result["cv"]["skills"].startswith("Análisis y visualización: Power BI, Excel\nBases de datos: SQL"))
        self.assertEqual(requests, ["/v1beta/models/gemini-3.5-flash-lite:generateContent"])

    def test_temporary_provider_error_keeps_vacancy_and_message_for_retry(self):
        attempts = []

        def provider(request):
            if request.method == "GET":
                return catalog("gemini-3.5-flash-lite")
            _, context = provider_input(request)
            attempts.append(context)
            if len(attempts) < 3:
                return httpx.Response(503)
            return envelope(adaptation_plan())

        self.transport("gemini_http", provider)
        self.manual_offer()
        previous_state = self.state.copy()
        note = "Preparé el formulario de reserva."
        failed = self.send(note)
        self.assertEqual(failed.status_code, 502)
        self.assertEqual(failed.json()["diagnostic"]["reason"], "temporary")
        self.assertEqual(self.state, previous_state)
        recovered = self.send().json()
        self.assertEqual(recovered["draftStatus"], "adapted")
        self.assertEqual(recovered["offer"], previous_state["offer"])
        self.assertEqual(recovered["adaptationNote"], note)
        self.assertEqual(self.messages.count({"sender": "user", "text": note}), 1)
        self.assertEqual(attempts, [attempts[0]] * 3)

    def test_invalid_output_leaves_basic_draft_and_schema_fallback(self):
        attempts = []
        def provider(request):
            if request.method == "GET":
                return catalog("gemini-3.5-flash")
            body, _ = provider_input(request)
            attempts.append(body["generationConfig"])
            if len(attempts) == 1:
                return httpx.Response(400, json={"error": {"message": "error in response_schema"}})
            return envelope('{"about":"Respuesta', finish="MAX_TOKENS")
        self.transport("gemini_http", provider)
        self.manual_offer()
        draft = self.send("GENERAR CV").json()
        self.assertTrue(draft["cvReady"])
        self.assertEqual(draft["draftStatus"], "basic")
        self.assertEqual(draft["cv"]["projects"], PROFILE["projects"])
        self.assertIn("Bases de datos: SQL", draft["cv"]["skills"])
        self.assertIn("responseSchema", attempts[0])
        self.assertNotIn("responseSchema", attempts[1])
        self.assertNotIn("thinkingConfig", attempts[1])

    def test_quota_and_retired_model_keep_existing_recovery(self):
        calls = []
        def provider(request):
            if request.method == "GET":
                return catalog("gemini-3.5-flash", "gemini-2.5-flash")
            calls.append(request.url.path)
            if len(calls) == 1:
                return httpx.Response(404)
            return httpx.Response(429, headers={"Retry-After": "90"}, json={"error": {"message": "private"}})
        self.transport("gemini_http", provider)
        self.manual_offer()
        response = self.send("GENERAR CV")
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["Retry-After"], "90")
        self.assertNotIn("private", response.text)
        self.assertIn("gemini-2.5-flash", calls[-1])
        self.assertEqual(self.send().status_code, 429)
        self.assertEqual(len(calls), 2)


class TestCvSmoke(unittest.TestCase):
    def test_windows_smoke_comparison_traverses_backend_route(self):
        original = cv_smoke.lifespan
        def provider(request):
            if request.method == "GET":
                return catalog("gemini-3.5-flash")
            _, state = provider_input(request)
            return envelope(adaptation_plan(data="indicadores" in state["offer"]["description"]))

        @asynccontextmanager
        async def lifespan_with_simulation(app):
            async with original(app):
                async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as simulated:
                    app.state.gemini_http = simulated
                    yield

        output = io.StringIO()
        with patch.dict(os.environ, {"GEMINI_API_KEY": "fixture", "GEMINI_CV_MODEL": "gemini-3.5-flash"}):
            with patch.object(cv_smoke, "lifespan", lifespan_with_simulation), redirect_stdout(output):
                self.assertEqual(asyncio.run(cv_smoke.run()), 0)
        self.assertIn("Full Stack", output.getvalue())
        self.assertIn("Análisis de datos", output.getvalue())
        self.assertNotIn(cv_smoke.PROFILE["email"], output.getvalue())
