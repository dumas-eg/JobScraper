import { NavLink, Link } from "react-router-dom";
import { useUser } from "../../context/UserContext";

// Cabecera persistente de JobMatch: logo, navegación principal y avatar de usuario
export function Header() {
    const { user, initials } = useUser();
    const displayName = user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Mi cuenta" : "Mi cuenta";
    return (
        <header className="jm-header">
            <div className="jm-header-inner">
                {/* Logo JobMatch con icono de maletín */}
                <Link to="/" className="jm-logo">
                    <span className="jm-logo-icon" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="2" y="7" width="20" height="14" rx="2" />
                            <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
                        </svg>
                    </span>
                    JobMatch
                </Link>

                {/* Navegación derecha */}
                <nav className="jm-nav" aria-label="Navegación principal">
                    <NavLink
                        to="/empleos"
                        className={({ isActive }) => (isActive ? "jm-nav-link active" : "jm-nav-link")}
                    >
                        Empleos
                    </NavLink>

                    <NavLink
                        to="/mi-perfil"
                        className={({ isActive }) => (isActive ? "jm-nav-link active" : "jm-nav-link")}
                    >
                        Mi perfil
                    </NavLink>

                    {/* Icono de guardados (marcador) */}
                    <button type="button" className="jm-icon-btn" title="Guardados" aria-label="Guardados">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                        </svg>
                    </button>

                    {/* Avatar del usuario */}
                    <Link to="/mi-perfil" className="jm-avatar-link" title="Mi Perfil" aria-label={`Mi perfil de ${displayName}`}>
                        <span className="jm-avatar-circle">{initials}</span>
                        <span className="jm-avatar-name">Mi Perfil</span>
                    </Link>
                </nav>
            </div>
        </header>
    );
}
