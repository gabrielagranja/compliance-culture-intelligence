import { useState } from "react";
import { Link } from "wouter";
import Results from "./Results";
import DimensionComparison from "./DimensionComparison";
import AnalysisHeader, { type AnalysisTab } from "./AnalysisHeader";
import { dimensionLabel, questionnaire, questionText, unavailable } from "./pulseData";
import type { CampaignResults, EvolutionResult } from "./consultancyApi";

const percent = (value: number | null | undefined) => typeof value === "number" ? `${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %` : "—";
const whole = (value: number) => `${Math.round(value)} %`;

const titles: Record<string, string> = {
  resumen: "El pulso de la cultura",
  bloques: "Resultados por dimensión",
  preguntas: "Distribución de respuestas",
  "detalle-pregunta": "Distribución de respuestas",
  areas: "Áreas y privacidad",
};

export default function AnalysisWorkspace({ data, company, campaign, tab = "resumen", questionId, evolution, campaignsCount, pendingFindings }: {
  data: CampaignResults;
  company: string;
  campaign: string;
  tab?: string;
  questionId?: string;
  evolution?: EvolutionResult;
  campaignsCount?: number;
  pendingFindings?: number;
}) {
  const base = `/consultoria/${company}/${campaign}`;
  const published = data.company.status === "published";
  const dimensions = data.company.dimensions ?? [];
  const questions = data.company.questions ?? [];
  const headerTab: AnalysisTab = tab === "detalle-pregunta" ? "preguntas" : (["resumen", "bloques", "preguntas", "areas"].includes(tab) ? tab : "resumen") as AnalysisTab;
  const links = {
    distribution: `${base}/analisis/preguntas`,
    evidence: `${base}/revision`,
    copilot: `/consultoria/${company}/copilot`,
    evolution: `/consultoria/${company}/evolucion`,
  };
  return (
    <div className="ws-page">
      <AnalysisHeader title={titles[tab] ?? "Análisis"} tab={headerTab} />
      {!published ? (
        <div className="workspace-card"><p role="status">Los resultados de la empresa están protegidos. No se muestran indicadores ni recuentos.</p></div>
      ) : <>
        {data.synthetic_notice && <p className="ws-note ws-data-state">Datos de demostración</p>}
        {(data.excluded_questions ?? []).length > 0 && <p className="campaign-left-out" role="note">
          <strong>Fuera de los indicadores:</strong>{" "}
          {data.excluded_questions!.map((q) => `${q.id} (${q.reason})`).join(", ")}, y las dimensiones{" "}
          {[...new Set(data.excluded_questions!.map((q) => dimensionLabel(q.dimension)))].join(", ")}. Se cambiaron en esta campaña y no se comparan con otras.
        </p>}
        {tab === "resumen" && <>
          <div className="ws-kpis">
            <section className="ws-kpi" aria-labelledby="kpi-participation">
              <h3 id="kpi-participation">Participación</h3>
              <p className="ws-kpi-value">{percent(data.company.participation_percent)}</p>
              <p className="ws-kpi-sub">{typeof data.company.responses === "number" && typeof data.company.headcount === "number" ? `${data.company.responses} de ${data.company.headcount}` : "Dato aparte de los indicadores"}</p>
            </section>
            <section className="ws-kpi" aria-labelledby="kpi-campaigns">
              <h3 id="kpi-campaigns">Campañas</h3>
              <p className="ws-kpi-value">{campaignsCount ?? "—"}</p>
              <p className="ws-kpi-sub">{evolution?.status === "comparable" ? "Mediciones comparables" : "Campañas cerradas"}</p>
            </section>
            <section className="ws-kpi" aria-labelledby="kpi-findings">
              <h3 id="kpi-findings">Hallazgos</h3>
              <p className="ws-kpi-value">{pendingFindings ?? "—"}</p>
              <p className="ws-kpi-sub">Propuestas para revisión</p>
            </section>
          </div>
          <div className="ws-split">
            <DimensionComparison dimensions={dimensions} evolution={evolution} campaignLabel={data.campaign.label} links={links} />
            <nav className="workspace-card ws-side ws-actions" aria-labelledby="attention-title">
              <h3 id="attention-title">Requiere atención</h3>
              <ul>
                <li><Link href={`${base}/revision`}><strong>Revisar hallazgos</strong><span>{pendingFindings ? `${pendingFindings} propuestas pendientes` : "Propuestas pendientes"}</span></Link></li>
                <li><Link href={`${base}/analisis/areas`}><strong>Privacidad</strong><span>Áreas protegidas</span></Link></li>
                <li><Link href={links.evolution}><strong>Comparar campañas</strong><span>Evolución temporal</span></Link></li>
                <li><Link href={`${base}/informes`}><strong>Preparar informe</strong><span>Versiones y publicación</span></Link></li>
                <li><Link href={links.copilot}><strong>Consultar al Copilot</strong><span>Evidencias y políticas</span></Link></li>
              </ul>
            </nav>
          </div>
          <details className="workspace-card ws-more">
            <summary>Detalle por población, pregunta y metodología</summary>
            <Results data={data} title="Detalle completo de la campaña" source={`Cuestionario ${data.questionnaire_version}${data.questionnaire_intact === false ? ", con preguntas cambiadas en esta campaña" : ""}. Calculado y protegido en el servidor.`} />
          </details>
        </>}
        {tab === "bloques" && <DimensionComparison dimensions={dimensions} evolution={evolution} campaignLabel={data.campaign.label} links={links} detail />}
        {tab === "preguntas" && <Questions questions={questions} base={base} />}
        {tab === "detalle-pregunta" && <QuestionDetail question={questions.find((q) => q.id === questionId)} base={base} />}
        {tab === "areas" && <Areas data={data} />}
      </>}
    </div>
  );
}

