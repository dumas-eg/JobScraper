"""Convierte la respuesta de Gemini en campos editables del CV."""

import json
import re
from dataclasses import dataclass, field
from unicodedata import normalize

from backend.api.cv_gemini import BLOCKED, GeminiFailure, safe_finish

FIELD_LIMITS = {
    "fullName": 3500, "email": 3500, "linkedin": 3500, "education": 3500,
    "experience": 6000, "projects": 6000, "skills": 3500, "certifications": 3500, "languages": 3500,
}
DRAFT_SECTIONS = {"education", "experience", "projects", "skills", "certifications", "languages"}
ALIASES = {
    "fullname": "fullName", "nombre": "fullName", "nombrecompleto": "fullName",
    "email": "email", "correo": "email", "linkedin": "linkedin",
    "education": "education", "educacion": "education", "formacion": "education",
    "experience": "experience", "experiencia": "experience", "experiencialaboral": "experience",
    "projects": "projects", "proyectos": "projects", "proyectosacademicos": "projects",
    "skills": "skills", "habilidades": "skills", "habilidadestecnicas": "skills",
    "certifications": "certifications", "certificaciones": "certifications",
    "languages": "languages", "idiomas": "languages",
}
ENTRY_FIELDS = {
    "name", "nombre", "title", "titulo", "role", "cargo", "company", "empresa", "degree", "carrera",
    "institution", "institucion", "university", "universidad", "date", "fecha", "description",
    "descripcion", "summary", "resumen", "technologies", "tecnologias", "highlights", "responsabilidades",
    "responsibilities", "language", "idioma", "level", "nivel",
}
SECTION_SCHEMA = {"type": "OBJECT", "properties": {key: {"type": "STRING"} for key in FIELD_LIMITS}}
TEXT = {"type": "STRING"}
TEXT_LIST = {"type": "ARRAY", "items": TEXT}
INTAKE_SCHEMA = {"type": "OBJECT", "properties": {"reply": TEXT, "cv": SECTION_SCHEMA, "interest": TEXT}}
ADAPTATION_SCHEMA = {"type": "OBJECT", "properties": {
    "criteria": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
        "quote": TEXT, "kind": TEXT, "evidence": TEXT, "projectIds": TEXT_LIST,
    }}},
    "skillGroups": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
        "label": TEXT, "skillIds": TEXT_LIST,
    }}},
}}


@dataclass(frozen=True)
class GeminiContent:
    reply: str
    fields: dict[str, str]
    reason: str
    plan: dict[str, list] = field(default_factory=dict)
    interest: str = ""


def canonical_key(value: str) -> str:
    return re.sub(r"[^a-z]", "", normalize("NFD", value).lower())


def field_text(value: object, delimiter: str = "\n", depth: int = 0) -> str:
    if isinstance(value, str):
        return value.strip()
    if depth >= 3:
        return ""
    if isinstance(value, list):
        return delimiter.join(filter(None, (field_text(entry, delimiter, depth + 1) for entry in value)))
    if isinstance(value, dict):
        return " · ".join(filter(None, (
            field_text(entry, ", ", depth + 1) for key, entry in value.items()
            if canonical_key(key) in ENTRY_FIELDS
        )))
    return ""


def read_content(data: object, *, draft: bool) -> GeminiContent:
    body = data if isinstance(data, dict) else {}
    feedback = body.get("promptFeedback")
    block_reason = feedback.get("blockReason") if isinstance(feedback, dict) else None
    if isinstance(block_reason, str) and block_reason not in {"", "BLOCK_REASON_UNSPECIFIED"}:
        raise GeminiFailure("blocked", reason="prompt_blocked")

    candidates = body.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        raise GeminiFailure("incomplete", reason="missing_candidates")
    failure = GeminiFailure("incomplete", reason="invalid_candidate")
    for candidate in candidates:
        if not isinstance(candidate, dict):
            continue
        finish = safe_finish(candidate.get("finishReason"))
        if finish in BLOCKED:
            failure = GeminiFailure("blocked", reason="candidate_blocked")
            continue
        content = candidate.get("content")
        parts = content.get("parts", []) if isinstance(content, dict) else []
        if not isinstance(parts, list):
            parts = []
        text = "".join(part["text"] for part in parts if isinstance(part, dict) and not part.get("thought")
                       and isinstance(part.get("text"), str)).strip()
        if not text:
            failure = GeminiFailure("incomplete", reason="token_limit_without_text" if finish == "MAX_TOKENS" else "no_visible_text")
            continue
        try:
            raw = json.loads(text)
            reason = "json"
        except (ValueError, RecursionError):
            # Recupera el objeto completo desde Markdown o prosa. Nunca intenta
            # rescatar llaves anidadas de una respuesta cortada a mitad.
            start = text.find("{")
            try:
                if start < 0 or text.lstrip().startswith("["):
                    raise ValueError
                raw, _ = json.JSONDecoder().raw_decode(text[start:])
                reason = "embedded_json"
            except (ValueError, RecursionError):
                if not draft and start < 0 and finish in {"STOP", "none", "FINISH_REASON_UNSPECIFIED"}:
                    return GeminiContent(reply=text[:3500], fields={}, reason="intake_plain_text")
                failure = GeminiFailure("incomplete", reason="truncated_json" if finish == "MAX_TOKENS" else "invalid_json")
                continue

        if not isinstance(raw, dict):
            failure = GeminiFailure("incomplete", reason="json_not_object")
            continue
        section_values = raw.get("cv")
        if not isinstance(section_values, dict):
            section_values = raw
        fields = {}
        for key, value in section_values.items():
            field = ALIASES.get(canonical_key(key))
            if field:
                formatted = field_text(value, ", " if field in {"skills", "languages"} else "\n")
                if formatted:
                    fields[field] = formatted[:FIELD_LIMITS[field]]
        reply = raw.get("reply")
        reply = reply.strip()[:3500] if isinstance(reply, str) else ""
        interest = raw.get("interest")
        interest = interest.strip()[:400] if not draft and isinstance(interest, str) else ""
        plan = {key: raw[key] for key in ADAPTATION_SCHEMA["properties"]
                if draft and isinstance(raw.get(key), list)}
        if draft and not (plan or fields.keys() & DRAFT_SECTIONS):
            failure = GeminiFailure("incomplete", reason="no_draft_sections")
            continue
        if not plan and not fields and not reply and not interest:
            failure = GeminiFailure("incomplete", reason="no_recognized_fields")
            continue
        return GeminiContent(reply, fields, reason, plan, interest)
    raise failure
