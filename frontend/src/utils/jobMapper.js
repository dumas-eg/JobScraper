// Mapea ofertas reales del backend scraper al esquema de JobCardV2
// y calcula el score de compatibilidad contra el perfil del usuario.
// Nunca inventa datos: los campos faltantes usan valores por defecto en español.

// Iniciales de la empresa (1-2 letras) para el badge de la tarjeta
function initialsFromCompany(company) {
    const name = String(company || "").trim();
    if (!name) return "??";
    const words = name.split(/\s+/).filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

// Hash estable (djb2) para ids cuando el backend no envía uno
function stableHash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) {
        h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    }
    return h.toString(36);
}

// Convierte una fecha/timestamp a texto relativo en español
function toSpanishRelative(value) {
    if (!value && value !== 0) return "";
    const d = typeof value === "number" ? new Date(value) : new Date(String(value));
    if (Number.isNaN(d.getTime())) return "";
    const diffMs = Date.now() - d.getTime();
    if (diffMs < 0) return "Recién publicado";
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Recién publicado";
    if (mins < 60) return `Hace ${mins} minuto${mins === 1 ? "" : "s"}`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `Hace ${hours} hora${hours === 1 ? "" : "s"}`;
    const days = Math.floor(hours / 24);
    if (days === 1) return "Hace 1 día";
    if (days < 7) return `Hace ${days} días`;
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return `Hace ${weeks} semana${weeks === 1 ? "" : "s"}`;
    const months = Math.floor(days / 30);
    if (months < 12) return `Hace ${months} mes${months === 1 ? "" : "es"}`;
    const years = Math.floor(days / 365);
    return `Hace ${years} año${years === 1 ? "" : "s"}`;
}

// Extrae números de un texto de salario del backend ("S/. 1,500 - 2,000",
// "S/. 2,800.00", "S/ 3000"), ignorando separadores de miles y decimales ".00"
function parseMoneyText(text) {
    const tokens = String(text).match(/\d[\d.,]*/g) || [];
    const nums = tokens
        .map((t) => {
            let v = t;
            if (v.endsWith(",00") || v.endsWith(".00")) v = v.slice(0, -3);
            return Number(v.replace(/[.,]/g, ""));
        })
        .filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length >= 2) return { min: nums[0], max: nums[1] };
    if (nums.length === 1) return { min: nums[0], max: nums[0] };
    return null;
}

// Extrae un rango salarial numérico o null ("Por definir")
// El backend devuelve { min, max, currency, period } donde max puede ser null
function extractSalary(raw) {
    const min = raw.salaryMin ?? raw.salary_min ?? raw.minSalary;
    const max = raw.salaryMax ?? raw.salary_max ?? raw.maxSalary;
    if (typeof min === "number" && typeof max === "number") return { min, max };

    const s = raw.salary;
    if (s && typeof s === "object") {
        const nMin = typeof s.min === "number" && Number.isFinite(s.min) ? s.min : null;
        const nMax = typeof s.max === "number" && Number.isFinite(s.max) ? s.max : null;
        if (nMin !== null || nMax !== null) {
            // Si solo hay un extremo, se usa como min y max
            return { min: nMin ?? nMax, max: nMax ?? nMin };
        }
        // Ambos nulos: intentar con el texto crudo (salary_raw) del scraper
        if (typeof raw.salary_raw === "string" && raw.salary_raw.trim()) {
            return parseMoneyText(raw.salary_raw);
        }
        return null;
    }
    if (typeof s === "number" && Number.isFinite(s)) return { min: s, max: s };
    if (typeof s === "string" && s.trim()) return parseMoneyText(s);
    if (typeof raw.salary_raw === "string" && raw.salary_raw.trim()) {
        return parseMoneyText(raw.salary_raw);
    }
    return null; // "Por definir"
}

// Modalidad del backend ("remoto", "híbrido", "no especificado") a texto
// de interfaz en español con mayúscula inicial ("Remoto", "No especificada")
function normalizeModality(value) {
    const v = String(value ?? "").trim().toLowerCase();
    if (v === "remoto" || v === "presencial") {
        return v.charAt(0).toUpperCase() + v.slice(1);
    }
    if (v === "híbrido" || v === "hibrido" || v === "mixto") return "Híbrido";
    if (!v || v === "no especificado" || v === "no especificada") {
        return "No especificada";
    }
    const raw = String(value).trim();
    return raw.charAt(0).toUpperCase() + raw.slice(1);
}

