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
    r"\b(?:implemente|desarrolle|disene|construi|integre|lidere|automatice|optimice|configure|desplegue|cree|"
    r"participe|trabaje|colabore|apoye|mantuve|analice|utilice|use|gestione|realice|prepare|visualice|"
    r"responsable de|a cargo de)\b"
)
EXPERIENCE_CLAIM = re.compile(
    r"\b(?:con (?:amplia |solida )?experiencia|(?:tengo|poseo) (?:amplia |solida )?experiencia|"
    r"he trabajado|(?:soy|me considero) (?:un[ao]? )?(?:expert[oa]|especialista)|domino)\b"
)
REQUIREMENTS_HEADING = re.compile(r"\b(?:requisitos(?:\s+(?:t[eé]cnicos|m[ií]nimos|indispensables))?"
                                  r"|habilidades requeridas|conocimientos requeridos)\s*:", re.IGNORECASE)
OTHER_OFFER_HEADING = re.compile(r"\b(?:funciones|responsabilidades|beneficios|ofrecemos|"
                                 r"deseable(?:s)?|condiciones)\s*:", re.IGNORECASE)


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


def project_title(project: str) -> str:
    return project.split(" — ", 1)[0].strip()


def reference_key(value: object, choices: dict[str, str], *, project: bool = False) -> str | None:
    if not isinstance(value, str) or not (name := phrase(value)):
        return None
    matches = [key for key, original in choices.items()
               if name == phrase(original) or (project and name == phrase(project_title(original)))]
    if matches:
        return matches[0] if len(matches) == 1 else None
    return value.strip() if value.strip() in choices else None


def identifiers(value: object, choices: dict[str, str]) -> list[str]:
    if not isinstance(value, list):
        return []
    return list(dict.fromkeys(key for item in value if (key := reference_key(item, choices))))


def skill_mentions(text: str, skills: dict[str, str]) -> list[str]:
    text = f" {phrase(text)} "
    matches = []
    for key, skill in skills.items():
        name = phrase(skill)
        if name and (position := text.find(f" {name} ")) >= 0:
            matches.append((position, key))
    return [key for _, key in sorted(matches)]


def required_skills(offer: str, skills: dict[str, str]) -> list[str]:
    heading = REQUIREMENTS_HEADING.search(offer)
    requirements = OTHER_OFFER_HEADING.split(offer[heading.end():], maxsplit=1)[0] if heading else offer
    return skill_mentions(requirements, skills)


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
        keys = [key for key in identifiers(group.get("names", group.get("ids")), skills) if key not in assigned]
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


def build_draft(facts: dict[str, str], plan: dict, note: str, offer: str = "") -> AdaptedDraft:
    skills, projects = candidate_entries(facts)
    tools = {*skills.values(), *(name for names in SKILL_CATEGORIES.values() for name in names)}
    focus = identifiers(plan.get("focus"), skills)
    relevant = required_skills(offer, skills)
    if relevant:
        focus = list(dict.fromkeys([*(key for key in focus if key in relevant), *relevant]))
    focus = focus[:3]
    vacancy_skills = {key: skills[key] for key in relevant}
    known = " ".join([facts.get(key, "") for key in
                      ("about", "academicTitle", "education", "experience", "projects", "skills", "certifications", "languages")]
                     + [note])
    about = verified_prose(plan.get("about"), known, tools, 720)
    if not facts.get("experience") and not EXPERIENCE_CLAIM.search(phrase(known)):
        about = " ".join(sentence for sentence in re.split(r"(?<=[.!?])\s+", about)
                         if not EXPERIENCE_CLAIM.search(phrase(sentence)))
    selected = {}
    rewritten_project = False
    for item in plan.get("projects", [])[:8]:
        if isinstance(item, str):
            reference, _, proposed = item.partition(" — ")
        elif isinstance(item, dict):
            reference = item.get("name") or item.get("title") or item.get("id")
            proposed = item.get("description")
        else:
            continue
        key = reference_key(reference, projects, project=True)
        if not key or key in selected:
            continue
        original = projects[key]
        title = project_title(original)
        if original == title and not PERSONAL_CONTRIBUTION.search(phrase(note)):
            if PERSONAL_CONTRIBUTION.search(phrase(plain_text(proposed, 345))):
                proposed = ""
        description = verified_prose(proposed, f"{original} {note}", tools, 345)
        project = f"{title} — {description}" if description and phrase(description) != phrase(title) else original
        rewritten = phrase(project) != phrase(original)
        if selected and vacancy_skills and not rewritten and not skill_mentions(original, vacancy_skills):
            continue
        selected[key] = project
        rewritten_project |= rewritten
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
