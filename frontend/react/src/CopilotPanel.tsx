// Contextual copilot (add-consultancy-mvp 7.3): policies plus the company's published results only.
import { useState, type FormEvent } from "react";
import { apiPost, ApiError } from "./consultancyApi";

type Reply = {
  status: "answered" | "abstained";
  answer?: string;
  reason?: string;
  source: "politicas" | "resultados_publicados";
  mode?: string;
  generator?: string;
  fallback_reason?: string;
  citations?: { section?: string; label?: string; quote?: string; campaign?: string }[];
};

const modes: Record<string, string> = {
  determinista: "valores copiados de los resultados publicados",
  extractivo: "cita literal de la política (sin modelo)",
  generativo: "redactado por el modelo local y verificado",
  extractivo_respaldo: "respaldo extractivo: la respuesta del modelo no superó la verificación o no estaba disponible",
};

export default function CopilotPanel({ user, company }: { user: string; company: string }) {
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      setReply(await apiPost<Reply>(`/companies/${encodeURIComponent(company)}/copilot`, user, { question }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error inesperado.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="portal-block" aria-labelledby="copilot-title">
      <h2 id="copilot-title">Compliance Intelligence Copilot (en evaluación)</h2>
      <p className="source">
        Responde con las políticas autorizadas y con los resultados publicados de tu empresa. No accede a respuestas
        individuales ni a grupos protegidos.
      </p>
      <form onSubmit={submit}>
        <label htmlFor="copilot-question">Pregunta</label>
        <input
          id="copilot-question"
          value={question}
          maxLength={600}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="¿Cómo ha evolucionado la viabilidad? · ¿Dónde registro un obsequio?"
        />
        <button disabled={busy || !question.trim()}>{busy ? "Consultando…" : "Preguntar"}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {reply && (
        <div role="status">
          <p>{reply.status === "answered" ? reply.answer : reply.reason}</p>
          <p className="source">
            Fuente: {reply.source === "politicas" ? "políticas" : "resultados publicados"} · modo:{" "}
            {modes[reply.mode ?? ""] ?? reply.mode ?? "abstención"}
          </p>
          {reply.citations?.map((c, i) => (
            <blockquote key={i}>
              {c.quote ?? `Resultados publicados de la campaña ${c.campaign}`}
              {c.label && <footer>{c.label}</footer>}
            </blockquote>
          ))}
        </div>
      )}
    </section>
  );
}