type Question = NonNullable<CampaignResults["company"]["questions"]>[number];

/** Each bar is over the answers received: improvement and strength are re-based from valid answers, "No lo sé" is shown apart. */
function Questions({ questions, base }: { questions: Question[]; base: string }) {
  return (
    <section className="workspace-card" aria-labelledby="questions-title">
      <h3 id="questions-title">12 preguntas · distribución de respuestas</h3>
      <ul className="ws-questions">
        {questions.map((q) => {
          const ok = q.status === "published" && typeof q.strength_percent === "number" && typeof q.improvement_percent === "number";
          const unknown = ok ? q.dont_know_percent ?? 0 : 0;
          const valid = 100 - unknown;
          const improvement = ok ? (q.improvement_percent! * valid) / 100 : 0;
          const strength = ok ? (q.strength_percent! * valid) / 100 : 0;
          return (
            <li key={q.id} className="ws-question">
              <span className="ws-question-code" title={questionText(q.id)}>{q.id}<span className="workspace-sr-only">: {questionText(q.id)}</span></span>
              {ok ? (
                <div className="ws-stack" role="img" aria-label={`Oportunidad de mejora ${percent(q.improvement_percent)} y fortaleza ${percent(q.strength_percent)} de las respuestas válidas; «No lo sé» ${percent(q.dont_know_percent)} de las recibidas`}>
                  <span className="ws-stack-improvement" style={{ width: `${improvement}%` }}>{improvement >= 9 && whole(q.improvement_percent!)}</span>
                  <span className="ws-stack-strength" style={{ width: `${strength}%` }}>{strength >= 9 && whole(q.strength_percent!)}</span>
                  <span className="ws-stack-unknown" style={{ width: `${unknown}%` }} />
                </div>
              ) : <span className="ws-note">{unavailable(q, "question", "Resultado protegido o base insuficiente")}</span>}
              {ok ? <Link href={`${base}/analisis/pregunta/${q.id}`}>Consultar detalle <span aria-hidden="true">→</span></Link> : <span />}
            </li>
          );
        })}
      </ul>
      <p className="ws-legend">
        <span><i className="ws-stack-improvement" />Oportunidad de mejora (opciones 1 y 2)</span>
        <span><i className="ws-stack-strength" />Fortaleza (opciones 3 y 4)</span>
        <span><i className="ws-stack-unknown" />No lo sé</span>
        <span>Las cifras de la barra son sobre respuestas válidas.</span>
      </p>
    </section>
  );
}

