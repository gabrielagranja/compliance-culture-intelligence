// Corporate portal (add-consultancy-mvp 5.1, issue #94): read-only, built only from the snapshots that the approver
// published. It never asks for live results and never computes anything new about the company: every figure is a
// published value; protected groups keep only their status; external sources are context, never a comparison.
import { useState } from "react";
import AnalysisHeader from "./AnalysisHeader";
import { DotPlot } from "./DimensionComparison";
import { dimensionLabel, questionnaire, questionText } from "./pulseData";
import { campaignName } from "./workspaceContext";
import {
  ApiError,
  apiDownload,
  reportFile,
  reportPath,
  type PortalAction,
  type PortalContent,
  type PortalInsight,
  type PortalPopulation,
  type PortalResults,
  type PortalSeries,
} from "./consultancyApi";

const percent = (value: number | null | undefined) =>
  typeof value === "number" ? `${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %` : "—";
const points = (value: number | null | undefined) =>
  typeof value === "number" ? `${value > 0 ? "+" : ""}${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })} puntos` : "—";
const date = (stamp?: string | null) => (stamp ? new Date(stamp.length === 10 ? `${stamp}T00:00:00` : stamp).toLocaleDateString("es-ES") : "—");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const shortCampaign = (label: string) => label.replace(/ de \d{4}$/, "");

const statusLabels: Record<string, string> = {
  pendiente: "Pendiente", en_curso: "En curso", bloqueada: "Bloqueada", completada: "Completada", cancelada: "Cancelada",
};
const OPEN = new Set(["pendiente", "en_curso", "bloqueada"]);
const priorityLabels: Record<string, string> = { alta: "Alta", media: "Media", baja: "Baja" };
// What each published conclusion is about, in plain words; never a judgement of people.
const typeLabels: Record<string, string> = {
  fortaleza: "Fortaleza", oportunidad: "Oportunidad de mejora", mejora: "Mejora respecto a la evaluación anterior",
  deterioro: "Descenso respecto a la evaluación anterior", estabilidad: "Sin cambios relevantes", divergencia: "Diferencia entre grupos",
};

const SECTIONS = [
  { id: "portal-overview", label: "Visión general" },
  { id: "portal-results", label: "Resultados" },
  { id: "portal-heard", label: "Lo que hemos escuchado" },
  { id: "portal-plan", label: "Lo que vamos a hacer" },
  { id: "portal-report", label: "Informe" },
];

// In-page navigation: buttons, because the router owns the hash. Focus goes to the section heading.
function PageNav() {
  const go = (id: string) => {
    const heading = document.getElementById(`${id}-title`);
    heading?.scrollIntoView({ behavior: "smooth", block: "start" });
    heading?.focus({ preventScroll: true });
  };
  return (
    <nav className="portal-nav" aria-label="En esta página">
      <ul>{SECTIONS.map((s) => <li key={s.id}><button type="button" onClick={() => go(s.id)}>{s.label}</button></li>)}</ul>
    </nav>
  );
}

function SectionTitle({ id, children }: { id: string; children: string }) {
  return <h3 id={`${id}-title`} tabIndex={-1}>{children}</h3>;
}

// --- 1. Visión general ------------------------------------------------------------------------------------------

