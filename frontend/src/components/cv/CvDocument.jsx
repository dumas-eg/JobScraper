import { useState, useEffect } from "react";

// Texto editable en línea con icono de lápiz
function EditableText({ prefix = "", value, onSave, className, rowClass = "jm-cv-edit-row", placeholder = "" }) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(value);

    // Sincroniza cambios externos (ej. Gemini) solo cuando no se está editando
    useEffect(() => {
        if (!editing) setDraft(value);
    }, [value, editing]);

    const save = () => {
        onSave(draft.trim() || value);
        setEditing(false);
    };

    if (editing) {
        return (
            <input
                className="jm-cv-edit-input"
                value={draft}
                autoFocus
                placeholder={placeholder}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={save}
                onKeyDown={(e) => {
                    if (e.key === "Enter") save();
                    if (e.key === "Escape") {
                        setDraft(value);
                        setEditing(false);
                    }
                }}
            />
        );
    }

    return (
        <div className={rowClass}>
            <p className={className}>
                {prefix && <strong className="jm-cv-label">{prefix}</strong>}
                {value || <span className="jm-cv-empty">{placeholder || "Por completar"}</span>}
            </p>
            <button
                type="button"
                className="jm-cv-edit-btn"
                onClick={() => {
                    setDraft(value);
                    setEditing(true);
                }}
                aria-label="Editar"
                title="Editar"
            >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                </svg>
            </button>
        </div>
    );
}

// Tarjeta de CV controlada: el estado vive en CvAssistant para reflejar cambios de Gemini
// Secciones: Contacto, Educación, Experiencia, Proyectos y Habilidades (todas editables).
export function CvDocument({ cv, onChange }) {
    const update = (key) => (val) => onChange({ ...cv, [key]: val });

    return (
        <article className="jm-cv-document" id="jm-cv-document">
            {/* Título del documento */}
            <EditableText
                prefix="CURRICULUM VITAE - "
                value={cv.fullName}
                onSave={update("fullName")}
                className="jm-cv-doc-title"
                rowClass="jm-cv-doc-title-row"
                placeholder="Tu nombre completo"
            />

            {/* Contacto: correo y LinkedIn */}
            <div className="jm-cv-section">
                <h3 className="jm-cv-section-title">Contacto</h3>
                <EditableText
                    prefix="CORREO: "
                    value={cv.email}
                    onSave={update("email")}
                    className="jm-cv-value"
                    placeholder="correo@ejemplo.com"
                />
                <EditableText
                    prefix="LINKEDIN: "
                    value={cv.linkedin}
                    onSave={update("linkedin")}
                    className="jm-cv-value"
                    placeholder="linkedin.com/in/tu-perfil"
                />
            </div>

            {/* Educación */}
            <div className="jm-cv-section">
                <h3 className="jm-cv-section-title">Educación</h3>
                <EditableText
                    prefix="EDUCACIÓN: "
                    value={cv.education}
                    onSave={update("education")}
                    className="jm-cv-value"
                    placeholder="Carrera - Universidad - Ciclo"
                />
            </div>

            {/* Experiencia */}
            <div className="jm-cv-section">
                <h3 className="jm-cv-section-title">Experiencia</h3>
                <EditableText
                    prefix="EXPERIENCIA: "
                    value={cv.experience}
                    onSave={update("experience")}
                    className="jm-cv-value"
                    placeholder="Prácticas, empleos o proyectos con responsabilidades"
                />
            </div>

            {/* Proyectos relevantes */}
            <div className="jm-cv-section">
                <h3 className="jm-cv-section-title">Proyectos relevantes</h3>
                <EditableText
                    prefix="PROYECTOS RELEVANTES: "
                    value={cv.projects}
                    onSave={update("projects")}
                    className="jm-cv-value"
                    placeholder="Tus proyectos universitarios"
                />
            </div>

            {/* Habilidades */}
            <div className="jm-cv-section">
                <h3 className="jm-cv-section-title">Habilidades</h3>
                <EditableText
                    prefix="HABILIDADES: "
                    value={cv.skills}
                    onSave={update("skills")}
                    className="jm-cv-value"
                    placeholder="Java, SQL, React, Git…"
                />
            </div>
        </article>
    );
}
