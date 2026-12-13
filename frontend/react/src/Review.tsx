// Professional review of insights and their action plans (add-consultancy-mvp 4.2, 4.4 and 5.1).
// The interface only offers what the identity may do; the server checks every action anyway.
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import AnalysisHeader from "./AnalysisHeader";
import ResultsPublication from "./ResultsPublication";
import { useWorkspace } from "./workspaceContext";
import { confirmDiscard, useUnsaved } from "./unsaved";
import { overviewHref } from "./sections";
import { dimensionLabel, questionnaire } from "./pulseData";
import {
  ApiError,
  apiDownload,
  reportFile,
  reportPath,
  review,
  type ReportVersion,
  type ActionPlan,
  type InsightDetail,
  type InsightEdit,
  type InsightIndicator,
  type InsightPopulation,
  type InsightSummary,
  type LlmRun,
  type Me,
} from "./consultancyApi";

const statusLabels: Record<string, string> = {
  propuesto: "Pendiente de revisión",
  en_revision: "En revisión",
  requiere_investigacion: "Requiere investigación",
  descarte_propuesto: "Descarte propuesto",
  aprobado: "Aprobado",
  descartado: "Descartado",
  pendiente: "Pendiente",
  en_curso: "En curso",
  bloqueada: "Bloqueada",
  cancelacion_propuesta: "Cancelación propuesta",
  completada: "Completada",
  cancelada: "Cancelada",
};
// The statistical engine is named for what it is: an analysis of the survey, not a trained AI.
const originLabels: Record<string, string> = { motor_estadistico: "Análisis estadístico", manual: "Manual", llm: "Modelo de lenguaje (borrador)" };
const label = (s: string) => statusLabels[s] ?? s;
// Publication is its own state, never merged with approval.
const publication = (published: number | null) => (published ? `Publicado (versión ${published})` : "Sin publicar");

// Natural titles («Fortaleza · Claridad») built from what the insight measures, only when they say exactly what the
// methodological title says: the statistical analysis proposed it and nobody rewrote the title. Otherwise the title as written.
const typeLabels: Record<string, string> = {
  fortaleza: "Fortaleza", oportunidad: "Oportunidad de mejora", mejora: "Mejora", deterioro: "Descenso",
  estabilidad: "Sin cambios", divergencia: "Diferencia",
};
function dimensionOf(indicator: InsightIndicator) {
  if (indicator.type === "bloque") return dimensionLabel(indicator.id);
  const question = questionnaire.questions.find((q) => q.id === indicator.id);
  return question ? dimensionLabel(question.dimension) : undefined;
}
function displayTitle(item: { title: string; type: string; origin: string; indicator?: InsightIndicator | null; title_edited?: boolean }) {
  const kind = typeLabels[item.type];
  const dimension = item.indicator ? dimensionOf(item.indicator) : undefined;
  return kind && dimension && item.origin === "motor_estadistico" && !item.title_edited ? `${kind} · ${dimension}` : item.title;
}
// Traceability: the question or block it rests on, and for whom. An area only appears when the insight is about one,
// which the statistical analysis only proposes for areas whose results are published.
/** «P06» → «6»: the number the staff saw; anything else is shown as it is. */
const questionNumber = (id: string) => (/^P0*(\d+)$/.exec(id)?.[1] ?? id);
function scopeOf(indicator?: InsightIndicator | null, population?: InsightPopulation | null) {
  const what = indicator ? (indicator.type === "pregunta" ? `Pregunta ${questionNumber(indicator.id)}` : `Bloque ${dimensionLabel(indicator.id)}`) : "";
  const who = population?.type === "area" ? `Área ${population.label.replace(/^el área /, "")}` : population ? "Toda la empresa" : "";
  return [what, who].filter(Boolean).join(" · ");
}
const changeKinds: Record<string, string> = {
  propuesta_automatica: "propuesta del análisis estadístico", creacion_manual: "creación manual", edicion_manual: "edición",
};
const contextKinds: Record<string, string> = {
  publico: "Fuentes públicas", modelo: "Modelo entrenado con datos públicos", independiente: "Fuente independiente",
};

function useAction(onDone: () => void) {
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Resolves to whether the action succeeded, so a form keeps what was typed when the server refuses it.
  const run = async (action: () => Promise<unknown>, ok: string): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ kind: "ok", text: ok });
      onDone();
      return true;
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof ApiError ? error.message : "Error inesperado." });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { message, busy, run };
}

function Feedback({ message }: { message: { kind: "ok" | "error"; text: string } | null }) {
  if (!message) return null;
  return message.kind === "error" ? <p role="alert">{message.text}</p> : <p role="status">{message.text}</p>;
}

function ActionRow({ me, company, action, onDone }: { me: Me; company: string; action: ActionPlan; onDone: () => void }) {
  const approver = me.permissions.includes("aprobar");
  const [status, setStatus] = useState(action.status);
  const [note, setNote] = useState("");
  const { message, busy, run } = useAction(onDone);
  const options = ["pendiente", "en_curso", "bloqueada", "completada", approver ? "cancelada" : "cancelacion_propuesta"];
  return (
    <li className="review-action">
      <strong>{action.title}</strong> · {action.owner} · prioridad {action.priority} · plazo{" "}
      {new Date(`${action.due_date}T00:00:00`).toLocaleDateString("es-ES")} · {label(action.status)}
      {action.overdue && <span className="badge-warning"> Vencida</span>}
      <br />
      <small>
        Revisión {action.revision} · aprobada {action.approved_revision ?? "—"} · publicada {action.published_revision ?? "—"}
        {!action.recommendation_current && " · la recomendación ya no está en la versión vigente del hallazgo"}
      </small>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void run(
            () => review.updateAction(me.id, company, action.id, { base_revision: action.revision, status, note }),
            "Acción actualizada.",
          );
        }}
      >
        <label>
          Estado de «{action.title}»
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {[...new Set([action.status, ...options])].map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nota de «{action.title}»
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button disabled={busy || status === action.status}>Actualizar</button>
      </form>
      {approver && action.approved_revision !== action.revision && (
        <button
          disabled={busy}
          onClick={() => run(() => review.approveAction(me.id, company, action.id, action.revision), "Revisión aprobada.")}
        >
          Aprobar revisión {action.revision} de «{action.title}»
        </button>
      )}
      {me.permissions.includes("publicar") &&
        action.approved_revision === action.revision &&
        action.published_revision !== action.revision && (
          <button disabled={busy} onClick={() => run(() => review.publishAction(me.id, company, action.id), "Acción publicada.")}>
            Publicar «{action.title}»
          </button>
        )}
      <Feedback message={message} />
    </li>
  );
}

