import { useState, useMemo, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../context/UserContext";
import { findUniversidad, searchUniversidades, CICLOS } from "../data/peruAcademicData";
import { searchSkills, SKILLS_CATALOG } from "../data/skillsCatalog";

// Mi perfil: edición de datos personales/académicos, proyectos y habilidades.
// Los cambios se guardan en UserContext (localStorage jm_user_profile).
export function StudentProfile() {
    const navigate = useNavigate();
    const { user, saveProfile, logout, initials } = useUser();

    // Formulario editable inicializado con el perfil real
    const [form, setForm] = useState(() => ({
        firstName: user?.firstName || "",
        lastName: user?.lastName || "",
        location: user?.location || "",
        university: user?.university || "",
        faculty: user?.faculty || "",
        career: user?.career || "",
        cycle: user?.cycle || "",
    }));
    const [projects, setProjects] = useState(user?.projects || []);
    const [skills, setSkills] = useState(user?.skills || []);
    const [newProject, setNewProject] = useState("");
    const [saved, setSaved] = useState(false);

    // Autocompletado de habilidades (solo del catálogo)
    const [skillQuery, setSkillQuery] = useState("");
    const [skillOpen, setSkillOpen] = useState(false);
    const skillRef = useRef(null);

    // Búsqueda de universidad en el formulario de edición
    const [uniQuery, setUniQuery] = useState(user?.university || "");
    const [uniOpen, setUniOpen] = useState(false);
    const uniRef = useRef(null);

    const selectedUni = useMemo(() => findUniversidad(form.university), [form.university]);
    const faculties = useMemo(() => (selectedUni ? selectedUni.faculties : []), [selectedUni]);
    const careers = useMemo(() => {
        const fac = faculties.find((f) => f.name === form.faculty);
        return fac ? fac.carreras : [];
    }, [faculties, form.faculty]);

    const uniResults = useMemo(() => searchUniversidades(uniQuery), [uniQuery]);

    const skillResults = useMemo(() => searchSkills(skillQuery), [skillQuery]);

    // Cierra los desplegables al hacer clic fuera
    useEffect(() => {
        const onClick = (e) => {
            if (uniRef.current && !uniRef.current.contains(e.target)) setUniOpen(false);
            if (skillRef.current && !skillRef.current.contains(e.target)) setSkillOpen(false);
        };
        document.addEventListener("mousedown", onClick);
        return () => document.removeEventListener("mousedown", onClick);
    }, []);

    const update = (key, value) => {
        setSaved(false);
        setForm((prev) => {
            const next = { ...prev, [key]: value };
            // Al cambiar de universidad se reinician facultad y carrera
            if (key === "university") {
                next.faculty = "";
                next.career = "";
            }
            // Al cambiar de facultad se reinicia la carrera
            if (key === "faculty") {
                next.career = "";
            }
            return next;
        });
        if (key === "university") {
            setUniQuery(value);
            setUniOpen(false);
        }
    };

    // Guarda cambios del perfil con confirmación visible
    const handleSave = (e) => {
        e.preventDefault();
        saveProfile({
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            location: form.location.trim(),
            university: form.university,
            faculty: form.faculty,
            career: form.career,
            cycle: form.cycle,
        });
        setSaved(true);
        window.setTimeout(() => setSaved(false), 3000);
    };

    const addProject = (e) => {
        e.preventDefault();
        const value = newProject.trim();
        if (!value) return;
        const next = [...projects, value];
        setProjects(next);
        setSaved(false);
        saveProfile({ projects: next });
        setNewProject("");
    };

    const removeProject = (index) => {
        const next = projects.filter((_, i) => i !== index);
        setProjects(next);
        saveProfile({ projects: next });
    };

    // Agrega una habilidad SOLO si existe en el catálogo
    const addSkill = (skill) => {
        const value = String(skill || "").trim();
        if (!value || skills.includes(value)) {
            setSkillQuery("");
            return;
        }
        const valid = SKILLS_CATALOG.includes(value);
        if (!valid) {
            setSkillQuery("");
            setSkillOpen(false);
            return;
        }
        const next = [...skills, value];
        setSkills(next);
        saveProfile({ skills: next });
        setSkillQuery("");
        setSkillOpen(false);
    };

    const handleSkillSubmit = (e) => {
        e.preventDefault();
        // Solo agrega si hay coincidencia exacta en el catálogo
        const match = SKILLS_CATALOG.find(
            (s) => s.toLowerCase() === skillQuery.trim().toLowerCase()
        );
        if (match) addSkill(match);
        else {
            setSkillQuery("");
            setSkillOpen(false);
        }
    };

    const removeSkill = (skill) => {
        const next = skills.filter((s) => s !== skill);
        setSkills(next);
        saveProfile({ skills: next });
    };

    const handleLogout = () => {
        logout();
        navigate("/login");
    };

    const fullName = `${form.firstName} ${form.lastName}`.trim() || "Mi cuenta";

    return (
        <div className="jm-page jm-profile-page">
            <div className="jm-profile-head">
                <h1 className="jm-page-title">Mi perfil</h1>
                <button type="button" className="jm-logout-btn" onClick={handleLogout}>
                    Cerrar sesión
                </button>
            </div>

            <form onSubmit={handleSave}>
                <div className="jm-profile-grid">
                    {/* Información personal editable */}
                    <section className="jm-profile-card">
                        <h2 className="jm-filters-title">Información personal</h2>
                        <div className="jm-profile-identity">
                            <span className="jm-avatar-circle jm-profile-avatar" aria-hidden="true">
                                {initials}
                            </span>
                            <div>
                                <p className="jm-profile-name">{fullName}</p>
                                <p className="jm-profile-career">{user?.email || ""}</p>
                            </div>
                        </div>
                        <div className="jm-profile-editgrid">
                            <label className="jm-profile-editfield">
                                <span>Nombres</span>
                                <input
                                    type="text"
                                    value={form.firstName}
                                    onChange={(e) => update("firstName", e.target.value)}
                                    required
                                />
                            </label>
                            <label className="jm-profile-editfield">
                                <span>Apellidos</span>
                                <input
                                    type="text"
                                    value={form.lastName}
                                    onChange={(e) => update("lastName", e.target.value)}
                                    required
                                />
                            </label>
                            <label className="jm-profile-editfield jm-profile-editfield-full">
                                <span>Ubicación</span>
                                <input
                                    type="text"
                                    value={form.location}
                                    onChange={(e) => update("location", e.target.value)}
                                    placeholder="Ej: Lima, San Isidro"
                                    required
                                />
                            </label>
                        </div>
                    </section>

                    {/* Formación editable */}
                    <section className="jm-profile-card">
                        <h2 className="jm-filters-title">Formación</h2>
                        <div className="jm-profile-editgrid">
                            {/* Universidad buscable */}
                            <label className="jm-profile-editfield jm-profile-editfield-full jm-autocomplete" ref={uniRef}>
                                <span>Universidad</span>
                                <input
                                    type="text"
                                    role="combobox"
                                    aria-expanded={uniOpen}
                                    aria-autocomplete="list"
                                    value={uniQuery}
                                    onChange={(e) => {
                                        setSaved(false);
                                        setUniQuery(e.target.value);
                                        setUniOpen(true);
                                        setForm((prev) => ({ ...prev, university: "", faculty: "", career: "" }));
                                    }}
                                    onFocus={() => setUniOpen(true)}
                                    placeholder="Busca tu universidad"
                                    autoComplete="off"
                                />
                                {uniOpen && uniResults.length > 0 && (
                                    <ul className="jm-autocomplete-list" role="listbox">
                                        {uniResults.slice(0, 8).map((u) => (
                                            <li key={u.name} role="option" aria-selected={form.university === u.name}>
                                                <button
                                                    type="button"
                                                    className="jm-autocomplete-item"
                                                    onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        update("university", u.name);
                                                    }}
                                                >
                                                    {u.name}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </label>

                            <label className="jm-profile-editfield">
                                <span>Facultad</span>
                                <select
                                    value={form.faculty}
                                    onChange={(e) => update("faculty", e.target.value)}
                                    disabled={!selectedUni}
                                >
                                    <option value="">
                                        {selectedUni ? "Selecciona" : "Elige universidad"}
                                    </option>
                                    {faculties.map((f) => (
                                        <option key={f.name} value={f.name}>{f.name}</option>
                                    ))}
                                </select>
                            </label>

                            <label className="jm-profile-editfield">
                                <span>Carrera</span>
                                <select
                                    value={form.career}
                                    onChange={(e) => update("career", e.target.value)}
                                    disabled={!form.faculty}
                                >
                                    <option value="">
                                        {form.faculty ? "Selecciona" : "Elige facultad"}
                                    </option>
                                    {careers.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                            </label>

                            <label className="jm-profile-editfield jm-profile-editfield-full">
                                <span>Ciclo</span>
                                <select
                                    value={form.cycle}
                                    onChange={(e) => update("cycle", e.target.value)}
                                >
                                    <option value="">Selecciona tu ciclo</option>
                                    {CICLOS.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                            </label>
                        </div>
                    </section>

                    {/* Proyectos universitarios editables */}
                    <section className="jm-profile-card jm-profile-wide">
                        <h2 className="jm-filters-title">Proyectos universitarios</h2>
                        <ul className="jm-project-list">
                            {projects.map((project, index) => (
                                <li key={`${project}-${index}`} className="jm-project-item">
                                    <span>{project}</span>
                                    <button
                                        type="button"
                                        className="jm-item-remove"
                                        onClick={() => removeProject(index)}
                                        aria-label={`Eliminar proyecto ${project}`}
                                        title="Eliminar"
                                    >
                                        ✕
                                    </button>
                                </li>
                            ))}
                            {projects.length === 0 && (
                                <li className="jm-project-empty">Aún no has agregado proyectos.</li>
                            )}
                        </ul>
                        <div className="jm-profile-addform">
                            <input
                                type="text"
                                value={newProject}
                                onChange={(e) => setNewProject(e.target.value)}
                                placeholder="Ej: Sistema de Gestión Académica (Java, Spring Boot)"
                                aria-label="Nuevo proyecto universitario"
                            />
                            <button type="button" className="jm-clear-btn" onClick={addProject}>
                                Agregar proyecto
                            </button>
                        </div>
                    </section>

                    {/* Habilidades con autocompletado del catálogo */}
                    <section className="jm-profile-card jm-profile-wide">
                        <h2 className="jm-filters-title">Habilidades</h2>
                        <div className="jm-skill-tags">
                            {skills.map((skill) => (
                                <span key={skill} className="jm-tag jm-skill-tag">
                                    {skill}
                                    <button
                                        type="button"
                                        className="jm-skill-remove"
                                        onClick={() => removeSkill(skill)}
                                        aria-label={`Eliminar habilidad ${skill}`}
                                        title="Eliminar"
                                    >
                                        ✕
                                    </button>
                                </span>
                            ))}
                            {skills.length === 0 && (
                                <span className="jm-project-empty">Aún no has agregado habilidades.</span>
                            )}
                        </div>
                        <div className="jm-profile-addform jm-autocomplete" ref={skillRef}>
                            <input
                                type="text"
                                value={skillQuery}
                                onChange={(e) => {
                                    setSkillQuery(e.target.value);
                                    setSkillOpen(true);
                                }}
                                onFocus={() => setSkillOpen(true)}
                                placeholder="Escribe para buscar habilidades (ej. Java, SQL, Figma)"
                                aria-label="Buscar habilidad en el catálogo"
                                autoComplete="off"
                            />
                            <button type="button" className="jm-clear-btn" onClick={handleSkillSubmit}>
                                Agregar habilidad
                            </button>
                            {skillOpen && skillResults.length > 0 && (
                                <ul className="jm-autocomplete-list" role="listbox">
                                    {skillResults.slice(0, 8).map((skill) => (
                                        <li key={skill} role="option">
                                            <button
                                                type="button"
                                                className="jm-autocomplete-item"
                                                onMouseDown={(e) => {
                                                    e.preventDefault();
                                                    addSkill(skill);
                                                }}
                                            >
                                                {skill}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        <p className="jm-skill-hint">
                            Solo puedes agregar habilidades del catálogo oficial.
                        </p>
                    </section>
                </div>

                {/* Guardar cambios con confirmación (botón compacto alineado a la derecha) */}
                <div className="jm-profile-savebar">
                    <button type="submit" className="jm-details-btn jm-save-btn">
                        Guardar cambios
                    </button>
                    {saved && (
                        <span className="jm-save-feedback" role="status">
                            ✓ Cambios guardados correctamente
                        </span>
                    )}
                </div>
            </form>
        </div>
    );
}
