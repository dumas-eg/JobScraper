import { useMemo, useState } from "react";
import { SearchBar } from "../components/explorer/SearchBar";
import { ExplorerFilters } from "../components/explorer/ExplorerFilters";
import { JobCardV2 } from "../components/explorer/JobCardV2";
import { useJobs } from "../hooks/useJobs";
import { useUser } from "../context/UserContext";
import { matchesExplorerSearch, portalSearch } from "../utils/explorerSearch";

const DEFAULT_SEARCH = { puesto: "", localidad: "", facultad: "", carrera: "" };

const DEFAULT_FILTERS = {
    salaryMin: 0,
    salaryMax: 10000,
    modality: "",
    contracts: [],
};

function searchNotice({ source, reason, http_status, count }) {
    if (reason === "contracts") {
        const offers = count === 1 ? "1 oferta" : `${count} ofertas`;
        const detail = http_status === 429 ? " La consulta a las fichas alcanzó un límite de solicitudes."
            : http_status === 403 ? " Se rechazó el acceso a algunas fichas." : "";
        return `No se pudo confirmar el tipo de contrato de ${offers} en ${source}.${detail} El filtro de contrato solo incluye ofertas confirmadas.`;
    }
    if (http_status === 429) {
        return `La consulta a ${source} alcanzó un límite de solicitudes. Mostramos las ofertas que sí se pudieron recuperar.`;
    }
    if (http_status === 403) {
        return `El acceso a ${source} fue rechazado. Mostramos las ofertas que sí se pudieron recuperar.`;
    }
    if (reason === "timeout") {
        return `${source} tardó demasiado en responder. Mostramos las ofertas que sí se pudieron recuperar.`;
    }
    return `${source} no pudo completar la búsqueda. Puedes consultar los resultados disponibles.`;
}

// Vista 1: Explorador de empleos con buscador, filtros laterales y grid de tarjetas.
// Carga ofertas REALES del backend scraper (sin datos falsos de respaldo).
export function JobExplorer() {
    const [search, setSearch] = useState(DEFAULT_SEARCH);
    const [submitted, setSubmitted] = useState(DEFAULT_SEARCH);
    const [filters, setFilters] = useState(DEFAULT_FILTERS);
    const { user } = useUser();
    const { jobs, loading, error, meta, search: fetchJobs } = useJobs();

    const runSearch = (criteria) => {
        if (loading) return;
        setSubmitted(criteria);
        fetchJobs(portalSearch(criteria, filters.contracts), user);
    };

    const handleSearch = (event) => {
        event.preventDefault();
        runSearch(search);
    };

    const handleRefresh = () => runSearch(submitted);
    const handleClearFilters = () => setFilters(DEFAULT_FILTERS);

    // El texto enviado a los portales amplía la recuperación. El resultado se
    // verifica con los criterios originales y los filtros elegidos.
    const filteredJobs = useMemo(() => {
        return jobs.filter((job) => {
            if (!matchesExplorerSearch(job, submitted)) return false;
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

            <SearchBar value={search} onChange={setSearch} onSubmit={handleSearch} loading={loading} />

            {/* Acceso directo a ofertas reales del scraper */}
            <div className="jm-refresh-row">
                <button
                    type="button"
                    className="jm-details-btn jm-refresh-btn"
                    onClick={handleRefresh}
                    disabled={loading}
                >
                    {loading ? "Buscando…" : "Actualizar ofertas"}
                </button>
                <span className="jm-refresh-hint">
                    Encuentra prácticas y empleos y compara las vacantes que te interesen.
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
                <main className="jm-results" aria-busy={loading}>
                    {loading && (
                        <div className="jm-empty-state" role="status">
                            <p>Consultando los portales de empleo y preparando tus resultados…</p>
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

                    {!loading && !error && meta.issues.length > 0 && (
                        <div className="jm-warning-banner" role="status">
                            <ul className="jm-search-issues">
                                {meta.issues.map((issue) => (
                                    <li key={`${issue.source}-${issue.reason}`}>{searchNotice(issue)}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {!loading && !error && jobs.length === 0 && (
                        <div className="jm-empty-state">
                            <p>{meta.searched ? "No hay ofertas disponibles para esta búsqueda." : "Busca un puesto o consulta las últimas vacantes."}</p>
                            <p className="jm-empty-hint">
                                {meta.searched
                                    ? "Prueba otros términos o vuelve a consultar en unos minutos."
                                    : "Selecciona «Actualizar ofertas» para consultar vacantes."}
                            </p>
                        </div>
                    )}

                    {hasResults && filteredJobs.length === 0 && (
                        <div className="jm-empty-state">
                            <p>No se encontraron ofertas con estos filtros.</p>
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
