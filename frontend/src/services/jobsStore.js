// Caché en memoria de las últimas ofertas reales normalizadas.
// Permite que la vista de Comparativa encuentre vacantes seleccionadas
// en el Explorador aunque ya no estén en los datos de ejemplo (MOCK_JOBS).
let cachedJobs = [];

export function setCachedJobs(jobs) {
    cachedJobs = Array.isArray(jobs) ? jobs : [];
}

export function getCachedJobs() {
    return cachedJobs;
}

export function findCachedJob(id) {
    return cachedJobs.find((job) => job.id === id) || null;
}
