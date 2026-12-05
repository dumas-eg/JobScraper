// Catálogo curado de habilidades reales (tecnología y profesional).
// El usuario solo puede agregar habilidades que existan en esta lista.

export const SKILLS_CATALOG = [
    // Lenguajes de programación
    "Java",
    "Python",
    "JavaScript",
    "TypeScript",
    "C#",
    "C++",
    "PHP",
    "Ruby",
    "Go",
    "Kotlin",
    "Swift",
    "SQL",
    "HTML",
    "CSS",
    // Frameworks y librerías
    "Spring Boot",
    "React",
    "Angular",
    "Vue.js",
    "Node.js",
    "Next.js",
    "Django",
    "Laravel",
    ".NET",
    "Express.js",
    // Datos
    "Power BI",
    "Tableau",
    "Excel",
    "Pandas",
    "ETL",
    "Data Analytics",
    "Machine Learning",
    "TensorFlow",
    // Bases de datos y infraestructura
    "PostgreSQL",
    "MySQL",
    "MongoDB",
    "Oracle",
    "Redis",
    "AWS",
    "Azure",
    "Google Cloud",
    "Docker",
    "Kubernetes",
    "Linux",
    "Git",
    "CI/CD",
    // Metodologías y prácticas
    "Scrum",
    "Kanban",
    "Metodologías Ágiles",
    "Testing",
    "QA",
    "TDD",
    "REST APIs",
    "Microservicios",
    "Seguridad Informática",
    // Diseño y producto
    "Figma",
    "Adobe XD",
    "Sketch",
    "UX Research",
    "UI Design",
    // Habilidades profesionales
    "Comunicación",
    "Trabajo en equipo",
    "Liderazgo",
    "Gestión de proyectos",
    "Análisis de problemas",
    "Pensamiento crítico",
    "Negociación",
    "Gestión del tiempo",
    "Atención al cliente",
    "Presentaciones",
    // Idiomas y oficina
    "Inglés",
    "Portugués",
    "Microsoft Office",
    "Google Workspace",
    "Documentación técnica",
];

// Filtra el catálogo por texto (para autocompletado)
export function searchSkills(query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return [];
    return SKILLS_CATALOG.filter((skill) => skill.toLowerCase().includes(q));
}