function NewAction({ me, company, insight, onDone }: { me: Me; company: string; insight: InsightDetail; onDone: () => void }) {
  const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const [form, setForm] = useState({ recommendation: 0, title: "", owner: "", priority: "media", due_date: soon });
  useUnsaved(`action-${insight.id}`, Boolean(form.title.trim() || form.owner.trim()));
  const { message, busy, run } = useAction(onDone);
  if (insight.status !== "aprobado") {
    return <p>Las acciones se planifican desde las recomendaciones de un hallazgo aprobado. Aprueba la versión vigente para crearlas.</p>;
  }
  if (!insight.content.recommendations.length) {
    return <p>Este hallazgo aprobado no tiene recomendaciones. Añádelas con «Editar hallazgo y recomendaciones» y aprueba la nueva versión.</p>;
  }
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void run(() => review.createAction(me.id, company, insight.id, form), "Acción creada.");
      }}
    >
      <fieldset>
        <legend>Nueva acción</legend>
        <label>
          Recomendación
          <select value={form.recommendation} onChange={(e) => setForm({ ...form, recommendation: Number(e.target.value) })}>
            {insight.content.recommendations.map((r, i) => (
              <option key={r.text} value={i}>
                {r.text}
              </option>
            ))}
          </select>
        </label>
        <label>
          Acción
          <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <label>
          Responsable (persona o rol)
          <input required value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} />
        </label>
        <label>
          Prioridad
          <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            <option value="alta">Alta</option>
            <option value="media">Media</option>
            <option value="baja">Baja</option>
          </select>
        </label>
        <label>
          Plazo
          <input type="date" required value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
        </label>
        <button className="ws-button" disabled={busy}>Crear acción</button>
      </fieldset>
      <Feedback message={message} />
    </form>
  );
}

// One editable list (limitations, recommendations): a field per item, so each one has its own label.
function ListField({ legend, item, values, onChange }: { legend: string; item: string; values: string[]; onChange: (next: string[]) => void }) {
  return (
    <fieldset className="ws-list-field">
      <legend>{legend}</legend>
      {values.length === 0 && <p className="ws-note">Ninguna todavía.</p>}
      {values.map((value, i) => (
        <div key={i} className="ws-list-item">
          <label>
            {item} {i + 1}
            <textarea rows={2} value={value} onChange={(e) => onChange(values.map((v, j) => (j === i ? e.target.value : v)))} />
          </label>
          <button type="button" className="ws-link-button" onClick={() => onChange(values.filter((_, j) => j !== i))}>
            Quitar {item.toLowerCase()} {i + 1}
          </button>
        </div>
      ))}
      <button type="button" className="ws-link-button" onClick={() => onChange([...values, ""])}>
        Añadir {item.toLowerCase()} <span aria-hidden="true">+</span>
      </button>
    </fieldset>
  );
}

const clean = (list: string[]) => list.map((v) => v.trim()).filter(Boolean);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

// Edits through the existing versions endpoint: only changed fields are sent, the evidence is kept,
// and the server verifies the new version and sends an approved insight back to review.
function InsightEditor({ me, company, insight, notice, onSaved }: { me: Me; company: string; insight: InsightDetail; notice: string; onSaved: (text: string) => void }) {
  const approver = me.permissions.includes("aprobar");
  const saved = `Borrador guardado como versión ${insight.current_version + 1}, en revisión. ${approver ? "Apruébalo con «Aprobar» para crear acciones." : "Alejandro debe aprobarlo antes de crear acciones."}`;
  const original = insight.content;
  const initial = {
    title: original.title,
    observation: original.observation,
    limitations: original.limitations,
    recommendations: original.recommendations.map((r) => r.text),
  };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(initial);
  const [note, setNote] = useState("");
  const { message, busy, run } = useAction(() => onSaved(saved));
  const changes: Omit<InsightEdit, "base_version" | "note"> = {};
  if (form.title.trim() !== original.title) changes.title = form.title.trim();
  if (form.observation.trim() !== original.observation) changes.observation = form.observation.trim();
  if (!same(clean(form.limitations), original.limitations)) changes.limitations = clean(form.limitations);
  if (!same(clean(form.recommendations), initial.recommendations)) changes.recommendations = clean(form.recommendations);
  const changed = Object.keys(changes).length > 0;
  useUnsaved(`edit-${insight.id}`, open && (changed || Boolean(note.trim())));
  const kept = new Set(clean(form.recommendations));
  const orphaned = insight.actions.filter((a) => !kept.has(a.recommendation));
  if (insight.status === "descartado") return null;
  return (
    <section className="ws-editor" aria-labelledby={`edit-${insight.id}`}>
      <h5 id={`edit-${insight.id}`} className="workspace-sr-only">Editar la observación</h5>
      {!open ? (
        <>
          {original.recommendations.length === 0 && (
            <p className="ws-note">Todavía no hay recomendaciones: añádelas para poder planificar acciones.</p>
          )}
          {notice && <p role="status">{notice}</p>}
          <button type="button" className="ws-button" aria-expanded={false} onClick={() => setOpen(true)}>
            Editar observación y recomendaciones
          </button>
        </>
      ) : (
        <form
          className="ws-form"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void run(
              () => review.edit(me.id, company, insight.id, { base_version: insight.current_version, note: note.trim(), ...changes }),
              saved,
            );
          }}
        >
          <p className="ws-note" role="note">
            Guardar el borrador crea la versión {insight.current_version + 1}; las evidencias verificadas se conservan y no se pueden quitar.
            {insight.status === "aprobado"
              ? " La observación vuelve a revisión: hay que aprobarla de nuevo antes de crear acciones o publicarla."
              : " Para crear acciones, la versión nueva debe aprobarse."}
          </p>
          <label>
            Título
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label>
            Observación
            <textarea required rows={4} value={form.observation} onChange={(e) => setForm({ ...form, observation: e.target.value })} />
          </label>
          <ListField legend="Limitaciones" item="Limitación" values={form.limitations} onChange={(limitations) => setForm({ ...form, limitations })} />
          <ListField legend="Recomendaciones" item="Recomendación" values={form.recommendations} onChange={(recommendations) => setForm({ ...form, recommendations })} />
          {orphaned.length > 0 && (
            <p className="ws-note" role="note">
              {orphaned.length === 1 ? "La acción" : "Las acciones"} {orphaned.map((a) => `«${a.title}»`).join(", ")}{" "}
              {orphaned.length === 1 ? "quedará marcada" : "quedarán marcadas"} como vinculada{orphaned.length === 1 ? "" : "s"} a una recomendación que ya no está en la versión vigente.
            </p>
          )}
          <label>
            Motivo del cambio (opcional)
            <input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="ws-buttons">
            <button className="ws-button" disabled={busy || !changed}>
              Guardar borrador
            </button>
            <button type="button" className="ws-link-button" disabled={busy} onClick={() => { setForm(initial); setNote(""); setOpen(false); }}>
              Cancelar
            </button>
          </div>
          {!changed && <p className="ws-note">Todavía no hay cambios que guardar.</p>}
          <Feedback message={message} />
        </form>
      )}
    </section>
  );
}

