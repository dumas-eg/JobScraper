export const CV_SECTIONS = [
    ["professionalProfile", "Perfil profesional"],
    ["education", "Educación"],
    ["experience", "Experiencia laboral"],
    ["projects", "Proyectos académicos"],
    ["skills", "Habilidades técnicas"],
    ["certifications", "Certificaciones"],
    ["languages", "Idiomas"],
];

export function CvDocument({ cv }) {
    const contact = [cv.email.trim(), cv.linkedin.trim()].filter(Boolean);
    return (
        <article className="jm-cv-document" id="jm-cv-document" aria-label="Vista previa del CV">
            <header className="jm-cv-document-header">
                <h1 className="jm-cv-doc-title">{cv.fullName}</h1>
                {contact.length > 0 && <p className="jm-cv-contact">{contact.join(" · ")}</p>}
            </header>
            {CV_SECTIONS.map(([field, title]) => {
                const lines = (cv[field] ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
                if (!lines.length) return null;
                return (
                    <section className="jm-cv-section" key={field}>
                        <h2 className="jm-cv-section-title">{title}</h2>
                        {lines.map((line, index) => <p className="jm-cv-value" key={index}>{line}</p>)}
                    </section>
                );
            })}
        </article>
    );
}
