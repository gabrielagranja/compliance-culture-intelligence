import { useEffect, useRef, useState } from "react";
import { consult, type Reply } from "./documental";
const excerpt =
  "Los obsequios recibidos deben anotarse en el registro de regalos.";
export default function Assistant({
  enabled = import.meta.env.VITE_DOCUMENTAL_API === "enabled",
}: {
  enabled?: boolean;
}) {
  const [q, setQ] = useState(""),
    [reply, setReply] = useState<Reply | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  return (
    <section>
      <h2>Consultar con referencias</h2>
      <p>
        Utiliza preguntas generales sobre políticas ficticias. Evita nombres y
        casos individuales. Este espacio no es un canal de denuncias.
      </p>
      {!enabled && (
        <>
          <p>
            Servicio desconectado. Puedes revisar estos ejemplos preparados sin
            enviar preguntas.
          </p>
          <button
            onClick={() =>
              setReply({
                status: "answered",
                answer: excerpt,
                citations: [
                  { section: "Ejemplo ficticio · Regalos § 1", quote: excerpt },
                ],
              })
            }
          >
            Ejemplo: ¿Dónde registro un obsequio?
          </button>{" "}
          <button
            onClick={() =>
              setReply({
                status: "abstained",
                reason: "El ejemplo no incluye una política de viajes.",
              })
            }
          >
            Ejemplo sin evidencia: viajes
          </button>
        </>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!enabled || pending.current || !q.trim() || q.length > 600)
            return;
          const controller = new AbortController();
          pending.current = controller;
          setBusy(true);
          setError(false);
          setReply(null);
          const timer = setTimeout(() => controller.abort(), 15000);
          try {
            const result = await consult(q.trim(), controller.signal);
            if (!controller.signal.aborted) setReply(result);
          } catch {
            setError(true);
          } finally {
            clearTimeout(timer);
            pending.current = null;
            setBusy(false);
          }
        }}
      >
        <label htmlFor="question">Pregunta sobre una política</label>
        <textarea
          id="question"
          disabled={!enabled || busy}
          value={q}
          maxLength={600}
          onChange={(e) => {
            setQ(e.target.value);
            setReply(null);
            setError(false);
          }}
        />
        <button disabled={!enabled || busy || !q.trim()}>Consultar</button>
      </form>
      <div aria-live="polite">
        {busy && <p>Consultando…</p>}
        {error && (
          <p>No se pudo verificar una respuesta. Puedes volver a consultar.</p>
        )}
        {reply &&
          (reply.status === "abstained" ? (
            <p>Sin respuesta respaldada: {reply.reason}</p>
          ) : (
            <article>
              <h3>
                {enabled ? "Respuesta con referencias" : "Respuesta de ejemplo"}
              </h3>
              <p>{reply.answer}</p>
              <h4>Pasajes citados</h4>
              {reply.citations.map((c, i) => (
                <blockquote key={i}>
                  {c.quote}
                  <footer>{c.section}</footer>
                </blockquote>
              ))}
            </article>
          ))}
      </div>
    </section>
  );
}
