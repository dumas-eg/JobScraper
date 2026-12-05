// Catálogo académico del Perú: universidades con licencia (públicas y privadas),
// sus facultades y carreras. Usado en el registro (2 pasos) y en "Mi perfil".
// Cada universidad cubre de forma integral las 5 áreas académicas:
// Ingeniería y Tecnología, Negocios y Economía, Ciencias de la Salud,
// Derecho y Humanidades y Ciencias.

// Opciones de ciclo académico (incluye egresado)
export const CICLOS = [
    "1er ciclo",
    "2do ciclo",
    "3er ciclo",
    "4to ciclo",
    "5to ciclo",
    "6to ciclo",
    "7mo ciclo",
    "8vo ciclo",
    "9no ciclo",
    "10mo ciclo",
    "Egresado",
];

// ---------- Definiciones de facultades (áreas académicas completas) ----------

const FACULTAD_INGENIERIA = {
    name: "Facultad de Ingeniería",
    carreras: [
        "Ingeniería de Sistemas",
        "Ingeniería de Software",
        "Ciencias de la Computación",
        "Ingeniería Industrial",
        "Ingeniería Civil",
        "Ingeniería Electrónica",
        "Ingeniería Mecatrónica",
        "Ingeniería Ambiental",
    ],
};

const FACULTAD_NEGOCIOS = {
    name: "Facultad de Ciencias Económicas y Empresariales",
    carreras: [
        "Administración",
        "Contabilidad",
        "Economía",
        "Finanzas",
        "Marketing",
        "Negocios Internacionales",
    ],
};

const FACULTAD_SALUD = {
    name: "Facultad de Ciencias de la Salud",
    carreras: [
        "Medicina Humana",
        "Enfermería",
        "Psicología",
        "Nutrición",
        "Tecnología Médica",
    ],
};

const FACULTAD_HUMANIDADES = {
    name: "Facultad de Derecho y Humanidades",
    carreras: [
        "Derecho",
        "Ciencias de la Comunicación",
        "Diseño Gráfico",
        "Arquitectura",
        "Educación",
    ],
};

const FACULTAD_CIENCIAS = {
    name: "Facultad de Ciencias",
    carreras: [
        "Ciencias Biológicas",
        "Física",
        "Matemática",
        "Química",
    ],
};

// Conjunto completo de facultades que toda universidad del catálogo ofrece
const FACULTADES_COMPLETAS = [
    FACULTAD_INGENIERIA,
    FACULTAD_NEGOCIOS,
    FACULTAD_SALUD,
    FACULTAD_HUMANIDADES,
    FACULTAD_CIENCIAS,
];

// Universidades públicas y privadas con licencia en el Perú
export const UNIVERSIDADES = [
    { name: "Universidad Nacional Mayor de San Marcos (UNMSM)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Nacional de Ingeniería (UNI)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Nacional Agraria La Molina (UNALM)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Nacional San Agustín (UNSA)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Nacional de Trujillo (UNT)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Nacional del Centro del Perú (UNCP)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Tecnológica del Perú (UTP)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Peruana de Ciencias Aplicadas (UPC)", faculties: FACULTADES_COMPLETAS },
    { name: "Pontificia Universidad Católica del Perú (PUCP)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad San Ignacio de Loyola (USIL)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Nacional Pedro Ruiz Gallo (UPN)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad César Vallejo (UCV)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Peruana Cayetano Heredia (UPCH)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad de Lima (ULima)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad del Pacífico", faculties: FACULTADES_COMPLETAS },
    { name: "ESAN Graduate School of Business", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Católica Santa María (UCSUR)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Ricardo Palma (URP)", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Norbert Wiener", faculties: FACULTADES_COMPLETAS },
    { name: "Universidad Privada del Sur (UPS)", faculties: FACULTADES_COMPLETAS },
];

// Busca una universidad por nombre exacto
export function findUniversidad(name) {
    return UNIVERSIDADES.find((u) => u.name === name) || null;
}

// Filtra universidades por texto (para el desplegable buscable)
export function searchUniversidades(query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return UNIVERSIDADES;
    return UNIVERSIDADES.filter((u) => u.name.toLowerCase().includes(q));
}

// ---------- Áreas académicas para el Explorador de Empleos ----------
// Las 5 facultades del catálogo, usadas en el desplegable "FACULTAD".

export const AREAS_ACADEMICAS = [
    "Ingeniería y Tecnología",
    "Negocios y Economía",
    "Ciencias de la Salud",
    "Derecho y Humanidades",
    "Ciencias",
];

const AREA_MAP = {
    "Ingeniería y Tecnología": FACULTAD_INGENIERIA,
    "Negocios y Economía": FACULTAD_NEGOCIOS,
    "Ciencias de la Salud": FACULTAD_SALUD,
    "Derecho y Humanidades": FACULTAD_HUMANIDADES,
    "Ciencias": FACULTAD_CIENCIAS,
};

// Palabras clave de cada área para filtrar ofertas por descripción/título
export const AREA_KEYWORDS = {
    "Ingeniería y Tecnología": [
        "ingenier", "sistem", "software", "comput", "desarroll", "program", "tecnolog",
        "datos", "mecatr", "electr", "industrial", "civil", "ambiental", "redes", "devops",
    ],
    "Negocios y Economía": [
        "administr", "contab", "econom", "finanz", "marketing", "negocio", "comercial",
        "ventas", "gestión", "gestion", "emprend", "logística", "logistica",
    ],
    "Ciencias de la Salud": [
        "salud", "medicin", "enfermer", "psicolog", "nutric", "hospital", "clínic",
        "clinic", "paciente", "biomed", "terap",
    ],
    "Derecho y Humanidades": [
        "derecho", "legal", "abogad", "comunicac", "periodis", "diseño", "diseno",
        "arquitect", "educac", "docente", "humano",
    ],
    "Ciencias": [
        "biolog", "físic", "fisic", "matemát", "matematic", "quím", "quim",
        "investig", "laboratorio", "científ", "cientific",
    ],
};

// Carreras de un área académica (nombres sin prefijo "Facultad de")
export function getCarrerasByArea(area) {
    const f = AREA_MAP[area];
    return f ? [...f.carreras] : getAllCarreras();
}

// Todas las carreras del catálogo, ordenadas alfabéticamente
export function getAllCarreras() {
    const set = new Set();
    FACULTADES_COMPLETAS.forEach((f) => f.carreras.forEach((c) => set.add(c)));
    return [...set].sort((a, b) => a.localeCompare(b, "es"));
}

// Quita acentos para comparar de forma tolerante ("economía" ≈ "economia")
function stripAccents(str) {
    return String(str).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Comprueba si un texto (título + descripción de la oferta) corresponde a una carrera
export function matchesCarreraText(text, carrera) {
    const t = stripAccents(text || "");
    const tokens = stripAccents(carrera || "")
        .split(/\s+/)
        .filter((w) => w.length > 3 && !["para", "con", "los", "las", "del"].includes(w));
    if (!tokens.length) return false;
    // Coincidencia por prefijo: "ingeniería" → "ingenie"
    return tokens.some((w) => t.includes(w.slice(0, Math.max(5, Math.min(w.length, 6)))));
}

// Comprueba si un texto corresponde al área académica seleccionada
export function matchesAreaText(text, area) {
    const keywords = AREA_KEYWORDS[area];
    if (!keywords || !keywords.length) return true;
    const t = stripAccents(text || "");
    return keywords.some((kw) => t.includes(stripAccents(kw)));
}
