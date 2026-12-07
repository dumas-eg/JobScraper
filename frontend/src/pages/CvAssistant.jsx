import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChatPanel } from "../components/cv/ChatPanel";
import { CvPreviewPanel } from "../components/cv/CvPreviewPanel";
import { useCvSession } from "../components/cv/CvSession";

export function CvAssistant() {
    const {
        cv, cvReady, messages, sending, error,
        retryLocked, input, setInput, send, edit, reset, setOpened, draftStatus, offer, offerUrl, stage,
    } = useCvSession();
    const navigate = useNavigate();

    useEffect(() => {
        setOpened(true);
    }, [setOpened]);

    return (
        <div className="jm-cv-page">
            <ChatPanel messages={messages} sending={sending} error={error} retryLocked={retryLocked} text={input} onChangeText={setInput}
                onSend={send} onRetry={() => send()}
                actions={stage === 1 ? [["Confirmar", "CONFIRMO"]] : offer && stage === 3
                    ? [["Generar CV", "GENERAR CV"], ["Omitir pregunta", "Omitir pregunta"]] : []}
                onMinimize={() => navigate("/empleos")}
                onReset={() => {
                    if (window.confirm("¿Reiniciar la conversación y borrar su borrador?")) reset();
                }} />
            <CvPreviewPanel cv={cv} cvReady={cvReady} draftStatus={draftStatus} offerUrl={offerUrl}
                onChangeCv={edit} regenerating={sending || retryLocked} onRegenerate={() => send("GENERAR CV")} />
        </div>
    );
}