function QuestionDetail({ question, base }: { question?: Question; base: string }) {
  if (!question) return <p role="status">No existe esa pregunta en los resultados publicados.</p>;
  // The wording of each option of the official question, in order, with the group it belongs to.
  const official = questionnaire.questions.find((q) => q.id === question.id);
  const options = (official?.options ?? []).map((label, i) => ({ value: String(i + 1), label, group: i < 2 ? "Oportunidad de mejora" : "Fortaleza" }));
  return (
    <section className="workspace-card workspace-question-detail" aria-labelledby="question-title">
      <h3 id="question-title">Pregunta {question.id} / {dimensionLabel(question.dimension)}</h3>
      <p>{questionText(question.id)}</p>
      {question.status === "published" ? (
        <>
          <div className="workspace-question-breakdown">
            {question.option_percent
              ? options.map(({ value, label, group }) => (
                <div key={value} className={`ws-option ws-option-${group === "Fortaleza" ? "strength" : "improvement"}`}>
                  <span>{label} <span className="ws-option-group">· {group}</span></span>
                  <span className="ws-option-bar" aria-hidden="true"><i style={{ width: `${question.option_percent![value] ?? 0}%` }} /></span>
                  <strong>{percent(question.option_percent![value])}</strong>
                </div>
              ))
              : <>
                <div><span>Oportunidad de mejora · opciones 1 y 2</span><meter min="0" max="100" value={question.improvement_percent ?? 0}>{percent(question.improvement_percent)}</meter><strong>{percent(question.improvement_percent)}</strong></div>
                <div><span>Fortaleza · opciones 3 y 4</span><meter min="0" max="100" value={question.strength_percent ?? 0}>{percent(question.strength_percent)}</meter><strong>{percent(question.strength_percent)}</strong></div>
              </>}
            <div className="ws-option ws-option-unknown"><span>{questionnaire.dontKnowLabel} <span className="ws-option-group">· sobre las respuestas recibidas</span></span><span className="ws-option-bar" aria-hidden="true"><i style={{ width: `${question.dont_know_percent ?? 0}%` }} /></span><strong>{percent(question.dont_know_percent)}</strong></div>
          </div>
          <p className="ws-note">
            Las cuatro opciones suman el 100 % de las respuestas válidas. Fortaleza: {percent(question.strength_percent)} (opciones 3 y 4);
            oportunidad de mejora: {percent(question.improvement_percent)} (opciones 1 y 2).
          </p>
        </>
      ) : <p role="status">{unavailable(question, "question", "Resultado protegido o base insuficiente")}.</p>}
      <Link href={`${base}/analisis/preguntas`}>Volver a las 12 preguntas <span aria-hidden="true">→</span></Link>
    </section>
  );
}

