import { useEffect, useRef, useState } from "react";
import { CvDocument, CV_CONTACT, CV_SECTIONS } from "./CvDocument";

// Panel derecho (60%): borrador de CV controlado por CvAssistant (Gemini + edición manual)
// Mientras cvReady sea false se muestra un placeholder (el asistente aún recolecta datos).
export function CvPreviewPanel({
    cv, onChangeCv, onRegenerate, regenerating = false, cvReady = false, draftStatus, offerUrl,
}) {
    const [editing, setEditing] = useState(false);
    const options = useRef(null);
    const fields = [["fullName", "Nombre completo"], ["academicTitle", "Carrera o condición académica"],
        ...CV_CONTACT, ...CV_SECTIONS];

    // Abre el diálogo de impresión del navegador (Guardar como PDF)
    const handleDownload = () => window.print();

    useEffect(() => {
        const menu = options.current;
        if (!menu) return;
        const closeOutside = (event) => {
            if (!menu.contains(event.target)) menu.open = false;
        };
        document.addEventListener("pointerdown", closeOutside);
        document.addEventListener("focusin", closeOutside);
        return () => {
            document.removeEventListener("pointerdown", closeOutside);
            document.removeEventListener("focusin", closeOutside);
        };
    }, [cvReady]);

    const closeOptions = () => {
        options.current.open = false;
        options.current.querySelector("summary").focus();
    };

    return (
        <section className="jm-cv-panel" aria-label="Borrador de CV">
            {/* Barra de herramientas superior */}
            <header className="jm-cv-toolbar">
                <div>
                    <h2 className="jm-chat-title">
                        {draftStatus === "adapted" ? "CV adaptado a la vacante"
                            : draftStatus === "basic" ? "Borrador básico de CV" : "Borrador de CV"}
                    </h2>
                </div>
                {cvReady && (
                    <div className="jm-cv-actions">
                        <button type="button" className="jm-regen-btn" aria-expanded={editing}
                            onClick={() => setEditing(!editing)}>
                            {editing ? "Cerrar editor" : "Editar borrador"}
                        </button>
                        <details className="jm-cv-more" ref={options} onKeyDown={(event) => {
                            if (event.key === "Escape" && event.currentTarget.open) closeOptions();
                        }}>
                            <summary className="jm-regen-btn jm-cv-more-toggle" aria-label="Más opciones del CV">
                                <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                    <circle cx="4" cy="10" r="1.5" />
                                    <circle cx="10" cy="10" r="1.5" />
                                    <circle cx="16" cy="10" r="1.5" />
                                </svg>
                            </summary>
                            <div className="jm-cv-more-actions">
                                <button type="button" className="jm-regen-btn" disabled={regenerating}
                                    onClick={() => { closeOptions(); onRegenerate(); }}>
                                    Regenerar con IA
                                </button>
                            </div>
                        </details>
                    </div>
                )}
            </header>

            {/* Vista previa del documento o placeholder de borrador pendiente */}
            <div className="jm-cv-scroll">
                {cvReady ? (
                    <>
                        {editing && (
                            <div className="jm-cv-editor">
                                {fields.map(([key, label]) => (
                                    <div key={key}>
                                        <label>
                                            <span>{label}</span>
                                            <textarea
                                                rows={["about", "projects", "experience", "skills"].includes(key) ? 4 : 1}
                                                value={cv[key] ?? ""}
                                                aria-describedby={key === "projects" ? "jm-cv-project-format" : undefined}
                                                onChange={(event) => onChangeCv(key, event.target.value)}
                                            />
                                        </label>
                                        {key === "projects" && (
                                            <small id="jm-cv-project-format">Una línea por proyecto con el formato «Título — descripción».</small>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                        <CvDocument cv={cv} />
                    </>
                ) : (
                    <div className="jm-cv-placeholder" role="status">
                        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                            <line x1="8" y1="13" x2="16" y2="13" />
                            <line x1="8" y1="17" x2="13" y2="17" />
                        </svg>
                        <h3>Tu borrador de CV aparecerá aquí</h3>
                        <p>
                            Confirma tus datos y pega el enlace de la oferta que copiaste del Explorador.
                            Podrás editar el CV antes de guardarlo como PDF.
                        </p>
                    </div>
                )}
            </div>
            {cvReady && (
                <footer className="jm-cv-footer">
                    <p>¿Listo para postular?</p>
                    <div className="jm-cv-actions">
                        <button type="button" className="jm-regen-btn" onClick={handleDownload}>Descargar PDF</button>
                        {offerUrl ? (
                            <a className="jm-details-btn" href={offerUrl} target="_blank" rel="noopener noreferrer">
                                Ir a postular
                            </a>
                        ) : (
                            <button type="button" className="jm-details-btn" disabled>Ir a postular</button>
                        )}
                    </div>
                </footer>
            )}
        </section>
    );
}
