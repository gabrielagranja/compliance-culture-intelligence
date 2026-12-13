// Corporate portal (add-consultancy-mvp 5.1, issue #94): read-only, built only from the snapshots that the approver
// published. It never asks for live results and never computes anything new about the company: every figure is a
// published value; protected groups keep only their status; external sources are context, never a comparison.
import { useState, type ReactNode } from "react";
import AnalysisHeader from "./AnalysisHeader";
import { DotPlot } from "./DimensionComparison";
import { dimensionLabel, questionnaire, questionText } from "./pulseData";
import { GROUP_DETECTOR_NOTICE, GROUP_REVIEW_NOTE, unbackedGroupMention } from "./groupScope";
import { companyName } from "./portfolioJourney";
import { campaignName } from "./workspaceContext";
import {
  ApiError,
  apiDownload,
  reportFile,
  reportPath,
  type PortalAction,
  type PortalContent,
  type PortalEvidence,
  type PortalInsight,
  type PortalPopulation,
  type PortalResults,
  type PortalSeries,
  type ReportVersion,
} from "./consultancyApi";

const number = (value: number, digits = 1) => value.toLocaleString("es-ES", { maximumFractionDigits: digits });
const percent = (value: number | null | undefined) => (typeof value === "number" ? `${number(value)} %` : "—");
const points = (value: number | null | undefined) =>
  typeof value === "number" ? `${value > 0 ? "+" : ""}${number(value)} puntos` : "—";
const date = (stamp?: string | null) => (stamp ? new Date(stamp.length === 10 ? `${stamp}T00:00:00` : stamp).toLocaleDateString("es-ES") : "—");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const questionNumber = (id: string) => id.replace(/^P0*/, "");
/** The origin notice of one evaluation; older payloads without per-evaluation origins keep the company's. */
const originNotice = (data: PortalContent, campaign?: string) =>
  data.evaluation_origins ? (campaign ? data.evaluation_origins[campaign]?.origin_notice ?? null : null) : data.origin_notice ?? null;
// The engine adds this limitation to every finding on simulated data; the portal states the origin once instead.
const ORIGIN_LIMITATION = /^Datos sintéticos de un escenario diseñado/;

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
const titleNouns: Record<string, string> = {
  fortaleza: "Fortaleza", oportunidad: "Oportunidad de mejora", mejora: "Mejora", deterioro: "Descenso",
  estabilidad: "Estabilidad", divergencia: "Diferencia",
};

const SECTIONS = [
  { id: "portal-overview", label: "Resumen" },
  { id: "portal-results", label: "Resultados" },
  { id: "portal-heard", label: "Conclusiones" },
  { id: "portal-plan", label: "Próximos pasos" },
  { id: "portal-report", label: "Informe" },
  { id: "copilot", label: "Copilot" },
];

// In-page navigation: buttons, because the router owns the hash. Focus goes to the section heading.
function PageNav() {
  const go = (id: string) => {
    const heading = document.getElementById(`${id}-title`);
    // A closed card opens when it is reached from the navigation.
    heading?.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')?.click();
    heading?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    heading?.focus({ preventScroll: true });
  };
  return (
    <nav className="portal-nav" aria-label="En esta página">
      <ul>{SECTIONS.map((s) => <li key={s.id}><button type="button" onClick={() => go(s.id)}>{s.label}</button></li>)}</ul>
    </nav>
  );
}

/**
 * A section card that opens and closes, open on entry. The heading holds the toggle (disclosure pattern), so the
 * section keeps its name for assistive technology and its controls in the head stay beside the title.
 */
function Card({ id, title, className = "", head, children }: { id: string; title: string; className?: string; head?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`workspace-card portal-card ${className}`.trim()} aria-labelledby={`${id}-title`}>
      <div className="portal-card-head">
        <h3 id={`${id}-title`} tabIndex={-1}>
          <button type="button" className="portal-toggle" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(!open)}>
            {title}
          </button>
        </h3>
        {open && head}
      </div>
      <div id={`${id}-body`} className="portal-card-body" hidden={!open}>{children}</div>
    </section>
  );
}