function InsightPanel({ me, company, id, onChanged, focusPlan = false }: { me: Me; company: string; id: number; onChanged: () => void; focusPlan?: boolean }) {
  const [insight, setInsight] = useState<InsightDetail | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const reload = () => {
    setVersion((v) => v + 1);
    onChanged();
  };
  const { message, busy, run } = useAction(reload);
  const [status, setStatus] = useState("en_revision");
  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");
  const [llm, setLlm] = useState<LlmRun | null>(null);
  const [editNotice, setEditNotice] = useState("");
  const [discardNote, setDiscardNote] = useState("");
  const [panel, setPanel] = useState<"discard" | "states" | null>(null);
  useUnsaved(`notes-${id}`, Boolean(note.trim() || comment.trim() || discardNote.trim()));
  useEffect(() => {
    let active = true;
    review.detail(me.id, company, id).then(
      (data) => active && (setInsight(data), setError("")),
      (e: unknown) => active && setError(e instanceof ApiError ? e.message : "Error inesperado."),
    );
    return () => {
      active = false;
    };
  }, [me.id, company, id, version]);
  if (error) return <p role="alert">{error}</p>;
  if (!insight) return <p role="status">Cargando la observación…</p>;
  const approver = me.permissions.includes("aprobar");
  const publisher = me.permissions.includes("publicar");
  // Every review state stays available, as before; the frequent decisions get their own short buttons.
  const states = ["propuesto", "en_revision", "requiere_investigacion", "descarte_propuesto", ...(approver ? ["descartado"] : [])];
  const content = insight.content;
  // The original proposal (version 1) tells whether a person rewrote the title.
  const title = displayTitle({ origin: insight.origin, type: content.type ?? "", title: content.title, indicator: content.indicator, title_edited: insight.original ? content.title !== insight.original.title : true });
  const open = insight.status !== "aprobado" && insight.status !== "descartado";
  const subtitle = scopeOf(content.indicator, content.population);
  const context = content.context ?? [];
  return (
    <article className="review-panel" aria-labelledby="insight-title">
      <h3 id="insight-title" tabIndex={-1}>{title}</h3>
      {subtitle && <p className="review-subtitle">{subtitle}</p>}
      <p className="review-meta">
        <span className="ws-status">{label(insight.status)}</span>
        <span className="review-chip">{publication(insight.published_version)}</span>
        <span className="review-chip">{originLabels[insight.origin]}</span>
        <span className="review-versions">
          Versión {insight.current_version}
          {insight.approved_version ? ` · aprobada la ${insight.approved_version}` : ""}
        </span>
      </p>
      <Asked insight={insight} />

      <section className="review-section" aria-labelledby={`heard-${insight.id}`}>
        <h4 id={`heard-${insight.id}`}>Lo que hemos escuchado</h4>
        <p>{content.observation}</p>
      </section>

      <Support insight={insight} />
      <Method insight={insight} />

      <section className="review-section" aria-labelledby={`analysis-${insight.id}`}>
        <h4 id={`analysis-${insight.id}`}>Análisis</h4>
        <h5>Limitaciones</h5>
        <ul>
          {content.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {content.hypotheses.length > 0 && <>
          <h5>Hipótesis por contrastar</h5>
          <p className="ws-note">Son posibles explicaciones, no conclusiones: hay que contrastarlas antes de presentarlas.</p>
          <ul>
            {content.hypotheses.map((h) => (
              <li key={h.text}>
                {h.text} <small>({originLabels[h.origin]})</small>
              </li>
            ))}
          </ul>
        </>}
        <details className="review-llm">
          <summary>Proponer hipótesis con un modelo de lenguaje</summary>
          <p className="fine-print">
            Función opcional, en evaluación y no validada: en la prueba con el modelo local, 5 de 18 afirmaciones superaron la
            verificación y 4 de ellas atribuían causas, por lo que la verificación se endureció. Se ejecuta en diferido (varios
            minutos por observación con Ollama) y lo aceptado queda como borrador para tu revisión. Es distinta del modelo
            entrenado con datos públicos.
          </p>
          <button
            type="button"
            className="ws-button ws-button-secondary"
            disabled={busy}
            onClick={() =>
              run(async () => setLlm(await review.llm(me.id, company, insight.id)), "Ejecución del modelo de lenguaje registrada.")
            }
          >
            Proponer hipótesis
          </button>
          {llm && (
            <p role="note">
              {llm.mode === "determinista"
                ? `Sin modelo de lenguaje: ${llm.reason}`
                : llm.created_insight_id
                  ? `Borrador nuevo n.º ${llm.created_insight_id} con ${llm.claims?.filter((c) => c.accepted).length} hipótesis verificadas; requiere revisión.`
                  : `Ninguna hipótesis superó la verificación (${llm.claims?.length ?? 0} rechazadas).`}
            </p>
          )}
        </details>
      </section>

      <section className="review-section" aria-labelledby={`context-${insight.id}`}>
        <h4 id={`context-${insight.id}`}>Contexto de investigación</h4>
        {context.length === 0 ? (
          <p className="ws-note">No hay contexto de fuentes públicas pertinente para esta observación.</p>
        ) : (
          <>
            <p className="ws-note">Es contexto externo: no describe a la plantilla de esta empresa, no es evidencia de sus resultados ni indica causas.</p>
            <ul>
              {context.map((c) => (
                <li key={c.statement}>
                  <strong>{contextKinds[c.kind] ?? c.kind}.</strong> {c.statement}
                  {c.limitations.length > 0 && <small> Limitaciones: {c.limitations.join(" ")}</small>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="review-section" aria-labelledby={`recommend-${insight.id}`}>
        <h4 id={`recommend-${insight.id}`}>Tu recomendación</h4>
        {content.recommendations.length > 0 && (
          <ul>
            {content.recommendations.map((r) => (
              <li key={r.text}>{r.text}</li>
            ))}
          </ul>
        )}
        <InsightEditor
          key={insight.current_version}
          me={me}
          company={company}
          insight={insight}
          notice={editNotice}
          onSaved={(text) => {
            setEditNotice(text);
            reload();
          }}
        />
        {focusPlan && <><h5>Nueva acción vinculada a la observación aprobada</h5><NewAction me={me} company={company} insight={insight} onDone={reload} /></>}
        {insight.actions.length > 0 && <h5>Plan de acción</h5>}
        <ul className="review-actions">
          {insight.actions.map((a) => (
            <ActionRow key={`${a.id}:${a.revision}`} me={me} company={company} action={a} onDone={reload} />
          ))}
        </ul>
        {!focusPlan && <NewAction me={me} company={company} insight={insight} onDone={reload} />}
      </section>

      <section className="review-section review-comments" aria-labelledby={`notes-${insight.id}`}>
        <h4 id={`notes-${insight.id}`}>Comentarios internos</h4>
        <p className="ws-note">Solo para el equipo de consultoría: nunca se publican.</p>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void run(() => review.comment(me.id, company, insight.id, comment), "Comentario añadido.").then((done) => {
              if (done) setComment("");
            });
          }}
        >
          <label>
            Comentario
            <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
          </label>
          <button className="ws-button ws-button-secondary" disabled={busy || !comment.trim()}>Añadir comentario</button>
        </form>
      </section>

      <details className="review-history">
        <summary>Historial ({insight.versions.length} versiones, {insight.comments.length} comentarios)</summary>
        <ul>
          {insight.versions.map((v) => (
            <li key={v.version}>
              Versión {v.version} · {changeKinds[v.change_kind] ?? v.change_kind} · {v.author}
              {v.note && ` · ${v.note}`}
            </li>
          ))}
          {insight.comments.map((c) => (
            <li key={c.id}>
              {c.author}: {c.text}
            </li>
          ))}
        </ul>
      </details>

      {/* One decision area, kept at hand at the bottom of the dialog: the review decision (approve, discard, other
          states) and, apart, publication, which is always a separate step taken by whoever may publish. */}
      <section className="review-decision" aria-labelledby={`decide-${insight.id}`}>
        <div className="review-decision-row">
          <div className="review-decision-group" role="group" aria-labelledby={`decide-${insight.id}`}>
            <h4 id={`decide-${insight.id}`}>Decisión</h4>
            {approver && open && (
              <button
                type="button"
                className="ws-button"
                disabled={busy}
                onClick={() => run(() => review.approve(me.id, company, insight.id, insight.current_version), "Observación aprobada.")}
              >
                Aprobar
              </button>
            )}
            {insight.status !== "descartado" && (
              <button type="button" className="ws-button ws-button-secondary" aria-expanded={panel === "discard"} aria-controls={`discard-${insight.id}`}
                onClick={() => setPanel(panel === "discard" ? null : "discard")}>
                {approver ? "Descartar" : "Proponer descarte"}
              </button>
            )}
            <button type="button" className="ws-button ws-button-secondary" aria-expanded={panel === "states"} aria-controls={`states-${insight.id}`}
              onClick={() => setPanel(panel === "states" ? null : "states")}>
              Otros estados de revisión
            </button>
          </div>
          {publisher && (insight.status === "aprobado" || insight.published_version !== null) && (
            <div className="review-decision-group review-publication" role="group" aria-labelledby={`publish-${insight.id}`}>
              <h4 id={`publish-${insight.id}`}>Publicación</h4>
              {insight.status === "aprobado" && insight.published_version !== insight.approved_version && (
                <button type="button" className="ws-button" disabled={busy} onClick={() => run(() => review.publish(me.id, company, insight.id), "Observación publicada.")}>
                  Publicar
                </button>
              )}
              {insight.published_version !== null && (
                <button type="button" className="ws-button ws-button-secondary" disabled={busy} onClick={() => run(() => review.withdraw(me.id, company, insight.id), "Publicación retirada.")}>
                  Retirar publicación
                </button>
              )}
            </div>
          )}
        </div>
        {panel === "discard" && insight.status !== "descartado" && (
          <form
            id={`discard-${insight.id}`}
            className="review-decision-form"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              const next = approver ? "descartado" : "descarte_propuesto";
              void run(
                () => review.status(me.id, company, insight.id, { status: next, base_version: insight.current_version, note: discardNote }),
                approver ? "Observación descartada." : "Descarte propuesto.",
              ).then((done) => { if (done) { setDiscardNote(""); setPanel(null); } });
            }}
          >
            <label>
              {approver ? "Motivo del descarte (opcional)" : "Motivo del descarte (obligatorio)"}
              <input value={discardNote} required={!approver} onChange={(e) => setDiscardNote(e.target.value)} />
            </label>
            <button className="ws-button" disabled={busy || (!approver && !discardNote.trim())}>
              {approver ? "Confirmar descarte" : "Enviar propuesta de descarte"}
            </button>
          </form>
        )}
        {panel === "states" && (
          <form
            id={`states-${insight.id}`}
            className="review-decision-form"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void run(
                () => review.status(me.id, company, insight.id, { status, base_version: insight.current_version, note }),
                "Estado actualizado.",
              ).then((done) => { if (done) { setNote(""); setPanel(null); } });
            }}
          >
            <label>
              Nuevo estado
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {states.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nota o justificación
              <input value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button className="ws-button" disabled={busy}>Cambiar estado</button>
          </form>
        )}
        <p className="ws-note">
          {approver && open
            ? `«Aprobar» fija la versión ${insight.current_version}. Publicar es un paso aparte.`
            : !approver
              ? "Solo Alejandro puede aprobar, descartar definitivamente y publicar."
              : insight.status === "aprobado" ? `Aprobada la versión ${insight.approved_version}. Publicar es un paso aparte.` : null}
        </p>
        <Feedback message={message} />
      </section>
    </article>
  );
}

function CampaignReport({ me, company, campaign }: { me: Me; company: string; campaign: string }) {
  const { company: current, campaigns } = useWorkspace();
  const [versions, setVersions] = useState<ReportVersion[] | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const { message, busy, run } = useAction(() => setTick((t) => t + 1));
  useEffect(() => {
    let active = true;
    setVersions(null);
    review.reports(me.id, company).then(
      (list) => active && (setVersions([...list].sort((a, b) => b.campaign_id.localeCompare(a.campaign_id) || b.version - a.version)), setError("")),
      (cause: unknown) => active && setError(cause instanceof ApiError ? cause.message : "No se han podido cargar los informes."),
    );
    return () => {
      active = false;
    };
  }, [me.id, company, tick]);
  const companyName = (current?.id === company ? current.name : company).replace(/ \(ficticia.*\)$/, "");
  const campaignName = (id: string) => (campaigns.find((c) => c.id === id)?.label ?? id).toLowerCase();
  const draft = versions?.filter((v) => v.campaign_id === campaign && v.status === "borrador").at(0);
  const approver = me.permissions.includes("aprobar");
  return (
    <>
      <section className="workspace-card" aria-labelledby="report-title">
        <h3 id="report-title">Versiones del informe</h3>
        {error ? <p role="alert">{error}</p> : versions === null ? <p role="status">Cargando versiones…</p> : versions.length === 0 ? <p role="status">Todavía no hay versiones del informe.</p> : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Versiones del informe">
            <table className="ws-table">
              <caption className="workspace-sr-only">Informes de la empresa</caption>
              <thead><tr><th scope="col">Informe</th><th scope="col">Versión</th><th scope="col">Estado</th><th scope="col">Acción</th></tr></thead>
              <tbody>
                {versions.map((v) => (
                  <tr key={`${v.campaign_id}/${v.version}`}>
                    <th scope="row">{companyName} · {campaignName(v.campaign_id)}</th>
                    <td>v{v.version}</td>
                    <td>{v.status === "aprobado" ? "Aprobado" : "Borrador"}</td>
                    <td>
                      <button type="button" className="ws-link-button" disabled={busy} onClick={() => run(() => apiDownload(reportPath(company, v.campaign_id, v.version), me.id, reportFile(company, v.campaign_id, v.version)), "Informe descargado.")}>
                        {v.status === "aprobado" ? "Descargar PDF" : "Descargar borrador"} v{v.version} <span aria-hidden="true">→</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <ResultsPublication me={me} company={company} campaign={campaign} campaignLabel={campaignName(campaign)} />
      <section className="workspace-card" aria-labelledby="prepare-title">
        <h3 id="prepare-title">Preparar informe ejecutivo</h3>
        <p className="ws-strong">Contenido publicado · resultados · hallazgos · recomendaciones</p>
        <p className="ws-note">Solo Alejandro puede aprobar el informe y autorizar su publicación. La empresa descarga únicamente versiones aprobadas.</p>
        <div className="ws-buttons">
          <button type="button" className="ws-button" disabled={busy} onClick={() => run(() => review.createReport(me.id, company, campaign), "Borrador del informe generado.")}>Generar versión PDF</button>
          {approver && <button type="button" className="ws-button" disabled={busy || !draft} onClick={() => draft && run(() => review.approveReport(me.id, company, campaign, draft.version), "Informe aprobado.")}>{draft ? `Aprobar versión ${draft.version}` : "Aprobar versión"}</button>}
        </div>
        {approver && !draft && <p className="ws-note">No hay ningún borrador de esta campaña pendiente de aprobar.</p>}
        <Feedback message={message} />
      </section>
    </>
  );
}

// A methodological term with its explanation behind an ⓘ button.
// The explanation sits apart from the results and from the consultant's own text, and says where it comes from.
type Concept = { term: string; text: string; source: string };

const CONCEPTS = {
  fuerza: {
    term: "Fuerza",
    text: "Porcentaje de respuestas válidas que eligen las opciones 3 o 4 de la escala. «No lo sé» no cuenta como respuesta válida.",
    source: "Cuestionario Pulse v2, criterios de cálculo del indicador.",
  },
  intervalo: {
    term: "Intervalo de confianza del 95 %",
    text: "Margen en el que es razonable situar el valor real con el número de respuestas recibido. Cuanto menos respuestas, más amplio es.",
    source: "Motor estadístico de observaciones: intervalo de Wilson para un valor y de Newcombe para un cambio.",
  },
  umbral: {
    term: "Umbral de la observación",
    text: "Una pregunta o un bloque se propone como fortaleza desde el 70 % de fuerza y como oportunidad de mejora por debajo del 50 %. Si el intervalo cruza el umbral, la lectura es menos firme.",
    source: "Reglas del motor estadístico de observaciones: propuesta de trabajo pendiente de ratificar.",
  },
  holm: {
    term: "Probabilidad ajustada (Holm)",
    text: "Al comparar muchos indicadores a la vez, alguno parecería distinto por azar. La corrección de Holm lo compensa: la diferencia se propone solo si la probabilidad ajustada es menor que 0,05 y el cambio es de al menos 5 puntos.",
    source: "Reglas del motor estadístico de observaciones: propuesta de trabajo pendiente de ratificar.",
  },
  minimo: {
    term: "Mínimo de respuestas",
    text: "Ningún resultado con menos de 5 respuestas se muestra ni se usa como evidencia; se agrupa o se oculta para proteger el anonimato.",
    source: "Cuestionario Pulse v2, criterio de privacidad (el mínimo de 5 o 10 está pendiente de decisión).",
  },
} satisfies Record<string, Concept>;

// The explanation opens beside the icon: on hover (it stays open while the pointer is on the icon or on the
// explanation), on a tap, or with Enter or Space. × or Escape close it and focus returns to the icon. It is
// placed in the viewport (fixed), so neither the dialog nor the screen edge can cut it.
function Info({ concept }: { concept: Concept }) {
  const [open, setOpen] = useState<"hover" | "pinned" | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number; width: number } | null>(null);
  const wrapper = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const id = `info-${useId().replace(/:/g, "")}`;
  const close = (focus: boolean) => {
    window.clearTimeout(timer.current);
    setOpen(null);
    if (focus) button.current?.focus();
  };
  useLayoutEffect(() => {
    if (!open) return setPlace(null);
    const position = () => {
      const anchor = button.current?.getBoundingClientRect();
      if (!anchor) return;
      const margin = 8;
      const width = Math.min(320, window.innerWidth - 2 * margin);
      const height = bubble.current?.offsetHeight ?? 0;
      const left = Math.min(Math.max(anchor.left + anchor.width / 2 - width / 2, margin), window.innerWidth - width - margin);
      const below = anchor.bottom + 6;
      const top = below + height > window.innerHeight - margin && anchor.top - 6 - height >= margin ? anchor.top - 6 - height : below;
      setPlace({ left, top, width });
    };
    position();
    requestAnimationFrame(position); // again once the bubble has its real height
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); // keeps the review dialog open: Escape closes only the explanation
      event.stopPropagation();
      close(true);
    };
    const outside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) close(false);
    };
    window.addEventListener("keydown", escape, true);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <span
      ref={wrapper}
      className="review-info-wrap"
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        window.clearTimeout(timer.current);
        setOpen((now) => now ?? "hover");
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        timer.current = window.setTimeout(() => setOpen((now) => (now === "hover" ? null : now)), 250);
      }}
    >
      <button
        ref={button}
        type="button"
        className="review-info-button"
        aria-expanded={open !== null}
        aria-controls={open ? id : undefined}
        aria-label={`Qué significa «${concept.term}»`}
        onClick={() => setOpen((now) => (now === "pinned" ? null : "pinned"))}
      >
        <span aria-hidden="true">ⓘ</span>
      </button>
      {open && (
        <span
          ref={bubble}
          id={id}
          className="review-info"
          role="region"
          aria-label={`Explicación: ${concept.term}`}
          style={place ? { left: place.left, top: place.top, width: place.width } : { visibility: "hidden" }}
        >
          <span className="review-info-head">
            <strong>{concept.term}</strong>
            <button type="button" className="review-info-close" aria-label="Cerrar explicación" onClick={() => close(true)}>
              <span aria-hidden="true">×</span>
            </button>
          </span>
          <span>{concept.text}</span>
          <small>Origen: {concept.source}</small>
        </span>
      )}
    </span>
  );
}

