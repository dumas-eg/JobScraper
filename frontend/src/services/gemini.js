import { api } from "./api";

export const CV_MESSAGE_LIMIT = 40000;

export async function sendCvChatMessage(conversation, signal) {
    try {
        const { data } = await api.post("/cv/chat", conversation, { signal, timeout: 255000 });
        return data;
    } catch (error) {
        if (signal.aborted) throw error;
        const detail = error.response?.data?.detail;
        const failure = new Error(typeof detail === "string" ? detail :
            error.code === "ECONNABORTED"
                ? "El servidor tardó demasiado. Puedes reintentar sin perder la conversación."
                : "No se pudo obtener respuesta del asistente. Revisa la conexión y vuelve a intentar.");
        if (error.response?.data && Object.hasOwn(error.response.data, "offer")) {
            failure.offer = error.response.data.offer;
            failure.awaitingDescription = error.response.data.awaitingDescription;
        }
        if (error.response?.status === 429) {
            const seconds = Number(error.response.headers?.["retry-after"]);
            failure.retryAfter = Number.isFinite(seconds) && seconds > 0 ? seconds : 20;
        }
        throw failure;
    }
}
