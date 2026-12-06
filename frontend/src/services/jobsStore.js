// Conserva las ofertas recientes para poder compararlas entre búsquedas.
const recentJobs = new Map();
const MAX_CACHED_JOBS = 300;

export function setCachedJobs(jobs) {
    for (const job of jobs) {
        recentJobs.delete(job.id);
        recentJobs.set(job.id, job);
    }
    while (recentJobs.size > MAX_CACHED_JOBS) {
        recentJobs.delete(recentJobs.keys().next().value);
    }
}

export function findCachedJob(id) {
    return recentJobs.get(id) || null;
}
