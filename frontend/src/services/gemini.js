import { api } from "./api";

export async function sendCvChatMessage(conversation, signal) {
    try {
        const { data } = await api.post("/cv/chat", conversation, { signal });
        return data;
    } catch (error) {
        if (signal.aborted) throw error;
        const detail = error.response?.data?.detail;
        throw new Error(typeof detail === "string" ? detail :
            "No se pudo obtener respuesta del asistente. Revisa la conexión y vuelve a intentar.");
    }
}
