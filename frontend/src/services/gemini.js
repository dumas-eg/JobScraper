// Integración con la API de Google Gemini para el asistente de CV
// La clave se lee EXCLUSIVAMENTE de VITE_GEMINI_API_KEY (no hay configuración visible en el chat).
const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const PRIMARY_MODEL = "gemini-3.8-flash";
// 45 segundos: los modelos de razonamiento de Gemini necesitan más tiempo
const REQUEST_TIMEOUT_MS = 45000;

// Instrucción de sistema en español: asistente de carrera con flujo guiado de 4 pasos
const SYSTEM_PROMPT = `Eres el asistente de carrera universitario de la aplicación JobMatch. Guias al estudiante en un proceso GUIADO de 4 pasos para construir su CV adaptado a una oferta laboral. Siempre pides UNA cosa por mensaje.

Responde SIEMPRE en español. Sé cálido y conciso en "reply" (máximo 3 oraciones). Nunca inventes datos del estudiante; si falta información, pídela.

Proceso obligatorio (en orden, una etapa por respuesta):
1. Saluda al estudiante por su nombre y pídele su correo de contacto (y su perfil de LinkedIn opcional) para incluirlo en el CV.
2. Cuando tengas el correo, pídele sus habilidades clave, proyectos universitarios o experiencia laboral.
3. Cuando tengas esos datos, pídele que pegue el enlace de la oferta laboral (o el título/descripción) que copió desde el Explorador de Empleos con el botón "Copiar enlace", para adaptar el CV a ese rol.
4. Cuando tengas el enlace o la descripción de la oferta, redacta el CV completo, establece cvReady en true y ofrece ajustes puntuales.

Reglas del estado:
- "stage" = etapa actual (1 a 4), es decir, lo que acabas de pedir o acabas de recibir.
- "cvReady" = true SOLO desde la etapa 4 cuando el CV esté completo; antes siempre false.
- Rellena el objeto "cv" progresivamente con lo que el estudiante te dé (campos: fullName, email, linkedin, education, experience, projects, todos strings; "skills" es un string con habilidades separadas por comas). No cambies campos que aún no te haya dado.
- "education" debe mantener el formato "Carrera - Universidad - Ciclo" (por ejemplo "Ingeniería de Sistemas - UTP 8vo ciclo").
- En la etapa 4, "cv" debe quedar completo y alineado con la oferta (experiencia/proyectos destacando lo relevante del rol).

Debes responder EXCLUSIVAMENTE con un objeto JSON válido, sin markdown y sin texto adicional, con esta forma exacta:
{
  "reply": "mensaje para el chat en español",
  "stage": 1,
  "cvReady": false,
  "cv": {
    "fullName": "",
    "email": "",
    "linkedin": "",
    "education": "",
    "experience": "",
    "projects": "",
    "skills": ""
  }
}`;

// Lee la clave de API solo desde variables de entorno de Vite.
// trim() elimina espacios/saltos de línea accidentales del .env para que
// nunca rompan la autenticación.
export function getGeminiApiKey() {
    return (import.meta.env.VITE_GEMINI_API_KEY || "").trim();
}

// Extrae el JSON de la respuesta aunque venga con fences de markdown
function parseGeminiJson(text) {
    try {
        return JSON.parse(text);
    } catch {
        // Continuar con limpieza
    }
    const cleaned = text
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
    try {
        return JSON.parse(cleaned);
    } catch {
        // Continuar con búsqueda de bloques {...}
    }
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
        try {
            return JSON.parse(cleaned.slice(start, end + 1));
        } catch {
            // Continuar al error final
        }
    }
    throw new Error("No se pudo interpretar la respuesta de Gemini. Intenta de nuevo.");
}

