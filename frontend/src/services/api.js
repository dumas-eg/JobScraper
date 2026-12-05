import axios from "axios";

const BASE_URL = "http://localhost:8000/api";

// Cliente Axios con URL base del backend
export const api = axios.create({
    baseURL: BASE_URL,
    timeout: 60000,
});

// Convierte los parámetros de búsqueda del frontend al esquema EXACTO del backend:
// SearchRequest => { query: str, location: str = "Lima", max_pages: int = 2 }
// Acepta tanto el formato del Explorador ({ puesto, localidad }) como el de
// Dashboard ({ query, location, max_pages }) para no romper ninguna vista.
function buildSearchPayload(searchParams = {}) {
    const query = String(searchParams.query ?? searchParams.puesto ?? "").trim();

    const location =
        [searchParams.location, searchParams.localidad]
            .map((v) => String(v ?? "").trim())
            .find(Boolean) || "Lima";

    const maxPages = Number.isInteger(searchParams.max_pages) ? searchParams.max_pages : 2;

    return { query, location, max_pages: maxPages };
}

// Convierte el perfil del usuario al esquema EXACTO del backend:
// UserProfile => { title: str (requerido), salary_min?, salary_max?, modality?,
//                  location?, experience?, keywords: list[str] }
// "title" es obligatorio en el backend: se toma del perfil, de la búsqueda o de la carrera.
function buildProfilePayload(profile = {}, search = {}) {
    const title = String(
        profile.title ?? search.query ?? profile.career ?? ""
    ).trim();

    const keywordsSource = Array.isArray(profile.keywords) && profile.keywords.length
        ? profile.keywords
        : Array.isArray(profile.skills)
            ? profile.skills
            : [];
    const keywords = keywordsSource.map((k) => String(k).trim()).filter(Boolean);

    const modality =
        typeof profile.modality === "string" && profile.modality.trim()
            ? profile.modality.trim()
            : null;

    const location =
        String(profile.location ?? "").trim() || search.location || "Lima";

    const experience = Number.isInteger(profile.experience) ? profile.experience : 0;
    const salaryMin = Number.isInteger(profile.salary_min) ? profile.salary_min : null;
    const salaryMax = Number.isInteger(profile.salary_max) ? profile.salary_max : null;

    return {
        title,
        salary_min: salaryMin,
        salary_max: salaryMax,
        modality,
        location,
        experience,
        keywords,
    };
}

// Petición POST al endpoint de scraping enviando criterios y perfil
// con el JSON exacto esperado por FastAPI (sin errores 422 de validación)
export async function scrapeJobs(searchParams, profile) {
    const search = buildSearchPayload(searchParams);
    const userProfile = buildProfilePayload(profile, search);
    const { data } = await api.post("/scrape", {
        search,
        profile: userProfile,
    });
    return data;
}

// Lista de IDs al endpoint de comparación para obtener sus detalles resumidos
export async function compareJobs(jobIds) {
    const { data } = await api.post("/compare", jobIds);
    return data;
}

// Limpiar resultados almacenados temporalmente
export async function clearCache() {
    const { data } = await api.delete("/cache");
    return data;
}
