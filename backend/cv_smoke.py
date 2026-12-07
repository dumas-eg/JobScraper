"""Comprueba la generación de un CV ficticio con la configuración local de Gemini."""

import argparse
import asyncio
import logging
import os

import httpx

from backend.api.cv_gemini import MODEL_ID
from backend.api.cv_output import DRAFT_SECTIONS
from backend.api.main import app, lifespan

PROFILE = {
    "fullName": "María Ejemplo",
    "email": "maria@example.test",
    "academicTitle": "Ingeniería de Sistemas",
    "education": "Estudiante de Ingeniería de Sistemas",
    "about": "Me interesa crear software para servicios estudiantiles y analizar el uso de esos servicios.",
    "projects": "Plataforma de reservas de aulas\nDashboard empresarial — Visualicé datos de demanda en Power BI",
    "skills": "React, Java, SQL, Power BI, Excel",
}
VACANCIES = (
    ("Full Stack", "Descripción de la oferta: prácticas Full Stack para mantener aplicaciones web "
     "de servicios estudiantiles. Requisitos: React, Java y SQL.", "Plataforma de reservas de aulas", "React"),
    ("Análisis de datos", "Descripción de la oferta: prácticas de análisis de datos para sintetizar "
     "indicadores de demanda y comunicar hallazgos. Requisitos: Power BI, Excel y SQL.", "Dashboard empresarial", "Power BI"),
)


async def run() -> int:
    if not os.getenv("GEMINI_API_KEY", "").strip():
        print("Configura GEMINI_API_KEY en backend/.env y vuelve a ejecutar la prueba.")
        return 1
    drafts = []
    async with lifespan(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://jobmatch.local") as client:
            for role, description, project, skill in VACANCIES:
                response = await client.post("/api/cv/chat", json={
                    "messages": [{"sender": "user", "text": description}],
                    "profile": PROFILE,
                    "currentCv": PROFILE,
                    "stage": 2,
                    "action": "skip",
                })
                result = response.json()
                if not response.is_success:
                    diagnostic = result.get("diagnostic", {})
                    print(f"{role} · HTTP {response.status_code} · {diagnostic.get('reason', 'ver terminal')}")
                    return 1
                cv = result.get("cv", {})
                first_project = cv.get("projects", "").partition("\n")[0]
                first_group = cv.get("skills", "").partition("\n")[0]
                first_skill = first_group.partition(": ")[2].partition(", ")[0]
                fields = DRAFT_SECTIONS.intersection(cv)
                if (result.get("draftStatus") != "adapted" or not cv.get("about") or not fields
                        or not first_project.startswith(project + " — ") or first_skill != skill):
                    print(f"{role} · Revisa la adaptación. El borrador no priorizó todos los datos esperados.")
                    return 1
                print(f"{role} · CV adaptado con el proyecto y la habilidad esperados.")
                drafts.append(cv["about"])
    if drafts[0] == drafts[1]:
        print("Revisa la redacción de Acerca de mí. Resultó idéntica para ambas vacantes.")
        return 1
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", help="Usa este modelo para esta ejecución, sin modificar backend/.env.")
    args = parser.parse_args()
    if args.model:
        model = args.model.removeprefix("models/")
        if not MODEL_ID.fullmatch(model):
            parser.error("Indica un identificador de modelo de Gemini válido.")
        os.environ["GEMINI_CV_MODEL"] = model
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    return asyncio.run(run())


if __name__ == "__main__":
    raise SystemExit(main())
