import { useEffect, useRef, useState } from "react";
import { searchSkills, SKILLS_CATALOG } from "../../data/skillsCatalog";

export function ProfileDetails({ projects = [], skills = [], onChange, allowUndo = false }) {
    const [project, setProject] = useState("");
    const [skillQuery, setSkillQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [removals, setRemovals] = useState([]);
    const timers = useRef(new Map());
    const nextId = useRef(0);

    useEffect(() => {
        const pending = timers.current;
        return () => pending.forEach(clearTimeout);
    }, []);

    const addProject = () => {
        const value = project.trim();
        if (!value) return;
        if (!projects.includes(value)) onChange({ projects: [...projects, value] });
        setProject("");
    };

    const addSkill = (value) => {
        if (!value) return;
        if (!skills.includes(value)) onChange({ skills: [...skills, value] });
        setSkillQuery("");
        setOpen(false);
    };

    const dismiss = (id) => {
        clearTimeout(timers.current.get(id));
        timers.current.delete(id);
        setRemovals((previous) => previous.filter((item) => item.id !== id));
    };

    const remove = (field, items, index) => {
        onChange({ [field]: items.filter((_, i) => i !== index) });
        if (!allowUndo) return;

        const removal = { id: nextId.current++, field, value: items[index], index };
        setRemovals((previous) => [...previous, removal]);
        timers.current.set(removal.id, setTimeout(() => dismiss(removal.id), 5000));
    };

    const undo = ({ id, field, value, index }) => {
        const items = field === "projects" ? projects : skills;
        if (!items.includes(value)) {
            const restored = [...items];
            restored.splice(index, 0, value);
            onChange({ [field]: restored });
        }
        dismiss(id);
    };

    // Estos controles viven dentro de otros formularios. Enter agrega el elemento.
    const handleEnter = (event, add) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        add();
    };

    const addMatchingSkill = () => addSkill(SKILLS_CATALOG.find(
        (skill) => skill.toLowerCase() === skillQuery.trim().toLowerCase()
    ));
    const suggestions = open ? searchSkills(skillQuery).slice(0, 8) : [];

    return (
        <>
            <section className="jm-profile-card jm-profile-wide">
                <h2 className="jm-filters-title">Proyectos universitarios</h2>
                <ul className="jm-project-list">
                    {projects.map((value, index) => (
                        <li key={`${value}-${index}`} className="jm-project-item">
                            <span>{value}</span>
                            <button type="button" className="jm-item-remove"
                                onClick={() => remove("projects", projects, index)}
                                aria-label={`Eliminar proyecto ${value}`}>✕</button>
                        </li>
                    ))}
                    {projects.length === 0 && <li className="jm-project-empty">Aún no has agregado proyectos.</li>}
                </ul>
                <div className="jm-profile-addform">
                    <input value={project} onChange={(event) => setProject(event.target.value)}
                        onKeyDown={(event) => handleEnter(event, addProject)}
                        placeholder="Ej. Sistema de gestión académica" aria-label="Nuevo proyecto universitario" />
                    <button type="button" className="jm-clear-btn" onClick={addProject}>Agregar proyecto</button>
                </div>
            </section>

            <section className="jm-profile-card jm-profile-wide">
                <h2 className="jm-filters-title">Habilidades</h2>
                <div className="jm-skill-tags">
                    {skills.map((value, index) => (
                        <span key={`${value}-${index}`} className="jm-tag jm-skill-tag">
                            {value}
                            <button type="button" className="jm-skill-remove"
                                onClick={() => remove("skills", skills, index)}
                                aria-label={`Eliminar habilidad ${value}`}>✕</button>
                        </span>
                    ))}
                    {skills.length === 0 && <span className="jm-project-empty">Aún no has agregado habilidades.</span>}
                </div>
                <div className="jm-profile-addform jm-autocomplete" onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
                }}>
                    <input value={skillQuery} onChange={(event) => {
                        setSkillQuery(event.target.value);
                        setOpen(true);
                    }} onFocus={() => setOpen(true)}
                        onKeyDown={(event) => {
                            if (event.key === "Escape") setOpen(false);
                            handleEnter(event, addMatchingSkill);
                        }}
                        placeholder="Ej. Java, SQL, Figma" aria-label="Buscar habilidad en el catálogo"
                        autoComplete="off" />
                    <button type="button" className="jm-clear-btn" onClick={addMatchingSkill}>Agregar habilidad</button>
                    {suggestions.length > 0 && (
                        <ul className="jm-autocomplete-list" aria-label="Habilidades sugeridas">
                            {suggestions.map((skill) => (
                                <li key={skill}>
                                    <button type="button" className="jm-autocomplete-item"
                                        onClick={() => addSkill(skill)}>{skill}</button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <p className="jm-skill-hint">Elige una habilidad del catálogo.</p>
            </section>

            {allowUndo && (
                <div className="jm-profile-notices" aria-live="polite">
                    {removals.map((item) => (
                        <div key={item.id} className="jm-profile-notice">
                            <span>Se eliminó «{item.value}».</span>
                            <button type="button" className="jm-clear-btn" onClick={() => undo(item)}>Deshacer</button>
                        </div>
                    ))}
                </div>
            )}
        </>
    );
}
