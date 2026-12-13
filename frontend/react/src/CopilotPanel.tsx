// Contextual copilot (add-consultancy-mvp 7.3): policies plus the company's published results only.
import { useId, useState, type FormEvent } from "react";
import { apiPost, ApiError } from "./consultancyApi";
import { campaignName } from "./workspaceContext";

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

// The company reads it in its portal; Alejandro keeps it beside the analysis (8.1). In both cases the
// result answers come only from what is already published, never from live or unpublished data.
export default function CopilotPanel({
  user,
  company,
  audience = "empresa",
}: {
  user: string;
  company: string;
  audience?: "empresa" | "consultora";
}) {
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(false);
  const [open, setOpen] = useState(true);
  const infoId = `copilot-info-${useId().replace(/:/g, "")}`;
  const compact = audience === "empresa";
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
      {compact ? (
        // In the portal the copilot is one more card that opens and closes.
        <h3 id="copilot-title" tabIndex={-1}>
          <button type="button" className="portal-toggle" aria-expanded={open} aria-controls="copilot-body" onClick={() => setOpen(!open)}>
            Compliance Intelligence Copilot <span className="review-beta">BETA</span>
          </button>
        </h3>
      ) : <h3 id="copilot-title">Compliance Intelligence Copilot <span className="review-beta">BETA</span></h3>}
      <div id="copilot-body" hidden={compact && !open}>
      {compact ? (
        // The company sees the compact version; the detail stays one accessible click away.
        <p className="source">Consulta las políticas disponibles y los resultados publicados de tu empresa.</p>
      ) : (
        <>
          <p className="review-warning" role="note">
            Función en evaluación. Puede equivocarse u omitir información. Comprueba sus respuestas con las fuentes; no sustituye
            las conclusiones ni el informe.
          </p>
          <p className="source">
            Consulta las políticas de la empresa y lo que ya está publicado mientras analizas. Las cifras se copian de la última
            publicación; los resultados en análisis no salen de esta pantalla. Sin respuestas individuales ni grupos protegidos.
          </p>
        </>
      )}
      <form onSubmit={submit}>
        <label htmlFor="copilot-question">Pregunta</label>
        <input
          id="copilot-question"
          value={question}
          maxLength={600}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={compact ? "Escribe tu pregunta…" : "¿Qué resultado tiene la claridad? · ¿Dónde registro un obsequio?"}
        />
        <button disabled={busy || !question.trim()}>{busy ? "Consultando…" : "Preguntar"}</button>
      </form>
      {compact && (
        <div className="copilot-hint">
          <p role="note">
            <button type="button" className="copilot-info-button" aria-expanded={info} aria-controls={infoId}
              aria-label="Más información sobre el Copilot" onClick={() => setInfo(!info)}>
              <span aria-hidden="true">i</span>
            </button>
            El Copilot puede cometer errores. Revisa las fuentes de sus respuestas.
          </p>
          <div id={infoId} className="copilot-info" hidden={!info}>
            <p>
              Función en evaluación. Puede equivocarse u omitir información. Comprueba sus respuestas con las fuentes; no
              sustituye las conclusiones ni el informe.
            </p>
            <p>
              Responde con el corpus de políticas autorizado y con los resultados publicados de tu empresa. No accede a respuestas
              individuales, grupos protegidos ni contenido sin publicar.
            </p>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {reply && (
        <div role="status">
          <p>{reply.status === "answered" ? reply.answer : reply.reason}</p>
          <p className="source">
            Fuente: {reply.source === "politicas" ? "políticas" : "resultados publicados"} · modo:{" "}
            {reply.status === "abstained" ? "abstención, sin valores" : (modes[reply.mode ?? ""] ?? reply.mode)}
          </p>
          {reply.citations?.map((c, i) => (
            <blockquote key={i}>
              {c.quote ?? `Resultados publicados de ${c.campaign ? campaignName(c.campaign) : "la campaña"}`}
              {c.label && <footer>{c.label}</footer>}
            </blockquote>
          ))}
        </div>
      )}
      </div>
    </section>
  );
}
