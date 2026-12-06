import json
import os
from contextlib import closing, contextmanager


class DatabaseUnavailable(RuntimeError):
    pass


@contextmanager
def get_cursor():
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        raise DatabaseUnavailable("Esta función requiere configurar DATABASE_URL en backend/.env.")

    try:
        import psycopg2
    except ImportError as exc:
        raise DatabaseUnavailable("Instala las dependencias opcionales de PostgreSQL.") from exc

    try:
        with closing(psycopg2.connect(database_url, connect_timeout=5)) as conn:
            with conn, conn.cursor() as cursor:
                yield cursor
    except psycopg2.Error as exc:
        raise DatabaseUnavailable("No se pudo usar PostgreSQL. Revisa la conexión y los permisos.") from exc


# Crea la tabla 'jobs' en la base de datos si aún no existe
def create_table():
    """Crea la tabla jobs si no existe."""
    with get_cursor() as cur:
        cur.execute("""
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                source TEXT,
                title TEXT,
                company TEXT,
                location TEXT,
                salary_min INTEGER,
                salary_max INTEGER,
                modality TEXT,
                summary TEXT,
                url TEXT,
                score INTEGER,
                score_breakdown JSONB,
                query TEXT,
                created_at TIMESTAMP DEFAULT NOW()
            );
        """)


# Inserta o actualiza las ofertas de empleo en la base de datos
def save_jobs(jobs: list[dict], query: str):
    """Guarda lista de ofertas. Ignora duplicados por ID."""
    with get_cursor() as cur:
        for job in jobs:
            cur.execute("""
                INSERT INTO jobs (
                    id, source, title, company, location,
                    salary_min, salary_max, modality, summary,
                    url, score, score_breakdown, query
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (id) DO UPDATE SET
                    score = EXCLUDED.score,
                    score_breakdown = EXCLUDED.score_breakdown;
            """, (
                job.get("id"),
                job.get("source"),
                job.get("title"),
                job.get("company"),
                job.get("location"),
                job.get("salary", {}).get("min"),
                job.get("salary", {}).get("max"),
                job.get("modality"),
                job.get("summary"),
                job.get("url"),
                job.get("score"),
                json.dumps(job.get("score_breakdown", {})),
                query,
            ))


# Recupera todas las ofertas de la base de datos ordenadas por puntuación (score)
def get_all_jobs() -> list[dict]:
    """Retorna todas las ofertas guardadas."""
    with get_cursor() as cur:
        cur.execute("SELECT * FROM jobs ORDER BY score DESC;")
        rows = cur.fetchall()
        cols = [description[0] for description in cur.description]
    return [dict(zip(cols, row)) for row in rows]
