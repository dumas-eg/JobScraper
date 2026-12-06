import { useState, useCallback, useRef } from "react";
import { scrapeJobs, compareJobs } from "../services/api";
import { normalizeJobs } from "../utils/jobMapper";
import { setCachedJobs } from "../services/jobsStore";

// Custom hook para gestionar el estado y la lógica de las ofertas de empleo.
// Las ofertas provienen SOLO del backend scraper real (sin datos falsos de respaldo).
export function useJobs() {
    // Estados locales
    const [jobs, setJobs] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [selected, setSelected] = useState([]); // IDs de ofertas seleccionadas para comparar
    const [meta, setMeta] = useState({ total: 0, sources: [], issues: [], searched: false });
    const pending = useRef(false);

    // Llama al backend para el scraping y normaliza las ofertas al esquema de las tarjetas
    const search = useCallback(async (searchParams, profile) => {
        if (pending.current) return;
        pending.current = true;
        setLoading(true);
        setError(null);
        try {
            const result = await scrapeJobs(searchParams, profile);
            const normalized = normalizeJobs(result?.jobs || [], profile);
            setJobs(normalized);
            setCachedJobs(normalized);
            setMeta({
                total: typeof result?.total === "number" ? result.total : normalized.length,
                sources: Array.isArray(result?.sources) ? result.sources : [],
                issues: Array.isArray(result?.issues) ? result.issues : [],
                searched: true,
            });
            return true;
        } catch (err) {
            // Sin respuesta del servidor: backend apagado o fuera de línea
            if (err?.code === "ECONNABORTED" || err?.name === "CanceledError") {
                setError("El servidor tardó demasiado en responder. Intenta de nuevo en unos segundos.");
            } else if (!err?.response) {
                setError("No se pudo conectar con el servidor. Asegúrate de iniciar el backend e intenta de nuevo.");
            } else {
                setError(
                    (typeof err.response?.data?.detail === "string" && err.response.data.detail) ||
                    "El servidor devolvió un error al buscar ofertas. Intenta de nuevo."
                );
            }
            return false;
        } finally {
            pending.current = false;
            setLoading(false);
        }
    }, []);

    // Selecciona/Deselecciona una oferta de trabajo para comparación (límite de 4 ofertas)
    const toggleSelect = useCallback((jobId) => {
        setSelected((prev) =>
            prev.includes(jobId)
                ? prev.filter((id) => id !== jobId)
                : prev.length < 4
                    ? [...prev, jobId]
                    : prev
        );
    }, []);

    // Información detallada de comparación para las ofertas seleccionadas
    const getComparison = useCallback(async () => {
        if (selected.length < 2) return null;
        const result = await compareJobs(selected);
        const scores = new Map(jobs.map((job) => [job.id, job.score]));
        return result.jobs.map((job) => ({ ...job, score: scores.get(job.id) ?? job.score }));
    }, [jobs, selected]);

    // Aplica filtros locales sobre la lista de ofertas obtenidas
    const filterJobs = useCallback(
        (filterParams) => {
            const { minScore, modality, source, minSalary } = filterParams || {};
            return jobs.filter((j) => {
                // Filtro por puntaje mínimo
                if (minScore !== undefined && minScore !== null && minScore > 0 && j.score < minScore) return false;
                // Filtro por modalidad de trabajo (tolerante a mayúsculas)
                if (modality && (j.modality || "").toLowerCase() !== String(modality).toLowerCase()) return false;
                // Filtro por portal de origen
                if (source && j.source !== source) return false;
                // Filtro por salario mínimo (las ofertas "Por definir" pasan siempre)
                if (minSalary && j.salary?.min && j.salary.min < minSalary) return false;
                return true;
            });
        },
        [jobs]
    );

    return {
        jobs,
        loading,
        error,
        meta,
        selected,
        search,
        toggleSelect,
        getComparison,
        filterJobs,
    };
}
