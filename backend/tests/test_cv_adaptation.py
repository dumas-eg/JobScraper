import copy
import unittest

from backend.api.cv_adaptation import build_draft
from backend.api.cv_offers import Vacancy


class TestAdaptationEvidence(unittest.TestCase):
    def test_other_career_uses_domain_categories_and_confirmed_project(self):
        facts = {
            "fullName": "Elena Ejemplo", "education": "Nutrición",
            "skills": "Antropometría, Excel, Educación alimentaria",
            "projects": "Taller comunitario — Preparé materiales de educación alimentaria",
        }
        offer = Vacancy(source="manual", title="Prácticas de nutrición comunitaria",
                        description="Requisitos: antropometría y licencia profesional. "
                                    "Funciones: capacitar en educación alimentaria.")
        plan = {
            "criteria": [
                {"quote": "antropometría", "kind": "requirement"},
                {"quote": "licencia profesional", "kind": "requirement"},
                {"quote": "capacitar en educación alimentaria", "kind": "function", "projectIds": ["P1"]},
                {"quote": "cirugía clínica", "kind": "requirement"},
            ],
            "skillGroups": [
                {"label": "Evaluación nutricional", "skillIds": ["H1"]},
                {"label": "Intervención comunitaria", "skillIds": ["H3", "H4"]},
                {"label": "Herramientas de registro", "skillIds": ["H2", "H1"]},
            ],
        }
        before = copy.deepcopy(facts)
        result = build_draft(facts, offer, plan, "Nutrición comunitaria")
        self.assertEqual(result.status, "adapted")
        self.assertIn("Evaluación nutricional: Antropometría", result.fields["skills"])
        self.assertEqual(result.fields["skills"].count("Antropometría"), 1)
        self.assertEqual(result.fields["projects"], facts["projects"])
        self.assertIn("licencia profesional", result.reply)
        self.assertNotIn("licencia profesional", result.summary)
        self.assertNotIn("cirugía clínica", result.reply)
        self.assertEqual(facts, before)

    def test_incomplete_profile_and_partial_plan_stay_basic(self):
        facts = {"fullName": "María Ejemplo", "education": "Derecho"}
        offer = Vacancy(source="manual", description="Requisitos: inglés avanzado y prácticas en litigación.")
        plan = {"criteria": [{"quote": "inglés avanzado", "kind": "requirement"}],
                "skillGroups": [{"label": "Idiomas", "skillIds": ["H1"]}]}
        for analysis in (plan, {"skillGroups": []}, {}):
            result = build_draft(facts, offer, analysis, "")
            self.assertEqual(result.status, "basic")
            self.assertEqual(result.fields, facts)
            self.assertEqual(result.summary, "")
        self.assertIn("inglés avanzado", build_draft(facts, offer, plan, "").reply)

    def test_unrelated_project_and_similar_skill_do_not_accredit_requirement(self):
        facts = {"fullName": "Eva Ejemplo", "skills": "Java, Excel", "projects": "Feria de ciencias"}
        offer = Vacancy(source="manual", description="Requisitos: JavaScript y Excel avanzado.")
        plan = {"criteria": [
            {"quote": "JavaScript", "projectIds": ["P1"], "evidence": "Desarrollé el portal en JavaScript"},
            {"quote": "Excel avanzado"},
        ]}
        result = build_draft(facts, offer, plan, "")
        self.assertEqual(result.status, "adapted")
        self.assertIn("Prioricé Excel porque la vacante menciona esas habilidades.", result.reply)
        self.assertIn("«JavaScript», «Excel avanzado»", result.reply)
        self.assertNotIn("JavaScript", result.summary)
        self.assertNotIn("Feria de ciencias", result.summary)