const number = (value: unknown, digits = 1) =>
  typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("es-ES", { maximumFractionDigits: digits, minimumFractionDigits: digits }) : null;
const signed = (value: unknown) => (typeof value === "number" ? `${value > 0 ? "+" : ""}${number(value)}` : null);

// The engine's own figures for the observation, as stored with it: nothing is recomputed here.
// What the staff answered, at the head of the panel: the question of an individual observation, or the questions
// of the dimension when it is about the whole block. The text is the one of the questionnaire version the
// campaign records, as the server gives it; when that version is not available here no text is shown.
function Asked({ insight }: { insight: InsightDetail }) {
  const { indicator } = insight.content;
  const survey = insight.survey;
  if (!indicator) return null;
  const block = indicator.type === "bloque";
  return (
    <section className="review-asked" aria-label={block ? "Preguntas de esta dimensión" : "Pregunta"}>
      {survey?.certain && survey.questions.length > 0 ? (
        block ? (
          <>
            <p className="review-asked-label">Preguntas de esta dimensión</p>
            <ul>{survey.questions.map((q) => <li key={q.id}><span className="review-asked-id">{questionNumber(q.id)}.</span> {q.text}</li>)}</ul>
          </>
        ) : (
          <>
            <p className="review-asked-label">Pregunta {questionNumber(indicator.id)}</p>
            <blockquote>{survey.questions[0].text}</blockquote>
          </>
        )
      ) : (
        <p className="review-asked-unknown" role="note">
          No se puede mostrar con certeza el texto {block ? "de las preguntas de esta dimensión" : "de la pregunta"}
          {survey?.questionnaire_version
            ? `: la campaña registra el cuestionario ${survey.questionnaire_version} y aquí solo está disponible el ${survey.available_version}.`
            : ": la campaña no registra la versión del cuestionario."}
        </p>
      )}
    </section>
  );
}

