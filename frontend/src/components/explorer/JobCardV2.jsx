import { useState, useRef, useEffect } from "react";
import { useCompare } from "../../context/CompareContext";

// Tarjeta de empleo v2: badge de iniciales, badges, salario, tags, score,
// botón "Copiar enlace" y acciones (comparar / ver detalles)
export function JobCardV2({ job }) {
    const { selectedIds, toggle } = useCompare();
    const isSelected = selectedIds.includes(job.id);

    // Estado del botón "Copiar enlace": "" | "copied" | "failed" (vuelve a "" a los 2 s)
    const [copyState, setCopyState] = useState("");
    const copyTimerRef = useRef(null);

    useEffect(() => () => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    }, []);

    const handleCopy = async () => {
        if (!job.externalUrl) {
            setCopyState("failed");
        } else {
            try {
                await navigator.clipboard.writeText(job.externalUrl);
                setCopyState("copied");
            } catch {
                setCopyState("failed");
            }
        }
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopyState(""), 2000);
    };

    // Salario: "Por definir" si no hay datos; "Sin remuneración" si es 0-0 (ad honorem)
    const salary = job.salary;
    const salaryText = !salary
        ? "Por definir"
        : salary.min === 0 && salary.max === 0
            ? "Sin remuneración (Ad honorem) / S/ 0"
            : `S/ ${salary.min.toLocaleString("es-PE")} - S/ ${salary.max.toLocaleString("es-PE")} / mes`;

    const copyLabel =
        copyState === "copied"
            ? "✓ Enlace copiado"
            : copyState === "failed"
                ? "No se pudo copiar"
                : "Copiar enlace";

    return (
        <article className={`jm-job-card ${isSelected ? "selected" : ""}`}>
            {/* Iniciales de la empresa + títulos */}
            <div className="jm-job-card-top">
                <span className="jm-company-badge" aria-hidden="true">{job.initials}</span>
                <div className="jm-job-headings">
                    <h3 className="jm-job-title">{job.title}</h3>
                    <p className="jm-job-company">{job.company}</p>
                    <p className="jm-job-meta">{job.location} · {job.timePosted}</p>
                </div>
            </div>

            {/* Badges de modalidad y contrato */}
            <div className="jm-badges">
                <span className="jm-badge">{job.modality}</span>
                <span className="jm-badge">{job.contract}</span>
            </div>

            {/* Descripción corta */}
            {job.description && <p className="jm-job-desc">{job.description}</p>}

            {/* Rango salarial */}
            <p className="jm-salary">{salaryText}</p>

            {/* Stack tecnológico */}
            {(job.tags || []).length > 0 && (
                <div className="jm-tags">
                    {job.tags.map((tag) => (
                        <span key={tag} className="jm-tag">{tag}</span>
                    ))}
                </div>
            )}

            {/* Score de compatibilidad con punto verde */}
            <div className="jm-score">
                <span className="jm-score-dot" aria-hidden="true" />
                Score de Compatibilidad: <span className="jm-score-value">{job.score}/100</span>
            </div>

            {/* Copiar enlace (para pegarlo en el Asistente de CV) */}
            <div className="jm-copy-link-row">
                <button
                    type="button"
                    className={`jm-copy-link-btn ${copyState}`}
                    onClick={handleCopy}
                    disabled={!job.externalUrl}
                    aria-label={`Copiar enlace de ${job.title}`}
                >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                    </svg>
                    {copyLabel}
                </button>
            </div>

            {/* Acciones: comparar + enlace externo a la oferta */}
            <div className="jm-card-actions">
                <button
                    type="button"
                    className={`jm-compare-btn ${isSelected ? "active" : ""}`}
                    onClick={() => toggle(job.id)}
                    aria-pressed={isSelected}
                >
                    <span className="jm-check-box" aria-hidden="true">{isSelected ? "✓" : ""}</span>
                    Comparar
                </button>
                <a
                    href={job.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="jm-details-btn jm-details-link"
                    aria-label={`Ver detalles de ${job.title} en ${job.source}`}
                >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                        <polyline points="15 3 21 3 21 9" />
                        <line x1="10" y1="14" x2="21" y2="3" />
                    </svg>
                    Ver detalles
                </a>
            </div>
        </article>
    );
}