function Areas({ data }: { data: CampaignResults }) {
  const [open, setOpen] = useState<string | null>(null);
  const area = data.areas.find((a) => a.id === open && a.status === "published");
  return (
    <>
      <section className="workspace-card" aria-labelledby="areas-title">
        <h3 id="areas-title">Resultados por área</h3>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Resultados por área">
          <table className="ws-table">
            <caption className="workspace-sr-only">Participación de cada área; las áreas protegidas no muestran resultados</caption>
            <thead><tr><th scope="col">Área</th><th scope="col">Participación</th><th scope="col">Detalle</th></tr></thead>
            <tbody>
              {data.areas.map((a) => (
                <tr key={a.id}>
                  <th scope="row">{a.label}</th>
                  {a.status === "published" ? <>
                    <td>{percent(a.participation_percent)}</td>
                    <td><button type="button" className="ws-link-button" aria-expanded={open === a.id} aria-controls="area-detail" onClick={() => setOpen(open === a.id ? null : a.id)}>Ver detalle de {a.label} <span aria-hidden="true">→</span></button></td>
                  </> : <>
                    <td>Protegido</td>
                    <td className="ws-note">Sin detalle: grupo protegido</td>
                  </>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {area && <AreaComparison area={area} company={data.company} campaign={data.campaign.label} />}
      <p className="ws-chip ws-chip-wide">Segmentación demográfica desactivada · pendiente de ratificación</p>
    </>
  );
}

type Dimension = NonNullable<CampaignResults["company"]["dimensions"]>[number];

/** The selected area against the company, dimension by dimension: same campaign, same calculation (strength) and scale. */
function AreaComparison({ area, company, campaign }: { area: CampaignResults["areas"][number]; company: CampaignResults["company"]; campaign: string }) {
  const companyBy = new Map((company.dimensions ?? []).map((d: Dimension) => [d.id, d]));
  const rows = (area.dimensions ?? []).map((d) => {
    const c = companyBy.get(d.id);
    return { id: d.id, label: dimensionLabel(d.id), area: d, company: c };
  });
  const value = (d?: Dimension) => d?.status === "published" && typeof d.strength_percent === "number" ? d.strength_percent : null;
  return (
    <section id="area-detail" className="workspace-card" aria-labelledby="area-detail-title">
      <h3 id="area-detail-title">{area.label} frente a la empresa</h3>
      <p className="ws-note">Participación {percent(area.participation_percent)}: dato aparte, no modifica ningún indicador. Fortaleza por dimensión · {campaign}.</p>
      <p className="ws-legend" aria-hidden="true">
        <span><i className="ws-area-key ws-area-key-area" />{area.label}</span>
        <span><i className="ws-area-key ws-area-key-company" />Empresa</span>
      </p>
      <ul className="ws-area-bars">
        {rows.map((r) => {
          const mine = value(r.area), all = value(r.company);
          return (
            <li key={r.id}>
              <span className="ws-area-label">{r.label}</span>
              <span className="ws-area-pair">
                {mine === null
                  ? <span className="ws-note">{unavailable(r.area, "dimension")}</span>
                  : <span className="ws-area-row"><span className="ws-option-bar ws-bar-area"><i style={{ width: `${mine}%` }} /></span><strong>{percent(mine)}</strong></span>}
                {all === null
                  ? <span className="ws-note">Empresa: {unavailable(r.company ?? { status: "insufficient" }, "dimension")}</span>
                  : <span className="ws-area-row"><span className="ws-option-bar ws-bar-company"><i style={{ width: `${all}%` }} /></span><strong>{percent(all)}</strong></span>}
              </span>
            </li>
          );
        })}
      </ul>
      <details className="ws-table-details">
        <summary>Ver tabla de valores</summary>
        <div className="table-scroll" tabIndex={0} role="region" aria-label={`Fortaleza por dimensión: ${area.label} y empresa`}>
          <table className="ws-table">
            <caption className="workspace-sr-only">Fortaleza por dimensión en {area.label} y en la empresa · {campaign}</caption>
            <thead><tr><th scope="col">Dimensión</th><th scope="col">{area.label}</th><th scope="col">Empresa</th><th scope="col">Diferencia</th></tr></thead>
            <tbody>{rows.map((r) => {
              const mine = value(r.area), all = value(r.company);
              return <tr key={r.id}>
                <th scope="row">{r.label}</th>
                <td>{mine === null ? unavailable(r.area, "dimension") : percent(mine)}</td>
                <td>{all === null ? unavailable(r.company ?? { status: "insufficient" }, "dimension") : percent(all)}</td>
                <td>{mine !== null && all !== null ? `${mine - all > 0 ? "+" : ""}${(mine - all).toLocaleString("es-ES", { maximumFractionDigits: 1 })} p.p.` : "—"}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
