"""Aplica la selección de Gemini a los datos reales del estudiante."""

import re
from dataclasses import dataclass
from unicodedata import normalize

SKILL_CATEGORIES = {
    "Desarrollo web": ("HTML", "CSS", "JavaScript", "TypeScript", "React", "Angular", "Vue.js", "Node.js", "FastAPI", "Django"),
    "Programación": ("Python", "Java", "C++", "C#", "Kotlin", "PHP", "R"),
    "Bases de datos": ("SQL", "PostgreSQL", "MySQL", "MongoDB", "SQLite"),
    "Análisis y visualización": ("Excel", "Power BI", "Tableau", "Pandas", "NumPy", "SPSS"),
    "Herramientas": ("Git", "GitHub", "Docker", "Figma", "AutoCAD", "AWS", "Azure", "Kubernetes"),
}
NUMBERS = re.compile(r"\b\d+(?:[.,]\d+)?%?")
CONTACT = re.compile(r"\b\S+@\S+\.\S+\b|(?:https?://|www\.)\S+", re.IGNORECASE)
PERSONAL_CONTRIBUTION = re.compile(
    r"\b(?:implemente|desarrolle|disene|construi|integre|lidere|automatice|optimice|configure|desplegue|cree)\b"
)


def phrase(text: str) -> str:
    text = "".join(char for char in normalize("NFD", text.lower()) if not "\u0300" <= char <= "\u036f")
    return " ".join(re.findall(r"[a-z0-9]+(?:[+#]+)?", text))


def plain_text(text: object, limit: int) -> str:
    if not isinstance(text, str):
        return ""
    return " ".join(text.split())[:limit].strip()


def entries(text: str, separator: str) -> list[str]:
    return list(dict.fromkeys(item.strip() for item in re.split(separator, text) if item.strip()))


def candidate_entries(facts: dict) -> tuple[dict[str, str], dict[str, str]]:
    skills = entries(facts.get("skills", ""), r"[,;\n]")
    projects = entries(facts.get("projects", ""), r"\n")
    return ({f"H{i}": skill for i, skill in enumerate(skills, 1)},
            {f"P{i}": project for i, project in enumerate(projects, 1)})


def identifiers(value: object, entries: dict[str, str]) -> list[str]:
    if not isinstance(value, list):
        return []
    return list(dict.fromkeys(key for key in value if isinstance(key, str) and key in entries))


def category(skill: str) -> str:
    return next((label for label, names in SKILL_CATEGORIES.items()
                 if any(phrase(name) == phrase(skill) for name in names)), "Otras habilidades")


def grouped_skills(plan: dict, focus: list[str], skills: dict) -> str:
    groups = {}
    assigned = set()
    rank = {key: i for i, key in enumerate(focus)}
    for group in plan.get("skills", [])[:8]:
        if not isinstance(group, dict):
            continue
        label = plain_text(group.get("label"), 45).strip(": ")
        keys = [key for key in identifiers(group.get("ids"), skills) if key not in assigned]
        if label and keys:
            groups.setdefault(label, []).extend(keys)
            assigned.update(keys)
    for key, skill in skills.items():
        if key not in assigned:
            groups.setdefault(category(skill), []).append(key)
    ordered = sorted(groups.items(), key=lambda pair: min(rank.get(key, len(rank)) for key in pair[1]))
    return "\n".join(
        f"{label}: " + ", ".join(skills[key] for key in sorted(keys, key=lambda key: rank.get(key, len(rank))))
        for label, keys in ordered
    )


def project_title(project: str) -> str:
    return project.split(" — ", 1)[0].strip()


def verified_prose(value: object, source: str, skills, limit: int) -> str:
    text = plain_text(value, limit)
    if not text or CONTACT.search(text) or set(NUMBERS.findall(text)) - set(NUMBERS.findall(source)):
        return ""
    # Comprueba herramientas reconocibles y las habilidades registradas. Las relaciones
    # conceptuales y la paráfrasis siguen siendo responsabilidad del modelo.
    output = f" {phrase(text)} "
    known = f" {phrase(source)} "
    if any(f" {phrase(skill)} " in output and f" {phrase(skill)} " not in known
           for skill in skills if len(phrase(skill)) >= 2):
        return ""
    return text


@dataclass(frozen=True)
class AdaptedDraft:
    fields: dict[str, str]
    reply: str
    status: str


def build_draft(facts: dict[str, str], plan: dict, note: str) -> AdaptedDraft:
    skills, projects = candidate_entries(facts)
    tools = {*skills.values(), *(name for names in SKILL_CATEGORIES.values() for name in names)}
    focus = identifiers(plan.get("focus"), skills)[:3]
    known = " ".join([facts.get(key, "") for key in
                      ("about", "academicTitle", "education", "experience", "projects", "skills", "certifications", "languages")]
                     + [note])
    about = verified_prose(plan.get("about"), known, tools, 720)
    selected = {}
    rewritten_project = False
    for item in plan.get("projects", [])[:8]:
        if not isinstance(item, dict) or not isinstance(item.get("id"), str):
            continue
        key = item["id"]
        if key not in projects or key in selected:
            continue
        original = projects[key]
        title = project_title(original)
        description = verified_prose(item.get("description"), f"{original} {note}", tools, 345)
        if original == title and not note and not PERSONAL_CONTRIBUTION.search(phrase(original)):
            if PERSONAL_CONTRIBUTION.search(phrase(description)):
                description = ""
        if description and phrase(description) != phrase(title):
            selected[key] = f"{title} — {description}"
            rewritten_project |= phrase(selected[key]) != phrase(original)
        else:
            selected[key] = original
        if len(selected) == 3:
            break

    fields = {
        **facts, "about": about or facts.get("about", ""),
        "projects": ("\n".join(selected.values()) if selected else facts.get("projects", ""))[:6000],
        "skills": grouped_skills(plan, focus, skills)[:3500],
    }
    rewritten_about = len(phrase(about).split()) >= 12 and phrase(about) != phrase(facts.get("about", ""))
    if not ((focus or selected) and (rewritten_about or rewritten_project)):
        fields["projects"] = "\n".join(selected.get(key, original) for key, original in projects.items())[:6000]
        return AdaptedDraft(fields, "Preparé un borrador editable. Puedes reintentar para ajustar mejor el CV a la vacante.",
                            "basic")

    highlights = [plain_text(skills[key], 70) for key in focus]
    if selected:
        highlights.append(f"el proyecto «{plain_text(project_title(projects[next(iter(selected))]), 100)}»")
    if len(highlights) > 1:
        emphasis = ", ".join(highlights[:-1]) + " y " + highlights[-1]
    else:
        emphasis = highlights[0]
    return AdaptedDraft(fields, f"¡Listo! Destaqué {emphasis} para esta vacante. Ya puedes editar y descargar tu CV.",
                        "adapted")
