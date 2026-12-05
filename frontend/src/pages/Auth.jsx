import { useState } from "react";
import { Link } from "react-router-dom";
import { AuthForm } from "../components/auth/AuthForm";

// Vista 4: Pantalla de acceso con pestañas Iniciar Sesión / Registrarse
export function Auth() {
    const [tab, setTab] = useState("login");

    return (
        <div className="jm-auth-page">
            {/* Logo JobMatch */}
            <Link to="/" className="jm-logo jm-auth-logo">
                <span className="jm-logo-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="7" width="20" height="14" rx="2" />
                        <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
                    </svg>
                </span>
                JobMatch
            </Link>

            <div className="jm-auth-card">
                {/* Pestañas de navegación */}
                <div className="jm-auth-tabs" role="tablist" aria-label="Acceso o registro">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "login"}
                        className={`jm-auth-tab ${tab === "login" ? "active" : ""}`}
                        onClick={() => setTab("login")}
                    >
                        Iniciar Sesión
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "register"}
                        className={`jm-auth-tab ${tab === "register" ? "active" : ""}`}
                        onClick={() => setTab("register")}
                    >
                        Registrarse
                    </button>
                </div>

                {/* Formulario según pestaña */}
                <AuthForm key={tab} mode={tab} />
            </div>

            <Link to="/empleos" className="jm-auth-back">Volver a Empleos</Link>
        </div>
    );
}
