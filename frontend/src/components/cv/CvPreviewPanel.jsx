import { useState } from "react";
import { CvDocument, CV_SECTIONS } from "./CvDocument";

// Panel derecho (60%): borrador de CV controlado por CvAssistant (Gemini + edición manual)
// Mientras cvReady sea false se muestra un placeholder (el asistente aún recolecta datos).
export function CvPreviewPanel({
    cv, professionalProfile, onChangeCv, onChangeProfessionalProfile, onRegenerate, regenerating = false,
    cvReady = false, draftStatus,
}) {
    const [editing, setEditing] = useState(false);
    const fields = [["fullName", "Nombre completo"], ["email", "Correo"], ["linkedin", "LinkedIn"], ...CV_SECTIONS];
    const draft = { ...cv, professionalProfile };

    // Abre el diálogo de impresión del navegador (Guardar como PDF)
    const handleDownload = () => window.print();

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
                        <button
                            type="button"
                            className="jm-regen-btn"
                            onClick={onRegenerate}
                            disabled={regenerating}
                        >
                            Regenerar con IA
                        </button>
                        <button type="button" className="jm-details-btn jm-pdf-btn" onClick={handleDownload}>
                            Descargar PDF
                        </button>
                    </div>
                )}
            </header>

            {/* Vista previa del documento o placeholder de borrador pendiente */}
            <div className="jm-cv-scroll">
                {cvReady ? (
                    <>
                        {editing && (
                            <div className="jm-cv-editor">
                                {fields.map(([key, label]) => {
                                    const manualProfile = key === "professionalProfile";
                                    return (
                                        <label key={key}>
                                            <span>{label}</span>
                                            <textarea
                                                rows={manualProfile || key === "projects" || key === "experience" ? 4 : 1}
                                                value={draft[key] ?? ""}
                                                placeholder={manualProfile ? "Opcional. Resume tu formación, fortalezas y objetivo profesional." : undefined}
                                                onChange={(event) => {
                                                    const value = event.target.value;
                                                    if (manualProfile) onChangeProfessionalProfile(value);
                                                    else onChangeCv(key, value);
                                                }}
                                            />
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                        <CvDocument cv={draft} />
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
        </section>
    );
}
