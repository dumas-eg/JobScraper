import { useRef, useEffect } from "react";

export function ChatPanel({ messages, text, onChangeText, onSend, onRetry, sending, error, onMinimize, onReset }) {
    const messagesRef = useRef(null);

    useEffect(() => {
        const panel = messagesRef.current;
        if (panel) panel.scrollTop = panel.scrollHeight;
    }, [messages, sending]);

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!text.trim() || sending) return;
        onSend(text);
        onChangeText("");
    };

    return (
        <section className="jm-chat-panel" aria-label="Asistente de carrera">
            {/* Encabezado con estado en línea */}
            <header className="jm-chat-header">
                <div>
                    <p className="jm-chat-eyebrow">ASISTENTE DE CARRERA</p>
                    <h2 className="jm-chat-title">Adapta tu CV con IA</h2>
                </div>
                <div className="jm-chat-header-actions">
                    <button type="button" className="jm-clear-btn" onClick={onMinimize}>Minimizar</button>
                    <button type="button" className="jm-clear-btn" onClick={onReset}>Reiniciar</button>
                </div>
            </header>

            {/* Burbujas de conversación */}
            <div className="jm-chat-messages" ref={messagesRef} role="log" aria-label="Conversación">
                {messages.map((msg) => (
                    <div key={msg.id} className={`jm-bubble-row ${msg.sender}`}>
                        <div className={`jm-bubble ${msg.sender}`}>{msg.text}</div>
                    </div>
                ))}
                {sending && (
                    <div className="jm-bubble-row assistant">
                        <div className="jm-bubble assistant jm-bubble-typing" role="status">Preparando la respuesta…</div>
                    </div>
                )}
            </div>

            {error && (
                <div className="jm-cv-error" role="alert">
                    <span>{error}</span>
                    <button type="button" className="jm-clear-btn" onClick={onRetry}>Reintentar</button>
                </div>
            )}

            {/* Campo de entrada con botón de envío morado */}
            <form className="jm-chat-inputbar" onSubmit={handleSubmit}>
                <textarea
                    rows={2}
                    maxLength={6000}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            event.currentTarget.form.requestSubmit();
                        }
                    }}
                    value={text}
                    onChange={(e) => onChangeText(e.target.value)}
                    placeholder="Escribe tu mensaje..."
                    aria-label="Escribe tu mensaje..."
                    disabled={sending}
                />
                <button
                    type="submit"
                    className="jm-send-btn"
                    aria-label="Enviar mensaje"
                    disabled={sending}
                >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m22 2-7 20-4-9-9-4Z" />
                        <path d="M22 2 11 13" />
                    </svg>
                </button>
            </form>
        </section>
    );
}
