import { Link } from "react-router-dom";

// Página provisional para rutas aún no implementadas (ej. Mi perfil)
export function Placeholder({ badge, title, description }) {
    return (
        <div className="jm-placeholder">
            <span className="jm-placeholder-badge">{badge || "Vista en construcción"}</span>
            <h1>{title}</h1>
            <p>{description}</p>
            <Link to="/empleos" className="jm-details-btn">Volver a Empleos</Link>
        </div>
    );
}
