export const CV_SECTIONS = [
    ["about", "Acerca de mí"],
    ["education", "Educación"],
    ["experience", "Experiencia laboral"],
    ["projects", "Proyectos académicos"],
    ["skills", "Habilidades técnicas"],
    ["certifications", "Certificaciones"],
    ["languages", "Idiomas"],
];

export const CV_CONTACT = [
    ["phone", "Teléfono"],
    ["email", "Correo electrónico"],
    ["linkedin", "LinkedIn"],
];

function ContactIcon({ field }) {
    const paths = {
        phone: "M5 3h4l2 5-3 2a14 14 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2Z",
        email: "M3 5h18v14H3zM3 6l9 7 9-7",
        linkedin: "M4 4h16v16H4zM8 10v6M8 8h.01M12 16v-6m0 3a2 2 0 0 1 4 0v3",
    };
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={paths[field]} />
        </svg>
    );
}

function Project({ line }) {
    const separator = line.indexOf(" — ");
    const title = separator === -1 ? line : line.slice(0, separator);
    const description = separator === -1 ? "" : line.slice(separator + 3);
    return (
        <div className="jm-cv-project">
            <h3>{title}</h3>
            {description && <p className="jm-cv-value">{description}</p>}
        </div>
    );
}

export function CvDocument({ cv }) {
    const contact = CV_CONTACT.filter(([field]) => cv[field]?.trim());
    return (
        <article className="jm-cv-document" id="jm-cv-document" aria-label="Vista previa del CV">
            {(cv.fullName.trim() || cv.academicTitle.trim()) && (
                <header className="jm-cv-document-header">
                    {cv.fullName.trim() && <h1 className="jm-cv-doc-title">{cv.fullName}</h1>}
                    {cv.academicTitle.trim() && <p className="jm-cv-academic-title">{cv.academicTitle}</p>}
                </header>
            )}
            <div className="jm-cv-columns">
                {contact.length > 0 && (
                    <aside className="jm-cv-sidebar" aria-label="Contacto">
                        <h2 className="jm-cv-section-title">Contacto</h2>
                        <ul className="jm-cv-contact">
                            {contact.map(([field, label]) => (
                                <li key={field}>
                                    <ContactIcon field={field} />
                                    <span className="jm-cv-visually-hidden">{label} </span>
                                    <span>{cv[field]}</span>
                                </li>
                            ))}
                        </ul>
                    </aside>
                )}
                <div className="jm-cv-main">
                    {CV_SECTIONS.map(([field, title]) => {
                        const lines = (cv[field] ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
                        if (!lines.length) return null;
                        return (
                            <section className="jm-cv-section" key={field}>
                                <h2 className="jm-cv-section-title">{title}</h2>
                                {lines.map((line, index) => field === "projects"
                                    ? <Project key={index} line={line} />
                                    : <p className="jm-cv-value" key={index}>{line}</p>)}
                            </section>
                        );
                    })}
                </div>
            </div>
        </article>
    );
}