// Consulta GET ${API_BASE}?key=... (con clave también en el header
// x-goog-api-key para claves AIza... y AQ... de Google AI Studio) y devuelve
// un modelo disponible que soporta generateContent, prefiriendo variantes
// "flash-lite" y luego "flash". Se usa cuando el modelo principal falla.
async function listAvailableFlashModel({ apiKey, signal }) {
    let res;
    try {
        res = await fetch(`${API_BASE}?key=${encodeURIComponent(apiKey)}`, {
            method: "GET",
            headers: { "x-goog-api-key": apiKey },
            signal,
        });
    } catch (err) {
        if (err?.name === "AbortError") {
            const timeoutErr = new Error(
                "Gemini tardó demasiado en responder (más de 45 segundos). Revisa tu conexión e intenta de nuevo."
            );
            timeoutErr.isTimeout = true;
            throw timeoutErr;
        }
        throw new Error("No se pudo consultar la lista de modelos de Gemini.");
    }
    if (!res.ok) {
        const err = new Error(`HTTP_${res.status}`);
        err.status = res.status;
        try {
            const body = await res.json();
            err.apiMessage = body?.error?.message || "";
        } catch {
            // Respuesta sin cuerpo JSON
        }
        throw err;
    }

    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];
    const usable = models
        .map((m) => String(m?.name || "").replace(/^models\//, ""))
        .filter((name, idx) => {
            const original = models[idx];
            const methods = original?.supportedGenerationMethods;
            return (
                name &&
                Array.isArray(methods) &&
                methods.includes("generateContent")
            );
        });
    if (usable.length === 0) {
        throw new Error(
            "No se encontró ningún modelo de Gemini disponible para generateContent."
        );
    }
    // Preferir flash-lite, luego cualquier flash, luego otro modelo disponible
    return (
        usable.find((name) => name.includes("flash-lite")) ||
        usable.find((name) => name.includes("flash")) ||
        usable[0]
    );
}

// Realiza UNA petición a generateContent con timeout de 45 segundos.
// La clave viaja SIEMPRE en el header x-goog-api-key y también en ?key=,
// para que las claves AIza... y AQ... de Google AI Studio autentiquen bien.
async function fetchGeminiOnce({ apiKey, model, payload, signal }) {
    const url = `${API_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let res;
    try {
        res = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(payload),
            signal,
        });
    } catch (err) {
        if (err?.name === "AbortError") {
            const timeoutErr = new Error(
                "Gemini tardó demasiado en responder (más de 45 segundos). Revisa tu conexión e intenta de nuevo."
            );
            timeoutErr.isTimeout = true;
            throw timeoutErr;
        }
        throw new Error("No se pudo conectar con Gemini. Revisa tu conexión e inténtalo de nuevo.");
    }

    if (!res.ok) {
        // Conserva el status y el error.message EXACTO que devuelve Google
        // (se usa luego en "Error de Gemini (${status}): ${apiMessage}")
        const err = new Error(`HTTP_${res.status}`);
        err.status = res.status;
        try {
            const body = await res.json();
            err.apiMessage = body?.error?.message || "";
        } catch {
            // Respuesta sin cuerpo JSON
        }
        throw err;
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (!text.trim()) {
        throw new Error("Gemini no devolvió una respuesta válida. Intenta de nuevo.");
    }
    return text;
}

// Envía el historial del chat + estado actual del CV a Gemini.
// Modelo principal: gemini-3.8-flash. Si falla (404, timeout o cualquier error),
// se consulta GET ${API_BASE}?key=... para descubrir automáticamente un modelo
// disponible con generateContent (prefiriendo "flash-lite" y luego "flash")
// y se reintenta con él. No hay modelos de respaldo codificados en el código.
// Cada petición tiene un AbortController con timeout de 45 segundos.
// Devuelve { reply, stage, cvReady, cv }: stage/cvReady son null cuando el modelo no los envía.
export async function sendCvChatMessage({
    apiKey,
    messages,
    currentCv,
    stage = 1,
    cvReady = false,
}) {
    const key = (apiKey || getGeminiApiKey() || "").trim();
    if (!key) {
        throw new Error(
            "No se encontró la clave de API de Gemini. Configura la variable VITE_GEMINI_API_KEY en el servidor."
        );
    }

    // Construye "contents" según el esquema oficial Gemini v1beta:
    // - SIEMPRE inicia con role "user" (el saludo inicial del asistente se
    //   fusiona u omite para no empezar la conversación con role "model")
    // - solo turnos con texto real (sin partes de texto vacías)
    // - turnos consecutivos del mismo rol se fusionan en uno solo
    const buildContents = () => {
        const turns = [
            {
                role: "user",
                text: `Estado actual de la conversación:\n- Etapa del proceso: ${stage}\n- Borrador de CV listo: ${cvReady ? "sí" : "no"}\n- Datos del CV hasta ahora:\n${JSON.stringify(
                    currentCv,
                    null,
                    2
                )}`,
            },
        ];
        for (const m of messages) {
            const text = String(m?.text ?? "").trim();
            if (!text) continue;
            const role = m.sender === "user" ? "user" : "model";
            const prev = turns[turns.length - 1];
            if (prev.role === role) {
                prev.text = `${prev.text}\n\n${text}`;
            } else {
                turns.push({ role, text });
            }
        }
        // Garantía explícita: el primer turno SIEMPRE es "user"
        if (turns[0].role !== "user") {
            turns.unshift({ role: "user", text: "Continúa con mi CV." });
        }
        return turns.map(({ role, text }) => ({ role, parts: [{ text }] }));
    };

    // generationConfig mínimo soportado por TODOS los modelos: solo temperature.
    // Se eliminaron thinkingConfig (provoca "Request contains an invalid argument"
    // en modelos sin thinking budgets) y responseMimeType: el JSON se parsea de
    // todas formas con parseGeminiJson (incluye limpieza de fences ```json).
    const contents = buildContents();
    const generationConfig = { temperature: 0.7 };

    // Cola de modelos a intentar: principal primero. Si falla (404, timeout o
    // cualquier error) se descubre un modelo disponible vía GET /v1beta/models
    const queue = [PRIMARY_MODEL];
    const tried = new Set();
    let lastError = null;
    let discoveredModel = null;

    // Descubre (una sola vez) un modelo disponible vía GET /v1beta/models
    const discoverModel = async () => {
        if (discoveredModel) return discoveredModel;
        try {
            const listController = new AbortController();
            const listTimer = setTimeout(() => listController.abort(), REQUEST_TIMEOUT_MS);
            try {
                discoveredModel = await listAvailableFlashModel({
                    apiKey: key,
                    signal: listController.signal,
                });
            } finally {
                clearTimeout(listTimer);
            }
        } catch {
            discoveredModel = null;
        }
        return discoveredModel;
    };

    while (queue.length > 0) {
        const model = queue.shift();
        if (!model || tried.has(model)) continue;
        tried.add(model);

        const payload = {
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents,
            generationConfig,
        };

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            const text = await fetchGeminiOnce({ apiKey: key, model, payload, signal: controller.signal });
            const parsed = parseGeminiJson(text);
            const reply =
                typeof parsed.reply === "string" && parsed.reply.trim()
                    ? parsed.reply.trim()
                    : "Listo, he revisado tu mensaje.";
            const cv = parsed.cv && typeof parsed.cv === "object" ? parsed.cv : {};
            const newStage =
                Number.isInteger(parsed.stage) && parsed.stage >= 1 && parsed.stage <= 4
                    ? parsed.stage
                    : null;
            const newCvReady = typeof parsed.cvReady === "boolean" ? parsed.cvReady : null;
            return { reply, stage: newStage, cvReady: newCvReady, cv };
        } catch (err) {
            lastError = err;
            // Cualquier fallo (404, timeout, red, 5xx…): descubrir un modelo
            // disponible (flash-lite > flash > otro) y reintentar con él
            const discovered = await discoverModel();
            if (discovered && !tried.has(discovered)) {
                queue.push(discovered);
            }
            continue;
        } finally {
            clearTimeout(timer);
        }
    }

    // Mapear el último error conservando el mensaje EXACTO de Google API
    const err = lastError;
    if (err?.isTimeout) {
        throw new Error(
            "Gemini tardó demasiado en responder (más de 45 segundos). Revisa tu conexión e intenta de nuevo."
        );
    }
    if (typeof err?.status === "number") {
        // Adjunta el error.message real devuelto por Google (no se enmascara)
        const detail = err.apiMessage || "";
        if (detail) {
            throw new Error(`Error de Gemini (${err.status}): ${detail}`);
        }
        if (err.status === 400 || err.status === 403) {
            throw new Error(
                "La clave de API de Gemini no es válida o no tiene permisos. Verifica VITE_GEMINI_API_KEY."
            );
        }
        throw new Error("No se pudo obtener respuesta de Gemini. Intenta de nuevo.");
    }
    throw err || new Error("Ocurrió un error inesperado con Gemini. Intenta de nuevo.");
}
