"""Construye un CV a partir de coincidencias entre la vacante y hechos confirmados."""

import re
from dataclasses import dataclass
from unicodedata import normalize

SKILL_LIST_WORDS = {"y", "e", "de", "en", "con", "manejo", "conocimiento", "conocimientos"}


def words(text: str) -> tuple[str, ...]:
    text = "".join(char for char in normalize("NFD", text.lower()) if not "\u0300" <= char <= "\u036f")
    return tuple(re.findall(r"[a-z0-9]+(?:[+#]+)?", text))


def phrase(text: str) -> str:
    return " ".join(words(text))


def contains(text: str, excerpt: str) -> bool:
    return bool(excerpt and f" {excerpt} " in f" {text} ")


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


def single_line(text: str, limit: int) -> str:
    return " ".join(text.split())[:limit].strip()


@dataclass(frozen=True)
class Criterion:
    quote: str
    kind: str
    skills: list[str]
    projects: list[str]
    accredited: bool


def checked_criteria(plan: dict, offer_text: str, facts: dict, skills: dict, projects: dict) -> list[Criterion]:
    result = []
    seen = set()
    vacancy = phrase(offer_text)
    evidence_fields = [phrase(facts.get(key, "")) for key in
                       ("education", "experience", "projects", "skills", "certifications", "languages")]
    for item in plan.get("criteria", [])[:18]:
        if not isinstance(item, dict) or not isinstance(item.get("quote"), str):
            continue
        quote = single_line(item["quote"], 280)
        target = phrase(quote)
        if target in seen or not contains(vacancy, target):
            continue
        seen.add(target)
        kind = "function" if item.get("kind") == "function" else "requirement"
        matched_skills = [key for key, skill in skills.items() if contains(target, phrase(skill))]
        evidence = phrase(item["evidence"]) if isinstance(item.get("evidence"), str) else ""
        # Un proyecto puede ser pertinente para una función sin acreditar por sí solo un requisito.
        selected = [key for key in identifiers(item.get("projectIds"), projects)
                    if contains(phrase(projects[key]), target)
                    or any(contains(phrase(projects[key]), phrase(skills[k])) for k in matched_skills)
                    or (len(evidence.split()) >= 2 and contains(phrase(projects[key]), evidence))]
        uncovered = target
        for key in sorted(matched_skills, key=lambda key: -len(phrase(skills[key]))):
            uncovered = re.sub(r"(?<!\S)" + re.escape(phrase(skills[key])) + r"(?!\S)", "", uncovered)
        # Una lista de herramientas puede estar acreditada. Los calificadores de nivel permanecen.
        accredited = (any(contains(source, target) for source in evidence_fields)
                      or bool(matched_skills and set(uncovered.split()) <= SKILL_LIST_WORDS))
        result.append(Criterion(quote, kind, matched_skills, selected, accredited))
    return result


def grouped_skills(plan: dict, selected: list[str], skills: dict) -> str:
    priority = {key: index for index, key in enumerate(selected)}
    groups = []
    assigned = set()
    for group in plan.get("skillGroups", [])[:16]:
        if not isinstance(group, dict) or not isinstance(group.get("label"), str):
            continue
        label = single_line(group["label"], 60).strip(": ")
        keys = [key for key in identifiers(group.get("skillIds"), skills) if key not in assigned]
        if label and keys:
            assigned.update(keys)
            groups.append((label, keys))
    for label, keys in (
        ("Habilidades relacionadas", [key for key in selected if key not in assigned]),
        ("Otras habilidades", [key for key in skills if key not in assigned and key not in priority]),
    ):
        if keys:
            groups.append((label, keys))
    groups.sort(key=lambda group: min(priority.get(key, len(priority)) for key in group[1]))
    return "\n".join(
        f"{label}: " + ", ".join(skills[key] for key in sorted(keys, key=lambda key: priority.get(key, len(priority))))
        for label, keys in groups
    )


