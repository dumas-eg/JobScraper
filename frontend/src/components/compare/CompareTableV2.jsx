// Tabla comparativa v2: vacantes en columnas, campos en filas (máximo 4)
export function CompareTableV2({ jobs }) {
    const rows = [
        { label: "Cargo", render: (job) => job.title },
        {
            label: "Score de Compatibilidad",
            render: (job) => (
                <span
                    className="jm-compare-score"
                    style={{
                        color:
                            job.score >= 70 ? "#22c55e" :
                                job.score >= 45 ? "#f59e0b" : "#ef4444",
                    }}
                >
                    {job.score}/100
                </span>
            ),
        },
        {
            label: "Distrito / Tiempo de traslado",
            render: (job) => `${job.district || "No especificado"} · ${job.travelTime || "No especificado"}`,
        },
        {
            label: "Salario aprox.",
            render: (job) => {
                if (!job.salary) return "Por definir";
                if (job.salary.min === 0 && job.salary.max === 0) {
                    return "Sin remuneración (Ad honorem) / S/ 0";
                }
                return `S/ ${job.salary.min.toLocaleString("es-PE")} - S/ ${job.salary.max.toLocaleString("es-PE")} / mes`;
            },
        },
    ];

    return (
        <div className="table-responsive jm-compare-wrap">
            <table className="compare-table jm-compare-table">
                <thead>
                    <tr>
                        <th className="compare-field-label">Campo</th>
                        {jobs.map((job) => (
                            <th key={job.id}>{job.title}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.label}>
                            <td className="compare-field-label">{row.label}</td>
                            {jobs.map((job) => (
                                <td key={job.id}>{row.render(job)}</td>
                            ))}
                        </tr>
                    ))}
                    <tr>
                        <td className="compare-field-label">Empresa</td>
                        {jobs.map((job) => (
                            <td key={job.id}>{job.company}</td>
                        ))}
                    </tr>
                </tbody>
            </table>
        </div>
    );
}
