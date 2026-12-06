import test from "node:test";
import assert from "node:assert/strict";
import { matchesExplorerSearch, portalSearch } from "../src/utils/explorerSearch.js";
import { buildProfilePayload } from "../src/services/api.js";

const criteria = {
    puesto: "Prácticas", localidad: "Lima", facultad: "Ingeniería y Tecnología",
    carrera: "Ingeniería de Sistemas",
};
const industrial = { ...criteria, carrera: "Ingeniería Industrial" };
const job = (title, details, contract = "Prácticas") => ({ title, location: "Lima", details, contract });

test("búsqueda inicial contextual y selección múltiple sin restricción a prácticas", () => {
    assert.equal(portalSearch(criteria, ["Prácticas"]).query, "practicas sistemas");
    assert.equal(portalSearch(industrial, ["Prácticas"]).query, "practicas industrial");
    assert.equal(portalSearch({ ...criteria, carrera: "" }, []).query, "practicas ingenieria");
    const software = { ...criteria, puesto: "Desarrollo de software" };
    assert.equal(portalSearch(software, ["Prácticas"]).query, "practicas desarrollo de software");
    assert.equal(portalSearch(software, ["Freelance", "Prácticas"]).query, "desarrollo de software");
    assert.equal(portalSearch({ ...criteria, puesto: "Practicante TI" }, ["Prácticas"]).query, "practicante ti");
});

test("Sistemas, Industrial, carreras afines y requisitos abreviados", () => {
    const jobs = [
        job("Practicante de producción", "Estudiante de Ingeniería Industrial. Manejo de sistemas de gestión y software."),
        job("Practicante de soporte TI", "Estudiantes de Ing. de Sistemas."),
        job("Becario de desarrollo", "Ingeniería de Software o carreras afines."),
        job("Practicante de análisis", "Estudiante de Ingeniería Industrial, Sistemas o carreras afines."),
        job("Becario de operaciones", "Mejora continua y logística."),
        job("Práctica profesional", "Jornada de tiempo completo.", "Tiempo completo"),
    ];
    const matches = (choice) => jobs.map((offer) => matchesExplorerSearch(offer, choice));
    assert.deepEqual(matches({ ...criteria, puesto: "practicas" }), [false, true, true, true, false, false]);
    assert.deepEqual(matches(industrial), [true, false, false, true, true, false]);
});

test("conserva títulos equivalentes y términos específicos de software", () => {
    const criteriaForSoftware = { ...criteria, puesto: "Desarrollo de software" };
    assert.equal(matchesExplorerSearch(job("Desarrollador de software", ""), criteriaForSoftware), true);
    assert.equal(matchesExplorerSearch(job("Practicante de control de software", ""), criteriaForSoftware), false);
});

test("el perfil se prepara sin el puesto ni la localidad buscada", () => {
    const profile = buildProfilePayload({ career: "Ingeniería de Sistemas", location: "Callao", skills: ["Python"] }, industrial);
    assert.equal(profile.title, "Ingeniería de Sistemas");
    assert.equal(profile.location, "Callao");
    assert.deepEqual(profile.keywords, ["Python"]);
    assert.equal(buildProfilePayload({ title: "Analista", career: "Ingeniería de Sistemas" }).title, "Analista");
});

test("una vacante de otras facultades puede coincidir por su especialidad", () => {
    const business = { ...criteria, facultad: "Negocios y Economía", carrera: "Contabilidad" };
    assert.equal(matchesExplorerSearch(job("Prácticas de auditoría contable", ""), business), true);
    assert.equal(matchesExplorerSearch(job("Prácticas de análisis financiero", ""), business), false);
});
