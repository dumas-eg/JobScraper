from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.api.cv import router as cv_router
from backend.api.cv_gemini import GeminiModels
from backend.api.cv_offers import OfferResolver
from backend.api.routes import router


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with (
        httpx.AsyncClient(timeout=httpx.Timeout(12, connect=5)) as gemini_http,
        httpx.AsyncClient(timeout=httpx.Timeout(10, connect=4)) as offer_http,
    ):
        app.state.gemini_http = gemini_http
        app.state.gemini_models = GeminiModels()
        app.state.cv_offer_http = offer_http
        app.state.cv_offers = OfferResolver()
        yield

# Inicialización de la aplicación FastAPI con metadatos del proyecto
app = FastAPI(
    lifespan=lifespan,
    title="JobScraper Perú API",
    description="Scraping de portales laborales peruanos",
    version="1.0.0",
)

# Configuración de CORS para permitir solicitudes desde el frontend local
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Inclusión de las rutas principales (endpoints) de la aplicación
app.include_router(router)
app.include_router(cv_router)


# Ruta básica de salud para verificar que la API está funcionando
@app.get("/health")
def health():
    return {"status": "ok"}
