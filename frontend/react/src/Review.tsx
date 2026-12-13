// Professional review of insights and their action plans (add-consultancy-mvp 4.2, 4.4 and 5.1).
// The interface only offers what the identity may do; the server checks every action anyway.
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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
  hipotesis_llm: "idea del modelo de lenguaje añadida", propuesta_llm: "propuesta del modelo de lenguaje",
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
    hypotheses: original.hypotheses.map((h) => h.text),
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
  if (!same(clean(form.hypotheses), initial.hypotheses)) changes.hypotheses = clean(form.hypotheses);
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
          <ListField legend="Ideas por contrastar" item="Idea" values={form.hypotheses} onChange={(hypotheses) => setForm({ ...form, hypotheses })} />
          <p className="ws-note">Una idea que edites pasa a figurar como escrita por el equipo. Debe formularse como posibilidad («podría…») y sin atribuir causas.</p>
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

      <Heard insight={insight} />

      <Analysis insight={insight}>
        <Ideas me={me} company={company} insight={insight} onAdded={(text) => { setEditNotice(text); reload(); }} />
      </Analysis>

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
  favorables: {
    term: "Respuestas favorables",
    text: "Porcentaje de respuestas válidas que eligen las opciones 3 o 4 de la escala. «No lo sé» no cuenta como respuesta válida.",
    source: "Cuestionario Pulse v2, criterios de cálculo del indicador.",
  },
  intervalo: {
    term: "Intervalo de confianza del 95 %",
    text: "Margen en el que es razonable situar el valor real con el número de respuestas recibido. Cuanto menos respuestas, más amplio es.",
    source: "Motor estadístico de observaciones: método de Wilson para un valor y de Newcombe para un cambio.",
  },
  umbral: {
    term: "Umbral de la observación",
    text: "Valor a partir del cual el análisis propone una observación. El valor aplicado a esta observación figura junto al icono. Si el intervalo de confianza incluye el umbral, la lectura es menos firme.",
    source: "Reglas del motor estadístico de observaciones, tal como las envía el servidor con su estado de ratificación.",
  },
  holm: {
    term: "Probabilidad ajustada (Holm)",
    text: "Al comparar muchos indicadores a la vez, alguno parecería distinto por azar. La corrección de Holm lo compensa ajustando la probabilidad de cada comparación.",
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

// --- «Lo que hemos escuchado», «Análisis» and «Ver datos y método» ---------------------------------------------
// Everything here is read from what the server stores or resolves: the cited values from the verification
// catalog (published values only), the engine's thresholds with their status, and the origin of the answers.
// Nothing is recalculated and no judgement («solo», «preocupante») is added.

type Rules = NonNullable<InsightDetail["rules"]>;
type EvidenceItem = NonNullable<InsightDetail["evidence_detail"]>[number];
const pct = (value: number | null | undefined) => (typeof value === "number" ? `${number(value)} %` : "");
const pendingRules = (rules?: Rules) => rules?.status === "pendiente_de_decision";
const synthetic = (insight: InsightDetail) => (insight.data_origins ?? []).length > 0 && (insight.data_origins ?? []).every((o) => o === "pulse_simulated");
// Template sentences replaced by what applies to this observation: the generic threshold note (it names every
// threshold) and the synthetic-data note (shown once, from the real origin of the answers).
const GENERIC_THRESHOLDS = "Los umbrales de fortaleza, oportunidad y cambio relevante son una propuesta pendiente de ratificar.";
const SYNTHETIC_NOTE = /^Datos sintéticos de un escenario diseñado/;

function evidenceLine(e: EvidenceItem) {
  const where = scopeOf(e.indicator ?? null, e.population ?? null);
  if (e.kind === "indicador_pulse") {
    const interval = e.interval95 ? `; intervalo del 95 %: ${number(e.interval95[0])} a ${number(e.interval95[1])} %` : "";
    return `${where} · campaña ${e.campaign_ids.join(", ")}: ${pct(e.value)} de respuestas favorables, ${e.denominator ?? "?"} ${e.denominator_unit ?? "respuestas válidas"}${interval}.`;
  }
  if (e.kind === "cambio_pulse") {
    const interval = e.interval95 ? `; intervalo del 95 %: ${signed(e.interval95[0])} a ${signed(e.interval95[1])} puntos` : "";
    return `${where} · de ${e.campaign_ids[0]} a ${e.campaign_ids[1]}: ${signed(e.value)} puntos${interval}.`;
  }
  return `${e.source ?? e.id}${typeof e.value === "number" ? `: ${pct(e.value)}` : ""}.`;
}

// «Ideas para investigar · BETA»: the optional language-model function, unfolded inside the panel. A run only
// records verified proposals; a person adds the one they want, which becomes an idea to contrast in a new
// version of this same observation, with its origin. Nothing is approved, published or turned into a conclusion,
// and no idea is shown that did not pass the verification.
function Ideas({ me, company, insight, onAdded }: { me: Me; company: string; insight: InsightDetail; onAdded: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ phase: "idle" | "loading" | "done" | "error"; run?: LlmRun; error?: string }>({ phase: "idle" });
  const [seconds, setSeconds] = useState(0);
  const [adding, setAdding] = useState<number | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (state.phase !== "loading") return;
    setSeconds(0);
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [state.phase]);
  const generate = async () => {
    setMessage(null);
    setState({ phase: "loading" });
    try {
      setState({ phase: "done", run: await review.llm(me.id, company, insight.id) });
    } catch (error) {
      setState({ phase: "error", error: error instanceof ApiError ? error.message : "No se ha podido contactar con el servidor." });
    }
  };
  const add = async (index: number) => {
    if (!state.run) return;
    setAdding(index);
    setMessage(null);
    try {
      const updated = await review.adoptIdea(me.id, company, insight.id, state.run.run_id, index, insight.current_version);
      onAdded(`Idea añadida a «Ideas por contrastar» como versión ${updated.current_version}, en revisión. No se ha aprobado ni publicado nada.`);
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof ApiError ? error.message : "No se ha podido añadir la idea." });
    } finally {
      setAdding(null);
    }
  };
  const present = new Set(insight.content.hypotheses.map((h) => h.text));
  const run = state.run;
  const claims = (run?.claims ?? []).map((claim, index) => ({ claim, index }));
  const accepted = claims.filter(({ claim }) => claim.accepted).slice(0, 3);
  const rejected = claims.filter(({ claim }) => !claim.accepted).length;
  const discarded = insight.status === "descartado";
  return (
    <section className="review-ideas" aria-labelledby={`ideas-${insight.id}`}>
      <div className="review-ideas-head">
        <h5 id={`ideas-${insight.id}`}>Ideas para investigar <span className="review-beta">BETA</span></h5>
        <button ref={toggle} type="button" className="ws-link-button" aria-expanded={open} aria-controls={`ideas-body-${insight.id}`} onClick={() => setOpen(!open)}>
          {open ? "Ocultar ideas" : <>Ver ideas <span aria-hidden="true">→</span></>}
        </button>
      </div>
      {open && (
        <div id={`ideas-body-${insight.id}`} className="review-ideas-body">
          <p className="review-warning" role="note">
            Función en evaluación. Las ideas pueden contener errores o sugerir relaciones no demostradas. Revísalas y contrástalas antes de utilizarlas.
          </p>
          <p className="fine-print">
            Un modelo de lenguaje propone hasta tres ideas a partir de los datos publicados de esta observación. Cada propuesta se
            verifica (cita un resultado de la empresa, no atribuye causas ni predice) y solo se muestran las que superan esa
            verificación. En la prueba con el modelo local, 5 de 18 afirmaciones la superaron y 4 de ellas atribuían causas, por lo
            que se endureció. Puede tardar varios minutos. Es distinto del modelo entrenado con datos públicos.
          </p>
          {state.phase === "idle" && (
            <button type="button" className="ws-button ws-button-secondary" disabled={discarded} onClick={() => void generate()}>Generar ideas</button>
          )}
          {state.phase === "loading" && (
            <p role="status" className="review-ideas-status">
              Generando ideas… {seconds >= 10 ? `Sigue en curso (${seconds} s); con el modelo local puede tardar varios minutos.` : ""}
            </p>
          )}
          {state.phase === "error" && <p role="alert">No se han podido generar ideas: {state.error}</p>}
          {state.phase === "done" && run && (
            run.mode === "determinista" ? (
              <p role="status" className="review-ideas-status">El modelo de lenguaje no está disponible: {run.reason} No se muestran ideas.</p>
            ) : accepted.length === 0 ? (
              <p role="status" className="review-ideas-status">
                {run.abstained
                  ? `El modelo no ha propuesto ideas${run.reason ? `: ${run.reason}` : "."}`
                  : `Ninguna propuesta ha superado la verificación${rejected ? ` (${rejected === 1 ? "1 rechazada" : `${rejected} rechazadas`})` : ""}, así que no se muestra ninguna.`}
              </p>
            ) : (
              <>
                <ul className="review-idea-cards">
                  {accepted.map(({ claim, index }) => {
                    const added = present.has(claim.text);
                    return (
                      <li key={index} className="review-idea-card">
                        <p className="review-idea-text">{claim.text}</p>
                        <p className="review-idea-origin">Origen: modelo de lenguaje · superó la verificación automática · sin contrastar</p>
                        {(claim.evidence_detail ?? []).length > 0 && (
                          <details>
                            <summary>Ver evidencia ({claim.evidence_detail!.length})</summary>
                            <ul>{claim.evidence_detail!.map((e) => <li key={e.id}>{evidenceLine(e)}</li>)}</ul>
                          </details>
                        )}
                        <button type="button" className="ws-button" disabled={added || adding !== null || discarded} onClick={() => void add(index)}>
                          {added ? "Añadida" : adding === index ? "Añadiendo…" : "Añadir"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {rejected > 0 && <p className="ws-note">{rejected === 1 ? "1 propuesta no superó" : `${rejected} propuestas no superaron`} la verificación y no se muestra{rejected === 1 ? "" : "n"}.</p>}
              </>
            )
          )}
          {message && <p role={message.kind === "error" ? "alert" : "status"}>{message.text}</p>}
          {(state.phase === "done" || state.phase === "error") && (
            <div className="ws-buttons">
              <button type="button" className="ws-button ws-button-secondary" disabled={discarded} onClick={() => void generate()}>{accepted.length > 0 ? "Generar otras ideas" : "Volver a intentar"}</button>
              <button type="button" className="ws-link-button" onClick={() => { setOpen(false); setState({ phase: "idle" }); toggle.current?.focus(); }}>Cerrar ideas</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Heard({ insight }: { insight: InsightDetail }) {
  const content = insight.content;
  const main = (insight.evidence_detail ?? []).find((e) => e.kind === "indicador_pulse");
  const change = (insight.evidence_detail ?? []).find((e) => e.kind === "cambio_pulse");
  const stats = (content.statistics ?? {}) as Record<string, unknown>;
  const who = content.population?.type === "area" ? `Área ${content.population.label.replace(/^el área /, "")}` : content.population ? "Toda la empresa" : "";
  // An engine proposal nobody rewrote says the same as the figures: the result is shown once, from the data.
  const rewritten = insight.origin !== "motor_estadistico" || insight.original?.observation !== content.observation;
  const result = content.type === "divergencia" && main
    ? <><strong>{pct(main.value)}</strong> de respuestas favorables · {main.denominator} respuestas válidas · {who}{typeof stats.difference_vs_rest_points === "number" && <> · <strong>{signed(stats.difference_vs_rest_points)} puntos</strong> frente al resto de la empresa</>}</>
    : change && typeof change.value === "number"
      ? <><strong>{signed(change.value)} puntos</strong> de respuestas favorables entre {change.campaign_ids[0]} y {change.campaign_ids[1]} · {who}</>
      : main
        ? <><strong>{pct(main.value)}</strong> de respuestas favorables · {main.denominator} respuestas válidas · {who}</>
        : null;
  return (
    <section className="review-section" aria-labelledby={`heard-${insight.id}`}>
      <h4 id={`heard-${insight.id}`}>Lo que hemos escuchado</h4>
      {result && <p className="review-heard">{result} <Info concept={CONCEPTS.favorables} /></p>}
      {(rewritten || !result) && <p>{content.observation}</p>}
      {synthetic(insight) && <p className="review-warning" role="note">Datos sintéticos de un escenario diseñado: no describen ninguna organización real ni validan la metodología.</p>}
    </section>
  );
}

function whyFlagged(insight: InsightDetail): string | null {
  const rules = insight.rules;
  const stats = (insight.content.statistics ?? {}) as Record<string, unknown>;
  if (!rules || insight.origin !== "motor_estadistico") return null;
  const value = number(stats.strength_percent);
  const alpha = number(rules.alpha, 2);
  switch (insight.content.type) {
    case "fortaleza":
      return `Se señala porque las respuestas favorables (${value} %) alcanzan el umbral de fortaleza: ${number(rules.strength_min_percent, 0)} % o más.`;
    case "oportunidad":
      return `Se señala porque las respuestas favorables (${value} %) quedan por debajo del umbral de oportunidad de mejora: menos del ${number(rules.opportunity_max_percent, 0)} %.`;
    case "mejora":
    case "deterioro":
      return `Se señala porque el cambio (${signed(stats.change_points)} puntos) supera el cambio relevante de ${number(rules.relevant_change_points, 0)} puntos y su probabilidad ajustada por Holm es menor que ${alpha}.`;
    case "estabilidad":
      return `Se señala porque el intervalo del 95 % del cambio queda dentro de ±${number(rules.stability_margin_points, 0)} puntos.`;
    case "divergencia":
      return `Se señala porque la diferencia con el resto de la empresa (${signed(stats.difference_vs_rest_points)} puntos) supera ${number(rules.relevant_change_points, 0)} puntos y su probabilidad ajustada por Holm es menor que ${alpha}.`;
    default:
      return null;
  }
}

function thresholdApplied(insight: InsightDetail): string | null {
  const rules = insight.rules;
  if (!rules) return null;
  const pending = pendingRules(rules) ? " · propuesta pendiente de ratificar" : "";
  switch (insight.content.type) {
    case "fortaleza": return `Fortaleza: ${number(rules.strength_min_percent, 0)} % o más de respuestas favorables${pending}`;
    case "oportunidad": return `Oportunidad de mejora: menos del ${number(rules.opportunity_max_percent, 0)} % de respuestas favorables${pending}`;
    case "mejora": case "deterioro": case "divergencia":
      return `Cambio relevante: ${number(rules.relevant_change_points, 0)} puntos o más, con probabilidad ajustada (Holm) menor que ${number(rules.alpha, 2)}${pending}`;
    case "estabilidad": return `Estabilidad: intervalo del cambio dentro de ±${number(rules.stability_margin_points, 0)} puntos${pending}`;
    default: return null;
  }
}

function Analysis({ insight, children }: { insight: InsightDetail; children?: ReactNode }) {
  const content = insight.content;
  const stats = (content.statistics ?? {}) as Record<string, unknown>;
  const interval = Array.isArray(stats.interval95) ? (stats.interval95 as number[]) : null;
  const why = whyFlagged(insight);
  const limit = content.type === "fortaleza" ? insight.rules?.strength_min_percent : content.type === "oportunidad" ? insight.rules?.opportunity_max_percent : undefined;
  const dimension = content.indicator ? (insight.survey?.certain && insight.survey.dimension ? insight.survey.dimension.label : dimensionOf(content.indicator)) : undefined;
  return (
    <section className="review-section" aria-labelledby={`analysis-${insight.id}`}>
      <h4 id={`analysis-${insight.id}`}>Análisis</h4>
      {why && <p>{why}{pendingRules(insight.rules) && " El umbral es una propuesta pendiente de ratificar."}</p>}
      {stats.crosses_threshold === true && interval && limit !== undefined && (
        <p className="review-warning" role="note">
          <strong>Cautela:</strong> el intervalo de confianza del 95 % ({number(interval[0])} a {number(interval[1])} %) incluye el umbral del {number(limit, 0)} %.
          Con estas respuestas no puede descartarse que el valor real quede al otro lado del umbral. <Info concept={CONCEPTS.intervalo} />
        </p>
      )}
      <p className="review-warning" role="note">Describe percepciones agregadas de la plantilla: no establece causas ni incumplimientos.</p>
      {content.hypotheses.length > 0 && <>
        <h5>Ideas por contrastar</h5>
        <p className="ws-note">Posibles explicaciones para investigar, no causas detectadas en los datos. Se editan con «Editar observación y recomendaciones».</p>
        <ul className="review-hypotheses">
          {content.hypotheses.map((h) => (
            <li key={h.text}>
              {h.text}
              <small>
                {h.origin === "motor_estadistico"
                  ? `Origen: hipótesis de partida de la metodología para la dimensión ${dimension ?? ""}, no deducida de estas respuestas.`
                  : h.origin === "llm" ? "Origen: modelo de lenguaje, añadida por el equipo; sin contrastar." : "Origen: escrita o editada por el equipo consultor."}
              </small>
            </li>
          ))}
        </ul>
      </>}
      {children}
      <Method insight={insight} />
    </section>
  );
}

// «Ver datos y método»: interval, method, threshold, limitations, the checked data and traceability.
function Method({ insight }: { insight: InsightDetail }) {
  const content = insight.content;
  const { indicator } = content;
  const survey = insight.survey;
  const stats = (content.statistics ?? {}) as Record<string, unknown>;
  const interval = Array.isArray(stats.interval95) ? (stats.interval95 as number[]) : null;
  const unit = typeof stats.strength_percent === "number" ? " %" : " puntos";
  const test = typeof stats.test === "string" ? stats.test : "";
  const method = /^Wilson/.test(test) ? "Wilson" : /Newcombe/.test(test) ? "Newcombe" : test;
  const threshold = thresholdApplied(insight);
  const limitations = content.limitations
    .filter((l) => !SYNTHETIC_NOTE.test(l))
    .filter((l) => l !== GENERIC_THRESHOLDS);
  const evidence = insight.evidence_detail ?? [];
  return (
    <details className="review-method">
      <summary>Ver datos y método</summary>
      <dl className="review-method-list">
        {interval && <div><dt>Intervalo de confianza del 95 % <Info concept={CONCEPTS.intervalo} /></dt><dd>{number(interval[0])} a {number(interval[1])}{unit}</dd></div>}
        {method && <div><dt>Método del intervalo</dt><dd>{method}</dd></div>}
        {typeof stats.p_value_holm === "number" && (
          <div><dt>Probabilidad ajustada (Holm) <Info concept={CONCEPTS.holm} /></dt>
            <dd>{number(stats.p_value_holm, 3)}{typeof stats.family_size === "number" ? `, entre ${stats.family_size} comparaciones` : ""}{/Holm/.test(test) ? ` · ${test}` : ""}</dd></div>
        )}
        {threshold && <div><dt>Umbral aplicado <Info concept={CONCEPTS.umbral} /></dt><dd>{threshold}</dd></div>}
        {limitations.length > 0 && <div><dt>Limitaciones</dt><dd><ul>{limitations.map((l) => <li key={l}>{l}</li>)}</ul></dd></div>}
        <div>
          <dt>Datos comprobados <Info concept={CONCEPTS.minimo} /></dt>
          <dd>
            <p className="review-method-note">
              Antes de proponer la observación se comprobó que cada dato citado existe entre los resultados publicados de esta
              empresa, con el mínimo de respuestas que exige la privacidad, y que la redacción no atribuye causas. La comprobación
              no confirma la conclusión ni sus causas.
            </p>
            {evidence.length > 0
              ? <ul>{evidence.map((e) => <li key={e.id}>{evidenceLine(e)}</li>)}</ul>
              : <p className="review-method-note">No se ha podido recuperar el detalle de los datos citados ({content.evidence.length}).</p>}
          </dd>
        </div>
        {indicator && <div><dt>Identificador</dt><dd>{indicator.type === "bloque" ? `Bloque ${indicator.id}` : indicator.id}</dd></div>}
        <div><dt>Denominación técnica</dt><dd>{content.title}</dd></div>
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