// «Ver datos y método»: the details kept for traceability, folded so they do not compete with the reading.
function Method({ insight }: { insight: InsightDetail }) {
  const { indicator } = insight.content;
  const survey = insight.survey;
  return (
    <details className="review-method">
      <summary>Ver datos y método</summary>
      <dl className="review-method-list">
        {indicator && <div><dt>Identificador</dt><dd>{indicator.type === "bloque" ? `Bloque ${indicator.id}` : indicator.id}</dd></div>}
        <div><dt>Denominación técnica</dt><dd>{insight.content.title}</dd></div>
        {survey && (
          <div>
            <dt>Versión del cuestionario</dt>
            <dd>
              {survey.questionnaire_version
                ? `${survey.questionnaire_version}, la registrada en esta campaña${survey.certain ? "" : ` (no disponible aquí: solo lo está ${survey.available_version})`}`
                : "La campaña no la registra"}
              {survey.certain && ". Las preguntas oficiales no se personalizan."}
            </dd>
          </div>
        )}
      </dl>
    </details>
  );
}

function Support({ insight }: { insight: InsightDetail }) {
  const stats = (insight.content.statistics ?? {}) as Record<string, unknown>;
  const interval = Array.isArray(stats.interval95) && stats.interval95.length === 2 ? stats.interval95 as number[] : null;
  const rows: [string, string, Concept | null][] = [];
  const strength = number(stats.strength_percent);
  if (strength) rows.push(["Fuerza", `${strength} %`, CONCEPTS.fuerza]);
  const change = signed(stats.change_points);
  if (change) rows.push(["Cambio respecto a la evaluación anterior", `${change} puntos`, null]);
  const gap = signed(stats.difference_vs_rest_points);
  if (gap) rows.push(["Diferencia con el resto de la empresa", `${gap} puntos`, null]);
  if (interval) rows.push(["Intervalo de confianza del 95 %", `${number(interval[0])} a ${number(interval[1])}${strength ? " %" : " puntos"}`, CONCEPTS.intervalo]);
  const holm = number(stats.p_value_holm, 3);
  if (holm) rows.push(["Probabilidad ajustada (Holm)", `${holm}${typeof stats.family_size === "number" ? `, entre ${stats.family_size} comparaciones` : ""}`, CONCEPTS.holm]);
  if (typeof stats.crosses_threshold === "boolean") rows.push(["Umbral de la observación", stats.crosses_threshold ? "El intervalo cruza el umbral: lectura menos firme" : "El intervalo no cruza el umbral", CONCEPTS.umbral]);
  if (typeof stats.test === "string") rows.push(["Prueba", stats.test, null]);
  return (
    <section className="review-section" aria-labelledby={`support-${insight.id}`}>
      <h4 id={`support-${insight.id}`}>Resultados que la respaldan</h4>
      {rows.length > 0 ? (
        <dl className="review-stats">
          {rows.map(([term, value, concept]) => (
            <div key={term}>
              <dt>{term}{concept && <> <Info concept={concept} /></>}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="ws-note">Esta observación no tiene cifras del análisis estadístico asociadas.</p>
      )}
      <p className="source">
        {insight.content.evidence.length === 1 ? "1 evidencia verificada" : `${insight.content.evidence.length} evidencias verificadas`} de
        los resultados publicables de la encuesta <Info concept={CONCEPTS.minimo} />
      </p>
    </section>
  );
}

// The list is the main view. «Revisar» opens the observation in a modal dialog of its own (full screen on a
// phone); closing it returns to the same place in the list, after asking when something is unsaved.
function Observations({ me, company, campaign, items, notice, onChanged }: { me: Me; company: string; campaign: string; items: InsightSummary[]; notice: string; onChanged: () => void }) {
  const { company: companyInfo, campaign: campaignInfo } = useWorkspace();
  const [openId, setOpenId] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (openId === null || !element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
  }, [openId]);
  const close = () => {
    if (!confirmDiscard()) return;
    const id = openId;
    const element = dialog.current;
    if (element?.open) (typeof element.close === "function" ? element.close() : element.removeAttribute("open"));
    setOpenId(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-review="${id}"]`)?.focus());
  };
  if (items.length === 0) return (
    <div className="workspace-card review-empty">
      {notice ? <p role="alert">{notice}</p> : <p role="status">Todavía no hay observaciones para esta evaluación: el análisis estadístico no ha encontrado resultados con datos suficientes para proponer una.</p>}
      <p><Link href={`/consultoria/${company}/${campaign}`}>Volver al análisis <span aria-hidden="true">→</span></Link></p>
    </div>
  );
  const current = items.find((item) => item.id === openId);
  return (
    <>
      {notice && <p className="ws-alert" role="alert">{notice}</p>}
      <section className="workspace-card review-list" aria-labelledby="observations-title">
        <h3 id="observations-title">Observaciones <span className="review-count">({items.length})</span></h3>
        <ul className="review-rows">
          {items.map((item) => {
            const scope = scopeOf(item.indicator ?? null, item.population ?? null);
            return (
              <li key={item.id} className="review-row">
                <div className="review-row-text">
                  <strong id={`row-${item.id}`}>{displayTitle(item)}</strong>
                  {scope && <span className="review-list-scope">{scope}</span>}
                  <small>{label(item.status)} · {publication(item.published_version)}</small>
                </div>
                <button type="button" className="ws-button" data-review={item.id} aria-describedby={`row-${item.id}`} onClick={() => setOpenId(item.id)}>
                  Revisar
                </button>
              </li>
            );
          })}
        </ul>
        <p className="review-to-analysis">
          <Link href={`/consultoria/${company}/${campaign}`}>Volver al análisis <span aria-hidden="true">→</span></Link>
        </p>
      </section>
      <dialog
        ref={dialog}
        className="review-dialog"
        aria-labelledby="insight-title"
        onCancel={(e) => { e.preventDefault(); close(); }}
      >
        {openId !== null && (
          <>
            <div className="review-dialog-bar">
              <p className="review-dialog-context">
                <span>Empresa: <strong>{companyInfo?.name.replace(/ \(ficticia.*\)$/, "") ?? company}</strong></span>
                <span>Evaluación: <strong>{campaignInfo?.label ?? campaign}</strong></span>
                {current && <span className="workspace-sr-only">Observación {items.indexOf(current) + 1} de {items.length}</span>}
              </p>
              <button type="button" className="review-dialog-close" onClick={close}>
                <span aria-hidden="true">×</span> Cerrar
              </button>
            </div>
            <InsightPanel key={openId} me={me} company={company} id={openId} onChanged={onChanged} />
          </>
        )}
      </dialog>
    </>
  );
}

// The engine proposals of an evaluation are prepared on entering its findings. The server stores each proposal
// once (by its finding id) as «Pendiente de revisión» and never changes, approves or publishes an existing one,
// so repeating it keeps every human review. It runs once each time the page is opened for an evaluation.
const UNPREPARED = "No se han podido preparar las observaciones del análisis estadístico. Se muestran las ya guardadas; vuelve a entrar más tarde para intentarlo de nuevo.";

export default function Review({ user, company, campaign, mode = "hallazgos" }: { user: string; company: string; campaign: string; mode?: "hallazgos" | "planes" | "informes" }) {
  const [me, setMe] = useState<Me | null>(null);
  const [items, setItems] = useState<InsightSummary[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [planRows, setPlanRows] = useState<ActionPlan[] | null>(null);
  const [planError, setPlanError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const prepared = useRef(new Set<string>()).current;
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  const { message } = useAction(refresh);
  useEffect(() => {
    let active = true;
    const key = `${user}|${company}|${campaign}`;
    const prepare = mode === "hallazgos" && !prepared.has(key)
      ? review.import(user, company, campaign).then(
        () => { prepared.add(key); if (active) setNotice(""); },
        () => { if (active) setNotice(UNPREPARED); },
      )
      : Promise.resolve();
    prepare
      .then(() => Promise.all([review.me(user), review.list(user, company, campaign)]))
      .then(
        ([who, list]) => active && (setMe(who), setItems(list), setError("")),
        (e: unknown) => active && setError(mode === "hallazgos"
          ? `No se han podido cargar las observaciones. ${e instanceof ApiError ? e.message : "Comprueba la conexión y vuelve a intentarlo."}`
          : e instanceof ApiError ? e.message : "Error inesperado."),
      );
    return () => {
      active = false;
    };
  }, [user, company, campaign, version, mode]);
  useEffect(() => {
    if (mode !== "planes" || !me || !items) return;
    let active = true;
    setPlanRows(null);
    Promise.all(items.map((item) => review.detail(user, company, item.id))).then(
      (details) => active && (setPlanRows(details.flatMap((detail) => detail.actions)), setPlanError("")),
      (cause: unknown) => active && setPlanError(cause instanceof ApiError ? cause.message : "No se han podido cargar los planes."),
    );
    return () => { active = false; };
  }, [mode, me, items, user, company]);
  if (error) return (
    <div className="workspace-review ws-page">
      <p role="alert">{error}</p>
      <button type="button" className="ws-button" onClick={() => { setError(""); refresh(); }}>Reintentar</button>
    </div>
  );
  if (!me || !items) return <p role="status">{mode === "hallazgos" ? "Cargando las observaciones…" : "Cargando la revisión…"}</p>;
  const selectedId = selected ?? (mode === "planes" ? items.find((item) => item.status === "aprobado")?.id ?? null : items[0]?.id ?? null);
  return (
    <div className="workspace-review ws-page">
      {mode === "hallazgos"
        ? <AnalysisHeader title="Observaciones y conclusiones" back={{ href: overviewHref("hallazgos"), label: "Todos los hallazgos" }} />
        : <AnalysisHeader title={mode === "planes" ? "Planes de acción" : "Informes y publicación"} />}
      {mode === "hallazgos" && <p className="ws-page-intro">Revisa los resultados y prepara tus conclusiones para la empresa.</p>}
      <Feedback message={message} />
      {mode === "hallazgos" && <Observations me={me} company={company} campaign={campaign} items={items} notice={notice} onChanged={refresh} />}
      {mode === "planes" && <><div className="workspace-card table-scroll" tabIndex={0} role="region" aria-label="Seguimiento de intervenciones"><h3>Seguimiento de intervenciones</h3>{planError ? <p role="alert">{planError}</p> : planRows === null ? <p role="status">Cargando planes…</p> : planRows.length === 0 ? <><p role="status">Todavía no hay acciones vinculadas a hallazgos aprobados.</p><p><Link href={`/consultoria/${company}/${campaign}/revision`}>Revisar y aprobar hallazgos <span aria-hidden="true">→</span></Link></p></> : <table><caption>Acciones del plan</caption><thead><tr><th scope="col">Acción</th><th scope="col">Hallazgo</th><th scope="col">Responsable</th><th scope="col">Prioridad</th><th scope="col">Plazo</th><th scope="col">Estado</th></tr></thead><tbody>{planRows.map((action) => <tr key={action.id}><th scope="row"><button type="button" className="link-button" onClick={() => setSelected(action.insight_id)}>{action.title}</button></th><td>{items.find((item) => item.id === action.insight_id)?.title ?? "Hallazgo aprobado"}</td><td>{action.owner}</td><td>{action.priority}</td><td>{new Date(`${action.due_date}T00:00:00`).toLocaleDateString("es-ES")}</td><td>{label(action.status)}</td></tr>)}</tbody></table>}</div><div className="workspace-card workspace-review-detail"><h3>Nueva acción vinculada a hallazgo aprobado</h3>{selectedId !== null ? <InsightPanel key={selectedId} me={me} company={company} id={selectedId} onChanged={() => { setSelected(selectedId); refresh(); }} focusPlan /> : <><p role="status">Las acciones se crean desde un hallazgo aprobado.</p><p><Link href={`/consultoria/${company}/${campaign}/revision`}>Ir a la revisión de hallazgos <span aria-hidden="true">→</span></Link></p></>}</div></>}
      {mode === "informes" && <CampaignReport me={me} company={company} campaign={campaign} />}
    </div>
  );
}
