import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useUser } from "../../context/UserContext";
import { CV_MESSAGE_LIMIT, sendCvChatMessage } from "../../services/gemini";

const CvContext = createContext(null);

function buildProfile(user) {
    return {
        fullName: [user?.firstName, user?.lastName].filter(Boolean).join(" "),
        email: user?.email || "",
        phone: user?.phone || "",
        linkedin: user?.linkedin || "",
        about: user?.about || "",
        academicTitle: user?.career || "",
        education: [user?.career, user?.university, user?.cycle].filter(Boolean).join(" · "),
        experience: "",
        projects: (user?.projects || []).join("\n"),
        skills: (user?.skills || []).join(", "),
        certifications: "",
        languages: "",
    };
}

function initialSession(profile) {
    const facts = [
        profile.fullName,
        profile.education,
        profile.about && `Acerca de mí\n${profile.about}`,
        profile.projects && `Proyectos universitarios\n${profile.projects.split("\n").map((project) => `• ${project}`).join("\n")}`,
        profile.skills && `Habilidades\n${profile.skills}`,
    ].filter(Boolean).join("\n\n");
    const intro = facts ? `Revisa los datos que usaremos para tu CV.\n\n${facts}`
        : "Puedes empezar con los datos disponibles o contarme qué formación, proyecto o habilidad te gustaría incluir.";
    const text = `${intro}\n\nSi necesitas corregir algo, escríbelo aquí. Escribe CONFIRMO para continuar.`;
    return {
        messages: [{ id: 1, sender: "assistant", text }],
        cv: profile,
        confirmedCv: null,
        adaptationNote: "",
        draftStatus: null,
        stage: 1,
        cvReady: false,
        offer: null,
        offerUrl: null,
        awaitingDescription: false,
    };
}

function limitFields(cv) {
    return Object.fromEntries(Object.entries(cv).map(([key, value]) => [
        key, value.slice(0, key === "about" ? 1200 : ["experience", "projects"].includes(key) ? 6000 : 3500),
    ]));
}

export function CvSession({ children }) {
    const { user } = useUser();
    const account = user?.isLoggedIn && !user.demo ? user : null;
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
    const [retryUntil, setRetryUntil] = useState(0);
    const [opened, setOpened] = useState(false);
    const [input, setInput] = useState("");
    const active = useRef(null);
    const nextId = useRef(2);
    const started = useRef(false);

    // Antes del primer mensaje se pueden incorporar cambios recientes de Mi perfil.
    const current = started.current ? session : initialSession(profile);

    useEffect(() => () => active.current?.abort(), []);

    useEffect(() => {
        if (!retryUntil) return;
        const refresh = () => {
            const remaining = retryUntil - Date.now();
            if (remaining <= 0) setRetryUntil(0);
            return remaining;
        };
        const remaining = refresh();
        if (remaining > 0) {
            const timer = setTimeout(refresh, Math.min(remaining, 2147483647));
            return () => clearTimeout(timer);
        }
    }, [retryUntil]);

    const send = async (text) => {
        if (active.current || Date.now() < retryUntil) return;
        const message = text?.trim();
        if (text !== undefined && (!message || message.length > CV_MESSAGE_LIMIT)) return;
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
                messages: [{ sender: lastMessage.sender, text: lastMessage.text }],
                currentCv: limitFields(current.cv),
                profile: limitFields(profile),
                confirmedCv: current.confirmedCv,
                adaptationNote: current.adaptationNote,
                stage: current.stage,
                cvReady: current.cvReady,
                offer: current.offer,
                offerUrl: current.offerUrl,
                awaitingDescription: current.awaitingDescription,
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
                return {
                    ...previous, cv, stage: result.stage, cvReady: result.cvReady,
                    confirmedCv: result.confirmedCv ?? previous.confirmedCv,
                    adaptationNote: result.adaptationNote ?? previous.adaptationNote,
                    draftStatus: Object.hasOwn(result, "draftStatus") ? result.draftStatus : previous.draftStatus,
                    offer: Object.hasOwn(result, "offer") ? result.offer : previous.offer,
                    offerUrl: Object.hasOwn(result, "offerUrl") ? result.offerUrl : previous.offerUrl,
                    awaitingDescription: result.awaitingDescription ?? previous.awaitingDescription,
                    messages: [...previous.messages, reply],
                };
            });
        } catch (failure) {
            if (!controller.signal.aborted) {
                setError(failure.message);
                if (failure.retryAfter) setRetryUntil(Date.now() + failure.retryAfter * 1000);
            }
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
        setRetryUntil(0);
    };

    const edit = (key, value) => setSession((previous) => ({
        ...previous, cv: { ...previous.cv, [key]: value },
    }));

    return (
        <CvContext.Provider value={{
            ...current, sending, error, retryLocked: retryUntil > 0, opened, setOpened, input, setInput,
            send, reset, edit,
        }}>
            {children}
        </CvContext.Provider>
    );
}

export function useCvSession() {
    return useContext(CvContext);
}
