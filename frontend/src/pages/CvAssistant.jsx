import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChatPanel } from "../components/cv/ChatPanel";
import { CvPreviewPanel } from "../components/cv/CvPreviewPanel";
import { useCvSession } from "../components/cv/CvSession";

export function CvAssistant() {
    const {
        cv, cvReady, professionalProfile, editProfessionalProfile, messages, sending, error,
        retryLocked, input, setInput, send, edit, reset, setOpened, adaptation, draftStatus, offer, stage,
    } = useCvSession();
    const navigate = useNavigate();

    useEffect(() => {
        setOpened(true);
    }, [setOpened]);

    const generate = () => send(adaptation.question ? "Omitir preguntas y generar CV." : "Generar CV.", "skip");

    return (
        <div className="jm-cv-page">
            <ChatPanel messages={messages} sending={sending} error={error} retryLocked={retryLocked} text={input} onChangeText={setInput}
                onSend={send} onRetry={() => send()}
                hasQuestion={Boolean(adaptation.question)} onGenerate={offer && stage === 3 ? generate : undefined}
                onMinimize={() => navigate("/empleos")}
                onReset={() => {
                    if (window.confirm("¿Reiniciar la conversación y borrar su borrador?")) reset();
                }} />
            <CvPreviewPanel cv={cv} cvReady={cvReady} draftStatus={draftStatus} onChangeCv={edit} regenerating={sending || retryLocked}
                professionalProfile={professionalProfile} onChangeProfessionalProfile={editProfessionalProfile}
                onRegenerate={() => send("Regenerar el CV para esta vacante.", "regenerate")} />
        </div>
    );
}
