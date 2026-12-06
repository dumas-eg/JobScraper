import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useUser } from "../../context/UserContext";
import { sendCvChatMessage } from "../../services/gemini";

const CvContext = createContext(null);

function buildProfile(user) {
    return {
        fullName: [user?.firstName, user?.lastName].filter(Boolean).join(" "),
        email: user?.email || "",
        linkedin: user?.linkedin || "",
        education: [user?.career, user?.university, user?.cycle].filter(Boolean).join(" · "),
        experience: "",
        projects: (user?.projects || []).join("\n"),
        skills: (user?.skills || []).join(", "),
        certifications: "",
        languages: "",
    };
}

function initialSession(profile) {
    const facts = [profile.fullName, profile.education, profile.email,
        profile.projects && `Proyectos: ${profile.projects}`,
        profile.skills && `Habilidades: ${profile.skills}`].filter(Boolean);
    const text = facts.length
        ? `¡Hola, ${profile.fullName}! Podemos partir de los datos de tu perfil.\n\n${facts.join("\n")}\n\n¿Confirmas estos datos para tu CV o quieres corregir algo?`
        : "¡Hola! ¿Qué nombre y correo de contacto quieres incluir en tu CV? Si quieres, agrega tu LinkedIn.";
    return {
        messages: [{ id: 1, sender: "assistant", text }],
        cv: profile,
        stage: 1,
        cvReady: false,
        jobDescription: "",
    };
}

function limitFields(cv) {
    return Object.fromEntries(Object.entries(cv).map(([key, value]) => [
        key, value.slice(0, ["experience", "projects"].includes(key) ? 6000 : 3500),
    ]));
}

const onlyUrl = /^(?:https?:\/\/|www\.)\S+$/i;

export function CvSession({ children }) {
    const { user } = useUser();
    const account = user?.isLoggedIn && !user.demo && user.password ? user : null;
    return (
        <Conversation key={account?.accountId || account?.email || "guest"} profile={buildProfile(account)}>
            {children}
        </Conversation>
    );
}

function Conversation({ children, profile }) {
    const [session, setSession] = useState(() => initialSession(profile));
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [opened, setOpened] = useState(false);
    const [input, setInput] = useState("");
    const active = useRef(null);
    const nextId = useRef(2);
    const started = useRef(false);

    // Antes del primer mensaje se pueden incorporar cambios recientes de Mi perfil.
    const current = started.current ? session : initialSession(profile);

    useEffect(() => () => active.current?.abort(), []);

    const send = async (text) => {
        if (active.current) return;
        const message = text?.trim().slice(0, 6000);
        if (text !== undefined && !message) return;
        const messages = message
            ? [...current.messages, { id: nextId.current++, sender: "user", text: message }]
            : current.messages;
        const lastMessage = messages.at(-1);
        if (lastMessage.sender !== "user") return;

        started.current = true;
        setSession({ ...current, messages });
        const controller = new AbortController();
        active.current = controller;
        setError("");
        setSending(true);
        try {
            const result = await sendCvChatMessage({
                messages: messages.slice(-12).map(({ sender, text }) => ({ sender, text: text.slice(0, 6000) })),
                currentCv: limitFields(current.cv),
                profile: limitFields(profile),
                stage: current.stage,
                cvReady: current.cvReady,
                jobDescription: current.jobDescription,
            }, controller.signal);
            if (controller.signal.aborted) return;
            const reply = { id: nextId.current++, sender: "assistant", text: result.reply };
            setSession((previous) => {
                const cv = { ...previous.cv };
                for (const key of Object.keys(cv)) {
                    if (typeof result.cv?.[key] === "string" && cv[key] === current.cv[key]) {
                        cv[key] = result.cv[key].trim();
                    }
                }
                const jobDescription = (result.cvReady && current.stage === 3 && !onlyUrl.test(lastMessage.text))
                    ? lastMessage.text
                    : previous.jobDescription;
                return { ...previous, cv, jobDescription, stage: result.stage,
                    cvReady: result.cvReady || previous.cvReady, messages: [...previous.messages, reply] };
            });
        } catch (failure) {
            if (!controller.signal.aborted) setError(failure.message);
        } finally {
            if (active.current === controller) {
                active.current = null;
                setSending(false);
            }
        }
    };

    const reset = () => {
        active.current?.abort();
        active.current = null;
        started.current = false;
        setSession(initialSession(profile));
        setInput("");
        setSending(false);
        setError("");
    };

    const edit = (key, value) => setSession((previous) => ({
        ...previous, cv: { ...previous.cv, [key]: value },
    }));

    return (
        <CvContext.Provider value={{ ...current, sending, error, opened, setOpened, input, setInput, send, reset, edit }}>
            {children}
        </CvContext.Provider>
    );
}

export function useCvSession() {
    return useContext(CvContext);
}