function Overview({ data, results, campaignId, campaigns, onCampaign, insights, actions, preview }: {
  data: PortalContent; results?: PortalResults; campaignId: string; campaigns: string[]; onCampaign: (id: string) => void;
  insights: PortalInsight[]; actions: PortalAction[]; preview: boolean;
}) {
  const company = results?.company;
  const report = data.reports.find((r) => r.campaign_id === campaignId);
  const published = company?.status === "published";
  const dimensions = published ? (company.dimensions ?? []).filter((d) => d.status === "published").length : 0;
  const inProgress = actions.filter((a) => OPEN.has(a.status)).length;
  return (
    <section className="workspace-card portal-overview" aria-labelledby="portal-overview-title">
      <SectionTitle id="portal-overview">Visión general</SectionTitle>
      <div className="portal-overview-head">
        <p className="portal-company">{data.company.name}</p>
        {campaigns.length > 1 ? (
          <label className="portal-filter">
            Evaluación
            <select value={campaignId} onChange={(e) => onCampaign(e.target.value)}>
              {campaigns.map((id) => <option key={id} value={id}>{campaignName(id)}</option>)}
            </select>
          </label>
        ) : campaignId ? <p className="portal-filter-static">Evaluación: <strong>{campaignName(campaignId)}</strong></p> : null}
      </div>
      {preview && <p className="ws-note">Vista previa de la consultora: así lo ve la empresa.</p>}
      {!campaignId ? (
        <p role="status" className="portal-empty">
          Ethical Strategists está preparando tus resultados. Aparecerán aquí en cuanto se publiquen.
        </p>
      ) : (
        <dl className="workspace-kpis portal-kpis">
          <div>
            <dt>Participación</dt>
            <dd>{published ? percent(company.participation_percent) : "—"}
              <small>{published ? `${company.responses} respuestas${company.headcount ? ` de ${company.headcount} personas convocadas` : ""}` : results ? "No se publica para proteger el anonimato" : "Resultados aún no publicados"}</small></dd>
          </div>
          <div>
            <dt>Resultados publicados</dt>
            <dd>{results ? `${dimensions} de ${questionnaire.dimensions.length}` : "—"}<small>{results ? "dimensiones de la cultura de cumplimiento" : "Todavía no hay resultados publicados"}</small></dd>
          </div>
          <div>
            <dt>Conclusiones y plan</dt>
            <dd>{insights.length}<small>{insights.length ? `${plural(insights.length, "conclusión publicada", "conclusiones publicadas")} · ${plural(inProgress, "acción en marcha", "acciones en marcha")}` : "Todavía no hay conclusiones publicadas"}</small></dd>
          </div>
        </dl>
      )}
      {campaignId && (
        <p className="portal-meta">
          {results ? `Resultados publicados el ${date(results.published_at)}. ` : ""}
          {report ? `Informe disponible (versión ${report.version}).` : "Informe todavía no disponible."}
        </p>
      )}
      <p className="notice">Solo lectura. {data.notice}</p>
    </section>
  );
}

// --- 2. Resultados (dashboard) ----------------------------------------------------------------------------------

function seriesFor(results: PortalResults, scope: string): PortalSeries | null {
  const evolution = results.evolution;
  if (!evolution || evolution.status !== "comparable") return null;
  const series = scope === "empresa" ? evolution.company : evolution.areas?.find((a) => a.id === scope);
  return series && series.status === "published" ? series : null;
}

function QuestionBars({ population, dimension, wordingKnown }: { population: PortalPopulation; dimension: string; wordingKnown: boolean }) {
  const questions = (population.questions ?? []).filter((q) => q.dimension === dimension);
  if (!questions.length) return <p className="ws-note">No hay detalle por pregunta publicado.</p>;
  return (
    <ol className="portal-questions">
      {questions.map((q) => (
        <li key={q.id}>
          <p className="portal-question-text">
            <span className="portal-question-id">Pregunta {q.id.replace(/^P0*/, "")}</span>
            {wordingKnown ? questionText(q.id) : ""}
          </p>
          {q.status === "published" && typeof q.strength_percent === "number" ? (
            <>
              <div className="portal-bar" role="img" aria-label={`${percent(q.strength_percent)} de respuestas favorables`}>
                <span style={{ width: `${Math.max(0, Math.min(100, q.strength_percent))}%` }} />
              </div>
              <p className="portal-question-figures">
                <strong>{percent(q.strength_percent)}</strong> favorables · {q.valid} respuestas válidas
                {typeof q.dont_know_percent === "number" ? ` · ${percent(q.dont_know_percent)} «No lo sé»` : ""}
              </p>
            </>
          ) : (
            <p className="portal-question-figures">No se publica para proteger el anonimato.</p>
          )}
        </li>
      ))}
    </ol>
  );
}

