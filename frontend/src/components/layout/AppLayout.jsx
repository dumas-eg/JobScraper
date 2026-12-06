import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Header } from "./Header";
import { CvSession, useCvSession } from "../cv/CvSession";
import { CompareBar } from "../compare/CompareBar";

// Contenedor de las vistas v2: cabecera persistente + vista actual + barra de comparación
export function AppLayout() {
    return <CvSession><Layout /></CvSession>;
}

function Layout() {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { opened } = useCvSession();

    return (
        <div className="jm-app">
            <Header />
            <Outlet />
            {pathname !== "/login" && <CompareBar />}

            {/* Botón flotante del asistente de IA (oculto en /asistente-cv) */}
            {pathname !== "/asistente-cv" && (
                <button
                    type="button"
                    className="jm-fab-chat"
                    onClick={() => navigate("/asistente-cv")}
                    aria-label={opened ? "Volver al asistente de CV" : "Abrir asistente de CV con IA"}
                    title={opened ? "Volver al asistente de CV" : "Asistente de CV con IA"}
                >
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="4" y="8" width="16" height="12" rx="2" />
                        <path d="M12 8V4" />
                        <circle cx="12" cy="3" r="1" fill="currentColor" stroke="none" />
                        <circle cx="9" cy="14" r="1.2" fill="currentColor" stroke="none" />
                        <circle cx="15" cy="14" r="1.2" fill="currentColor" stroke="none" />
                        <path d="M9.5 17.5h5" />
                        <path d="M2 13v3" />
                        <path d="M22 13v3" />
                    </svg>
                </button>
            )}
        </div>
    );
}
