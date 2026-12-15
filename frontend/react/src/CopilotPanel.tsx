// Contextual copilot (add-consultancy-mvp 7.3): policies plus the company's published results only.
import { useId, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { api, apiPost, ApiError, review, type InsightSummary } from "./consultancyApi";
import { questionnaire } from "./pulseData";
import { campaignName } from "./workspaceContext";

type Reply = {
  status: "answered" | "abstained";
  answer?: string;
  reason?: string;
  source: "politicas" | "resultados_publicados" | "catalogo_de_acciones" | "analisis_de_la_consultora";
  /** Suggested actions of the catalog (consultancy only), as possibilities to contrast. */
  suggestions?: { id: string; text: string; status: string }[];
  dimension?: string;
  catalog?: { version: string; status: string; notice: string };
  note?: string;
  mode?: string;
  generator?: string;
  fallback_reason?: string;
  citations?: { section?: string; label?: string; quote?: string; campaign?: string; version?: string }[];
};

const modes: Record<string, string> = {
  determinista: "valores copiados de los resultados publicados",
  determinista_catalogo: "acciones del catálogo, sin modelo",
  determinista_analisis: "datos de tus hallazgos y planes, copiados sin generar nada",
  extractivo: "cita literal de la política (sin modelo)",
  generativo: "redactado por el modelo local y verificado",
  extractivo_respaldo: "respaldo extractivo: la respuesta del modelo no superó la verificación o no estaba disponible",
};

// The company reads it in its portal; Alejandro keeps it beside the analysis (8.1). In both cases the
// result answers come only from what is already published. Alejandro's also reads the findings under review and the
// action plans (ADR 0007, 14-12-2026); the company never does.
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
            Te ayuda mientras analizas: consulta los hallazgos de la campaña (también los pendientes de aprobar), los planes de
            acción, las políticas y lo ya publicado, y propone acciones del catálogo. Las cifras se copian de esas pantallas y nada
            se aprueba ni se publica desde aquí. Sin respuestas individuales ni grupos protegidos.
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
          placeholder={compact ? "Escribe tu pregunta…" : "¿Hay alguna desviación significativa? · ¿Cómo van los planes? · Acciones para viabilidad"}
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
          {reply.status === "answered" && reply.suggestions
            // The list of actions is drawn below with its buttons: here only the lines that are not part of it.
            ? reply.answer?.split("\n").filter((line) => !/^\d+\. /.test(line)).map((line, i) => <p key={i}>{line}</p>)
            : reply.status === "answered"
              // The analysis answers come in lines (a summary and one line per finding or plan): one paragraph each.
              ? <>{reply.answer?.split("\n").map((line, i) => <p key={i}>{line}</p>)}{reply.source === "analisis_de_la_consultora" && reply.note && <p className="ws-note">{reply.note}</p>}</>
              : <p>{reply.reason}</p>}
          {reply.status === "answered" && reply.suggestions && (
            <>
              {reply.catalog?.status === "prueba" && <p className="review-warning" role="note">{reply.catalog.notice}</p>}
              <ol className="copilot-actions">
                {reply.suggestions.map((a) => (
                  <li key={a.id}>
                    <span>{a.text}</span>
                    <UseAsRecommendation user={user} company={company} dimension={reply.dimension ?? ""} suggestion={a} />
                  </li>
                ))}
              </ol>
              {reply.note && <p className="ws-note">{reply.note}</p>}
            </>
          )}
          <p className="source">
            Fuente: {reply.source === "politicas" ? "políticas" : reply.source === "catalogo_de_acciones" ? "catálogo de acciones" : reply.source === "analisis_de_la_consultora" ? "tus hallazgos y planes" : "resultados publicados"} · modo:{" "}
            {reply.status === "abstained" ? "abstención, sin valores" : (reply.source === "catalogo_de_acciones" ? modes.determinista_catalogo : (modes[reply.mode ?? ""] ?? reply.mode))}
          </p>
          {reply.citations?.map((c, i) => (
            <blockquote key={i}>
              {c.quote ?? `Resultados publicados de ${c.campaign ? campaignName(c.campaign) : "la campaña"}`}
              {c.label && <footer>{c.label}{c.version ? ` · ${c.version}` : ""}</footer>}
            </blockquote>
          ))}
        </div>
      )}
      </div>
    </section>
  );
}

