import { getAllCarreras, matchesAreaText, stripAccents } from "../data/peruAcademicData.js";

const PRACTICE = /\b(?:practic(?:as?|antes?)|becari[oa]s?|pasantias?|interns?|internships?)\b/;
const GENERIC_QUERY = /^(?:(?:practic(?:as?|antes?)|becari[oa]s?|pasantias?|empleos?|vacantes?|preprofesionales?|profesionales?|para|de|en)\s*)*$/;
const SEARCH_WORDS = new Set(["a", "al", "con", "de", "del", "el", "en", "la", "las", "los", "para", "por", "y"]);

const CAREER_RULES = {
    "Ingeniería de Sistemas": {
        keyword: "sistemas",
        explicit: /\b(?:(?:ingenieria|ingenieros?|ing) (?:de|en) sistemas|sistemas e informatica|sistemas de informacion|(?:estudiantes?|egresados?|practicantes?) (?:de|en) sistemas)\b/,
        subject: /\b(?:soporte (?:ti|informatico|tecnico)|mesa de ayuda|tecnologias? de la informacion|ciberseguridad|redes informaticas|bases? de datos|sistemas informaticos|(?:practicante|analista|asistente) (?:de |en )?ti)\b/,
    },
    "Ingeniería de Software": {
        keyword: "software",
        explicit: /\b(?:(?:ingenieria|ingenieros?|ing) (?:de|en) software|(?:estudiantes?|egresados?) (?:de|en) software)\b/,
        subject: /\b(?:desarroll\w* (?:de |en )?software|programacion|programador(?:a)?|backend|frontend|full stack|pruebas de software|desarrollo web)\b/,
    },
    "Ciencias de la Computación": {
        keyword: "computacion",
        explicit: /\b(?:ciencias? de la computacion|(?:ingenieria|ingenieros?|ing) informatica|ciencias? de la informatica|computacion e informatica)\b/,
        subject: /\b(?:ciencia de datos|inteligencia artificial|aprendizaje automatico|algoritmos|computacion)\b/,
    },
    "Ingeniería Industrial": {
        keyword: "industrial",
        explicit: /\b(?:(?:ingenieria|ingenieros?|ing) industrial|(?:estudiantes?|egresados?|practicantes?) (?:de|en) industrial)\b/,
        subject: /\b(?:logistica|cadena de suministro|control de produccion|produccion industrial|manufactura|mejora continua|gestion de procesos)\b/,
    },
    "Ingeniería Civil": { keyword: "civil", subject: /\b(?:construccion|obras civiles|estructuras|edificaciones)\b/ },
    "Ingeniería Electrónica": { keyword: "electronica", subject: /\b(?:electronica|circuitos|instrumentacion)\b/ },
    "Ingeniería Mecatrónica": { keyword: "mecatronica", subject: /\b(?:mecatronica|robotica|automatizacion industrial)\b/ },
    "Ingeniería Ambiental": { keyword: "ambiental", subject: /\b(?:gestion ambiental|impacto ambiental|monitoreo ambiental)\b/ },
    "Administración": { subject: /\b(?:administracion de empresas|gestion administrativa|asistente administrativo)\b/ },
    "Contabilidad": { subject: /\b(?:contable|conciliacion bancaria|auditoria contable)\b/ },
    "Economía": { subject: /\b(?:analisis economico|economista|econometria)\b/ },
    "Finanzas": { subject: /\b(?:analisis financiero|gestion financiera|tesoreria)\b/ },
    "Marketing": { subject: /\b(?:marketing|mercadotecnia|publicidad digital)\b/ },
    "Negocios Internacionales": { subject: /\b(?:comercio exterior|importaciones|exportaciones)\b/ },
    "Medicina Humana": { subject: /\b(?:medico general|medicina humana|medicina clinica)\b/ },
    "Enfermería": { subject: /\b(?:enfermeria|enfermeros?|enfermeras?)\b/ },
    "Psicología": { subject: /\b(?:psicologia|psicologos?|psicologas?)\b/ },
    "Nutrición": { subject: /\b(?:nutricion|nutricionistas?|dietistas?)\b/ },
    "Tecnología Médica": { subject: /\b(?:tecnologia medica|laboratorio clinico)\b/ },
    "Derecho": { subject: /\b(?:asesoria legal|asistente legal|abogad[oa]s?)\b/ },
    "Ciencias de la Comunicación": { subject: /\b(?:comunicacion corporativa|comunicacion social|periodismo)\b/ },
    "Diseño Gráfico": { subject: /\b(?:diseno grafico|disenad[oa]r grafico|identidad visual)\b/ },
    "Arquitectura": { subject: /\b(?:diseno arquitectonico|arquitectos?|arquitectas?)\b/ },
    "Educación": { subject: /\b(?:docencia|pedagogia|asistente pedagogico)\b/ },
    "Ciencias Biológicas": { subject: /\b(?:biologia|biologos?|biologas?|biodiversidad)\b/ },
    "Física": { subject: /\b(?:fisica experimental|investigacion en fisica)\b/ },
    "Matemática": { subject: /\b(?:matematicas? aplicadas?|modelamiento matematico)\b/ },
    "Química": { subject: /\b(?:analisis quimico|laboratorio quimico|quimica analitica)\b/ },
};

