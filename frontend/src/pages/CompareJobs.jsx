import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useCompare } from "../context/CompareContext";
import { MOCK_JOBS } from "../data/mockJobs";
import { findCachedJob } from "../services/jobsStore";
import { CompareTableV2 } from "../components/compare/CompareTableV2";

// Vista 3: Comparativa de vacantes seleccionadas (hasta 4) lado a lado
export function CompareJobs() {
    const { selectedIds, clear } = useCompare();

    // Primero se busca en las ofertas reales cargadas en el Explorador (jobsStore)
    // y luego en los datos de ejemplo, para no romper el flujo histórico.
    const jobs = useMemo(
        () =>
            selectedIds
                .map((id) => findCachedJob(id) || MOCK_JOBS.find((job) => job.id === id))
                .filter(Boolean),
        [selectedIds]
    );

    // Estado sin selección suficiente
    if (jobs.length < 2) {
        return (
            <div className="jm-placeholder">
                <span className="jm-placeholder-badge">Comparativa</span>
                <h1>Compara hasta 4 vacantes</h1>
                <p>
                    Selecciona al menos 2 vacantes desde la vista de Empleos usando la
                    casilla "Comparar" para ver la comparativa lado a lado.
                </p>
                <Link to="/empleos" className="jm-details-btn">Ir a Empleos</Link>
            </div>
        );
    }

    // Descarga: abre el diálogo de impresión del navegador (Guardar como PDF)
    const handleDownload = () => window.print();

    return (
        <div className="jm-page">
            <div className="jm-compare-head">
                <h1 className="jm-page-title">Comparativa de vacantes</h1>
                <div className="jm-compare-actions">
                    <button type="button" className="jm-clear-btn" onClick={clear}>
                        Limpiar selección
                    </button>
                    <button type="button" className="jm-details-btn jm-compare-pdf" onClick={handleDownload}>
                        Descargar Comparativa en PDF
                    </button>
                </div>
            </div>

            <p className="jm-results-count">
                Comparando <strong>{jobs.length}</strong> vacantes (máximo 4)
            </p>

            <CompareTableV2 jobs={jobs} />

            {jobs.length < 4 && (
                <p className="jm-compare-hint">
                    Puedes agregar hasta {4 - jobs.length} vacante{jobs.length === 3 ? "" : "s"} más
                    desde la vista de Empleos.
                </p>
            )}
        </div>
    );
}
