import { useUser } from "../../context/UserContext";

const MODALITIES = ["Remoto", "Híbrido", "Presencial"];
const CONTRACT_TYPES = ["Tiempo completo", "Medio tiempo", "Prácticas", "Freelance", "Por horas"];

// El rango salarial parte de S/ 0 para incluir prácticas no remuneradas (ad honorem)
const SALARY_MIN_LIMIT = 0;
const SALARY_MAX_LIMIT = 10000;

// Panel lateral de filtros del Explorador: perfil, rango salarial, modalidad y tipo de contrato
export function ExplorerFilters({ filters, onChange, onClear }) {
    const { user, initials } = useUser();
    const fullName = user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Mi cuenta" : "Mi cuenta";
    const careerLine = user ? `${user.career || ""} · ${user.cycle || ""}`.trim().replace(/·\s*$/, "") : "";
    const update = (patch) => onChange({ ...filters, ...patch });

    const toggleContract = (contract) => {
        const contracts = filters.contracts.includes(contract)
            ? filters.contracts.filter((c) => c !== contract)
            : [...filters.contracts, contract];
        update({ contracts });
    };

    const setSalaryMin = (val) => update({ salaryMin: Math.min(Number(val), filters.salaryMax) });
    const setSalaryMax = (val) => update({ salaryMax: Math.max(Number(val), filters.salaryMin) });

    const toPct = (val) => ((val - SALARY_MIN_LIMIT) / (SALARY_MAX_LIMIT - SALARY_MIN_LIMIT)) * 100;
    const minPct = toPct(filters.salaryMin);
    const maxPct = toPct(filters.salaryMax);

    const formatSalary = (val) =>
        val >= SALARY_MAX_LIMIT
            ? `S/ ${val.toLocaleString("es-PE")}+`
            : `S/ ${val.toLocaleString("es-PE")}`;

    return (
        <div className="jm-filters-card">
            {/* Tarjeta de perfil del usuario */}
            <h2 className="jm-filters-title">Mi perfil</h2>
            <div className="jm-profile-card">
                <span className="jm-avatar-circle">{initials}</span>
                <div className="jm-profile-info">
                    <p className="jm-profile-name">{fullName}</p>
                    <p className="jm-profile-career">{careerLine}</p>
                </div>
            </div>

            {/* Rango salarial */}
            <div className="jm-filter-group">
                <p className="jm-filter-group-title">Rango salarial</p>
                <div className="jm-range-labels">
                    <span>{formatSalary(filters.salaryMin)}</span>
                    <span>{formatSalary(filters.salaryMax)}</span>
                </div>
                <div className="jm-dual-range">
                    <div className="jm-dual-range-track" />
                    <div
                        className="jm-dual-range-fill"
                        style={{ left: `${minPct}%`, width: `${maxPct - minPct}%` }}
                    />
                    <input
                        type="range"
                        min={SALARY_MIN_LIMIT}
                        max={SALARY_MAX_LIMIT}
                        step={500}
                        value={filters.salaryMin}
                        onChange={(e) => setSalaryMin(e.target.value)}
                        aria-label="Salario mínimo"
                    />
                    <input
                        type="range"
                        min={SALARY_MIN_LIMIT}
                        max={SALARY_MAX_LIMIT}
                        step={500}
                        value={filters.salaryMax}
                        onChange={(e) => setSalaryMax(e.target.value)}
                        aria-label="Salario máximo"
                    />
                </div>
            </div>

            {/* Modalidad */}
            <div className="jm-filter-group">
                <p className="jm-filter-group-title">Modalidad</p>
                <select
                    className="filter-select"
                    value={filters.modality}
                    onChange={(e) => update({ modality: e.target.value })}
                    aria-label="Modalidad"
                >
                    <option value="">Cualquiera</option>
                    {MODALITIES.map((m) => (
                        <option key={m} value={m}>{m}</option>
                    ))}
                </select>
            </div>

            {/* Tipo de contrato */}
            <div className="jm-filter-group">
                <p className="jm-filter-group-title">Tipo de contrato</p>
                <p className="jm-filter-hint" id="jm-contract-help">
                    Puedes marcar varios tipos. Verás ofertas con cualquiera de los tipos seleccionados.
                    Pulsa Buscar para aplicar tu selección a la consulta.
                </p>
                {CONTRACT_TYPES.map((contract) => (
                    <label key={contract} className="jm-checkbox-row">
                        <input
                            type="checkbox"
                            aria-describedby="jm-contract-help"
                            checked={filters.contracts.includes(contract)}
                            onChange={() => toggleContract(contract)}
                        />
                        {contract}
                    </label>
                ))}
            </div>

            <button type="button" className="jm-clear-btn" onClick={onClear}>
                Limpiar filtros
            </button>
        </div>
    );
}