function Results({ results }: { results?: PortalResults }) {
  const [scope, setScope] = useState("empresa");
  const [selectedId, setSelectedId] = useState<string>("");
  if (!results) {
    return (
      <section className="workspace-card" aria-labelledby="portal-results-title">
        <SectionTitle id="portal-results">Resultados</SectionTitle>
        <p role="status" className="portal-empty">Los resultados de esta evaluación todavía no se han publicado.</p>
      </section>
    );
  }
  const areas = results.areas ?? [];
  const visibleAreas = areas.filter((a) => a.status === "published");
  const hiddenAreas = areas.length - visibleAreas.length;
  const population: PortalPopulation | undefined = scope === "empresa" ? results.company : visibleAreas.find((a) => a.id === scope);
  const alert = scope !== "empresa" ? results.alerts?.find((a) => a.area === scope) : undefined;
  const series = seriesFor(results, scope);
  const evolution = results.evolution;
  const campaigns = series && evolution ? evolution.campaigns.map((c) => c.label) : [results.campaign.label];
  const dimensions = (population?.dimensions ?? []).filter((d) => results.dimensions.some((p) => p.id === d.id));
  const selected = dimensions.find((d) => d.id === selectedId) ?? dimensions[0];
  const values = (d: { id: string; status: string; strength_percent?: number }) =>
    series ? series.dimensions?.[d.id]?.values ?? [] : [d.status === "published" ? d.strength_percent ?? null : null];
  const change = selected && series ? series.dimensions?.[selected.id]?.total_change_points : null;
  const wordingKnown = results.questionnaire_version === questionnaire.version;
  const scopeName = scope === "empresa" ? "Toda la empresa" : `Área ${population?.label ?? ""}`;
  return (
    <section className="workspace-card portal-results" aria-labelledby="portal-results-title">
      <SectionTitle id="portal-results">Resultados</SectionTitle>
      <p className="portal-lead">
        Porcentaje de respuestas favorables en cada dimensión. Elige una dimensión para ver sus preguntas.
      </p>
      {/* One filter row scopes every chart and table below. */}
      <div className="portal-filters">
        {visibleAreas.length > 0 ? (
          <label className="portal-filter">
            Ámbito
            <select value={scope} onChange={(e) => { setScope(e.target.value); }}>
              <option value="empresa">Toda la empresa</option>
              {visibleAreas.map((a) => <option key={a.id} value={a.id}>Área {a.label}</option>)}
            </select>
          </label>
        ) : <p className="portal-filter-static">Ámbito: <strong>Toda la empresa</strong></p>}
        <p className="portal-filter-note">
          {results.areas === undefined
            ? "Esta publicación no incluye resultados por área."
            : hiddenAreas > 0
              ? `${plural(hiddenAreas, "área no se muestra", "áreas no se muestran")} para proteger el anonimato.`
              : "Solo se muestran áreas con respuestas suficientes para proteger el anonimato."}
        </p>
      </div>
      {!population || population.status !== "published" ? (
        <p role="status" className="portal-empty">Los resultados de este ámbito no se publican para proteger el anonimato.</p>
      ) : (
        <>
          <p className="portal-scope-line">
            <strong>{scopeName}</strong> · {plural(population.responses ?? 0, "respuesta", "respuestas")}
            {typeof population.participation_percent === "number" ? ` · participación ${percent(population.participation_percent)}` : ""}
          </p>
          {alert && (
            <p className="review-warning" role="note">
              Grupo de menos de {alert.below} personas: sus resultados varían mucho con pocas respuestas. Interprétalos con cautela.
            </p>
          )}
          <div className="ws-split">
            <div className="ws-plot-card portal-plot">
              <h4>Las {dimensions.length === 8 ? "ocho" : dimensions.length} dimensiones · {series ? "evolución" : shortCampaign(results.campaign.label).toLowerCase()}</h4>
              <DotPlot dimensions={dimensions} campaigns={campaigns} values={values} selectedId={selected?.id} onSelect={setSelectedId} />
              <p className="ws-note">
                {series
                  ? "Cada punto es una evaluación; el más oscuro es la más reciente. Las variaciones describen lo observado: por sí solas no indican un cambio real ni sus causas. Los cambios comprobados aparecen en «Lo que hemos escuchado»."
                  : evolution?.status === "not_comparable"
                    ? "Las evaluaciones anteriores usaron otra versión del cuestionario: no se comparan."
                    : evolution && !series
                      ? "La evolución de este ámbito no se publica para proteger el anonimato en alguna evaluación."
                      : "No hay evaluaciones anteriores comparables publicadas."}
              </p>
              <details className="ws-table-details">
                <summary>Ver como tabla</summary>
                <div className="table-scroll" tabIndex={0} role="region" aria-label="Respuestas favorables por dimensión">
                  <table>
                    <caption>Respuestas favorables por dimensión · {scopeName}</caption>
                    <thead><tr><th scope="col">Dimensión</th>{campaigns.map((c) => <th scope="col" key={c}>{shortCampaign(c)}</th>)}{series && <th scope="col">Variación</th>}</tr></thead>
                    <tbody>
                      {dimensions.map((d) => (
                        <tr key={d.id}>
                          <th scope="row">{dimensionLabel(d.id)}</th>
                          {values(d).map((v, i) => <td key={i}>{d.status === "published" || series ? percent(v) : "Protegido"}</td>)}
                          {series && <td>{points(series.dimensions?.[d.id]?.total_change_points)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
            {selected && (
              <aside className="ws-side portal-side" aria-labelledby="portal-dimension-title" aria-live="polite">
                <h4 id="portal-dimension-title">{dimensionLabel(selected.id)}</h4>
                <p className="ws-big">{selected.status === "published" ? percent(selected.strength_percent) : "Protegido"}</p>
                <p className="ws-side-sub">respuestas favorables · {shortCampaign(results.campaign.label).toLowerCase()}</p>
                {typeof change === "number" && (
                  <p className="ws-side-value">{points(change)} desde {shortCampaign(campaigns[0]).toLowerCase()}</p>
                )}
                <h5>Preguntas</h5>
                <QuestionBars population={population} dimension={selected.id} wordingKnown={wordingKnown} />
              </aside>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// --- 3. Lo que hemos escuchado -----------------------------------------------------------------------------------

function Heard({ insights }: { insights: PortalInsight[] }) {
  return (
    <section className="workspace-card" aria-labelledby="portal-heard-title">
      <SectionTitle id="portal-heard">Lo que hemos escuchado</SectionTitle>
      {insights.length === 0 ? (
        <p role="status" className="portal-empty">Las conclusiones de esta evaluación todavía no se han publicado.</p>
      ) : (
        <>
          <p className="portal-lead">
            Conclusiones revisadas por Ethical Strategists a partir de las respuestas. Describen percepciones compartidas por la
            plantilla: no son hechos comprobados ni establecen causas.
          </p>
          <ul className="portal-insights">
            {insights.map((i) => <InsightCard key={i.insight_id} insight={i} />)}
          </ul>
        </>
      )}
    </section>
  );
}

function InsightCard({ insight }: { insight: PortalInsight }) {
  const evidence = Object.values(insight.evidence ?? {});
  const company = evidence.filter((e) => e.kind === "indicador_pulse" || e.kind === "cambio_pulse").length;
  const context = insight.context ?? [];
  return (
    <li className="portal-insight">
      {insight.type && <p className="portal-insight-type">{typeLabels[insight.type] ?? insight.type}</p>}
      <h4>{insight.title}</h4>
      <p>{insight.observation}</p>
      {insight.hypotheses.length > 0 && (
        <>
          <h5>Posibles explicaciones para contrastar</h5>
          <p className="ws-note">Son preguntas para seguir explorando, no conclusiones.</p>
          <ul>{insight.hypotheses.map((h) => <li key={h.text}>{h.text}</li>)}</ul>
        </>
      )}
      {insight.limitations.length > 0 && (
        <details className="portal-details">
          <summary>Limitaciones</summary>
          <ul>{insight.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        </details>
      )}
      {context.length > 0 && (
        <details className="portal-details">
          <summary>Contexto externo</summary>
          <p className="review-warning" role="note">Es contexto de fuentes públicas: no describe a tu empresa ni se compara con ella.</p>
          <ul>
            {context.map((c) => {
              const sources = [...new Set(c.evidence.map((id) => insight.evidence?.[id]?.source).filter(Boolean))];
              return <li key={c.statement}>{c.statement}{sources.length > 0 && <small> Fuente: {sources.join(" · ")}</small>}</li>;
            })}
          </ul>
        </details>
      )}
      <p className="source">
        Versión {insight.version} publicada el {date(insight.published_at)}
        {company > 0 ? ` · se apoya en ${plural(company, "resultado publicado", "resultados publicados")} de tu empresa` : ""}
      </p>
    </li>
  );
}

// --- 4. Lo que vamos a hacer -------------------------------------------------------------------------------------

function nextAction(actions: PortalAction[]) {
  return actions.filter((a) => OPEN.has(a.status)).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
}

function Plan({ insights, actions }: { insights: PortalInsight[]; actions: PortalAction[] }) {
  const recommended = insights.filter((i) => i.recommendations.length > 0);
  const next = nextAction(actions);
  const today = new Date().toISOString().slice(0, 10);
  const counts = Object.entries(statusLabels).map(([key, label]) => [label, actions.filter((a) => a.status === key).length] as const).filter(([, n]) => n > 0);
  return (
    <section className="workspace-card" aria-labelledby="portal-plan-title">
      <SectionTitle id="portal-plan">Lo que vamos a hacer</SectionTitle>
      {recommended.length === 0 ? (
        <p role="status" className="portal-empty">Las recomendaciones y el plan de acción todavía no se han publicado.</p>
      ) : (
        <>
          {actions.length > 0 && (
            <div className="portal-plan-summary">
              <p>{counts.map(([label, n]) => `${label}: ${n}`).join(" · ")}</p>
              {next && (
                <p className="portal-next">
                  <strong>Próxima acción:</strong> {next.title} · {next.owner} · plazo {date(next.due_date)}
                </p>
              )}
            </div>
          )}
          <ul className="portal-recommendations">
            {recommended.flatMap((insight) => insight.recommendations.map((r) => {
              const linked = actions.filter((a) => a.insight_id === insight.insight_id && a.recommendation === r);
              return (
                <li key={`${insight.insight_id}-${r}`} className="portal-recommendation">
                  <p className="portal-insight-type">Recomendación · {insight.title}</p>
                  <p className="portal-recommendation-text">{r}</p>
                  {linked.length === 0 ? (
                    <p className="ws-note">Todavía no hay acciones publicadas para esta recomendación.</p>
                  ) : (
                    <div className="table-scroll" tabIndex={0} role="region" aria-label={`Acciones de la recomendación: ${r}`}>
                      <table>
                        <caption className="workspace-sr-only">Acciones de la recomendación</caption>
                        <thead><tr><th scope="col">Acción</th><th scope="col">Responsable</th><th scope="col">Prioridad</th><th scope="col">Plazo</th><th scope="col">Estado</th></tr></thead>
                        <tbody>
                          {linked.map((a) => (
                            <tr key={a.action_id}>
                              <th scope="row">{a.title}</th>
                              <td>{a.owner}</td>
                              <td>{priorityLabels[a.priority] ?? a.priority}</td>
                              <td>{date(a.due_date)}{OPEN.has(a.status) && a.due_date < today ? " · plazo superado" : ""}</td>
                              <td><span className="ws-status">{statusLabels[a.status] ?? a.status}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </li>
              );
            }))}
          </ul>
        </>
      )}
    </section>
  );
}

// --- 5. Informe ---------------------------------------------------------------------------------------------------

function Report({ data, user, campaignId }: { data: PortalContent; user: string; campaignId: string }) {
  const [error, setError] = useState("");
  const current = data.reports.filter((r) => r.campaign_id === campaignId).sort((a, b) => b.version - a.version)[0];
  const others = data.reports.filter((r) => r.campaign_id !== campaignId);
  const download = (r: { campaign_id: string; version: number }) => {
    setError("");
    apiDownload(reportPath(data.company.id, r.campaign_id, r.version), user, reportFile(data.company.id, r.campaign_id, r.version)).catch(
      (e: unknown) => setError(e instanceof ApiError ? e.message : "No se ha podido descargar el informe."),
    );
  };
  return (
    <section className="workspace-card" aria-labelledby="portal-report-title">
      <SectionTitle id="portal-report">Informe</SectionTitle>
      {current ? (
        <div className="portal-report">
          <p>Informe de {campaignName(current.campaign_id)}, versión {current.version}, aprobado el {date(current.approved_at)}. Recoge lo publicado en este portal, con sus fuentes y limitaciones.</p>
          <button type="button" className="ws-button" onClick={() => download(current)}>Descargar informe (PDF)</button>
        </div>
      ) : (
        <p role="status" className="portal-empty">El informe de esta evaluación todavía no está disponible.</p>
      )}
      {others.length > 0 && (
        <>
          <h4>Informes de otras evaluaciones</h4>
          <ul className="portal-report-list">
            {others.map((r) => (
              <li key={`${r.campaign_id}-${r.version}`}>
                <button type="button" className="ws-link-button" onClick={() => download(r)}>
                  Descargar informe de {campaignName(r.campaign_id)}, versión {r.version} (PDF)
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default function Portal({ data, preview, user }: { data: PortalContent; preview: boolean; user: string }) {
  // Every evaluation with something published, newest first; the newest is shown on entry.
  const campaigns = [...new Set([
    ...data.results.map((r) => r.campaign.id),
    ...data.insights.map((i) => i.campaign_id).filter((id): id is string => Boolean(id)),
    ...data.reports.map((r) => r.campaign_id),
  ])].sort((a, b) => b.localeCompare(a));
  const [campaignId, setCampaignId] = useState(campaigns[0] ?? "");
  const results = data.results.find((r) => r.campaign.id === campaignId);
  const insights = data.insights.filter((i) => !i.campaign_id || i.campaign_id === campaignId);
  const ids = new Set(insights.map((i) => i.insight_id));
  const actions = data.actions.filter((a) => ids.has(a.insight_id));
  return (
    <div className="workspace-portal ws-page">
      <AnalysisHeader title="Portal del cliente" context="company" />
      <PageNav />
      <Overview data={data} results={results} campaignId={campaignId} campaigns={campaigns} onCampaign={setCampaignId}
        insights={insights} actions={actions} preview={preview} />
      <Results key={campaignId} results={results} />
      <Heard insights={insights} />
      <Plan insights={insights} actions={actions} />
      <Report data={data} user={user} campaignId={campaignId} />
    </div>
  );
}
