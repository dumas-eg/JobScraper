import { useState, useMemo, useRef, useEffect } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useUser } from "../context/UserContext";
import { findUniversidad, searchUniversidades, CICLOS } from "../data/peruAcademicData";
import { ProfileDetails } from "../components/profile/ProfileDetails";
import { LocationInput } from "../components/profile/LocationInput";

// Mi perfil: edición de datos personales/académicos, proyectos y habilidades.
// Los cambios se guardan en UserContext (localStorage jm_user_profile).
export function StudentProfile() {
    const { user } = useUser();
    if (!user?.isLoggedIn) return <Navigate to="/login" replace />;
    return <ProfileForm key={user.email} />;
}

function ProfileForm() {
    const navigate = useNavigate();
    const { user, saveProfile, logout, initials } = useUser();

    // Formulario editable inicializado con el perfil real
    const [form, setForm] = useState(() => ({
        firstName: user?.firstName || "",
        lastName: user?.lastName || "",
        location: user?.location || "",
        phone: user?.phone || "",
        linkedin: user?.linkedin || "",
        about: user?.about || "",
        university: user?.university || "",
        faculty: user?.faculty || "",
        career: user?.career || "",
        cycle: user?.cycle || "",
    }));
    const [saved, setSaved] = useState(false);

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

    // Cierra los desplegables al hacer clic fuera
    useEffect(() => {
        const onClick = (e) => {
            if (uniRef.current && !uniRef.current.contains(e.target)) setUniOpen(false);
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
            phone: form.phone.trim(),
            linkedin: form.linkedin.trim(),
            about: form.about.trim(),
            university: form.university,
            faculty: form.faculty,
            career: form.career,
            cycle: form.cycle,
        });
        setSaved(true);
        window.setTimeout(() => setSaved(false), 3000);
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
                                <LocationInput value={form.location} onChange={(value) => update("location", value)} />
                            </label>
                            <label className="jm-profile-editfield">
                                <span>Teléfono</span>
                                <input type="tel" autoComplete="tel" maxLength={80} value={form.phone}
                                    onChange={(e) => update("phone", e.target.value)} />
                            </label>
                            <label className="jm-profile-editfield">
                                <span>LinkedIn</span>
                                <input type="text" autoComplete="url" maxLength={500} value={form.linkedin}
                                    onChange={(e) => update("linkedin", e.target.value)} />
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

                    <section className="jm-profile-card jm-profile-wide" aria-labelledby="jm-profile-about">
                        <h2 className="jm-filters-title" id="jm-profile-about">Acerca de mí</h2>
                        <label className="jm-profile-editfield">
                            <textarea aria-labelledby="jm-profile-about" rows={4} maxLength={1200}
                                placeholder="Cuéntanos brevemente sobre ti, tus intereses profesionales, tus fortalezas y aquello que te gustaría aprender o desarrollar."
                                value={form.about} onChange={(e) => update("about", e.target.value)} />
                        </label>
                    </section>

                    <ProfileDetails projects={user.projects} skills={user.skills}
                        onChange={saveProfile} allowUndo />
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