function Kpi({ term, value, note }: { term: string; value: string; note: string }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{value} <small>{note}</small></dd>
    </div>
  );
}

// --- 1. Visión general ------------------------------------------------------------------------------------------

function Overview({ data, results, campaignId, campaigns, onCampaign, insights, actions, preview }: {
  data: PortalContent; results?: PortalResults; campaignId: string; campaigns: string[]; onCampaign: (id: string) => void;
  insights: PortalInsight[]; actions: PortalAction[]; preview: boolean;
}) {
  const company = results?.company;
  const report = latestReport(data.reports, campaignId);
  const published = company?.status === "published";
  const dimensions = published ? (company.dimensions ?? []).filter((d) => d.status === "published").length : 0;
  const inProgress = actions.filter((a) => OPEN.has(a.status)).length;
  const meta = [
    results ? `Resultados publicados el ${date(results.published_at)}` : "",
    report ? `informe disponible (versión ${report.version})` : "informe todavía no disponible",
  ].filter(Boolean).join(" · ");
  return (
    <section className="portal-overview" aria-labelledby="portal-overview-title">
      {/* Executive summary: who, which evaluation, and the published figures only. */}
      <div className="portal-summary-head">
        <h3 id="portal-overview-title" tabIndex={-1} className="portal-summary-title">
          {companyName(data.company)}{campaignId ? ` · ${campaignName(campaignId)}` : ""}
        </h3>
        {campaigns.length > 1 && (
          <label className="portal-filter">
            Cambiar de evaluación
            <select value={campaignId} onChange={(e) => onCampaign(e.target.value)}>
              {campaigns.map((id) => <option key={id} value={id}>{campaignName(id)}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="portal-lead">Una visión de lo que ha compartido tu plantilla y de las próximas acciones acordadas.</p>
      {originNotice(data, campaignId) && <p className="portal-origin" role="note">{originNotice(data, campaignId)}</p>}
      {preview && <p className="ws-note">Vista previa de la consultora: así lo ve la empresa.</p>}
      {!campaignId ? (
        <p role="status" className="portal-empty">
          Ethical Strategists está preparando tus resultados. Aparecerán aquí en cuanto se publiquen.
        </p>
      ) : (
        <dl className="workspace-kpis portal-kpis">
          <Kpi term="Participación"
            value={published ? percent(company.participation_percent) : "—"}
            note={published
              ? company.headcount
                ? `${company.responses} personas respondieron de ${company.headcount} convocadas`
                : plural(company.responses ?? 0, "persona respondió", "personas respondieron")
              : results ? "No se publica para proteger el anonimato" : "Pendiente de publicar"} />
          <Kpi term="Resultados disponibles"
            value={results ? plural(dimensions, "dimensión", "dimensiones") : "—"}
            note={results ? `de las ${questionnaire.dimensions.length} de la cultura ética, publicadas` : "Pendiente de publicar"} />
          <Kpi term="Acciones publicadas"
            value={actions.length ? plural(actions.length, "acción", "acciones") : "Sin acciones"}
            note={actions.length ? `${inProgress} en marcha` : "Todavía no se han publicado acciones"} />
        </dl>
      )}
      {campaignId && <p className="portal-meta">{meta}.</p>}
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
            <span className="portal-question-id">Pregunta {questionNumber(q.id)}</span>
            {wordingKnown ? questionText(q.id) : ""}
          </p>
          {q.status === "published" && typeof q.strength_percent === "number" ? (
            <>
              <div className="portal-bar" role="img" aria-label={`${percent(q.strength_percent)} de respuestas favorables`}>
                <span style={{ width: `${Math.max(0, Math.min(100, q.strength_percent))}%` }} />
              </div>
              <p className="portal-question-figures">
                <strong>{percent(q.strength_percent)}</strong> de respuestas favorables · {plural(q.valid ?? 0, "respuesta válida", "respuestas válidas")}
                {typeof q.dont_know_percent === "number" ? ` · ${percent(q.dont_know_percent)} respondió «No lo sé»` : ""}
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

/** How a dimension's percentage was computed, with answers kept apart from people. */
function dimensionBasis(population: PortalPopulation, dimension: string, method?: string | null) {
  const questions = (population.questions ?? []).filter((q) => q.dimension === dimension);
  if (method !== "pooled" || questions.length < 2) return "";
  const answers = questions.every((q) => q.status === "published" && typeof q.valid === "number")
    ? questions.reduce((sum, q) => sum + (q.valid ?? 0), 0) : null;
  return `Calculado sobre ${answers === null ? "las" : answers.toLocaleString("es-ES")} respuestas válidas sumadas de sus ${plural(questions.length, "pregunta", "preguntas")}: cada persona cuenta una vez por pregunta, así que no son personas.`;
}

function Results({ results }: { results?: PortalResults }) {
  const [scope, setScope] = useState("empresa");
  const [selectedId, setSelectedId] = useState<string>("");
  const lead = (
    <p className="portal-lead">
      Consulta cómo percibe la plantilla cada dimensión de la cultura ética. Selecciona una dimensión para explorar las
      preguntas que la componen.
    </p>
  );
  if (!results) {
    return (
      <Card id="portal-results" title="Resultados de la evaluación">
        {lead}
        <p role="status" className="portal-empty">Los resultados de esta evaluación todavía no se han publicado.</p>
      </Card>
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
  const basis = selected && population ? dimensionBasis(population, selected.id, results.dimension_method) : "";
  return (
    <Card id="portal-results" title="Resultados de la evaluación" className="portal-results" head={
      // One scope control, beside the title, filters every chart and table below.
      visibleAreas.length > 0 ? (
        <label className="portal-filter portal-scope">
          Ámbito
          <select value={scope} onChange={(e) => { setScope(e.target.value); }}>
            <option value="empresa">Toda la empresa</option>
            {visibleAreas.map((a) => <option key={a.id} value={a.id}>Área {a.label}</option>)}
          </select>
        </label>
      ) : <p className="portal-filter-static">Ámbito: <strong>Toda la empresa</strong></p>
    }>
      {lead}
      <div className="portal-filters">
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
      ) : dimensions.length === 0 ? (
        <p role="status" className="portal-empty">Este ámbito no tiene resultados por dimensión publicados.</p>
      ) : (
        <>
          <p className="portal-scope-line">
            <strong>{scopeName}</strong> · {plural(population.responses ?? 0, "persona respondió", "personas respondieron")}
            {typeof population.participation_percent === "number" ? ` · participación del ${percent(population.participation_percent)}` : ""}
            {" · "}{lower(results.campaign.label)}
          </p>
          {alert && (
            <p className="review-warning" role="note">
              Grupo de menos de {alert.below} personas: sus resultados varían mucho con pocas respuestas. Interprétalos con cautela.
            </p>
          )}
          <div className="ws-split">
            <div className="ws-plot-card portal-plot">
              <h4>Respuestas favorables por dimensión{series ? " en las evaluaciones comparables" : ""}</h4>
              <DotPlot dimensions={dimensions} campaigns={campaigns} values={values} selectedId={selected?.id} onSelect={setSelectedId}
                legendLabel={lower} />
              <p className="ws-note">
                {series
                  ? "Cada punto es una evaluación publicada con el mismo cuestionario; el más oscuro es la más reciente. La variación observada describe lo que cambió entre evaluaciones: por sí sola no indica un cambio real ni sus causas."
                  : evolution?.status === "not_comparable"
                    ? "Las evaluaciones anteriores usaron otra versión del cuestionario: no se comparan."
                    : evolution && !series
                      ? "La evolución de este ámbito no se publica para proteger el anonimato en alguna evaluación."
                      : "No hay evaluaciones anteriores publicadas y comparables."}
              </p>
              <details className="ws-table-details">
                <summary>Ver datos en tabla</summary>
                <div className="table-scroll" tabIndex={0} role="region" aria-label="Respuestas favorables por dimensión">
                  <table>
                    <caption>Porcentaje de respuestas favorables por dimensión · {scopeName}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Dimensión</th>
                        {campaigns.map((c) => <th scope="col" key={c}>{c}</th>)}
                        {series && <th scope="col">Variación observada</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {dimensions.map((d) => (
                        <tr key={d.id}>
                          <th scope="row">{dimensionLabel(d.id)}</th>
                          {values(d).map((v, i) => <td key={i}>{typeof v === "number" ? percent(v) : "No publicado"}</td>)}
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
                <p className="ws-big">{selected.status === "published" ? percent(selected.strength_percent) : "No publicado"}</p>
                {selected.status === "published" && typeof selected.strength_percent === "number" && (
                  <div className="portal-bar portal-bar-big" aria-hidden="true">
                    <span style={{ width: `${Math.max(0, Math.min(100, selected.strength_percent))}%` }} />
                  </div>
                )}
                <p className="ws-side-sub">de respuestas favorables · {lower(results.campaign.label)}</p>
                {basis && <p className="ws-note">{basis}</p>}
                {typeof change === "number" && (
                  <p className="ws-side-value">
                    Variación observada: {points(change)} desde {lower(campaigns[0])}
                  </p>
                )}
                <h5>Preguntas</h5>
                <QuestionBars population={population} dimension={selected.id} wordingKnown={wordingKnown} />
              </aside>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

// --- 3. Lo que hemos escuchado -----------------------------------------------------------------------------------

const companyEvidence = (insight: PortalInsight) =>
  Object.values(insight.evidence ?? {}).filter((e) => e.kind === "indicador_pulse" || e.kind === "cambio_pulse");

/** What the indicator is about, in words a reader of the portal knows. */
function subject(indicator: NonNullable<PortalEvidence["indicator"]>) {
  if (indicator.type === "pregunta") {
    const question = questionnaire.questions.find((q) => q.id === indicator.id);
    return question ? `${dimensionLabel(question.dimension)} (pregunta ${questionNumber(indicator.id)})` : `la pregunta ${questionNumber(indicator.id)}`;
  }
  return dimensionLabel(indicator.id);
}

const scopeLabel = (population?: PortalEvidence["population"]) =>
  !population || population.type === "empresa" ? "Toda la empresa" : population.label.charAt(0).toUpperCase() + population.label.slice(1);

/**
 * The approver's title as published. Only a title nobody rewrote, the engine's methodological one, is put in plain
 * words; older snapshots, without the flag, are recognised by the engine's template "<tipo> en <indicador>".
 */
export function insightTitle(insight: PortalInsight): string {
  const main = companyEvidence(insight).find((e) => e.indicator);
  if (!main?.indicator || !insight.type) return insight.title;
  const methodological = insight.title_methodological ?? insight.title.endsWith(` en ${main.indicator.label}`);
  if (!methodological) return insight.title;
  const scope = main.population && main.population.type !== "empresa" ? `, en ${main.population.label}` : "";
  return `${titleNouns[insight.type] ?? typeLabels[insight.type] ?? "Resultado"} en ${subject(main.indicator)}${scope}`;
}

/** The published result a conclusion rests on, with its denominator named as what it counts. */
function backing(e: PortalEvidence) {
  const campaigns = (e.campaign_ids ?? []).map((id) => lower(campaignName(id)));
  if (e.kind === "cambio_pulse") {
    return `Variación observada de ${points(e.value)} entre ${campaigns.join(" y ")} · ${scopeLabel(e.population)}`;
  }
  const denominator = typeof e.denominator === "number" ? ` · ${e.denominator.toLocaleString("es-ES")} ${e.denominator_unit ?? "respuestas válidas"}` : "";
  return `${percent(e.value)} de respuestas favorables${denominator} · ${scopeLabel(e.population)}${campaigns.length ? ` · ${campaigns[0]}` : ""}`;
}

/** How a published value was computed; the pooling of a block is said only when the publication records it. */
function method(e: PortalEvidence, pooled: boolean) {
  const interval = e.interval95 ? `${number(e.interval95[0], 0)} a ${number(e.interval95[1], 0)}` : "";
  if (e.kind === "cambio_pulse") {
    return `Diferencia en puntos entre dos evaluaciones publicadas y comparables.${interval ? ` Intervalo de confianza del 95 %: de ${interval} puntos.` : ""}`;
  }
  const block = pooled && e.indicator?.type === "bloque"
    ? " En una dimensión se suman las respuestas de todas sus preguntas: cada persona cuenta una vez por pregunta, así que el denominador son respuestas, no personas."
    : "";
  return `Porcentaje de respuestas favorables sobre ${e.denominator_unit ?? "las respuestas válidas"}.${interval ? ` Intervalo de confianza del 95 %: de ${interval} %.` : ""}${block}`;
}

function questionsOf(e: PortalEvidence): string[] {
  if (!e.indicator) return [];
  if (e.indicator.type === "pregunta") return [e.indicator.id];
  return questionnaire.questions.filter((q) => q.dimension === e.indicator?.id).map((q) => q.id);
}

function Heard({ insights, data, wordingKnown }: { insights: PortalInsight[]; data: PortalContent; wordingKnown: (campaign?: string) => boolean }) {
  return (
    <Card id="portal-heard" title="Conclusiones de Ethical Strategists" className="portal-feature">
      <p className="portal-lead">
        Contenido revisado y publicado por Ethical Strategists a partir de las respuestas de la plantilla. Por ahora son
        observaciones revisadas, no una conclusión profesional sobre la empresa: reflejan percepciones y no establecen por sí
        solas las causas de un resultado.
      </p>
      {insights.length === 0 ? (
        <p role="status" className="portal-empty">Las observaciones de esta evaluación todavía no se han publicado.</p>
      ) : (
        <ul className="portal-insights">
          {insights.map((i) => (
            <InsightCard key={i.insight_id} insight={i} data={data} wordingKnown={wordingKnown(i.campaign_id)}
              pooled={data.results.find((r) => r.campaign.id === i.campaign_id)?.dimension_method === "pooled"} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function InsightCard({ insight, data, wordingKnown, pooled }: { insight: PortalInsight; data: PortalContent; wordingKnown: boolean; pooled: boolean }) {
  const evidence = companyEvidence(insight);
  const context = insight.context ?? [];
  const limitations = originNotice(data, insight.campaign_id) ? insight.limitations.filter((l) => !ORIGIN_LIMITATION.test(l)) : insight.limitations;
  const questions = [...new Set(evidence.flatMap(questionsOf))];
  const mapPending = Boolean(data.context_map && /pendiente/i.test(data.context_map.status));
  const titleId = `portal-insight-${insight.insight_id}`;
  const title = insightTitle(insight);
  return (
    <li className="portal-insight" aria-labelledby={titleId}>
      {/* The type tag only when the title does not already say it. */}
      {insight.type && !title.startsWith(titleNouns[insight.type] ?? "\u0000") && <p className="portal-insight-type">{typeLabels[insight.type] ?? insight.type}</p>}
      <h4 id={titleId}>{title}</h4>
      <p className="portal-insight-label">Observación revisada</p>
      <p className="portal-observation">{insight.observation}</p>
      <details className="portal-details">
        <summary>Ver el resultado que lo respalda</summary>
        {evidence.length > 0 && (
          <>
            <h5>Resultado en que se apoya</h5>
            <ul className="portal-backing">{evidence.map((e) => <li key={e.id}>{backing(e)}</li>)}</ul>
          </>
        )}
        {questions.length > 0 && (
          <>
            <h5>{questions.length === 1 ? "Pregunta" : "Preguntas"}</h5>
            <ul>
              {questions.map((id) => (
                <li key={id}>Pregunta {questionNumber(id)}{wordingKnown ? `: ${questionText(id)}` : ""}</li>
              ))}
            </ul>
          </>
        )}
        {evidence.length > 0 && (
          <>
            <h5>Cómo se ha calculado</h5>
            <ul>{evidence.map((e) => <li key={e.id}>{method(e, pooled)}</li>)}</ul>
          </>
        )}
        {limitations.length > 0 && (
          <>
            <h5>Limitaciones</h5>
            <ul>{limitations.map((l) => <li key={l}>{l}</li>)}</ul>
          </>
        )}
        {insight.hypotheses.length > 0 && (
          <>
            <h5>Posibles explicaciones para contrastar</h5>
            <p className="ws-note">No son conclusiones: son preguntas para seguir explorando con la plantilla.</p>
            <ul>{insight.hypotheses.map((h) => <li key={h.text}>{h.text}</li>)}</ul>
          </>
        )}
        {context.length > 0 && (
          <div className="portal-external" role="group" aria-labelledby={`${titleId}-external`}>
            <h5 id={`${titleId}-external`}>Contexto de fuentes externas</h5>
            <p className="review-warning" role="note">
              Datos públicos de otras poblaciones. No describen a tu empresa ni se comparan con ella.
              {mapPending ? " La relación de estas fuentes con las preguntas de la evaluación está pendiente de validar." : ""}
            </p>
            <ul>
              {context.map((c) => {
                const sources = [...new Set(c.evidence.map((id) => insight.evidence?.[id]?.source).filter(Boolean))];
                return (
                  <li key={c.statement}>
                    {mapPending && <span className="portal-pending">Relación pendiente de validar</span>}
                    {c.statement}
                    {sources.length > 0 && <small>Fuente: {sources.join(" · ")}</small>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </details>
      <p className="source">Publicada el {date(insight.published_at)}</p>
    </li>
  );
}

// --- 4. Lo que vamos a hacer -------------------------------------------------------------------------------------

function nextAction(actions: PortalAction[]) {
  return actions.filter((a) => OPEN.has(a.status)).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
}

function Plan({ insights, actions, preview }: { insights: PortalInsight[]; actions: PortalAction[]; preview: boolean }) {
  const recommended = insights.filter((i) => i.recommendations.length > 0);
  const next = nextAction(actions);
  const today = new Date().toISOString().slice(0, 10);
  const counts = Object.entries(statusLabels).map(([key, label]) => [label, actions.filter((a) => a.status === key).length] as const).filter(([, n]) => n > 0);
  return (
    <Card id="portal-plan" title="Recomendaciones y próximos pasos" className="portal-feature">
      <p className="portal-lead">Aquí encontrarás las recomendaciones y acciones publicadas para dar continuidad a los resultados.</p>
      <h4 className="portal-subtitle">Recomendaciones</h4>
      {recommended.length === 0 ? (
        <p role="status" className="portal-empty">Todavía no se han publicado recomendaciones para esta evaluación.</p>
      ) : (
        <ul className="portal-recommendations">
          {recommended.flatMap((insight) => insight.recommendations.map((r) => {
            // The scope comes only from the published result the conclusion rests on.
            const scope = scopeLabel(companyEvidence(insight).find((e) => e.population)?.population);
            return (
              <li key={`${insight.insight_id}-${r}`} className="portal-recommendation">
                <p className="portal-insight-label">Recomendación</p>
                <p className="portal-recommendation-text">{r}</p>
                <p className="source">A partir de: {insightTitle(insight)} · {scope}</p>
                {preview && unbackedGroupMention(r, Object.values(insight.evidence ?? {})) && (
                  <p className="review-warning" role="note">{GROUP_REVIEW_NOTE} La empresa no ve este aviso. {GROUP_DETECTOR_NOTICE}</p>
                )}
              </li>
            );
          }))}
        </ul>
      )}
      <h4 className="portal-subtitle">Acciones publicadas</h4>
      {actions.length === 0 ? (
        <p role="status" className="portal-empty">Todavía no se han publicado acciones para esta evaluación.</p>
      ) : (
        <>
          <div className="portal-plan-summary">
            <p>{counts.map(([label, n]) => `${label}: ${n}`).join(" · ")}</p>
            {next && (
              <p className="portal-next">
                <strong>Próxima acción:</strong> {next.title} · {next.owner} · plazo {date(next.due_date)}
              </p>
            )}
          </div>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Acciones publicadas">
            <table>
              <caption className="workspace-sr-only">Acciones publicadas</caption>
              <thead>
                <tr><th scope="col">Acción</th><th scope="col">Recomendación</th><th scope="col">Responsable</th><th scope="col">Prioridad</th><th scope="col">Plazo</th><th scope="col">Estado</th></tr>
              </thead>
              <tbody>
                {actions.map((a) => (
                  <tr key={a.action_id}>
                    <th scope="row">{a.title}</th>
                    <td>{a.recommendation}</td>
                    <td>{a.owner}</td>
                    <td>{priorityLabels[a.priority] ?? a.priority}</td>
                    <td>{date(a.due_date)}{OPEN.has(a.status) && a.due_date < today ? " · plazo superado" : ""}</td>
                    <td><span className="ws-status">{statusLabels[a.status] ?? a.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

// --- 5. Informe ---------------------------------------------------------------------------------------------------

function latestReport(reports: ReportVersion[], campaignId: string) {
  return reports.filter((r) => r.campaign_id === campaignId).sort((a, b) => b.version - a.version)[0];
}

function Report({ data, user, campaignId, lastPublished }: { data: PortalContent; user: string; campaignId: string; lastPublished: string }) {
  const [error, setError] = useState("");
  const current = latestReport(data.reports, campaignId);
  const others = data.reports.filter((r) => r.campaign_id !== campaignId);
  const download = (r: { campaign_id: string; version: number }) => {
    setError("");
    apiDownload(reportPath(data.company.id, r.campaign_id, r.version), user, reportFile(data.company.id, r.campaign_id, r.version)).catch(
      (e: unknown) => setError(e instanceof ApiError ? e.message : "No se ha podido descargar el informe."),
    );
  };
  // The PDF is frozen when it is generated: content published afterwards is not in it.
  const older = current && lastPublished && new Date(current.created_at) < new Date(lastPublished);
  return (
    <Card id="portal-report" title="Informe">
      {current ? (
        <>
          <div className="portal-report">
            <p>
              <strong>Informe de resultados · {campaignName(current.campaign_id)}</strong>
              <span className="portal-report-meta">
                Versión {current.version} · <span className="portal-chip">Aprobado el {date(current.approved_at)}</span>
              </span>
            </p>
            <button type="button" className="ws-button" onClick={() => download(current)}>Descargar informe en PDF</button>
          </div>
          {older && (
            <p className="review-warning" role="note">
              Puede estar desactualizado: este informe se generó el {date(current.created_at)} y lo publicado en este portal
              después de esa fecha puede no estar incluido.
            </p>
          )}
        </>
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
                  Descargar informe de {lower(campaignName(r.campaign_id))}, versión {r.version}, en PDF
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Card>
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
  const lastPublished = [results?.published_at ?? "", ...insights.map((i) => i.published_at)].sort().pop() ?? "";
  const wordingKnown = (campaign?: string) =>
    data.results.find((r) => r.campaign.id === campaign)?.questionnaire_version === questionnaire.version;
  return (
    <div className="workspace-portal ws-page">
      <AnalysisHeader title="Resultados de tu evaluación" context="company" />
      <PageNav />
      <Overview data={data} results={results} campaignId={campaignId} campaigns={campaigns} onCampaign={setCampaignId}
        insights={insights} actions={actions} preview={preview} />
      <Results key={campaignId} results={results} />
      <Heard insights={insights} data={data} wordingKnown={wordingKnown} />
      <Plan insights={insights} actions={actions} preview={preview} />
      <Report data={data} user={user} campaignId={campaignId} lastPublished={lastPublished} />
    </div>
  );
}
