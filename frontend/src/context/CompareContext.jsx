import { createContext, useContext, useState, useCallback, useMemo } from "react";

const CompareContext = createContext(null);
const MAX_COMPARE = 4;

// Estado compartido de vacantes seleccionadas para comparar (máximo 4)
export function CompareProvider({ children }) {
    const [selectedIds, setSelectedIds] = useState([]);

    const toggle = useCallback((jobId) => {
        setSelectedIds((prev) =>
            prev.includes(jobId)
                ? prev.filter((id) => id !== jobId)
                : prev.length < MAX_COMPARE
                    ? [...prev, jobId]
                    : prev
        );
    }, []);

    const clear = useCallback(() => setSelectedIds([]), []);

    const value = useMemo(
        () => ({ selectedIds, toggle, clear, max: MAX_COMPARE }),
        [selectedIds, toggle, clear]
    );

    return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

// Hook para consumir la selección de comparación
export function useCompare() {
    const ctx = useContext(CompareContext);
    if (!ctx) {
        throw new Error("useCompare debe usarse dentro de CompareProvider");
    }
    return ctx;
}
