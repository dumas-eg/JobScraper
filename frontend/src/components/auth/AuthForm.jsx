import { useState, useMemo, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../../context/UserContext";
import { findUniversidad, searchUniversidades, CICLOS } from "../../data/peruAcademicData";

import { LocationInput } from "../profile/LocationInput";
import { ProfileDetails } from "../profile/ProfileDetails";

export function AuthForm({ mode }) {
    const navigate = useNavigate();
    const { login, register, saveProfile } = useUser();
    const isLogin = mode === "login";

    const [step, setStep] = useState(1);
    const [error, setError] = useState("");
    const [details, setDetails] = useState({ projects: [], skills: [] });

    // Paso 1: credenciales
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");

    // Paso 2: datos personales y académicos
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [location, setLocation] = useState("");
    const [university, setUniversity] = useState("");
    const [faculty, setFaculty] = useState("");
    const [career, setCareer] = useState("");
    const [cycle, setCycle] = useState("");

    // Desplegable buscable de universidades
    const [uniQuery, setUniQuery] = useState("");
    const [uniOpen, setUniOpen] = useState(false);
    const uniRef = useRef(null);

    const isEmailValid = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());

    // Cierra el desplegable al hacer clic fuera
    useEffect(() => {
        const onClick = (e) => {
            if (uniRef.current && !uniRef.current.contains(e.target)) setUniOpen(false);
        };
        document.addEventListener("mousedown", onClick);
        return () => document.removeEventListener("mousedown", onClick);
    }, []);

    // Facultades de la universidad seleccionada
    const selectedUni = useMemo(() => findUniversidad(university), [university]);
    const faculties = useMemo(() => (selectedUni ? selectedUni.faculties : []), [selectedUni]);
    const careers = useMemo(() => {
        const fac = faculties.find((f) => f.name === faculty);
        return fac ? fac.carreras : [];
    }, [faculties, faculty]);

    // Resultados del buscador de universidades
    const uniResults = useMemo(
        () => (university && !uniQuery ? [findUniversidad(university)].filter(Boolean) : searchUniversidades(uniQuery)),
        [uniQuery, university]
    );

    const selectUniversity = (name) => {
        setUniversity(name);
        setUniQuery(name);
        setUniOpen(false);
        setFaculty("");
        setCareer("");
    };

    const handleUniversityChange = (value) => {
        setUniQuery(value);
        setUniversity("");
        setFaculty("");
        setCareer("");
        setUniOpen(true);
    };

    // Paso 1 → Paso 2 (valida credenciales)
    const handleNext = (e) => {
        e.preventDefault();
        if (!isEmailValid(email)) {
            setError("Ingresa un correo electrónico válido (por ejemplo usuario@gmail.com).");
            return;
        }
        if ((password || "").length < 6) {
            setError("La contraseña debe tener al menos 6 caracteres.");
            return;
        }
        if (password !== confirm) {
            setError("Las contraseñas no coinciden. Verifícalas.");
            return;
        }
        setError("");
        setStep(2);
    };

    // El perfil se crea antes de ofrecer el paso opcional.
    const handleRegister = (e) => {
        e.preventDefault();
        if (!firstName.trim() || !lastName.trim()) {
            setError("Ingresa tus nombres y apellidos.");
            return;
        }
        if (!location.trim()) {
            setError("Ingresa tu ubicación (ciudad o distrito).");
            return;
        }
        if (!university) {
            setError("Selecciona tu universidad de la lista.");
            return;
        }
        if (!faculty) {
            setError("Selecciona tu facultad.");
            return;
        }
        if (!career) {
            setError("Selecciona tu carrera.");
            return;
        }
        if (!cycle) {
            setError("Selecciona tu ciclo o Egresado.");
            return;
        }
        setError("");
        register({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: email.trim(),
            password,
            location: location.trim(),
            university,
            faculty,
            career,
            cycle,
        });
        setStep(3);
    };

    const finishRegistration = (event) => {
        event.preventDefault();
        saveProfile(details);
        navigate("/empleos");
    };

    // Iniciar sesión con correo personal y contraseña
    const handleLogin = (e) => {
        e.preventDefault();
        if (!isEmailValid(email)) {
            setError("Ingresa un correo electrónico válido.");
            return;
        }
        if (!password) {
            setError("Ingresa tu contraseña.");
            return;
        }
        const result = login(email.trim(), password);
        if (!result.ok) {
            setError(result.error || "No se pudo iniciar sesión. Intenta de nuevo.");
            return;
        }
        setError("");
        navigate("/empleos");
    };

    if (isLogin) {
        return (
            <form className="jm-auth-form" onSubmit={handleLogin} noValidate>
                <div className="jm-auth-field">
                    <label htmlFor="auth-email">Correo electrónico</label>
                    <input
                        id="auth-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="usuario@gmail.com"
                        autoComplete="email"
                        required
                    />
                </div>

                <div className="jm-auth-field">
                    <label htmlFor="auth-password">Contraseña</label>
                    <input
                        id="auth-password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete="current-password"
                        required
                    />
                </div>

                {error && (
                    <p className="jm-form-error" role="alert">
                        {error}
                    </p>
                )}

                <button type="submit" className="jm-details-btn jm-auth-submit">
                    Iniciar Sesión
                </button>
            </form>
        );
    }

    return (
        <form
            className="jm-auth-form"
            onSubmit={[handleNext, handleRegister, finishRegistration][step - 1]}
            noValidate
        >
            {/* Indicador de progreso */}
            <div className="jm-wizard-steps" aria-label={`Paso ${step} de 3`}>
                <span className={`jm-wizard-step ${step >= 1 ? "active" : ""}`}>1. Cuenta</span>
                <span className={`jm-wizard-step ${step >= 2 ? "active" : ""}`}>2. Formación</span>
                <span className={`jm-wizard-step ${step === 3 ? "active" : ""}`}>3. Proyectos y habilidades</span>
            </div>

            {step === 1 && (
                <>
                    <div className="jm-auth-field">
                        <label htmlFor="auth-email">Correo electrónico</label>
                        <input
                            id="auth-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="usuario@gmail.com"
                            autoComplete="email"
                            required
                        />
                    </div>

                    <div className="jm-auth-field">
                        <label htmlFor="auth-password">Contraseña</label>
                        <input
                            id="auth-password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Mínimo 6 caracteres"
                            autoComplete="new-password"
                            required
                        />
                    </div>

                    <div className="jm-auth-field">
                        <label htmlFor="auth-confirm">Confirmar contraseña</label>
                        <input
                            id="auth-confirm"
                            type="password"
                            value={confirm}
                            onChange={(e) => setConfirm(e.target.value)}
                            placeholder="Repite tu contraseña"
                            autoComplete="new-password"
                            required
                        />
                    </div>
                </>
            )}

            {step === 2 && (
                <>
                    <div className="jm-auth-row">
                        <div className="jm-auth-field">
                            <label htmlFor="auth-nombres">Nombres</label>
                            <input
                                id="auth-nombres"
                                type="text"
                                value={firstName}
                                onChange={(e) => setFirstName(e.target.value)}
                                placeholder="Ej: María Fernanda"
                                autoComplete="given-name"
                                required
                            />
                        </div>
                        <div className="jm-auth-field">
                            <label htmlFor="auth-apellidos">Apellidos</label>
                            <input
                                id="auth-apellidos"
                                type="text"
                                value={lastName}
                                onChange={(e) => setLastName(e.target.value)}
                                placeholder="Ej: Paredes López"
                                autoComplete="family-name"
                                required
                            />
                        </div>
                    </div>

                    <div className="jm-auth-field">
                        <label htmlFor="auth-ubicacion">Ubicación</label>
                        <LocationInput id="auth-ubicacion" value={location} onChange={setLocation} />
                    </div>

                    {/* Universidad: lista buscable */}
                    <div className="jm-auth-field jm-autocomplete" ref={uniRef} onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) setUniOpen(false);
                    }}>
                        <label htmlFor="auth-universidad">Universidad</label>
                        <input
                            id="auth-universidad"
                            type="text"
                            role="combobox"
                            aria-expanded={uniOpen}
                            aria-autocomplete="list"
                            value={uniQuery}
                            onChange={(e) => handleUniversityChange(e.target.value)}
                            onFocus={() => setUniOpen(true)}
                            onKeyDown={(event) => {
                                if (event.key === "Escape") setUniOpen(false);
                            }}
                            placeholder="Busca tu universidad (ej. UNMSM, PUCP, UTP)"
                            autoComplete="off"
                            required
                        />
                        {uniOpen && uniResults.length > 0 && (
                            <ul className="jm-autocomplete-list" role="listbox">
                                {uniResults.slice(0, 8).map((u) => (
                                    <li key={u.name} role="option" aria-selected={university === u.name}>
                                        <button
                                            type="button"
                                            className="jm-autocomplete-item"
                                            onClick={() => selectUniversity(u.name)}
                                        >
                                            {u.name}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div className="jm-auth-row">
                        <div className="jm-auth-field">
                            <label htmlFor="auth-facultad">Facultad</label>
                            <select
                                id="auth-facultad"
                                value={faculty}
                                onChange={(e) => {
                                    setFaculty(e.target.value);
                                    setCareer("");
                                }}
                                disabled={!selectedUni}
                                required
                            >
                                <option value="">
                                    {selectedUni ? "Selecciona facultad" : "Elige universidad primero"}
                                </option>
                                {faculties.map((f) => (
                                    <option key={f.name} value={f.name}>{f.name}</option>
                                ))}
                            </select>
                        </div>

                        <div className="jm-auth-field">
                            <label htmlFor="auth-carrera">Carrera</label>
                            <select
                                id="auth-carrera"
                                value={career}
                                onChange={(e) => setCareer(e.target.value)}
                                disabled={!faculty}
                                required
                            >
                                <option value="">
                                    {faculty ? "Selecciona carrera" : "Elige facultad primero"}
                                </option>
                                {careers.map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="jm-auth-field">
                        <label htmlFor="auth-ciclo">Ciclo</label>
                        <select
                            id="auth-ciclo"
                            value={cycle}
                            onChange={(e) => setCycle(e.target.value)}
                            required
                        >
                            <option value="">Selecciona tu ciclo</option>
                            {CICLOS.map((c) => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </select>
                    </div>
                </>
            )}

            {step === 3 && (
                <div className="jm-auth-details">
                    <p>Agrega proyectos y habilidades a tu perfil. También puedes hacerlo más adelante.</p>
                    <ProfileDetails {...details}
                        onChange={(patch) => setDetails((previous) => ({ ...previous, ...patch }))} />
                </div>
            )}

            {error && (
                <p className="jm-form-error" role="alert">
                    {error}
                </p>
            )}

            {step === 1 ? (
                <button type="submit" className="jm-details-btn jm-auth-submit">
                    Siguiente
                </button>
            ) : step === 2 ? (
                <div className="jm-wizard-actions">
                    <button
                        type="button"
                        className="jm-clear-btn"
                        onClick={() => {
                            setStep(1);
                            setError("");
                        }}
                    >
                        Atrás
                    </button>
                    <button type="submit" className="jm-details-btn jm-auth-submit">
                        Registrarse
                    </button>
                </div>
            ) : (
                <div className="jm-wizard-actions">
                    <button type="button" className="jm-clear-btn" onClick={() => navigate("/empleos")}>
                        Omitir por ahora
                    </button>
                    <button type="submit" className="jm-details-btn jm-auth-submit">Guardar y continuar</button>
                </div>
            )}
        </form>
    );
}
