import { useNavigate, useLocation } from "react-router-dom";
import { useCompare } from "../../context/CompareContext";

// Barra flotante que permite abrir /comparar cuando hay vacantes seleccionadas
export function CompareBar() {
    const { selectedIds, clear } = useCompare();
    const navigate = useNavigate();
    const { pathname } = useLocation();

    // Oculta la barra sin selección o ya dentro de la comparativa
    if (selectedIds.length === 0 || pathname === "/comparar") return null;

    const count = selectedIds.length;
    const label = count === 1 ? "vacante seleccionada" : "vacantes seleccionadas";

    return (
        <div className="jm-compare-bar" role="region" aria-label="Vacantes seleccionadas">
            <span className="jm-compare-bar-text">
                <strong>{count}</strong> {label}
            </span>
            <button type="button" className="jm-clear-btn" onClick={clear}>
                Limpiar
            </button>
            <button
                type="button"
                className="jm-details-btn jm-compare-bar-btn"
                onClick={() => navigate("/comparar")}
            >
                Comparar ahora
            </button>
        </div>
    );
}