// Etiqueta de portal según la URL o el campo del backend
function resolveSource(raw, url) {
    const explicit = raw.source || raw.portal;
    if (explicit) return String(explicit);
    const u = String(url || "").toLowerCase();
    if (u.includes("linkedin")) return "LinkedIn";
    if (u.includes("computrabajo")) return "Computrabajo";
    return "Web";
}

// Normaliza tags/skills a un arreglo de strings
function extractTags(raw) {
    const t = raw.tags || raw.skills || raw.keywords;
    if (Array.isArray(t)) return t.map((x) => String(x).trim()).filter(Boolean);
    if (typeof t === "string") {
        return t.split(/[,;·|]/).map((x) => x.trim()).filter(Boolean);
    }
    return [];
}

// Score de compatibilidad 0-100 contra habilidades y carrera del usuario
export function computeCompatibilityScore(job, user) {
    const text = `${job.title || ""} ${job.description || ""} ${(job.tags || []).join(" ")}`.toLowerCase();
    const skills = Array.isArray(user?.skills) ? user.skills : [];
    const career = String(user?.career || "").toLowerCase().trim();

    let score = 35; // base

    if (skills.length) {
        const hits = skills.filter((s) => text.includes(String(s).toLowerCase())).length;
        score += Math.round((hits / skills.length) * 45);
    } else {
        score += 10;
    }

    if (career) {
        const words = career.split(/\s+/).filter((w) => w.length > 3);
        if (words.length) {
            const hits = words.filter((w) => text.includes(w)).length;
            score += Math.round((hits / words.length) * 15);
        } else {
            score += 5;
        }
    } else {
        score += 5;
    }

    if ((job.tags || []).length) score += 5;

    return Math.max(5, Math.min(99, score));
}

// Convierte una oferta cruda del backend al esquema de JobCardV2
export function normalizeBackendJob(raw, index, user) {
    if (!raw || typeof raw !== "object") return null;

    const title = String(raw.title || raw.position || raw.name || "").trim() || "Oferta sin título";
    const company = String(raw.company || raw.employer || raw.organization || "").trim() || "Empresa no especificada";
    const location = String(raw.location || raw.city || raw.ubication || "").trim() || "Ubicación no especificada";
    const url = String(raw.externalUrl || raw.url || raw.link || raw.source_url || "").trim();

    // Fecha publicada: preferir fechas parseables, luego texto del backend, luego fallback
    const postedRaw = raw.postedAt ?? raw.posted_at ?? raw.publishedAt ?? raw.published_at ?? raw.date;
    let timePosted = toSpanishRelative(postedRaw);
    if (!timePosted) {
        timePosted = typeof raw.timePosted === "string" && raw.timePosted.trim()
            ? raw.timePosted.trim()
            : "Fecha no disponible";
    }

    const description = String(raw.description || raw.snippet || raw.summary || "").trim();
    const salary = extractSalary(raw);

    const job = {
        id: String(raw.id ?? raw.job_id ?? raw.uuid ?? `real-${stableHash(`${url}|${title}|${company}`)}-${index}`),
        initials: initialsFromCompany(company),
        title,
        company,
        location,
        district: String(raw.district || "").trim() || "No especificado",
        travelTime: String(raw.travelTime || raw.travel_time || "").trim() || "No especificado",
        timePosted,
        modality: normalizeModality(raw.modality ?? raw.modalidad),
        contract: String(raw.contract || raw.contractType || raw.contract_type || raw.type || "").trim() || "No especificado",
        description,
        details: String(raw.details || "").trim(),
        salary, // {min,max} | null  → "Por definir"
        tags: extractTags(raw),
        source: resolveSource(raw, url),
        externalUrl: url,
        // Aliases para componentes legacy (Dashboard/JobCard)
        url,
        summary: description,
        carreras: Array.isArray(raw.carreras) ? raw.carreras : [],
    };

    // El backend ya envía un score 0-100 ajustado al perfil (scorer);
    // si no viene, se calcula localmente con la heurística
    const backendScore =
        typeof raw.score === "number" && Number.isFinite(raw.score)
            ? Math.max(0, Math.min(100, Math.round(raw.score)))
            : null;
    job.score = backendScore ?? computeCompatibilityScore(job, user);
    return job;
}

// Normaliza un arreglo de ofertas del backend
export function normalizeJobs(rawJobs, user) {
    if (!Array.isArray(rawJobs)) return [];
    return rawJobs
        .map((raw, i) => normalizeBackendJob(raw, i, user))
        .filter(Boolean);
}
