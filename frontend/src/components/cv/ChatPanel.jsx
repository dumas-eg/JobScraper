import { useState, useRef, useEffect } from "react";

// Panel izquierdo (40%): chat conversacional con el asistente de carrera (Gemini)
// La clave de API NO se muestra ni se configura aquí: se lee desde VITE_GEMINI_API_KEY.
export function ChatPanel({ messages, onSend, sending = false }) {
    const [text, setText] = useState("");
    const bottomRef = useRef(null);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, sending]);

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!text.trim() || sending) return;
        onSend(text);
        setText("");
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
                    <span className="jm-online-badge">
                        <span className="jm-online-dot" aria-hidden="true" />
                        En línea
                    </span>
                </div>
            </header>

            {/* Burbujas de conversación */}
            <div className="jm-chat-messages">
                {messages.map((msg) => (
                    <div key={msg.id} className={`jm-bubble-row ${msg.sender}`}>
                        <div className={`jm-bubble ${msg.sender}`}>{msg.text}</div>
                    </div>
                ))}
                {sending && (
                    <div className="jm-bubble-row assistant">
                        <div className="jm-bubble assistant jm-bubble-typing">Escribiendo…</div>
                    </div>
                )}
                <div ref={bottomRef} />
            </div>

            {/* Campo de entrada con botón de envío morado */}
            <form className="jm-chat-inputbar" onSubmit={handleSubmit}>
                <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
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
