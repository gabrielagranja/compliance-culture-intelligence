import { Link } from "wouter";
import Results from "./Results";
import DimensionComparison from "./DimensionComparison";
import { dimensionLabel, questionText, type GroupResult } from "./pulseData";
import type { CampaignResults, EvolutionResult } from "./consultancyApi";

const percent = (value: number | null | undefined) => typeof value === "number" ? `${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %` : "—";

export default function AnalysisWorkspace({ data, company, campaign, tab = "resumen", questionId, evolution, campaignsCount, findingsCount }: {
  data: CampaignResults;
  company: string;
  campaign: string;
  tab?: string;
  questionId?: string;
  evolution?: EvolutionResult;
  campaignsCount?: number;
  findingsCount?: number;
}) {
  const base = `/consultoria/${company}/${campaign}`;
  const tabs = [
    { key: "resumen", label: "Resumen", href: base },
    { key: "bloques", label: "8 bloques", href: `${base}/analisis/bloques` },
    { key: "preguntas", label: "12 preguntas", href: `${base}/analisis/preguntas` },
    { key: "areas", label: "Áreas", href: `${base}/analisis/areas` },
    { key: "evolucion", label: "Evolución", href: `/consultoria/${company}/evolucion` },
  ];
  const published = data.company.status === "published";
  const dimensions = data.company.dimensions ?? [];
  const questions = data.company.questions ?? [];
  const selectedQuestion = questions.find((item) => item.id === questionId);
  const title = tab === "resumen" ? `Campaña de ${data.campaign.label.toLowerCase()}` : tab === "bloques" ? "Resultados por dimensión" : tab === "preguntas" || tab === "detalle-pregunta" ? "Distribución de respuestas" : tab === "areas" ? "Áreas y privacidad" : "Análisis";
  return (
    <div className="workspace-analysis">
      <header className="workspace-heading">
        <p>Análisis · {data.campaign.label}</p>
        <h2>{title}</h2>
        <p>Resultados agregados y protegidos por el servidor.</p>
      </header>
      <nav className="workspace-tabs" aria-label="Secciones del análisis">
        {tabs.map((item) => <Link key={item.key} href={item.href} aria-current={tab === item.key || (tab === "detalle-pregunta" && item.key === "preguntas") ? "page" : undefined}>{item.label}</Link>)}
      </nav>
      {!published ? (
        <div className="workspace-card"><p role="status">Los resultados de la empresa están protegidos. No se muestran indicadores ni recuentos.</p></div>
      ) : <>
        {tab === "resumen" && <>
          <dl className="workspace-kpis">
            <div><dt>Participación</dt><dd>{percent(data.company.participation_percent)}<small>Dato aparte de los indicadores</small></dd></div>
            <div><dt>Campañas</dt><dd>{campaignsCount ?? "—"}<small>Campañas cerradas</small></dd></div>
            <div><dt>Hallazgos</dt><dd>{findingsCount ?? "—"}<small>En revisión</small></dd></div>
          </dl>
          <div className="workspace-grid">
            <DimensionComparison dimensions={dimensions} evolution={evolution} campaignLabel={data.campaign.label} company={company} />
            <div className="workspace-card"><h3>Requiere atención</h3><Attention dimensions={dimensions} /></div>
          </div>
          <div className="workspace-detail"><Results data={data} title="Detalle completo de la campaña" source={`${data.synthetic_notice} Cuestionario ${data.questionnaire_version}. Calculado y protegido en el servidor.`} /></div>
        </>}
        {tab === "bloques" && <DimensionComparison dimensions={dimensions} evolution={evolution} campaignLabel={data.campaign.label} company={company} detail />}
        {tab === "preguntas" && <div className="workspace-card"><h3>12 preguntas · distribución de respuestas</h3><p>Fortaleza agrupa las opciones 3 y 4; oportunidad de mejora, las opciones 1 y 2. La API no ofrece cada opción por separado.</p><div className="workspace-question-list">{questions.map((question) => <div key={question.id} className="workspace-question-row"><strong>{question.id}</strong><span>{questionText(question.id)}</span>{question.status === "published" && typeof question.strength_percent === "number" && typeof question.improvement_percent === "number" ? <><div className="workspace-question-bar" aria-hidden="true"><span style={{ width: `${question.improvement_percent}%` }} /><span style={{ width: `${question.strength_percent}%` }} /></div><Link href={`${base}/analisis/pregunta/${question.id}`}>Consultar detalle →</Link></> : <span>Resultado protegido o base insuficiente</span>}</div>)}</div></div>}
        {tab === "detalle-pregunta" && (selectedQuestion ? <div className="workspace-card workspace-question-detail"><h3>Pregunta {selectedQuestion.id} / {dimensionLabel(selectedQuestion.dimension)}</h3><p>{questionText(selectedQuestion.id)}</p>{selectedQuestion.status === "published" ? <div className="workspace-question-breakdown"><div><span>Oportunidad de mejora · opciones 1 y 2</span><meter min="0" max="100" value={selectedQuestion.improvement_percent ?? 0}>{percent(selectedQuestion.improvement_percent)}</meter><strong>{percent(selectedQuestion.improvement_percent)}</strong></div><div><span>Fortaleza · opciones 3 y 4</span><meter min="0" max="100" value={selectedQuestion.strength_percent ?? 0}>{percent(selectedQuestion.strength_percent)}</meter><strong>{percent(selectedQuestion.strength_percent)}</strong></div><div><span>No lo sé · sobre respuestas recibidas</span><meter min="0" max="100" value={selectedQuestion.dont_know_percent ?? 0}>{percent(selectedQuestion.dont_know_percent)}</meter><strong>{percent(selectedQuestion.dont_know_percent)}</strong></div></div> : <p role="status">Resultado protegido o base insuficiente.</p>}<p className="source">La API agrupa las opciones favorables y desfavorables; no publica los cinco porcentajes individuales mostrados en el diseño.</p><Link href={`${base}/analisis/preguntas`}>Volver a las 12 preguntas →</Link></div> : <p role="status">No existe esa pregunta en los resultados publicados.</p>)}
        {tab === "areas" && <div className="workspace-card table-scroll" tabIndex={0} role="region" aria-label="Resultados de áreas"><h3>Resultados por área</h3><table><caption>Estado de los resultados por área</caption><thead><tr><th scope="col">Área</th><th scope="col">Participación</th><th scope="col">Resultado</th><th scope="col">Acción</th></tr></thead><tbody>{data.areas.map((area) => <tr key={area.id}><th scope="row">{area.label}</th><td>{area.status === "published" ? percent(area.participation_percent) : "Protegido"}</td><td>{area.status === "published" ? "Agregado protegido" : "Sin publicación por privacidad"}</td><td>{area.status === "published" ? <button type="button" className="link-button" onClick={() => document.getElementById("detalle")?.scrollIntoView()}>Abrir selector de detalle</button> : "—"}</td></tr>)}</tbody></table><p className="privacy-alert">Los segmentos protegidos no muestran recuentos ni indicadores. Las reglas se aplican en el servidor.</p><div id="detalle"><Results data={data} title="Detalle de la población" /></div></div>}
      </>}
    </div>
  );
}

function Attention({ dimensions }: { dimensions: NonNullable<GroupResult["dimensions"]> }) {
  const priorities = dimensions.filter((item) => item.status === "published" && typeof item.improvement_percent === "number").sort((a, b) => b.improvement_percent! - a.improvement_percent!).slice(0, 3);
  if (!priorities.length) return <p role="status">No hay resultados publicables para priorizar.</p>;
  return <ol>{priorities.map((item) => <li key={item.id}><strong>{dimensionLabel(item.id)}</strong><br />Oportunidad de mejora {percent(item.improvement_percent)}</li>)}</ol>;
}
