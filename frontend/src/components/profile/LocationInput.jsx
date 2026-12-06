import { useId } from "react";

const DISTRICTS = [
    "Lima, Ate", "Lima, Barranco", "Lima, Breña", "Lima, Carabayllo",
    "Lima, Cercado de Lima", "Lima, Chaclacayo", "Lima, Chorrillos", "Lima, Comas",
    "Lima, El Agustino", "Lima, Independencia", "Lima, Jesús María", "Lima, La Molina",
    "Lima, La Victoria", "Lima, Lince", "Lima, Los Olivos", "Lima, Lurigancho-Chosica",
    "Lima, Lurín", "Lima, Magdalena del Mar", "Lima, Miraflores", "Lima, Pachacámac",
    "Lima, Pueblo Libre", "Lima, Puente Piedra", "Lima, Rímac", "Lima, San Borja",
    "Lima, San Isidro", "Lima, San Juan de Lurigancho", "Lima, San Juan de Miraflores",
    "Lima, San Luis", "Lima, San Martín de Porres", "Lima, San Miguel", "Lima, Santa Anita",
    "Lima, Santiago de Surco", "Lima, Surquillo", "Lima, Villa El Salvador",
    "Lima, Villa María del Triunfo", "Callao, Bellavista", "Callao, Callao",
    "Callao, La Perla", "Callao, La Punta", "Callao, Ventanilla",
    "Arequipa, Cercado", "Arequipa, Cerro Colorado", "Cusco, Cusco",
    "Cusco, San Sebastián", "Junín, Huancayo", "La Libertad, Trujillo",
    "Lambayeque, Chiclayo", "Loreto, Iquitos", "Piura, Piura", "Puno, Juliaca",
    "Tacna, Tacna", "Ucayali, Callería",
];

export function LocationInput({ id, value, onChange }) {
    const suggestionsId = useId();

    return (
        <>
            <input id={id} type="text" list={suggestionsId} value={value} required
                onChange={(event) => onChange(event.target.value)}
                placeholder="Busca un distrito o escribe tu localidad"
                autoComplete="off" aria-describedby={`${suggestionsId}-hint`} />
            <datalist id={suggestionsId}>
                {DISTRICTS.map((district) => <option key={district} value={district} />)}
            </datalist>
            <small className="jm-skill-hint" id={`${suggestionsId}-hint`}>
                Puedes escribir tu localidad si no aparece en la lista.
            </small>
        </>
    );
}
