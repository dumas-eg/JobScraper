import { useMemo } from "react";
import { AREAS_ACADEMICAS, getCarrerasByArea } from "../../data/peruAcademicData";

// Barra de búsqueda superior del Explorador: puesto, localidad,
// desplegables en cascada FACULTAD → CARRERA y botón Buscar.
// value: { puesto, localidad, facultad, carrera }
export function SearchBar({ value, onChange, onSubmit, loading }) {
    const update = (key, val) => onChange({ ...value, [key]: val });

    // Carreras según el área seleccionada (todas si no hay área)
    const carreras = useMemo(
        () => getCarrerasByArea(value.facultad),
        [value.facultad]
    );

    // Cambiar de facultad reinicia la carrera seleccionada
    const handleFacultadChange = (e) => {
        const facultad = e.target.value;
        onChange({ ...value, facultad, carrera: "" });
    };

    return (
        <form className="jm-searchbar" onSubmit={onSubmit} role="search">
            <div className="jm-searchfield">
                <label htmlFor="jm-puesto">Puesto buscado</label>
                <input
                    id="jm-puesto"
                    maxLength={200}
                    type="text"
                    value={value.puesto}
                    onChange={(e) => update("puesto", e.target.value)}
                    placeholder="Ej: Desarrollador Java"
                />
            </div>

            <div className="jm-searchfield">
                <label htmlFor="jm-localidad">Localidad</label>
                <input
                    id="jm-localidad"
                    maxLength={160}
                    type="text"
                    value={value.localidad}
                    onChange={(e) => update("localidad", e.target.value)}
                    placeholder="Ej: Lima, Arequipa..."
                />
            </div>

            <div className="jm-searchfield">
                <label htmlFor="jm-facultad">FACULTAD</label>
                <select
                    id="jm-facultad"
                    value={value.facultad}
                    onChange={handleFacultadChange}
                >
                    <option value="">Todas las facultades</option>
                    {AREAS_ACADEMICAS.map((area) => (
                        <option key={area} value={area}>{area}</option>
                    ))}
                </select>
            </div>

            <div className="jm-searchfield">
                <label htmlFor="jm-carrera">CARRERA</label>
                <select
                    id="jm-carrera"
                    value={value.carrera}
                    onChange={(e) => update("carrera", e.target.value)}
                    disabled={!value.facultad}
                >
                    <option value="">Todas las carreras</option>
                    {carreras.map((carrera) => (
                        <option key={carrera} value={carrera}>{carrera}</option>
                    ))}
                </select>
            </div>

            <button type="submit" className="search-button" disabled={loading}>Buscar</button>
        </form>
    );
}
