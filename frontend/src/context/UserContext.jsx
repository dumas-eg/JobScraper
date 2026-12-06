import { createContext, useContext, useState, useCallback, useMemo, useEffect } from "react";
import { MOCK_PROFILE } from "../data/mockProfile";

const UserContext = createContext(null);

// Clave de persistencia del perfil de usuario en localStorage
const STORAGE_KEY = "jm_user_profile";

// Iniciales dinámicas a partir del nombre y apellido reales del usuario
export function computeInitials(user) {
    if (!user) return "U";
    const first = (user.firstName || "").trim().charAt(0);
    const last = (user.lastName || "").trim().charAt(0);
    const initials = `${first}${last}`.toUpperCase();
    return initials || "U";
}

function loadStoredProfile() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") return parsed;
        }
    } catch {
        // localStorage corrupto o no disponible: usar semilla
    }
    // Semilla inicial (datos de ejemplo) para que la UI tenga contenido antes del registro
    return { ...MOCK_PROFILE, isLoggedIn: true, demo: true };
}

function persist(user) {
    try {
        if (user) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
        } else {
            localStorage.removeItem(STORAGE_KEY);
        }
    } catch {
        // Ignorar errores de almacenamiento
    }
}

// Estado global del usuario (registrado/logueado), persistido en localStorage
export function UserProvider({ children }) {
    const [user, setUser] = useState(loadStoredProfile);

    useEffect(() => {
        persist(user);
    }, [user]);

    // Registra un nuevo usuario (paso 2 del wizard) y lo deja logueado
    const register = useCallback((profile) => {
        const next = {
            ...profile,
            accountId: crypto.randomUUID(),
            projects: [],
            skills: [],
            isLoggedIn: true,
        };
        setUser(next);
        return next;
    }, []);

    // Inicia sesión validando correo y contraseña contra el perfil guardado
    const login = useCallback(
        (email, password) => {
            const current = user;
            if (!current || !current.email) {
                return { ok: false, error: "No existe una cuenta con ese correo. Regístrate primero." };
            }
            if (current.email.toLowerCase() !== String(email || "").toLowerCase()) {
                return { ok: false, error: "No existe una cuenta con ese correo. Regístrate primero." };
            }
            if (current.password && current.password !== password) {
                return { ok: false, error: "La contraseña incorrecta. Verifícala e intenta de nuevo." };
            }
            setUser((prev) => ({ ...prev, isLoggedIn: true }));
            return { ok: true };
        },
        [user]
    );

    // Cierra sesión pero conserva el perfil registrado en localStorage
    const logout = useCallback(() => {
        setUser((prev) => (prev ? { ...prev, isLoggedIn: false } : prev));
    }, []);

    // Guarda cambios del formulario "Mi perfil"
    const saveProfile = useCallback((patch) => {
        setUser((prev) => ({ ...(prev || {}), ...patch }));
        return true;
    }, []);

    const activeUser = user?.isLoggedIn ? user : null;
    const initials = useMemo(() => computeInitials(activeUser), [activeUser]);

    const value = useMemo(
        () => ({ user: activeUser, register, login, logout, saveProfile, initials }),
        [activeUser, register, login, logout, saveProfile, initials]
    );

    return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

// Hook para consumir el usuario actual
export function useUser() {
    const ctx = useContext(UserContext);
    if (!ctx) {
        throw new Error("useUser debe usarse dentro de UserProvider");
    }
    return ctx;
}