const CAREER_AFFINITY = [
    ["Ingeniería de Sistemas", "Ingeniería de Software", "Ciencias de la Computación"],
];

const AREA_SEARCH_TERMS = {
    "Ingeniería y Tecnología": "ingenieria",
    "Negocios y Economía": "negocios",
    "Ciencias de la Salud": "salud",
    "Derecho y Humanidades": "humanidades",
    "Ciencias": "ciencias",
};

const ALL_CAREERS = getAllCarreras();
const careerPatterns = new Map(ALL_CAREERS.map((career) => [
    career, new RegExp(`\\b${stripAccents(career).replace(/[^a-z0-9 ]/g, "")}\\b`),
]));

function normalize(value) {
    return stripAccents(value || "").replace(/[^a-z0-9]+/g, " ").trim();
}

function relatedCareers(career) {
    return CAREER_AFFINITY.find((group) => group.includes(career)) || [career];
}

function statedCareers(text) {
    const stated = ALL_CAREERS.filter((career) => (
        careerPatterns.get(career).test(text) || CAREER_RULES[career]?.explicit?.test(text)
    ));
    // En requisitos como «Ingeniería Industrial, Sistemas o afines», el portal
    // no siempre repite el prefijo «Ingeniería» para las carreras enumeradas.
    if (/\b(?:ingenieria industrial|ingenieria de software|ingenieria civil)\s+(?:(?:y|o)\s+)?sistemas\b(?!\s+de\s+(?:gestion|calidad|seguridad))/.test(text)) {
        stated.push("Ingeniería de Sistemas");
    }
    if (/\bingenieria (?:de|en) sistemas\s+(?:(?:y|o)\s+)?industrial\b/.test(text)) {
        stated.push("Ingeniería Industrial");
    }
    return stated;
}

function matchesCareer(text, career) {
    const stated = statedCareers(text);
    const related = relatedCareers(career);
    if (stated.includes(career)) return true;
    if (stated.length) {
        return /\b(?:afin(?:es)?|similares?|relacionadas?)\b/.test(text)
            && stated.some((name) => related.includes(name));
    }
    return related.some((name) => CAREER_RULES[name]?.subject?.test(text));
}

function matchesPosition(text, job, position) {
    const words = normalize(position).split(" ").filter((word) => word && !SEARCH_WORDS.has(word));
    const checks = words.filter((word) => !PRACTICE.test(word));
    if (checks.length !== words.length && job.contract !== "Prácticas" && !PRACTICE.test(text)) return false;
    const offeredWords = new Set(text.split(" "));
    return checks.every((word) => word.startsWith("desarroll")
        ? [...offeredWords].some((offered) => offered.startsWith("desarroll"))
        : offeredWords.has(word));
}

export function matchesExplorerSearch(job, { puesto, localidad, facultad, carrera }) {
    const text = normalize([job.title, ...(job.tags || []), job.description, job.details].filter(Boolean).join(" "));
    if (!matchesPosition(text, job, puesto)) return false;
    if (localidad.trim() && !normalize(job.location).includes(normalize(localidad))) return false;
    if (carrera) return matchesCareer(text, carrera);
    return !facultad || matchesAreaText(text, facultad);
}

export function portalSearch({ puesto, localidad, facultad, carrera }, contracts) {
    const position = normalize(puesto);
    let query = position;
    if (contracts.length === 1 && contracts[0] === "Prácticas" && !PRACTICE.test(query)) {
        query = ["practicas", query].filter(Boolean).join(" ");
    }
    if (GENERIC_QUERY.test(position)) {
        const focus = carrera
            ? (CAREER_RULES[carrera]?.keyword || normalize(carrera))
            : AREA_SEARCH_TERMS[facultad];
        if (focus) query = [query, focus].filter(Boolean).join(" ");
    }
    // El término específico escrito por el usuario prevalece si es demasiado
    // largo para añadir contexto sin superar el máximo de la API.
    return { query: query.length <= 200 ? query : position.slice(0, 200), localidad };
}
