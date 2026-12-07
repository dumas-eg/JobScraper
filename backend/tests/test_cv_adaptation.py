import unittest

from backend.api.cv_adaptation import build_draft


class TestAdaptation(unittest.TestCase):
    def test_conceptual_project_match_and_categories_for_another_career(self):
        facts = {
            "fullName": "Elena Ejemplo", "education": "Nutrición",
            "skills": "Antropometría, Excel, Educación alimentaria",
            "projects": "Taller comunitario — Preparé materiales de educación alimentaria",
        }
        plan = {
            "about": "Me apoyo en mi formación en Nutrición y en educación alimentaria para preparar actividades comprensibles en espacios comunitarios.",
            "projects": [{"id": "P1", "description": "Preparé materiales para una actividad de educación alimentaria en la comunidad."}],
            "skills": [{"label": "Intervención comunitaria", "ids": ["H3", "H99"]},
                       {"label": "Evaluación nutricional", "ids": ["H1", "H3"]}],
            "focus": ["H3"],
        }
        draft = build_draft(facts, plan, "")
        self.assertEqual(draft.status, "adapted")
        self.assertTrue(draft.fields["skills"].startswith("Intervención comunitaria: Educación alimentaria"))
        self.assertEqual(draft.fields["skills"].count("Educación alimentaria"), 1)
        self.assertIn("para una actividad", draft.fields["projects"])
        self.assertNotIn("para una actividad", facts["projects"])

    def test_unconfirmed_projects_tools_and_metrics_are_ignored(self):
        facts = {"projects": "Sistema de reservas", "skills": "Python, SQL"}
        note = "Creé un formulario en el sistema de reservas."
        plan = {"about": "Experta en Python y Docker", "focus": ["H99"], "projects": [
            {"id": "P99", "description": "Proyecto inventado"},
            {"id": "P1", "description": "Aumenté en 20% la conversión usando Git."},
        ]}
        draft = build_draft(facts, plan, note)
        self.assertEqual(draft.status, "basic")
        self.assertEqual(draft.fields["projects"], facts["projects"])
        self.assertEqual(draft.fields["about"], "")
        self.assertIn("Bases de datos: SQL", draft.fields["skills"])
        self.assertNotIn("Git", draft.fields["skills"])
        unsupported = {"projects": [{"id": "P1", "description": "Implementé una integración con pagos electrónicos."}]}
        self.assertEqual(build_draft(facts, unsupported, "").fields["projects"], facts["projects"])

    def test_valid_partial_description_is_kept_even_when_about_is_missing(self):
        facts = {"projects": "Sistema de reservas", "skills": ""}
        plan = {"projects": [{"id": "P1", "description": "Proyecto académico orientado a la gestión de reservas."}]}
        result = build_draft(facts, plan, "")
        self.assertEqual(result.status, "adapted")
        self.assertEqual(result.fields["projects"],
                         "Sistema de reservas — Proyecto académico orientado a la gestión de reservas.")

    def test_incomplete_profile_can_produce_an_editable_basic_draft(self):
        facts = {"fullName": "Sara Ejemplo", "education": "Historia"}
        for plan in ({}, {"skills": [{"label": "Herramientas", "ids": ["H1"]}], "focus": ["H1"]}):
            result = build_draft(facts, plan, "")
            self.assertEqual(result.status, "basic")
            self.assertEqual(result.fields["education"], facts["education"])
            self.assertIn("reintentar", result.reply)
