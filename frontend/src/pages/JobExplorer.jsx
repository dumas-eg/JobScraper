import { useMemo, useState } from "react";
import { SearchBar } from "../components/explorer/SearchBar";
import { ExplorerFilters } from "../components/explorer/ExplorerFilters";
import { JobCardV2 } from "../components/explorer/JobCardV2";
import { useJobs } from "../hooks/useJobs";
import { useUser } from "../context/UserContext";
import { matchesCarreraText, matchesAreaText } from "../data/peruAcademicData";

const DEFAULT_SEARCH = { puesto: "", localidad: "", facultad: "", carrera: "" };

const DEFAULT_FILTERS = {
    salaryMin: 0,
    salaryMax: 10000,
    modality: "",
    contracts: [],
};

// Vista 1: Explorador de empleos con buscador, filtros laterales y grid de tarjetas.
// Carga ofertas REALES del backend scraper (sin datos falsos de respaldo).
export function JobExplorer() {
    const [search, setSearch] = useState(DEFAULT_SEARCH);
    const [submitted, setSubmitted] = useState(DEFAULT_SEARCH);
    const [filters, setFilters] = useState(DEFAULT_FILTERS);
    const { user } = useUser();
    const { jobs, loading, error, search: fetchJobs } = useJobs();

    // Envío del formulario: dispara la búsqueda real en el backend
    const handleSearch = (e) => {
        e.preventDefault();
        setSubmitted(search);
        fetchJobs(search, user);
    };

    // Botón "Actualizar ofertas reales": repite la última búsqueda
    const handleRefresh = () => {
        fetchJobs(submitted, user);
    };

    const handleClearFilters = () => setFilters(DEFAULT_FILTERS);

    // Filtrado local sobre las ofertas reales obtenidas del backend
    const filteredJobs = useMemo(() => {
        const q = submitted.puesto.trim().toLowerCase();
        const loc = submitted.localidad.trim().toLowerCase();
        const fac = submitted.facultad;
        const carrera = submitted.carrera;

        return jobs.filter((job) => {
            const text = `${job.title} ${job.company} ${(job.tags || []).join(" ")} ${job.description || ""}`;

            if (q && !text.toLowerCase().includes(q)) return false;
            if (loc && !job.location.toLowerCase().includes(loc)) return false;
            if (fac && !matchesAreaText(text, fac)) return false;
            if (carrera && !matchesCarreraText(text, carrera)) return false;
            // Salario "Por definir" (null) siempre pasa el filtro de rango
            if (job.salary && (job.salary.max < filters.salaryMin || job.salary.min > filters.salaryMax)) {
                return false;
            }
            if (filters.modality && (job.modality || "").toLowerCase() !== filters.modality.toLowerCase()) {
                return false;
            }
            if (filters.contracts.length > 0 && !filters.contracts.includes(job.contract)) return false;
            return true;
        });
    }, [jobs, submitted, filters]);

    const hasResults = !loading && !error && jobs.length > 0;

    return (
        <div className="jm-page">
            <h1 className="jm-page-title">Empleos que encajan contigo</h1>

            <SearchBar value={search} onChange={setSearch} onSubmit={handleSearch} />

            {/* Acceso directo a ofertas reales del scraper */}
            <div className="jm-refresh-row">
                <button
                    type="button"
                    className="jm-details-btn jm-refresh-btn"
                    onClick={handleRefresh}
                    disabled={loading}
                >
                    {loading ? "Buscando ofertas reales…" : "Actualizar ofertas reales"}
                </button>
                <span className="jm-refresh-hint">
                    Ofertas reales de LinkedIn y Computrabajo Perú a través de tu backend.
                </span>
            </div>

            <div className="jm-explorer">
                {/* Filtros laterales */}
                <aside className="jm-filters">
                    <ExplorerFilters
                        filters={filters}
                        onChange={setFilters}
                        onClear={handleClearFilters}
                    />
                </aside>

                {/* Resultados en grid de 2 columnas */}
                <main className="jm-results">
                    {loading && (
                        <div className="jm-empty-state" role="status">
                            <p>Buscando ofertas reales… esto puede tardar unos segundos.</p>
                        </div>
                    )}

                    {!loading && error && jobs.length === 0 && (
                        <div className="jm-empty-state jm-error-state" role="alert">
                            <p>{error}</p>
                            <button type="button" className="jm-details-btn" onClick={handleRefresh}>
                                Reintentar
                            </button>
                        </div>
                    )}

                    {!loading && error && jobs.length > 0 && (
                        <div className="jm-error-banner" role="alert">
                            <span>{error}</span>
                            <button type="button" className="jm-details-btn" onClick={handleRefresh}>
                                Reintentar
                            </button>
                        </div>
                    )}

                    {!loading && !error && jobs.length === 0 && (
                        <div className="jm-empty-state">
                            <p>No hay ofertas cargadas todavía.</p>
                            <p className="jm-empty-hint">
                                Presiona <strong>Actualizar ofertas reales</strong> para consultar el
                                scraper de tu backend y ver vacantes de LinkedIn y Computrabajo Perú.
                            </p>
                        </div>
                    )}

                    {hasResults && filteredJobs.length === 0 && (
                        <div className="jm-empty-state">
                            <p>No se encontraron ofertas reales con estos filtros.</p>
                            <p className="jm-empty-hint">Prueba a ampliar la búsqueda o limpiar los filtros.</p>
                        </div>
                    )}

                    {hasResults && filteredJobs.length > 0 && (
                        <>
                            <p className="jm-results-count">
                                <strong>{filteredJobs.length}</strong> oportunidades
                            </p>
                            <div className="jm-job-grid-v2">
                                {filteredJobs.map((job) => (
                                    <JobCardV2 key={job.id} job={job} />
                                ))}
                            </div>
                        </>
                    )}
                </main>
            </div>
        </div>
    );
}
