import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { CompareProvider } from "./context/CompareContext";
import { UserProvider } from "./context/UserContext";
import { Dashboard } from "./pages/Dashboard";
import { JobExplorer } from "./pages/JobExplorer";
import { CvAssistant } from "./pages/CvAssistant";
import { CompareJobs } from "./pages/CompareJobs";
import { Auth } from "./pages/Auth";
import { StudentProfile } from "./pages/StudentProfile";

// Componente principal: enrutamiento de la aplicación JobMatch
// - Vistas v2 (con header persistente): Explorador, Asistente CV, Comparativa, Mi perfil
// - Vista de acceso independiente: /login
// - Vista legacy: Dashboard se conserva intacta en /dashboard
export default function App() {
  return (
    <BrowserRouter>
      <UserProvider>
        <CompareProvider>
        <Routes>
          {/* Vista legacy preservada sin cambios */}
          <Route path="/dashboard" element={<Dashboard />} />

          {/* Pantalla de acceso / registro (independiente) */}
          <Route path="/login" element={<Auth />} />

          {/* Vistas v2 con cabecera persistente */}
          <Route element={<AppLayout />}>
            <Route path="/" element={<JobExplorer />} />
            <Route path="/empleos" element={<JobExplorer />} />
            <Route path="/asistente-cv" element={<CvAssistant />} />
            <Route path="/comparar" element={<CompareJobs />} />
            <Route path="/mi-perfil" element={<StudentProfile />} />
          </Route>

          {/* Cualquier otra ruta redirige al Explorador */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </CompareProvider>
      </UserProvider>
    </BrowserRouter>
  );
}
