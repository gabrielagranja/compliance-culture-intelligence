// Professional review of insights and their action plans (add-consultancy-mvp 4.2, 4.4 and 5.1).
// The interface only offers what the identity may do; the server checks every action anyway.
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import AnalysisHeader from "./AnalysisHeader";
import ResultsPublication from "./ResultsPublication";
import { useWorkspace } from "./workspaceContext";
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
  type InsightSummary,
  type LlmRun,
  type Me,
} from "./consultancyApi";

const statusLabels: Record<string, string> = {
  propuesto: "Propuesto",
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
const originLabels: Record<string, string> = { motor_estadistico: "Motor", manual: "Manual", llm: "Modelo (borrador)" };
const label = (s: string) => statusLabels[s] ?? s;

function useAction(onDone: () => void) {
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ kind: "ok", text: ok });
      onDone();
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof ApiError ? error.message : "Error inesperado." });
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
        <button disabled={busy}>Crear acción</button>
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
  const saved = `Versión ${insight.current_version + 1} guardada y en revisión. ${approver ? `Apruébala con «Aprobar versión ${insight.current_version + 1}» para crear acciones.` : "Alejandro debe aprobarla antes de crear acciones."}`;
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
  const kept = new Set(clean(form.recommendations));
  const orphaned = insight.actions.filter((a) => !kept.has(a.recommendation));
  if (insight.status === "descartado") return null;
  return (
    <section className="ws-editor" aria-labelledby={`edit-${insight.id}`}>
      <h4 id={`edit-${insight.id}`}>Edición del hallazgo</h4>
      {!open ? (
        <>
          {original.recommendations.length === 0 && (
            <p className="ws-note">Este hallazgo no tiene recomendaciones: añádelas para poder planificar acciones.</p>
          )}
          {notice && <p role="status">{notice}</p>}
          <button type="button" className="ws-button" aria-expanded={false} onClick={() => setOpen(true)}>
            Editar hallazgo y recomendaciones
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
            Guardar crea la versión {insight.current_version + 1}; las evidencias verificadas se conservan y no se pueden quitar.
            {insight.status === "aprobado"
              ? " El hallazgo vuelve a revisión: hay que aprobarlo de nuevo antes de crear acciones o publicarlo."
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
              Guardar versión {insight.current_version + 1}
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
  if (!insight) return <p role="status">Cargando el hallazgo…</p>;
  const approver = me.permissions.includes("aprobar");
  const publisher = me.permissions.includes("publicar");
  const states = ["propuesto", "en_revision", "requiere_investigacion", "descarte_propuesto", ...(approver ? ["descartado"] : [])];
  return (
    <article className="review-panel" aria-labelledby="insight-title">
      <h3 id="insight-title">{insight.content.title}</h3>
      <p>
        {label(insight.status)} · {originLabels[insight.origin]} · versión {insight.current_version} · aprobada{" "}
        {insight.approved_version ?? "—"} · publicada {insight.published_version ?? "—"}
      </p>
      <p>{insight.content.observation}</p>
      {insight.content.hypotheses.length > 0 && <>
      <h4>Hipótesis</h4>
      <ul>
        {insight.content.hypotheses.map((h) => (
          <li key={h.text}>
            {h.text} <small>({originLabels[h.origin]})</small>
          </li>
        ))}
      </ul>
      </>}
      <h4>Limitaciones</h4>
      <ul>
        {insight.content.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p className="source">{insight.content.evidence.length === 1 ? "1 evidencia verificada" : `${insight.content.evidence.length} evidencias verificadas`}</p>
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

      {focusPlan && <><h4>Nueva acción vinculada al hallazgo aprobado</h4><NewAction me={me} company={company} insight={insight} onDone={reload} /></>}

      <h4>Revisión</h4>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void run(
            () => review.status(me.id, company, insight.id, { status, base_version: insight.current_version, note }),
            "Estado actualizado.",
          );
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
        <button disabled={busy}>Cambiar estado</button>
      </form>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void run(() => review.comment(me.id, company, insight.id, comment), "Observación añadida.").then(() =>
            setComment(""),
          );
        }}
      >
        <label>
          Observación
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
        <button disabled={busy || !comment.trim()}>Añadir observación</button>
      </form>
      <button
        disabled={busy}
        onClick={() =>
          run(async () => setLlm(await review.llm(me.id, company, insight.id)), "Ejecución del modelo registrada.")
        }
      >
        Proponer hipótesis con el modelo
      </button>
      <p className="fine-print">
        Capacidad en evaluación, no validada: en la prueba con el modelo local, 5 de 18 afirmaciones superaron la
        verificación y 4 de ellas atribuían causas, por lo que la verificación se endureció. Se ejecuta en diferido (varios minutos por hallazgo con Ollama) y lo aceptado queda
        como borrador para tu revisión.
      </p>
      {llm && (
        <p role="note">
          {llm.mode === "determinista"
            ? `Sin modelo: ${llm.reason}`
            : llm.created_insight_id
              ? `Borrador nuevo n.º ${llm.created_insight_id} con ${llm.claims?.filter((c) => c.accepted).length} hipótesis verificadas; requiere revisión.`
              : `Ninguna hipótesis superó la verificación (${llm.claims?.length ?? 0} rechazadas).`}
        </p>
      )}
      {approver && insight.status !== "aprobado" && insight.status !== "descartado" && (
        <button
          disabled={busy}
          onClick={() => run(() => review.approve(me.id, company, insight.id, insight.current_version), "Hallazgo aprobado.")}
        >
          Aprobar versión {insight.current_version}
        </button>
      )}
      {publisher && insight.status === "aprobado" && insight.published_version !== insight.approved_version && (
        <button disabled={busy} onClick={() => run(() => review.publish(me.id, company, insight.id), "Hallazgo publicado.")}>
          Publicar versión {insight.approved_version}
        </button>
      )}
      {publisher && insight.published_version !== null && (
        <button disabled={busy} onClick={() => run(() => review.withdraw(me.id, company, insight.id), "Publicación retirada.")}>
          Retirar publicación
        </button>
      )}
      <Feedback message={message} />

      <h4>Recomendaciones y planes de acción</h4>
      <ul>
        {insight.content.recommendations.map((r) => (
          <li key={r.text}>{r.text}</li>
        ))}
      </ul>
      <ul className="review-actions">
        {insight.actions.map((a) => (
          <ActionRow key={`${a.id}:${a.revision}`} me={me} company={company} action={a} onDone={reload} />
        ))}
      </ul>
      {!focusPlan && <NewAction me={me} company={company} insight={insight} onDone={reload} />}

      <details>
        <summary>Historial ({insight.versions.length} versiones, {insight.comments.length} observaciones)</summary>
        <ul>
          {insight.versions.map((v) => (
            <li key={v.version}>
              Versión {v.version} · {v.change_kind} · {v.author}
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

export default function Review({ user, company, campaign, mode = "hallazgos" }: { user: string; company: string; campaign: string; mode?: "hallazgos" | "planes" | "informes" }) {
  const [me, setMe] = useState<Me | null>(null);
  const [items, setItems] = useState<InsightSummary[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [planRows, setPlanRows] = useState<ActionPlan[] | null>(null);
  const [planError, setPlanError] = useState("");
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  const { message, busy, run } = useAction(refresh);
  useEffect(() => {
    let active = true;
    Promise.all([review.me(user), review.list(user, company, campaign)]).then(
      ([who, list]) => active && (setMe(who), setItems(list), setError("")),
      (e: unknown) => active && setError(e instanceof ApiError ? e.message : "Error inesperado."),
    );
    return () => {
      active = false;
    };
  }, [user, company, campaign, version]);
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
  if (error) return <p role="alert">{error}</p>;
  if (!me || !items) return <p role="status">Cargando la revisión…</p>;
  const selectedId = selected ?? (mode === "planes" ? items.find((item) => item.status === "aprobado")?.id ?? null : items[0]?.id ?? null);
  return (
    <div className="workspace-review ws-page">
      <AnalysisHeader title={mode === "planes" ? "Planes de acción" : mode === "informes" ? "Informes y publicación" : "Revisión de hallazgos"} />
      {mode === "hallazgos" && <button className="workspace-review-import" disabled={busy} onClick={() => run(() => review.import(user, company, campaign), "Propuestas importadas.")}>Importar propuestas del motor</button>}
      <Feedback message={message} />
      {mode === "hallazgos" && (items.length === 0 ? <p role="status">Todavía no hay hallazgos en revisión para esta campaña.</p> : <div className="workspace-review-grid"><div className="workspace-card"><h3>Hallazgos · cola de revisión</h3><div className="workspace-review-list">{items.map((item) => <button key={item.id} type="button" aria-pressed={selectedId === item.id} onClick={() => setSelected(item.id)}><strong>{item.title}</strong><small>{label(item.status)} · {originLabels[item.origin]} · {item.published_version ? `Publicada v${item.published_version}` : "Sin publicar"}</small></button>)}</div></div><div className="workspace-card workspace-review-detail" aria-label="Detalle del hallazgo seleccionado">{selectedId !== null && <InsightPanel key={selectedId} me={me} company={company} id={selectedId} onChanged={refresh} />}</div></div>)}
      {mode === "planes" && <><div className="workspace-card table-scroll" tabIndex={0} role="region" aria-label="Seguimiento de intervenciones"><h3>Seguimiento de intervenciones</h3>{planError ? <p role="alert">{planError}</p> : planRows === null ? <p role="status">Cargando planes…</p> : planRows.length === 0 ? <><p role="status">Todavía no hay acciones vinculadas a hallazgos aprobados.</p><p><Link href={`/consultoria/${company}/${campaign}/revision`}>Revisar y aprobar hallazgos <span aria-hidden="true">→</span></Link></p></> : <table><caption>Acciones del plan</caption><thead><tr><th scope="col">Acción</th><th scope="col">Hallazgo</th><th scope="col">Responsable</th><th scope="col">Prioridad</th><th scope="col">Plazo</th><th scope="col">Estado</th></tr></thead><tbody>{planRows.map((action) => <tr key={action.id}><th scope="row"><button type="button" className="link-button" onClick={() => setSelected(action.insight_id)}>{action.title}</button></th><td>{items.find((item) => item.id === action.insight_id)?.title ?? "Hallazgo aprobado"}</td><td>{action.owner}</td><td>{action.priority}</td><td>{new Date(`${action.due_date}T00:00:00`).toLocaleDateString("es-ES")}</td><td>{label(action.status)}</td></tr>)}</tbody></table>}</div><div className="workspace-card workspace-review-detail"><h3>Nueva acción vinculada a hallazgo aprobado</h3>{selectedId !== null ? <InsightPanel key={selectedId} me={me} company={company} id={selectedId} onChanged={() => { setSelected(selectedId); refresh(); }} focusPlan /> : <><p role="status">Las acciones se crean desde un hallazgo aprobado.</p><p><Link href={`/consultoria/${company}/${campaign}/revision`}>Ir a la revisión de hallazgos <span aria-hidden="true">→</span></Link></p></>}</div></>}
      {mode === "informes" && <CampaignReport me={me} company={company} campaign={campaign} />}
    </div>
  );
}