// «Usar como recomendación»: adds the suggestion to an observation of the same dimension as a proposal for review.
// It goes through the same versioned edit as «Añadir recomendación»: nothing is approved or published from here, and
// an approved observation goes back to review until it is approved again.
function UseAsRecommendation({ user, company, dimension, suggestion }: { user: string; company: string; dimension: string; suggestion: { id: string; text: string } }) {
  type Target = { campaign: string; items: InsightSummary[] };
  const [phase, setPhase] = useState<"idle" | "loading" | "choosing" | "saving" | "done">("idle");
  const [target, setTarget] = useState<Target | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const dimensionOf = (item: InsightSummary) =>
    item.indicator?.type === "bloque" ? item.indicator.id : questionnaire.questions.find((q) => q.id === item.indicator?.id)?.dimension;
  const start = async () => {
    setPhase("loading");
    setError("");
    try {
      const closed = (await api.campaigns(user, company)).filter((c) => c.status === "cerrada");
      const latest = closed.at(-1);
      const items = latest ? (await review.list(user, company, latest.id)).filter((i) => i.status !== "descartado" && dimensionOf(i) === dimension) : [];
      if (!latest || items.length === 0) {
        setError(latest ? "No hay una observación de esta dimensión en la última evaluación cerrada. Crea o revisa una desde Hallazgos." : "No hay una evaluación cerrada.");
        setPhase("idle");
        return;
      }
      setTarget({ campaign: latest.id, items });
      setChosen(items[0].id);
      setPhase("choosing");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error inesperado.");
      setPhase("idle");
    }
  };
  const save = async () => {
    if (chosen === null || !target) return;
    setPhase("saving");
    setError("");
    try {
      const detail = await review.detail(user, company, chosen);
      const texts = detail.content.recommendations.map((r) => r.text);
      if (texts.includes(suggestion.text)) {
        setMessage("Esa recomendación ya está en la observación.");
      } else {
        await review.edit(user, company, chosen, { base_version: detail.current_version, note: `Propuesta del Copilot: catálogo de acciones (${suggestion.id})`, recommendations: [...texts, suggestion.text] });
        setMessage(`Añadida como propuesta en la versión ${detail.current_version + 1}, en revisión. No está aprobada ni publicada.`);
      }
      setPhase("done");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error inesperado.");
      setPhase("choosing");
    }
  };
  const item = target?.items.find((i) => i.id === chosen);
  return (
    <span className="copilot-use">
      {phase === "idle" && <button type="button" className="ws-link-button" onClick={start}>Usar como recomendación</button>}
      {phase === "loading" && <span role="status">Buscando la observación…</span>}
      {(phase === "choosing" || phase === "saving") && target && (
        <span className="copilot-use-form">
          <label htmlFor={`use-${suggestion.id}`}>Observación</label>
          <select id={`use-${suggestion.id}`} value={chosen ?? ""} onChange={(e) => setChosen(Number(e.target.value))}>
            {target.items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
          </select>
          <span className="ws-note">
            Se añade como propuesta en una versión nueva, en revisión. No se aprueba ni se publica.
            {item?.status === "aprobado" ? " Como la observación está aprobada, volverá a revisión." : ""}
          </span>
          <button type="button" className="ws-button ws-button-secondary" disabled={phase === "saving"} onClick={save}>{phase === "saving" ? "Guardando…" : "Añadir como propuesta"}</button>
          <button type="button" className="ws-link-button" disabled={phase === "saving"} onClick={() => setPhase("idle")}>Cancelar</button>
        </span>
      )}
      {phase === "done" && <span role="status">{message} <Link href={`/consultoria/${company}/${target?.campaign}/revision`}>Revisar en Hallazgos</Link></span>}
      {error && <span role="alert" className="ws-alert">{error}</span>}
    </span>
  );
}
