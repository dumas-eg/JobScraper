import { useState, useRef, useMemo, useEffect } from "react";
import { ChatPanel } from "../components/cv/ChatPanel";
import { CvPreviewPanel } from "../components/cv/CvPreviewPanel";
import { sendCvChatMessage } from "../services/gemini";
import { useUser } from "../context/UserContext";

// Saludo inicial guiado por el nombre del usuario (paso 1: correo de contacto)
function buildInitialMessage(user) {
    const name = user?.firstName ? ` ${user.firstName}` : "";
    return {
        id: 1,
        sender: "assistant",
        text: `¡Hola${name}! Soy tu asistente de carrera. Para empezar a armar tu CV, ¿cuál es tu correo de contacto? (Si quieres, agrega también tu perfil de LinkedIn.)`,
    };
}

// Campos del contrato de Gemini (todas strings)
const CV_FIELDS = ["fullName", "email", "linkedin", "education", "experience", "projects", "skills"];

// Construye el borrador inicial del CV a partir del perfil real del usuario.
// Solo nombre y educación vienen del perfil; el resto se recolecta en el chat.
function buildDefaultCv(user) {
    const fullName = user
        ? `${user.firstName || ""} ${user.lastName || ""}`.trim()
        : "";
    const education = user
        ? [user.career, user.university, user.cycle].filter(Boolean).join(" - ")
        : "";
    return {
        fullName,
        email: "",
        linkedin: "",
        education,
        experience: "",
        projects: "",
        skills: "",
    };
}

// Vista 2: Asistente de CV con IA conectado a Google Gemini (chat 40% + documento 60%)
// Flujo guiado de 4 pasos: contacto → habilidades/experiencia → enlace de la oferta → CV listo.
export function CvAssistant() {
    const { user } = useUser();
    const [messages, setMessages] = useState(() => [buildInitialMessage(user)]);
    const [cv, setCv] = useState(() => buildDefaultCv(user));
    const [stage, setStage] = useState(1);
    const [cvReady, setCvReady] = useState(false);
    const [sending, setSending] = useState(false);
    const idRef = useRef(2);

    // Clave de sincronización: solo actualiza el borrador cuando cambia el perfil
    const userKey = useMemo(
        () =>
            user
                ? [user.firstName, user.lastName, user.university, user.cycle, user.career].join("|")
                : "anon",
        [user]
    );

    // Sincroniza nombre/educación desde el perfil solo si siguen vacíos
    // (no pisa ediciones del usuario ni de la IA).
    useEffect(() => {
        const defaults = buildDefaultCv(user);
        setCv((prev) => {
            const next = { ...prev };
            if (!prev.fullName.trim() && defaults.fullName) {
                next.fullName = defaults.fullName;
            }
            if (!prev.education.trim() && defaults.education) {
                next.education = defaults.education;
            }
            return next;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userKey]);

    const nextId = () => idRef.current++;

    const appendMessage = (sender, text) => {
        setMessages((prev) => [...prev, { id: nextId(), sender, text }]);
    };

    // Envía el mensaje del usuario a Gemini y actualiza chat + CV + etapa.
    // El servicio aplica timeout de 15 s; el finally garantiza que sending siempre se resetee.
    const handleSend = async (text) => {
        const trimmed = text.trim();
        if (!trimmed || sending) return;

        const userMsg = { id: nextId(), sender: "user", text: trimmed };
        const nextMessages = [...messages, userMsg];
        setMessages(nextMessages);
        setSending(true);

        try {
            const { reply, stage: newStage, cvReady: newCvReady, cv: cvUpdates } =
                await sendCvChatMessage({
                    messages: nextMessages,
                    currentCv: cv,
                    stage,
                    cvReady,
                });
            appendMessage("assistant", reply);

            // Estado del flujo guiado (si el modelo no los envía, se conserva el actual)
            if (newStage) setStage(newStage);
            if (typeof newCvReady === "boolean") setCvReady(newCvReady);

            // Actualización dinámica del borrador en tiempo real
            if (cvUpdates && typeof cvUpdates === "object") {
                setCv((prev) => {
                    const updated = { ...prev };
                    for (const field of CV_FIELDS) {
                        const val = cvUpdates[field];
                        if (typeof val === "string" && val.trim()) {
                            updated[field] = val.trim();
                        }
                    }
                    return updated;
                });
            }
        } catch (err) {
            appendMessage(
                "assistant",
                err?.message || "Ocurrió un error al conectar con Gemini. Intenta de nuevo."
            );
        } finally {
            setSending(false);
        }
    };

    // "Regenerar con IA": solo disponible cuando el borrador ya está listo (cvReady)
    const handleRegenerate = () => {
        if (!cvReady || sending) return;
        handleSend(
            "Regenera y mejora el borrador actual de mi CV destacando mis proyectos universitarios y alineándolo con la oferta que te compartí."
        );
    };

    return (
        <div className="jm-cv-page">
            <ChatPanel
                messages={messages}
                onSend={handleSend}
                sending={sending}
            />
            <CvPreviewPanel
                cv={cv}
                cvReady={cvReady}
                onChangeCv={setCv}
                onRegenerate={handleRegenerate}
                regenerating={sending}
            />
        </div>
    );
}