def professional_profile(facts: dict, role: str, skills: list[str], project: str, interest: str) -> str:
    education = single_line(facts.get("education", "").split(" · ")[0], 120)
    education = education.rstrip(".")
    if phrase(education).startswith(("estudiante ", "egresado ", "egresada ", "bachiller ")):
        intro = f"{education}. "
    else:
        intro = f"Formación en {education}. " if education else ""
    if role:
        intro += f"Postulación a {role.rstrip('.')}."
    else:
        intro += "Candidatura para la vacante."
    if skills:
        intro += f" Cuento con conocimientos en {', '.join(skills[:4])} que puedo aplicar en el puesto."
    if project:
        name = single_line(project.split(" — ", 1)[0], 110).rstrip(".")
        intro += f" Entre mis proyectos académicos destaca «{name}»."
    interest_text = single_line(interest, 135).rstrip(".")
    if words(interest_text):
        if phrase(interest_text).startswith(("me interesa ", "me gustaria ", "quiero ", "busco ")):
            intro += f" {interest_text[0].upper()}{interest_text[1:]}"
        else:
            intro += f" Mi interés profesional se centra en «{interest_text}»"
        if not intro.endswith(("!", "?")):
            intro += "."
    return intro


@dataclass(frozen=True)
class AdaptedDraft:
    fields: dict[str, str]
    summary: str
    reply: str
    status: str


def build_draft(facts: dict, offer, plan: dict, interest: str) -> AdaptedDraft:
    skills, projects = candidate_entries(facts)
    criteria = checked_criteria(plan, f"{offer.title}\n{offer.description}", facts, skills, projects)
    selected_skills = list(dict.fromkeys(key for item in criteria for key in item.skills))
    selected_projects = list(dict.fromkeys(key for item in criteria for key in item.projects))
    missing = [item.quote for item in criteria if item.kind == "requirement" and not item.accredited]

    if not any(item.kind == "requirement" for item in criteria) or not (selected_skills or selected_projects):
        detail = (" No encontré evidencia suficiente para " + ", ".join(f"«{quote}»" for quote in missing[:4]) + ".") if missing else ""
        return AdaptedDraft(facts, "", "Preparé un borrador básico editable. Para completar la adaptación, "
                            "puedes compartir información más concreta sobre la vacante o tus proyectos."
                            + detail, "basic")

    selected_projects = selected_projects[:3]
    fields = {
        **facts,
        "skills": grouped_skills(plan, selected_skills, skills)[:3500],
        "projects": "\n".join(projects[key] for key in selected_projects) or facts.get("projects", ""),
    }
    role = single_line(offer.title, 100)
    overview = professional_profile(facts, role, [skills[key] for key in selected_skills],
                                    projects[selected_projects[0]] if selected_projects else "", interest)
    explanation = ["Tu CV adaptado está listo. Puedes editarlo antes de descargarlo."]
    if selected_skills:
        explanation.append(f"Prioricé {', '.join(skills[key] for key in selected_skills[:8])} "
                           "porque la vacante menciona esas habilidades.")
    else:
        explanation.append("Conservé las habilidades registradas. No identifiqué cuáles priorizar a partir de los requisitos analizados.")
    if selected_projects:
        links = []
        for key in selected_projects:
            related = next(item.quote for item in criteria if key in item.projects)
            links.append(f"{single_line(projects[key].split(' — ', 1)[0], 100)} por su relación con «{related}»")
        explanation.append("Seleccioné " + ", y ".join(links) + ".")
    elif projects:
        explanation.append("Conservé tus proyectos registrados porque ninguno se pudo vincular con claridad a la vacante.")
    explanation.append("El perfil profesional destaca "
                       + ("las habilidades coincidentes" if selected_skills else "los proyectos pertinentes")
                       + (" y tu interés profesional declarado." if interest else " para esta postulación."))
    explanation.append("No encontré evidencia suficiente en tu perfil para "
                       + ", ".join(f"«{quote}»" for quote in missing[:5]) + "."
                       if missing else "Los requisitos revisados tienen respaldo en tu perfil.")
    return AdaptedDraft(fields, overview, "\n\n".join(explanation)[:3500], "adapted")
