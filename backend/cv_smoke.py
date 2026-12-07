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
    "education": "Estudiante de Ingeniería de Sistemas",
    "projects": "Desarrolló el catálogo de un prototipo académico de ferretería en Java",
    "skills": "Java, SQL",
}
VACANCY = (
    "Vacante ficticia de prácticas de desarrollo. Requisitos: Java y SQL. "
    "Funciones: implementar catálogos, mantener consultas SQL y documentar cambios."
)


async def run() -> int:
    if not os.getenv("GEMINI_API_KEY", "").strip():
        print("Configura GEMINI_API_KEY en backend/.env y vuelve a ejecutar la prueba.")
        return 1
    async with lifespan(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://jobmatch.local") as client:
            response = await client.post("/api/cv/chat", json={
                "messages": [{"sender": "user", "text": VACANCY}],
                "profile": PROFILE,
                "currentCv": PROFILE,
                "stage": 3,
                "awaitingDescription": True,
                "action": "skip",
            })
    result = response.json()
    if not response.is_success:
        diagnostic = result.get("diagnostic", {})
        print(f"Fallo HTTP {response.status_code}. Motivo: {diagnostic.get('reason', 'ver terminal')}. "
              f"Referencia: {diagnostic.get('requestId', 'sin referencia')}.")
        if isinstance(result.get("detail"), str):
            print(result["detail"])
        return 1
    fields = DRAFT_SECTIONS.intersection(result.get("cv", {}))
    if result.get("stage") != 4 or not result.get("cvReady") or not fields:
        print("La petición respondió, pero no produjo un CV estructurado listo para editar.")
        return 1
    if result.get("draftStatus") != "adapted" or not result.get("professionalProfile"):
        print("Se obtuvo un borrador básico. La respuesta no aportó coincidencias suficientes para adaptarlo.")
        return 1
    print("CV estructurado generado correctamente. Secciones devueltas: " + ", ".join(sorted(fields)))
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
