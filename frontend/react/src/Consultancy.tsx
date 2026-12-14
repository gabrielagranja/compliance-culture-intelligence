import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link, Redirect, Route, Switch, useLocation, useParams } from "wouter";
import { Pulse } from "./App";
import { type BaseChanges, campaignQuestions, leftOut, PART_SIZE, questionnaire, SENT_TEXT } from "./pulseData";
import Portal from "./Portal";
import Review from "./Review";
import CopilotPanel from "./CopilotPanel";
import WorkspaceShell from "./WorkspaceShell";
import Login from "./Login";
import AnalysisHeader from "./AnalysisHeader";
import { WorkspaceContext, useWorkspace } from "./workspaceContext";
import AnalysisWorkspace from "./AnalysisWorkspace";
import { isSection, OVERVIEW, overviewHref, routeCompany, SECTIONS, type SectionId } from "./sections";
import { ITEM_COLUMN, loadSection, sectionRows, unavailableRow, type Row } from "./portfolioSections";
import { inProgress, monthName, suggestedMonth } from "./surveys";
import { NO_PASSWORD_NOTICE, profileAbilities, profileName } from "./profileName";
import { companyName, evaluationTitle, journeyOf, LEVELS, loadCompany, priorityNotices, stateCounts, stepCounts, stepDescription, STEPS, type Attention, type CompanyJourney, type Evaluation } from "./portfolioJourney";
// Recharts is only downloaded when the comparison is opened.
const Evolution = lazy(() => import("./Evolution"));
import {
  api,
  apiPost,
  ApiError,
  review,
  type Campaign,
  type CampaignResults,
  type CustomQuestion,
  type CustomResult,
  type CampaignSettings,
  type Company,
  type DemoUser,
  type EvolutionResult,
  type PortalContent,
} from "./consultancyApi";

type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: T };

function useLoad<T>(load: (() => Promise<T>) | null, deps: unknown[]): Load<T> | null {
  const key = JSON.stringify(deps);
  const [result, setResult] = useState<{ key: string; value: Load<T> | null }>(() => ({ key, value: load ? { state: "loading" } : null }));
  useEffect(() => {
    if (!load) {
      setResult({ key, value: null });
      return;
    }
    let active = true;
    setResult({ key, value: { state: "loading" } });
    load().then(
      (data) => active && setResult({ key, value: { state: "ready", data } }),
      (error: unknown) =>
        active &&
        setResult({ key, value: { state: "error", message: error instanceof ApiError ? error.message : "Error inesperado." } }),
    );
    return () => {
      active = false;
    };
  }, [key]);
  return result.key === key ? result.value : load ? { state: "loading" } : null;
}

function Status<T>({ load, children }: { load: Load<T> | null; children: (data: T) => ReactNode }) {
  if (!load) return null;
  if (load.state === "loading") return <p role="status">Cargando…</p>;
  if (load.state === "error") return <p role="alert">{load.message}</p>;
  return <>{children(load.data)}</>;
}

const campaignStatus: Record<string, string> = { borrador: "Borrador", abierta: "Abierta", cerrada: "Cerrada" };

// 6.1: the consultant prepares one campaign at a time as a draft, personalises and previews it, then
// opens it (which creates its link and QR) and closes it. Only a closed campaign is analysed.
// A modal dialog for a rule that stops an action: the focus moves into it, Tab stays inside, Escape or «Volver»
// closes it and the focus goes back to the button that opened it.
function RuleDialog({ title, text, action, onClose }: { title: string; text: string; action: { label: string; href: string }; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("a, button")?.focus();
    return () => opener?.focus();
  }, []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    if (e.key !== "Tab") return;
    const items = [...(box.current?.querySelectorAll<HTMLElement>("a, button") ?? [])];
    const first = items[0], last = items.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  return <div className="ws-dialog-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
    <div ref={box} className="ws-dialog" role="dialog" aria-modal="true" aria-labelledby="ws-dialog-title" aria-describedby="ws-dialog-text" onKeyDown={keys}>
      <h3 id="ws-dialog-title">{title}</h3>
      <p id="ws-dialog-text">{text}</p>
      <div className="ws-dialog-actions">
        <Link className="ws-button" href={action.href}>{action.label}</Link>
        <button type="button" className="ws-button ws-button-secondary" onClick={onClose}>Volver</button>
      </div>
    </div>
  </div>;
}

// The rule that stops a new survey (one in progress per company, as the API enforces), in the words agreed.
function creationRule(company: string, current: Campaign) {
  const when = current.label.toLowerCase();
  return current.status === "abierta"
    ? { title: "Ya hay una encuesta abierta", text: `Solo puede haber una encuesta en curso por empresa y la de ${when} está abierta: ciérrala antes de crear otra.`, action: { label: "Ver encuesta abierta", href: `/consultoria/${company}/campanas/${current.id}` } }
    : { title: "Ya hay una encuesta en borrador", text: `Solo puede haber una encuesta en curso por empresa y ya hay un borrador (${when}): termínalo o descártalo antes de crear otro.`, action: { label: "Continuar el borrador", href: `/consultoria/${company}/campanas/${current.id}` } };
}

// «Crear encuesta»: creates the draft right away for the company already chosen (or the one picked here from the
// portfolio), with the next free month as its id and name, and opens it on «Personaliza», where the name and texts
// are adapted. When the rules do not allow another survey yet, a dialog says why and leads to the one in progress.
function CreateSurvey({ user, companies, company }: { user: DemoUser; companies: Company[]; company?: string }) {
  const [, navigate] = useLocation();
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState(companies.length === 1 ? companies[0].id : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const chosen = company ?? picked;
  const campaigns = useLoad(chosen ? () => api.campaigns(user.id, chosen) : null, [user.id, chosen]);
  const list = campaigns?.state === "ready" ? campaigns.data : undefined;
  const current = list ? inProgress(list) : undefined;
  const [ruleOpen, setRuleOpen] = useState(false);
  const create = async () => {
    if (!chosen || !list) return;
    if (current) { setRuleOpen(true); return; }
    const id = suggestedMonth(list);
    setBusy(true);
    setMessage("");
    try {
      await apiPost(`/companies/${encodeURIComponent(chosen)}/campaigns`, user.id, { id, label: monthName(id) });
      navigate(`/consultoria/${chosen}/campanas/${id}`);
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Error inesperado.");
      setBusy(false);
    }
  };
  const rule = ruleOpen && current && <RuleDialog {...creationRule(chosen, current)} onClose={() => setRuleOpen(false)} />;
  const ready = !!list && !busy;
  if (company) return <div className="ws-create">
    <div className="ws-create-row">
      <button type="button" className="ws-button" disabled={!ready} aria-haspopup={current ? "dialog" : undefined} onClick={() => void create()}>
        {busy ? "Creando el borrador…" : "Crear encuesta"}
      </button>
      {rule}
    </div>
    {message && <p role="alert">{message}</p>}
  </div>;
  return <div className="ws-create">
    <div className="ws-create-row">
      <button type="button" className="ws-button" aria-expanded={choosing} aria-controls="create-survey" onClick={() => setChoosing((value) => !value)}>Crear encuesta</button>
    </div>
    {choosing && <div id="create-survey" className="ws-create-row ws-create-choose" role="group" aria-label="Crear encuesta">
      <label htmlFor="create-survey-company">Empresa</label>
      <select id="create-survey-company" value={picked} onChange={(e) => { setPicked(e.target.value); setMessage(""); }}>
        <option value="">Elige una empresa de tu cartera</option>
        {companies.map((c) => <option key={c.id} value={c.id}>{companyName(c)}</option>)}
      </select>
      <button type="button" className="ws-button" disabled={!ready} aria-haspopup={current ? "dialog" : undefined} onClick={() => void create()}>
        {busy ? "Creando el borrador…" : "Crear el borrador"}
      </button>
      {rule}
    </div>}
    {message && <p role="alert">{message}</p>}
  </div>;
}

// One row of the portfolio: the company's latest closed campaign and whether one is open.
function PortfolioRow({ user, company }: { user: DemoUser; company: Company }) {
  const campaigns = useLoad(() => api.campaigns(user.id, company.id), [user.id, company.id]);
  const list = campaigns?.state === "ready" ? campaigns.data : [];
  const latest = list.filter((c) => c.status === "cerrada").at(-1);
  const open = list.find((c) => c.status === "abierta");
  return <tr>
    <th scope="row">{companyName(company)}</th>
    <td>{campaigns?.state === "loading" ? "Cargando…" : latest ? latest.label : "Sin campañas cerradas"}</td>
    <td>{open ? <span className="ws-status">Abierta: {open.label.toLowerCase()}</span> : "Ninguna abierta"}</td>
    <td><Link href={`/consultoria/${company.id}`}>Ver resumen de {company.name.replace(/ \(ficticia.*\)$/, "")} <span aria-hidden="true">→</span></Link></td>
  </tr>;
}

// The consultancy's whole portfolio: no company is chosen for the user; each row leads to that company's summary.
function Portfolio({ user }: { user: DemoUser }) {
  const companies = useLoad(() => api.companies(user.id), [user.id]);
  if (user.role !== "consultor") return <Redirect to="/consultoria/inicio" />;
  return (
    <div className="ws-page">
      <AnalysisHeader title="Cartera de empresas" context="none" />
      <Status load={companies}>
        {(list: Company[]) => !list.length ? <p role="status">Esta identidad no tiene acceso a datos de ninguna empresa.</p> : (
          <section className="workspace-card" aria-labelledby="portfolio-title">
            <h3 id="portfolio-title">Empresas de tu cartera</h3>
            <p className="ws-note">Selecciona una empresa para ver su evolución, los resultados de su última encuesta y lo que requiere atención.</p>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Cartera de empresas">
              <table className="ws-table">
                <caption className="workspace-sr-only">Empresas de la cartera</caption>
                <thead><tr><th scope="col">Empresa</th><th scope="col">Última encuesta cerrada</th><th scope="col">Campaña en curso</th><th scope="col">Acción</th></tr></thead>
                <tbody>{list.map((company) => <PortfolioRow key={company.id} user={user} company={company} />)}</tbody>
              </table>
            </div>
          </section>
        )}
      </Status>
    </div>
  );
}

// Summary of one company for the consultancy: evolution first, then the latest survey, then what needs attention,
// and from there the analysis, findings, plans, reports and publication.
function CompanySummary({ user }: { user: DemoUser }) {
  const { company = "" } = useParams<{ company: string }>();
  const { company: current } = useWorkspace();
  const campaigns = useLoad(() => api.campaigns(user.id, company), [user.id, company]);
  const list = campaigns?.state === "ready" ? campaigns.data : [];
  const latest = list.filter((c) => c.status === "cerrada").at(-1);
  const open = list.find((c) => c.status === "abierta");
  const evolution = useLoad(() => api.evolution(user.id, company), [user.id, company]);
  const results = useLoad(latest ? () => api.results(user.id, company, latest.id) : null, [user.id, company, latest?.id]);
  const findings = useLoad(latest ? () => review.list(user.id, company, latest.id) : null, [user.id, company, latest?.id]);
  const portal = useLoad(() => api.portal(user.id, company), [user.id, company]);
  const name = (current?.id === company ? current.name : company).replace(/ \(ficticia.*\)$/, "");
  const base = latest ? `/consultoria/${company}/${latest.id}` : `/consultoria/${company}/campanas`;
  const group = results?.state === "ready" ? results.data.company : null;
  const pending = findings?.state === "ready" ? findings.data.filter((item) => !["aprobado", "descartado"].includes(item.status)).length : 0;
  const published = portal?.state === "ready" && latest ? portal.data.results.some((r) => r.campaign.id === latest.id) : true;
  const alerts = results?.state === "ready" ? results.data.alerts.length : 0;
  const attention = [
    open && { href: `/consultoria/${company}/campanas`, title: `Campaña de ${open.label.toLowerCase()} abierta`, note: "Recogiendo respuestas; ciérrala para analizarla" },
    pending > 0 && { href: `${base}/revision`, title: `${pending} ${pending === 1 ? "hallazgo pendiente" : "hallazgos pendientes"} de revisión`, note: latest?.label ?? "" },
    latest && !published && { href: `${base}/informes`, title: "Resultados sin publicar en el portal", note: `${latest.label}: la empresa todavía no los ve` },
    alerts > 0 && { href: `${base}/analisis/areas`, title: `${alerts} ${alerts === 1 ? "área" : "áreas"} con menos de 10 personas`, note: "Se recomienda agruparlas" },
  ].filter(Boolean) as { href: string; title: string; note: string }[];
  return (
    <div className="ws-page">
      <AnalysisHeader title={`Resumen de ${name}`} context="company" />
      <section className="workspace-card" aria-labelledby="summary-evolution-title">
        <h3 id="summary-evolution-title">Evolución entre campañas</h3>
        <Status load={evolution}>
          {(data: EvolutionResult) => data.status === "comparable"
            ? <Suspense fallback={<p role="status">Cargando el gráfico…</p>}><Evolution key={company} data={data} company={name} compact /></Suspense>
            : <p role="status">{data.reason}</p>}
        </Status>
        <p><Link href={`/consultoria/${company}/evolucion`}>Ver la evolución en detalle <span aria-hidden="true">→</span></Link></p>
      </section>
      <div className="ws-split">
        <section className="workspace-card" aria-labelledby="summary-latest-title">
          <h3 id="summary-latest-title">Última encuesta{latest ? `: ${latest.label.toLowerCase()}` : ""}</h3>
          {campaigns?.state === "loading" ? <p role="status">Cargando…</p> : !latest ? <p role="status">Todavía no hay ninguna campaña cerrada.</p> : (
            <Status load={results}>
              {(data: CampaignResults) => data.company.status !== "published" ? <p role="status">Los resultados de la empresa en esta campaña están protegidos: no se muestran cifras.</p> : <>
                {typeof group?.responses === "number" && typeof group.headcount === "number" && typeof group.participation_percent === "number" && <Participation responses={group.responses} headcount={group.headcount} percent={group.participation_percent} />}
                <div className="table-scroll" tabIndex={0} role="region" aria-label="Fortaleza por dimensión en la última encuesta">
                  <table className="ws-table">
                    <caption className="workspace-sr-only">Fortaleza por dimensión en la última encuesta</caption>
                    <thead><tr><th scope="col">Dimensión</th><th scope="col">Fortaleza</th></tr></thead>
                    <tbody>{(data.company.dimensions ?? []).map((d) => <tr key={d.id}><th scope="row">{d.label}</th><td>{d.status === "published" && typeof d.strength_percent === "number" ? `${d.strength_percent.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %` : "Sin datos suficientes"}</td></tr>)}</tbody>
                  </table>
                </div>
              </>}
            </Status>
          )}
          {latest && <p><Link href={base}>Analizar la encuesta de {latest.label.toLowerCase()} <span aria-hidden="true">→</span></Link></p>}
        </section>
        <section className="workspace-card ws-side ws-actions" aria-labelledby="summary-attention-title">
          <h3 id="summary-attention-title">Requiere atención</h3>
          {attention.length ? <ul>{attention.map((item) => <li key={item.title}><Link href={item.href}><strong>{item.title}</strong><span>{item.note}</span></Link></li>)}</ul> : <p role="status">Nada pendiente en esta empresa.</p>}
        </section>
      </div>
      <nav className="workspace-card ws-actions" aria-labelledby="summary-next-title">
        <h3 id="summary-next-title">Continuar el trabajo</h3>
        <ul className="ws-next">
          <li><Link href={base}><strong>Análisis</strong><span>Bloques, preguntas y áreas</span></Link></li>
          <li><Link href={latest ? `${base}/revision` : base}><strong>Hallazgos</strong><span>Revisión y aprobación</span></Link></li>
          <li><Link href={latest ? `${base}/planes` : base}><strong>Planes de acción</strong><span>Seguimiento de intervenciones</span></Link></li>
          <li><Link href={latest ? `${base}/informes` : base}><strong>Informes y publicación</strong><span>Informe ejecutivo y resultados en el portal</span></Link></li>
          <li><Link href={`/consultoria/${company}/campanas`}><strong>Encuestas</strong><span>Abrir y cerrar campañas</span></Link></li>
          <li><Link href={`/consultoria/${company}/portal`}><strong>Vista previa del portal</strong><span>Lo que ve la empresa</span></Link></li>
        </ul>
      </nav>
    </div>
  );
}

function CampaignView({ user }: { user: string }) {
  const { company = "", campaign = "", tab, question } = useParams<{ company: string; campaign: string; tab?: string; question?: string }>();
  const results = useLoad(() => api.results(user, company, campaign), [user, company, campaign]);
  const campaignList = useLoad(() => api.campaigns(user, company), [user, company]);
  const findings = useLoad(() => review.list(user, company, campaign), [user, company, campaign]);
  const evolution = useLoad(() => api.evolution(user, company), [user, company]);
  const pending = findings?.state === "ready" ? findings.data.filter((item) => !["aprobado", "publicado", "descartado"].includes(item.status)).length : undefined;
  return (
    <Status load={results}>
      {(data: CampaignResults) => (
        <AnalysisWorkspace key={`${company}/${campaign}/${tab ?? "resumen"}/${question ?? ""}`} data={data} company={company} campaign={campaign} tab={question ? "detalle-pregunta" : tab} questionId={question} evolution={evolution?.state === "ready" ? evolution.data : undefined} campaignsCount={campaignList?.state === "ready" ? campaignList.data.filter((item) => item.status === "cerrada").length : undefined} pendingFindings={pending} />
      )}
    </Status>
  );
}

function PortalView({ user }: { user: DemoUser }) {
  const { company = "" } = useParams<{ company: string }>();
  const portal = useLoad(() => api.portal(user.id, company), [user.id, company]);
  return (
    <div className="ws-page">
      <Status load={portal}>
        {(data: PortalContent) => <Portal data={data} preview={user.role === "consultor"} user={user.id} />}
      </Status>
      <div className="workspace-card workspace-copilot-conversation"><CopilotPanel user={user.id} company={company} /></div>
    </div>
  );
}

function ReviewView({ user, mode = "hallazgos" }: { user: string; mode?: "hallazgos" | "planes" | "informes" }) {
  const { company = "", campaign = "" } = useParams<{ company: string; campaign: string }>();
  return <Review key={`${user}/${company}/${campaign}/${mode}`} user={user} company={company} campaign={campaign} mode={mode} />;
}

function EvolutionView({ user }: { user: string }) {
  const { company = "" } = useParams<{ company: string }>();
  const evolution = useLoad(() => api.evolution(user, company), [user, company]);
  const companies = useLoad(() => api.companies(user), [user]);
  const found = companies?.state === "ready" ? companies.data.find((c) => c.id === company) : undefined;
  const name = found && companyName(found);
  return (
    <div className="ws-page">
      <AnalysisHeader title="Evolución de la cultura" tab="evolucion" />
      <Status load={evolution}>
        {(data: EvolutionResult) => (
          <div className="ws-split">
            <section className="workspace-card" aria-labelledby="evolution-title">
              <h3 id="evolution-title">Evolución por dimensión</h3>
              <Suspense fallback={<p role="status">Cargando el gráfico…</p>}>
                <Evolution key={company} data={data} company={name} compact />
              </Suspense>
            </section>
            <aside className="workspace-card ws-side ws-actions" aria-labelledby="comparison-title">
              <h3 id="comparison-title">Comparación</h3>
              <ul>
                <li><div><strong>Campañas comparables</strong><span>{data.status === "comparable" ? `${data.campaigns.length} · misma versión del Pulse (${data.questionnaire_version})` : data.reason}</span></div></li>
                <li><div><strong>Variación observada</strong><span>En puntos porcentuales, entre la primera y la última campaña (tabla de valores)</span></div></li>
                <li><div><strong>Sin cambio concluyente</strong><span>Una diferencia pequeña puede deberse al azar: evita sobreinterpretarla</span></div></li>
                <li><div><strong>Privacidad</strong><span>{data.status === "comparable" ? `Solo agregados publicados; un grupo con menos de ${data.privacy.minimum_publication} respuestas en alguna campaña no se muestra` : "Solo agregados publicados"}</span></div></li>
              </ul>
            </aside>
          </div>
        )}
      </Status>
    </div>
  );
}

function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 6 || hour >= 21 ? "Buenas noches" : hour < 14 ? "Buenos días" : "Buenas tardes";
}

function WorkspaceHome({ user }: { user: DemoUser | null }) {
  const companies = useLoad(user ? () => api.companies(user.id) : null, [user?.id]);
  if (!user) return <div className="workspace-card"><h2>La cultura se construye.</h2><p>Selecciona tu perfil para abrir tu cartera.</p></div>;
  return <Status load={companies}>{(list: Company[]) => {
    if (!list.length) return <p role="status">Esta identidad no tiene empresas disponibles.</p>;
    // The client company enters its own portal: only what the consultancy published.
    if (user.role !== "consultor") return <Redirect to={`/consultoria/${list[0].id}/portal`} replace />;
    return <ConsultantHome user={user} companies={list} />;
  }}</Status>;
}

function Participation({ responses, headcount, percent }: { responses: number; headcount: number; percent: number }) {
  const r = 26;
  const length = 2 * Math.PI * r;
  const shown = percent.toLocaleString("es-ES", { maximumFractionDigits: 0 });
  return <div className="workspace-participation">
    <svg viewBox="0 0 64 64" width="72" height="72" role="img" aria-label={`Participación del ${shown} %: ${responses} de ${headcount} personas`}>
      <circle cx="32" cy="32" r={r} fill="none" stroke="#e3e8d9" strokeWidth="6" />
      <circle cx="32" cy="32" r={r} fill="none" stroke="#4d7d20" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(percent / 100) * length} ${length}`} transform="rotate(-90 32 32)" />
      <text x="32" y="37" textAnchor="middle" fontSize="15" fontWeight="700" fill="#14284b">{shown}%</text>
    </svg>
    <div><strong>Participación</strong><span>{responses} de {headcount}</span></div>
  </div>;
}

// The consultancy's start screen: where each evaluation stands in Escucha · Comprende · Actúa, what needs
// attention (by priority, apart from what is only informative) and the next action for each company.
// Everything comes from the API (portfolioJourney.ts). No photo here: the welcome leaves room for the work.
function ConsultantHome({ user, companies }: { user: DemoUser; companies: Company[] }) {
  const name = user.label.split(",")[0];
  const today = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD in local time
  const loaded = useLoad(() => Promise.all(companies.map((c) => loadCompany(user.id, c).then((data) => journeyOf(data, today), () => null))), [user.id, companies.map((c) => c.id).join()]);
  const journeys = loaded?.state === "ready" ? loaded.data : null;
  const ready = journeys?.filter((j): j is CompanyJourney => j !== null) ?? [];
  const counts = stepCounts(ready);
  const states = stateCounts(ready);
  const attention = ready.flatMap((j) => j.attention).sort((a, b) => a.order - b.order);
  const actionable = attention.filter((a) => a.level !== "informativo");
  const informative = attention.filter((a) => a.level === "informativo");
  const [showAll, setShowAll] = useState(false);
  const priority = priorityNotices(attention);
  const shown = showAll ? actionable : priority;
  // When part of the portfolio could not be loaded, «nothing pending» cannot be claimed.
  const unchecked = journeys !== null && journeys.some((j) => j === null || j.incomplete);
  const notice = (item: Attention) => <li key={item.company + item.title} data-level={item.level}>
    <Link href={item.href} className="ch-notice">
      <span className="ch-notice-main">
        <span className="ch-notice-head"><span className="ch-level">{LEVELS[item.level]}</span><strong>{item.title}</strong></span>
        <span className="ch-notice-meta"><span className="ch-notice-context">{item.company} · {item.context}</span>{item.reason && <> · {item.reason}</>}</span>
      </span>
      <span className="ch-notice-action">{item.action} <span aria-hidden="true">→</span></span>
    </Link>
  </li>;
  return <div className="ws-page consultant-home">
    <section className="ch-welcome" aria-labelledby="ch-welcome-title">
      <h2 id="ch-welcome-title">{greeting()}{name.length <= 22 ? `, ${name}` : ""}.</h2>
      <p className="ch-welcome-lead">Aquí puedes seguir las evaluaciones de tus empresas y ver qué necesita tu atención.</p>
      <ol className="ch-steps" aria-label="Evaluaciones en cada paso del recorrido" aria-describedby="ch-steps-note">
        {STEPS.map((step) => <li key={step.id}>
          <strong>{step.label}</strong>
          {journeys ? <>
            <span className="ch-step-count"><b>{counts[step.id]}</b> {counts[step.id] === 1 ? "evaluación" : "evaluaciones"}</span>
            <span className="ch-step-states">{stepDescription(step.id, states)}</span>
          </> : <span className="ch-step-states">Cargando…</span>}
        </li>)}
      </ol>
      <p className="ch-steps-note" id="ch-steps-note">Una empresa puede aparecer en más de un paso.</p>
    </section>
    <section className="workspace-card ch-attention" aria-labelledby="ch-attention-title">
      <div className="ch-attention-head">
        <h3 id="ch-attention-title">Requiere tu atención</h3>
        {actionable.length > priority.length && <button type="button" className="ws-link-button" aria-expanded={showAll} aria-controls="ch-notices" onClick={() => setShowAll((value) => !value)}>{showAll ? "Ver solo los prioritarios" : `Ver todos (${actionable.length})`}</button>}
      </div>
      {!journeys ? <p role="status">Cargando…</p> : <div className="ch-attention-body">
        <div className="ch-actionable">
          {shown.length ? <ul id="ch-notices" className="ch-notices">{shown.map(notice)}</ul>
            : <p role="status">{unchecked ? "No se pudo comprobar todo lo pendiente; revisa el resumen de cada empresa." : "Nada requiere tu atención ahora."}</p>}
          {shown.length > 0 && unchecked && <p className="ws-note">Parte del estado no se pudo comprobar; revisa el resumen de cada empresa.</p>}
        </div>
        {informative.length > 0 && <div className="ch-informative">
          <h4 id="ch-informative-title">Para tu información</h4>
          <ul className="ch-notices" aria-labelledby="ch-informative-title">{informative.map(notice)}</ul>
        </div>}
      </div>}
    </section>
    <section className="ch-portfolio" aria-labelledby="ch-portfolio-title">
      <div className="ch-portfolio-head">
        <h3 id="ch-portfolio-title">Empresas que acompañas</h3>
        <Link href="/consultoria">Ver la cartera completa <span aria-hidden="true">→</span></Link>
      </div>
      {loaded?.state === "error" ? <p role="alert">{loaded.message}</p> : !journeys ? <p role="status">Cargando la cartera…</p> : <ul className="ch-companies">
        {companies.map((company, i) => {
          const j = journeys[i];
          return <li key={company.id} className="ch-company" aria-labelledby={`ch-company-${company.id}`}>
            <h4 id={`ch-company-${company.id}`}><Link href={`/consultoria/${company.id}`}>{companyName(company)}</Link></h4>
            {!j ? <p role="status">No se pudo cargar el estado de esta empresa.</p> : <>
              {j.evaluations.length ? <>
                <div className="ch-block">
                  <span className="ch-block-label">Evaluación actual</span>
                  <ul className="ch-evaluations">{j.evaluations.slice(0, 1).map(evaluationItem)}</ul>
                </div>
                {j.evaluations.length > 1 && <div className="ch-block">
                  <span className="ch-block-label">Trabajo anterior</span>
                  <ul className="ch-evaluations">{j.evaluations.slice(1).map(evaluationItem)}</ul>
                </div>}
              </> : <p className="ws-note">Todavía no hay ninguna medición.</p>}
              {j.incomplete && <p className="ws-note">Parte del estado no se pudo cargar; consulta el resumen de la empresa.</p>}
              <div className="ch-company-next">
                <span className="ch-next-label" id={`ch-next-${company.id}`}>Siguiente acción</span>
                <p className="ch-company-actions"><Link className="ws-button" href={j.next.href} aria-describedby={`ch-next-${company.id}`}>{j.next.label} <span aria-hidden="true">→</span></Link>{j.next.href !== `/consultoria/${company.id}` && <Link href={`/consultoria/${company.id}`}>Ver el resumen</Link>}</p>
              </div>
            </>}
          </li>;
        })}
      </ul>}
    </section>
  </div>;
}

function evaluationItem(e: Evaluation) {
  return <li key={e.campaign.id + e.kind}>
    <span className="ch-track" data-step={e.step} aria-hidden="true"><i /><i /><i /></span>
    <div>
      <strong>{evaluationTitle(e)} · <span className="ch-step-name">{STEPS.find((s) => s.id === e.step)!.label}</span></strong>
      <span>{e.detail}</span>
      {e.facts.length > 0 && <span className="ch-facts">{e.facts.join(" · ")}</span>}
    </div>
  </li>;
}

// What each section's portfolio overview lists, in one line under its title.
const OVERVIEW_INTRO: Record<SectionId, string> = {
  campanas: "Las encuestas de cada empresa: en preparación, abiertas y cerradas.",
  analisis: "Las evaluaciones cerradas de cada empresa, listas para analizar.",
  hallazgos: "Los hallazgos de cada evaluación y los que quedan por revisar.",
  planes: "El plan de acción de cada evaluación y cómo avanza.",
  informes: "El informe de cada evaluación y si sus resultados se ven en el portal.",
  portal: "Lo que cada empresa ve en su portal. Elige el portal que quieres consultar.",
  copilot: "El Copilot de cada empresa responde sobre lo que se le ha publicado.",
};

// A sidebar section opened without the company or evaluation it works on (from Inicio, for example): the work of
// every company in the portfolio, or of the one already chosen, each row naming its company and evaluation and
// leading to its own page. Only the companies the API serves to this profile are listed or loaded.
function SectionOverview({ user }: { user: DemoUser }) {
  const { section = "", company } = useParams<{ section: string; company?: string }>();
  const companies = useLoad(user.role === "consultor" ? () => api.companies(user.id) : null, [user.id]);
  // The portfolio is the consultancy's: a client profile goes back to its own start (its portal).
  if (!isSection(section) || user.role !== "consultor") return <Redirect to="/consultoria/inicio" replace />;
  return <div className="ws-page">
    <AnalysisHeader title={SECTIONS[section].label} context="none" />
    <Status load={companies}>{(list: Company[]) => <OverviewBody user={user} section={section} list={list} companyId={company} />}</Status>
  </div>;
}

function OverviewBody({ user, section, list, companyId }: { user: DemoUser; section: SectionId; list: Company[]; companyId?: string }) {
  const [, navigate] = useLocation();
  const s = SECTIONS[section];
  const chosen = companyId ? list.find((c) => c.id === companyId) : undefined;
  const shown = chosen ? [chosen] : list;
  const loaded = useLoad(
    shown.length ? () => Promise.all(shown.map((c) => loadSection(user.id, c, section).then((data) => sectionRows(section, data), () => [unavailableRow(c)]))) : null,
    [user.id, section, shown.map((c) => c.id).join()],
  );
  if (!list.length) return <section className="workspace-card" aria-labelledby="overview-title">
    <h3 id="overview-title">Tu cartera no tiene empresas</h3>
    <p role="status">No hay nada que mostrar en {s.label}. Cuando se te asigne una empresa, su trabajo aparecerá aquí.</p>
    <p><Link href="/consultoria/inicio">Volver al inicio <span aria-hidden="true">→</span></Link></p>
  </section>;
  const itemColumn = ITEM_COLUMN[section];
  const title = chosen ? `${s.label} de ${companyName(chosen)}` : `${s.label} de tu cartera`;
  return <section className="workspace-card" aria-labelledby="overview-title">
    <h3 id="overview-title">{title}</h3>
    <p className="ws-note">{OVERVIEW_INTRO[section]}</p>
    {list.length > 1 && <div className="ws-context ws-overview-filter" role="group" aria-label="Empresas mostradas">
      <span className="ws-chip ws-chip-select">
        <label htmlFor="ws-overview-company" className="workspace-sr-only">Empresa</label>
        <select id="ws-overview-company" value={chosen?.id ?? ""} onChange={(e) => navigate(overviewHref(section, e.target.value || undefined))}>
          <option value="">Todas las empresas</option>
          {list.map((c) => <option key={c.id} value={c.id}>{companyName(c)}</option>)}
        </select>
      </span>
      {chosen && <Link className="ws-back" href={overviewHref(section)}>Ver todas las empresas</Link>}
    </div>}
    {companyId && !chosen && <p role="status">Esa empresa no está en tu cartera: se muestran todas las de tu cartera.</p>}
    {section === "campanas" && <CreateSurvey key={chosen?.id ?? ""} user={user} companies={list} company={chosen?.id} />}
    <Status load={loaded}>{(groups: Row[][]) => <div className="table-scroll" tabIndex={0} role="region" aria-label={title}>
      <table className="ws-table ws-overview">
        <caption className="workspace-sr-only">{title}</caption>
        <thead><tr><th scope="col">Empresa</th>{itemColumn && <th scope="col">{itemColumn}</th>}<th scope="col">Estado</th><th scope="col">Detalle</th><th scope="col">Acción</th></tr></thead>
        <tbody>{groups.flat().map((r) => <tr key={r.key} data-tone={r.tone}>
          <th scope="row">{r.company}</th>
          {itemColumn && <td>{r.item ?? "—"}</td>}
          <td><span className="ws-status">{r.state}</span></td>
          <td>{r.detail}</td>
          <td><Link href={r.href}>{r.action} <span className="workspace-sr-only">· {r.company}{r.item ? `, ${r.item.toLowerCase()}` : ""}</span> <span aria-hidden="true">→</span></Link></td>
        </tr>)}</tbody>
      </table>
    </div>}</Status>
  </section>;
}

function CampaignsView({ user }: { user: DemoUser }) {
  const { company = "" } = useParams<{ company: string }>();
  const { companies } = useWorkspace();
  const [reload, setReload] = useState(0);
  const campaigns = useLoad(user.role === "consultor" ? () => api.campaigns(user.id, company) : null, [user.id, company, reload]);
  if (user.role !== "consultor") return <p role="status">Esta identidad no gestiona campañas. Puedes consultar el portal de tu empresa.</p>;
  return <div className="ws-page">
    <AnalysisHeader title="Encuestas" context="company" />
    <Status load={campaigns}>{(list: Campaign[]) => <>
      <section className="workspace-card" aria-labelledby="campaigns-title">
        <div className="ws-card-head">
          <h3 id="campaigns-title">Encuestas de la empresa</h3>
          <CreateSurvey user={user} companies={companies} company={company} />
        </div>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Encuestas">
          <table className="ws-table">
            <caption className="workspace-sr-only">Encuestas de la empresa</caption>
            <thead><tr><th scope="col">Encuesta</th><th scope="col">Estado</th><th scope="col">Acción</th></tr></thead>
            <tbody>{[...list].sort((a, b) => b.id.localeCompare(a.id)).map((item) => <tr key={item.id}>
              <th scope="row">{item.label}</th>
              <td><span className="ws-status">{campaignStatus[item.status] ?? item.status}</span></td>
              <td className="ws-row-actions">{item.status === "cerrada" ? <>
                <Link href={`/consultoria/${company}/${item.id}`}>Ver los resultados<span className="workspace-sr-only"> de {item.label.toLowerCase()}</span> <span aria-hidden="true">→</span></Link>
                <Link className="ws-secondary-link" href={`/consultoria/${company}/campanas/${item.id}`}>Configuración<span className="workspace-sr-only"> de {item.label.toLowerCase()}</span></Link>
              </> : <Link href={`/consultoria/${company}/campanas/${item.id}`}>
                {item.status === "borrador" ? "Continuar el borrador" : "Ver el enlace y el QR"}<span className="workspace-sr-only"> de {item.label.toLowerCase()}</span> <span aria-hidden="true">→</span>
              </Link>}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
    </>}</Status>
  </div>;
}

function surveyUrl(code: string) {
  return `${location.origin}${location.pathname}#/encuesta/${encodeURIComponent(code)}`;
}

const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });

// A draft email in the consultant's own mail program: no recipient is chosen here and no address is stored.
function invitationMail(settings: CampaignSettings, companyName: string, url: string) {
  const subject = `Encuesta Pulse · ${settings.label}`;
  const body = [
    "Hola:",
    "",
    settings.welcome || `Te invitamos a responder el Pulse de cultura de cumplimiento de ${companyName}.`,
    "",
    `Responde aquí: ${url}`,
    ...(settings.closes_on ? [`Puedes responder hasta el ${longDate(settings.closes_on)}.`] : []),
    "",
    "La respuesta es anónima: no se guarda tu identidad y los resultados solo se muestran agregados.",
  ].join("\n");
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// Generated in the browser: the link is never sent to a third-party service.
function CampaignQr({ url, label }: { url: string; label: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let active = true;
    void import("qrcode").then((QRCode) =>
      QRCode.toString(url, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }),
    ).then((value) => active && setSvg(value));
    return () => {
      active = false;
    };
  }, [url]);
  if (!svg) return <p role="status">Generando el código QR…</p>;
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return <figure className="campaign-qr">
    <img src={src} alt={`Código QR que abre la encuesta de ${label.toLowerCase()}`} width={196} height={196} />
    <figcaption><a href={src} download={`pulse-${label.toLowerCase().replace(/\s+/g, "-")}.svg`}>Descargar el QR (SVG)</a></figcaption>
  </figure>;
}

type Confirming = "open" | "discard" | "close" | "version" | null;

type Notice = { kind: "status" | "alert"; text: string } | null;

type Step = "personaliza" | "revisa" | "envia";

// The company's own questions of a closed campaign: protected like every result and outside the indicators.
function CustomResults({ user, company, campaign, companyName }: { user: string; company: string; campaign: string; companyName: string }) {
  const data = useLoad(() => api.customResults(user, company, campaign), [user, company, campaign]);
  return <section className="campaign-own-results" aria-labelledby="own-results-title">
    <h4 id="own-results-title">Preguntas propias de {companyName}</h4>
    <Status load={data}>{({ minimum, questions }: { minimum: number; questions: CustomResult[] }) => <>
      <p className="ws-note">Para toda la empresa, sin desglose por área. No forman parte de los indicadores, la evolución ni los hallazgos.</p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Resultados de las preguntas propias">
        <table className="ws-table">
          <caption className="workspace-sr-only">Resultados de las preguntas propias</caption>
          <thead><tr><th scope="col">Pregunta</th><th scope="col">Resultado</th></tr></thead>
          <tbody>{questions.map((q) => <tr key={q.id}>
            <th scope="row">{q.text}</th>
            <td>{q.protected
              ? q.changed ? "Sin resultado: se cambió con la encuesta abierta y sus respuestas mezclan preguntas distintas"
              : q.kind === "escala" ? `Protegida: menos de ${minimum} respuestas válidas` : `Protegida: menos de ${minimum} respuestas`
              : q.kind === "escala"
                ? `Fortaleza ${q.strength} % (bastante o totalmente de acuerdo) · «No lo sé» ${q.dont_know} % · ${q.valid} respuestas válidas`
                : `${q.answered} de ${q.received} personas respondieron. Los textos no se muestran.`}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}</Status>
  </section>;
}

const editorSteps: { id: Step; title: string; text: string }[] = [
  { id: "personaliza", title: "Personaliza", text: "Datos, mensajes y preguntas" },
  { id: "revisa", title: "Revisa", text: "Comprueba lo que verá la plantilla" },
  { id: "envia", title: "Envía", text: "Enlace, QR o correo" },
];
// An open campaign is edited by publishing a new version (#93); a closed one is only read.
const readSteps = (status: string): { id: Step; title: string; text: string }[] => [
  { id: "personaliza", title: "Configuración", text: status === "abierta" ? "Editar publicando una versión" : "Solo lectura" },
  { id: "envia", title: status === "abierta" ? "Enlace" : "Resultados", text: status === "abierta" ? "Enlace, QR o correo" : "Respuestas y preguntas propias" },
];

// The draft is personalised in the order the staff lives it: the welcome, the survey itself and its closing.
type Phase = "bienvenida" | "encuesta" | "cierre";
const phases: { id: Phase; title: string; text: string }[] = [
  { id: "bienvenida", title: "Bienvenida", text: "Mensaje, propósito y privacidad" },
  { id: "encuesta", title: "Encuesta", text: "Área y preguntas" },
  { id: "cierre", title: "Cierre", text: "Agradecimiento" },
];
// The company's logo (REQ-29): one per company, saved at once and shown on every one of its surveys, open ones
// included. PNG, JPEG or WebP up to 300 KB; the server checks the file again.
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"], LOGO_MAX = 300 * 1024;
function CompanyLogoField({ user, company, companyName, logo, setLogo }: {
  user: string; company: string; companyName: string; logo: string | null; setLogo: (logo: string | null) => void;
}) {
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const run = async (action: () => Promise<string | null>, done: string) => {
    setBusy(true);
    try { setLogo(await action()); setNotice({ error: false, text: done }); }
    catch (e) { setNotice({ error: true, text: e instanceof Error ? e.message : "No se ha podido guardar el logo." }); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  const choose = (file: File | undefined) => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) return setNotice({ error: true, text: "El logo debe ser una imagen PNG, JPEG o WebP." });
    if (file.size > LOGO_MAX) return setNotice({ error: true, text: "El logo ocupa más de 300 KB." });
    const reader = new FileReader();
    reader.onload = () => void run(async () => (await api.setCompanyLogo(user, company, String(reader.result))).logo, "Logo guardado. Ya aparece en las encuestas de la empresa.");
    reader.onerror = () => setNotice({ error: true, text: "No se ha podido leer el archivo." });
    reader.readAsDataURL(file);
  };
  return <div className="campaign-logo-field">
    <span className="campaign-logo-label">Logo de la empresa (opcional)</span>
    {logo ? <img className="campaign-logo-current" src={logo} alt={`Logo actual de ${companyName}`} /> : <p className="ws-note">Sin logo: la encuesta muestra solo el nombre.</p>}
    <div className="ws-buttons">
      <label htmlFor="campaign-logo" className="ws-button ws-button-secondary">{logo ? "Cambiar logo" : "Subir logo"}</label>
      <input ref={input} id="campaign-logo" className="workspace-sr-only" type="file" accept={LOGO_TYPES.join(",")} disabled={busy}
        onChange={(e) => choose(e.target.files?.[0])} aria-describedby="campaign-logo-help" />
      {logo && <button type="button" className="text-button" disabled={busy}
        onClick={() => void run(async () => { await api.removeCompanyLogo(user, company); return null; }, "Logo quitado.")}>Quitar logo</button>}
    </div>
    <p id="campaign-logo-help" className="ws-note">PNG, JPEG o WebP de hasta 300 KB. Se guarda al elegirlo y se aplica a todas las encuestas de {companyName}, también a las abiertas. Usa solo un logo que la empresa haya autorizado.</p>
    {notice && <p role={notice.error ? "alert" : "status"}>{notice.text}</p>}
  </div>;
}

// Where the preview opens for each phase: the welcome, the first part of the questions or the closing screen.
const phaseStart: Record<Phase, 0 | 1 | 5> = { bienvenida: 0, encuesta: 1, cierre: 5 };

// The staff's journey with this configuration: the screens, in order, and what each one asks. The parts follow
// the Pulse: four base questions each; the company's own questions go in the last step with the open one.
function Journey({ own, changes }: { own: number; changes?: BaseChanges }) {
  const asked = campaignQuestions(changes);
  const base = asked.length;
  const parts = Math.ceil(questionnaire.questions.length / PART_SIZE);
  const range = (part: number) => {
    const numbers = asked.flatMap((q, i) => (q.part === part ? [i + 1] : []));
    return numbers.length === 1 ? `Pregunta ${numbers[0]}` : `Preguntas ${numbers[0]} a ${numbers.at(-1)}`;
  };
  const items: [string, string][] = [
    ["Bienvenida", "Elige su área y empieza"],
    ...Array.from({ length: parts }, (_, i): [string, string] => [`Parte ${i + 1} de ${parts}`, range(i + 1)]),
    ["Último paso", own ? `${own === 1 ? "1 pregunta propia" : `${own} preguntas propias`} y la pregunta abierta (opcional)` : "La pregunta abierta (opcional)"],
    ["Agradecimiento", "Tu mensaje y la confirmación de anonimato"],
  ];
  return <section className="campaign-journey" aria-labelledby="journey-title">
    <h4 id="journey-title">Recorrido de la plantilla</h4>
    <p className="campaign-journey-total">
      {base} preguntas base{own ? ` + ${own} ${own === 1 ? "propia" : "propias"}` : ""} + 1 abierta opcional · {items.length} pantallas
    </p>
    <ol>{items.map(([title, text], i) => <li key={title}>
      <span className="campaign-journey-n" aria-hidden="true">{i + 1}</span>
      <span><strong>{title}</strong> <span>{text}</span></span>
    </li>)}</ol>
  </section>;
}

// What a campaign's changes to the official questions leave out of its figures, said before it opens (REQ-27 2.3).
function LeftOutNotice({ changes }: { changes?: BaseChanges }) {
  const { questions, dimensions } = leftOut(changes);
  if (!questions.length) return null;
  return <div className="campaign-left-out" role="note">
    <p><strong>Fuera de los indicadores y de la comparación entre campañas.</strong> Una pregunta cambiada o quitada mide otra
      cosa: ni ella ni su dimensión cuentan en los indicadores, la evolución, los hallazgos, el informe ni el portal de esta
      encuesta, y su dimensión tampoco se compara con otras campañas.</p>
    <ul>
      <li>Preguntas: {questions.map((q) => `${q.id} (${q.reason})`).join(", ")}.</li>
      <li>Dimensiones que no se calculan: {dimensions.map((d) => d.label).join(", ")}.</li>
    </ul>
  </div>;
}

// The base questions grouped by their eight dimensions, as this campaign asks them; to read only.
function BaseQuestions({ version, changes = {} }: { version: string; changes?: BaseChanges }) {
  if (version !== questionnaire.version) return <p className="ws-note">Esta campaña usa el Pulse {version}; su lista de preguntas no está disponible aquí.</p>;
  return <details className="campaign-base">
    <summary>Ver las {campaignQuestions(changes).length} preguntas por dimensión</summary>
    <ol className="campaign-base-list">{questionnaire.dimensions.map((d) => <li key={d.id}>
      <strong>{d.label}</strong>
      <ul>{questionnaire.questions.filter((q) => q.dimension === d.id).map((q) => <li key={q.id}>
        <span className="campaign-base-id">{q.id}</span>{" "}
        {changes[q.id] === null ? <><del>{q.text}</del> <span className="ws-note">(quitada)</span></>
          : typeof changes[q.id] === "string" ? <>{changes[q.id]} <span className="ws-note">(modificada)</span></>
          : q.text}
      </li>)}</ul>
    </li>)}</ol>
  </details>;
}

// The base questions of a draft: each one can be rewritten or removed; each part keeps at least one.
function BaseEditor({ texts, setText, removed, toggle }: {
  texts: Record<string, string>; setText: (id: string, text: string) => void;
  removed: Set<string>; toggle: (id: string) => void;
}) {
  const remaining = (part: number) => questionnaire.questions.filter((q, i) => Math.floor(i / PART_SIZE) + 1 === part && !removed.has(q.id)).length;
  return <ol className="campaign-base-edit">{questionnaire.questions.map((q, i) => {
    const part = Math.floor(i / PART_SIZE) + 1;
    const gone = removed.has(q.id);
    const changed = !gone && texts[q.id].trim() !== q.text.trim() && texts[q.id].trim() !== "";
    const last = !gone && remaining(part) === 1;
    return <li key={q.id} className={gone ? "is-removed" : changed ? "is-changed" : undefined}>
      <label htmlFor={`base-${q.id}`}>
        <span className="campaign-base-id">{q.id}</span> · {questionnaire.dimensions.find((d) => d.id === q.dimension)?.label}
        {gone ? " · quitada" : changed ? " · modificada" : ""}
      </label>
      <textarea id={`base-${q.id}`} rows={2} maxLength={300} value={texts[q.id]} disabled={gone}
        onChange={(e) => setText(q.id, e.target.value)} aria-describedby={`base-${q.id}-help`} />
      <p id={`base-${q.id}-help`} className="ws-note">
        {gone ? "No se preguntará en esta encuesta." : changed ? "Texto modificado: queda fuera de los indicadores." : "Texto oficial."}{" "}
        {changed && <button type="button" className="ws-link-button" onClick={() => setText(q.id, q.text)}>Restablecer el texto oficial</button>}{" "}
        {gone
          ? <button type="button" className="ws-link-button" onClick={() => toggle(q.id)}>Volver a incluir {q.id}</button>
          : last ? <span>Es la última pregunta de la parte {part}: no se puede quitar.</span>
          : <button type="button" className="ws-link-button" onClick={() => toggle(q.id)}>Quitar {q.id}</button>}
      </p>
    </li>;
  })}</ol>;
}

// One block of the survey's configuration: numbered title, what it covers and, while editing, whether it has
// changes not saved yet.
function CampaignBlock({ id, n, title, note, pending, children }: { id: string; n: number; title: string; note?: ReactNode; pending?: boolean; children: ReactNode }) {
  return <section className="campaign-block" aria-labelledby={`block-${id}`}>
    <h4 id={`block-${id}`}><span className="campaign-block-n" aria-hidden="true">{n}</span> {title}{pending && <span className="campaign-pending"> Sin guardar</span>}</h4>
    {note && <p className="ws-note">{note}</p>}
    {children}
  </section>;
}

// A rewritten text equal to the official one is stored as "official" (null), so a later change of the
// official wording still reaches campaigns that never changed it.
const rewritten = (value: string, official: string) => (value.trim() === official.trim() || !value.trim() ? null : value.trim());

function baseSummary(changes: BaseChanges = {}): string {
  const values = Object.values(changes);
  const modified = values.filter((v) => v !== null).length, removed = values.length - modified;
  if (!values.length) return "Texto oficial íntegro";
  return [modified && `${modified} ${modified === 1 ? "modificada" : "modificadas"}`, removed && `${removed} ${removed === 1 ? "quitada" : "quitadas"}`].filter(Boolean).join(" y ");
}

function CampaignDetail({ user, company, companyName, settings, reload, message, setMessage, step, setStep, phase, setPhase }: {
  user: string; company: string; companyName: string; settings: CampaignSettings; reload: () => void;
  message: Notice; setMessage: (notice: Notice) => void; step: Step; setStep: (step: Step) => void;
  phase: Phase; setPhase: (phase: Phase) => void;
}) {
  const [, navigate] = useLocation();
  const officialIntro = questionnaire.introduction;
  const officialOpen = questionnaire.openQuestion.text;
  const [label, setLabel] = useState(settings.label);
  const [logo, setLogo] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.companyLogo(user, company).then((r) => { if (alive) setLogo(r.logo); }).catch(() => undefined);
    return () => { alive = false; };
  }, [user, company]);
  const [welcome, setWelcome] = useState(settings.welcome);
  const [closesOn, setClosesOn] = useState(settings.closes_on ?? "");
  const [introduction, setIntroduction] = useState(settings.introduction ?? officialIntro);
  const [openQuestion, setOpenQuestion] = useState(settings.open_question ?? officialOpen);
  const [thanks, setThanks] = useState(settings.thanks ?? "");
  const savedOwn = (settings.custom_questions ?? []).map(({ text, kind }) => ({ text, kind }));
  const [own, setOwn] = useState<Omit<CustomQuestion, "id">[]>(savedOwn);
  const cleanOwn = own.map((q) => ({ text: q.text.trim(), kind: q.kind }));
  const ownChanged = JSON.stringify(cleanOwn) !== JSON.stringify(savedOwn);
  const setOwnAt = (index: number, change: Partial<Omit<CustomQuestion, "id">>) =>
    setOwn((list) => list.map((q, i) => (i === index ? { ...q, ...change } : q)));
  // The official questions: their wording in this campaign and the ones removed (REQ-27).
  const savedBase = settings.base_changes ?? {};
  const [baseTexts, setBaseTexts] = useState<Record<string, string>>(() => Object.fromEntries(
    questionnaire.questions.map((q) => [q.id, typeof savedBase[q.id] === "string" ? savedBase[q.id] as string : q.text])));
  const [removed, setRemoved] = useState<Set<string>>(() => new Set(Object.keys(savedBase).filter((id) => savedBase[id] === null)));
  const baseChanges: BaseChanges = Object.fromEntries(questionnaire.questions.flatMap((q): [string, string | null][] => {
    if (removed.has(q.id)) return [[q.id, null]];
    const text = rewritten(baseTexts[q.id], q.text);
    return text ? [[q.id, text]] : [];
  }));
  const canonical = (changes: BaseChanges) => JSON.stringify(questionnaire.questions.filter((q) => q.id in changes).map((q) => [q.id, changes[q.id]]));
  const baseChanged = canonical(baseChanges) !== canonical(savedBase);
  const toggleRemoved = (id: string) => setRemoved((set) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [busy, setBusy] = useState(false);
  const draft = settings.status === "borrador";
  // An open campaign is edited too: saving publishes its next version, and the link serves that one (#93).
  const open = settings.status === "abierta";
  const editable = draft || open;
  const version = settings.versions?.at(-1)?.version ?? 1;
  const texts = {
    introduction: rewritten(introduction, officialIntro),
    open_question: rewritten(openQuestion, officialOpen),
    thanks: thanks.trim() || null,
  };
  const changedTexts = (Object.keys(texts) as (keyof typeof texts)[]).filter((k) => texts[k] !== (settings[k] ?? null));
  // Which blocks, and so which phases, have changes not saved yet.
  const block = {
    datos: label !== settings.label || closesOn !== (settings.closes_on ?? ""),
    bienvenida: welcome !== settings.welcome,
    proposito: changedTexts.includes("introduction"),
    abierta: changedTexts.includes("open_question"),
    propias: ownChanged,
    base: baseChanged,
    agradecimiento: changedTexts.includes("thanks"),
  };
  const pending: Record<Phase, boolean> = {
    bienvenida: block.datos || block.bienvenida || block.proposito,
    encuesta: block.base || block.abierta || block.propias,
    cierre: block.agradecimiento,
  };
  const dirty = editable && (pending.bienvenida || pending.encuesta || pending.cierre);
  const pendingNames = phases.filter((p) => pending[p.id]).map((p) => p.title).join(", ");
  const nextPhase = phases[phases.findIndex((p) => p.id === phase) + 1];
  const run = async (action: () => Promise<unknown>, after: () => void, done?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setConfirming(null);
      after();
      if (done) setMessage({ kind: "status", text: done });
    } catch (err) {
      setMessage({ kind: "alert", text: err instanceof ApiError ? err.message : "Error inesperado." });
    } finally {
      setBusy(false);
    }
  };
  const save = (next?: Step) => {
    const body: Parameters<typeof api.personaliseCampaign>[3] = {};
    if (label !== settings.label) body.label = label;
    if (welcome !== settings.welcome) body.welcome = welcome;
    if (closesOn !== (settings.closes_on ?? "")) body.closes_on = closesOn;
    for (const key of changedTexts) body[key] = texts[key] ?? "";
    if (ownChanged) body.custom_questions = cleanOwn;
    if (baseChanged) body.base_changes = baseChanges;
    if (open) body.expected_version = version;
    void run(() => api.personaliseCampaign(user, company, settings.id, body), () => { reload(); if (next) setStep(next); },
      open ? `Versión ${version + 1} publicada: el enlace ya la muestra.` : "Cambios guardados.");
  };
  // While a draft, the preview follows what is being typed; afterwards, what the staff really sees.
  const shown = editable
    ? { label, welcome, closes_on: closesOn || null, ...texts,
        custom_questions: cleanOwn.filter((q) => q.text).map((q, i) => ({ id: `E${i + 1}`, ...q })), base_changes: baseChanges }
    : { label: settings.label, welcome: settings.welcome, closes_on: settings.closes_on, introduction: settings.introduction, open_question: settings.open_question, thanks: settings.thanks,
        custom_questions: settings.custom_questions ?? [], base_changes: savedBase };
  const steps = draft ? editorSteps : readSteps(settings.status);
  const previewStart = editable && step === "personaliza" ? phaseStart[phase] : 0;
  const active = steps.findIndex((s) => s.id === step);
  const url = settings.link_code ? surveyUrl(settings.link_code) : "";
  const ownList = (questions: CustomQuestion[]) => questions.length
    ? <ol className="campaign-own-list">{questions.map((q) => <li key={q.id}>{q.text} <span className="ws-note">({q.kind === "escala" ? "escala" : "abierta"})</span></li>)}</ol>
    : "Ninguna";
  const summary = <dl className="campaign-data">
    <div><dt>Nombre</dt><dd>{shown.label}</dd></div>
    <div><dt>Fecha prevista de cierre</dt><dd>{shown.closes_on ? longDate(shown.closes_on) : "Sin fecha"}</dd></div>
    <div><dt>Mensaje de bienvenida</dt><dd>{shown.welcome || "Sin mensaje"}</dd></div>
    <div><dt>Propósito</dt><dd>{shown.introduction ? "Personalizado" : "Texto oficial"}</dd></div>
    <div><dt>Preguntas base</dt><dd>{baseSummary(shown.base_changes)}</dd></div>
    <div><dt>Pregunta abierta</dt><dd>{shown.open_question ?? officialOpen}</dd></div>
    <div><dt>Preguntas propias</dt><dd>{ownList(shown.custom_questions)}</dd></div>
    <div><dt>Agradecimiento</dt><dd>{shown.thanks || "Sin mensaje"}</dd></div>
  </dl>;
  const privacy = settings.privacy_notice && <p className="campaign-fixed-text"><strong>Tu respuesta es anónima.</strong> {settings.privacy_notice}</p>;
  const fixed = <p className="ws-note">
    No se editan la escala de respuesta del Pulse {settings.questionnaire_version} ni los avisos de anonimato y del canal ético,
    que protegen a la plantilla.
  </p>;
  return <>
    <section className="workspace-card" aria-labelledby="campaign-title">
      <div className="campaign-head">
        <h3 id="campaign-title">{settings.label}</h3>
        <span className="ws-status">{campaignStatus[settings.status] ?? settings.status}</span>
      </div>
      <p><Link href={`/consultoria/${company}/campanas`}><span aria-hidden="true">←</span> Volver a las encuestas</Link></p>
    </section>
    {message && <p role={message.kind} className={message.kind === "alert" ? "ws-alert" : "ws-success"}>{message.text}</p>}
    <div className="campaign-editor">
      <div className="campaign-editor-main">
        <nav aria-label={draft ? "Pasos de la campaña" : "Secciones de la campaña"}>
          <ol className={`campaign-steps${draft ? "" : " campaign-steps-read"}`}>
            {steps.map((s, i) => <li key={s.id} className={s.id === step ? "current" : draft && i < active ? "done" : undefined}>
              <button type="button" aria-current={s.id === step ? "step" : undefined} onClick={() => setStep(s.id)}>
                <strong>{s.title}</strong><span>{s.text}</span>
              </button>
            </li>)}
          </ol>
        </nav>
        {step === "personaliza" && editable && <section className="workspace-card" aria-labelledby="campaign-setup-title">
          <h3 id="campaign-setup-title">Personaliza la encuesta</h3>
          <p className="ws-note">En el orden en que la vive la plantilla. La vista previa muestra cada parte mientras escribes.</p>
          <nav className="campaign-phase-nav" aria-label="Partes de la encuesta">
            <ol className="campaign-phases">
              {phases.map((p, i) => <li key={p.id} className={p.id === phase ? "current" : undefined}>
                <button type="button" aria-current={p.id === phase ? "step" : undefined} onClick={() => setPhase(p.id)}>
                  <span className="campaign-phase-n" aria-hidden="true">{i + 1}</span>
                  <span className="campaign-phase-text">
                    <strong>{p.title}</strong><span>{p.text}</span>
                    {pending[p.id] && <span className="campaign-pending">Sin guardar</span>}
                  </span>
                </button>
              </li>)}
            </ol>
          </nav>
          {open && <p className="campaign-readonly" role="note">
            <strong>Encuesta abierta · versión {version}.</strong> Al guardar se publica la versión {version + 1} y el enlace pasa a
            mostrarla. Quien ya empezó termina con la versión que vio y su respuesta cuenta igual. Las cifras nunca se
            separan por versión: una pregunta base cambiada en cualquier versión queda fuera de los indicadores de toda la encuesta.
          </p>}
          <form className="ws-form campaign-form" onSubmit={(e) => { e.preventDefault(); if (open) setConfirming("version"); else save(); }}>
            {phase === "bienvenida" && <>
              <CampaignBlock id="datos" n={1} title="Datos" pending={block.datos}>
                <p className="campaign-field-read"><span>Empresa</span> <strong>{companyName}</strong></p>
                <p className="ws-note">Aparece en la cabecera de la encuesta, con el logo si la empresa tiene uno.</p>
                <CompanyLogoField user={user} company={company} companyName={companyName} logo={logo} setLogo={setLogo} />
                <label htmlFor="campaign-name">Nombre de la encuesta</label>
                <input id="campaign-name" value={label} onChange={(e) => setLabel(e.target.value)} required minLength={3} maxLength={60} aria-describedby="campaign-name-help" />
                <p id="campaign-name-help" className="ws-note">No aparece en la encuesta; sí en el asunto del correo de invitación.</p>
                <label htmlFor="campaign-closes">Fecha prevista de cierre (opcional)</label>
                <input id="campaign-closes" type="date" value={closesOn} onChange={(e) => setClosesOn(e.target.value)} aria-describedby="campaign-closes-help" />
                <p id="campaign-closes-help" className="ws-note">Se muestra a la plantilla como referencia; la encuesta se cierra cuando tú lo decidas.</p>
              </CampaignBlock>
              <CampaignBlock id="bienvenida" n={2} title="Mensaje de bienvenida" pending={block.bienvenida} note="Lo primero que lee la plantilla. No incluyas nombres ni datos personales.">
                <label htmlFor="campaign-welcome">Mensaje de bienvenida (opcional)</label>
                <textarea id="campaign-welcome" value={welcome} onChange={(e) => setWelcome(e.target.value)} maxLength={600} rows={3} aria-describedby="campaign-welcome-help" />
                <p id="campaign-welcome-help" className="ws-note">{welcome.length} de 600 caracteres.</p>
              </CampaignBlock>
              <CampaignBlock id="proposito" n={3} title="Propósito" pending={block.proposito} note="Explica para qué es la encuesta y cuánto dura.">
                <label htmlFor="campaign-intro">Propósito de la encuesta</label>
                <textarea id="campaign-intro" value={introduction} onChange={(e) => setIntroduction(e.target.value)} maxLength={600} rows={4} aria-describedby="campaign-intro-help" />
                <p id="campaign-intro-help" className="ws-note">
                  {introduction.length} de 600 caracteres. {texts.introduction ? "Personalizado." : "Texto oficial de Ethical Strategists."}{" "}
                  {texts.introduction && <button type="button" className="ws-link-button" onClick={() => setIntroduction(officialIntro)}>Restablecer el texto oficial</button>}
                </p>
              </CampaignBlock>
              <CampaignBlock id="privacidad" n={4} title="Privacidad" note="Lo fija la plataforma para proteger a la plantilla: no se puede modificar.">
                {privacy}
              </CampaignBlock>
            </>}
            {phase === "encuesta" && <>
              <Journey own={cleanOwn.filter((q) => q.text).length} changes={baseChanges} />
              <CampaignBlock id="area" n={1} title="Área">
                <p>Al empezar, cada persona elige su área entre las de {companyName}. Junto a sus respuestas solo se guarda el área, para comparar resultados entre áreas.</p>
                <p className="ws-note">Las áreas son las de la empresa y no se editan aquí. En la vista previa aparecen áreas de ejemplo.</p>
              </CampaignBlock>
              <CampaignBlock id="base" n={2} title={`Preguntas base · Pulse ${settings.questionnaire_version}`} pending={block.base}
                note={<>Son {questionnaire.questions.length} preguntas sobre {questionnaire.dimensions.length} dimensiones, las mismas en todas las encuestas para que los resultados sean comparables. Puedes cambiar el texto de una pregunta o quitarla, pero entonces esa pregunta y su dimensión <strong>quedan fuera de los indicadores y de la comparación</strong> de esta encuesta.</>}>
                {settings.questionnaire_version === questionnaire.version
                  ? <details className="campaign-base" open={baseChanged || Object.keys(savedBase).length > 0}>
                    <summary>Revisar o cambiar las {questionnaire.questions.length} preguntas base</summary>
                    <BaseEditor texts={baseTexts} setText={(id, text) => setBaseTexts((all) => ({ ...all, [id]: text }))} removed={removed} toggle={toggleRemoved} />
                  </details>
                  : <BaseQuestions version={settings.questionnaire_version} />}
                <LeftOutNotice changes={baseChanges} />
              </CampaignBlock>
              <CampaignBlock id="abierta" n={3} title="Pregunta abierta" pending={block.abierta}
                note="Opcional para la plantilla. Se muestra en el último paso y no cuenta en los indicadores, la evolución ni los hallazgos.">
                <label htmlFor="campaign-open-question">Pregunta abierta</label>
                <input id="campaign-open-question" value={openQuestion} onChange={(e) => setOpenQuestion(e.target.value)} maxLength={200} aria-describedby="campaign-open-help" />
                <p id="campaign-open-help" className="ws-note">
                  {texts.open_question ? "Personalizada." : "Texto oficial."}{" "}
                  {texts.open_question && <button type="button" className="ws-link-button" onClick={() => setOpenQuestion(officialOpen)}>Restablecer el texto oficial</button>}{" "}
                  El aviso del canal ético la acompaña siempre.
                </p>
              </CampaignBlock>
              <CampaignBlock id="propias" n={4} title={`Preguntas propias de ${companyName}`} pending={block.propias}
                note="Opcionales, hasta 5. Se muestran en el último paso y no cuentan en los indicadores, la evolución ni los hallazgos.">
                <fieldset className="campaign-own">
                  <legend>Preguntas propias de {companyName} (opcional, hasta 5)</legend>
                  <p className="ws-note">
                    Sus resultados solo se ven con 5 o más respuestas válidas, para toda la empresa y sin desglose por área; de
                    las abiertas, solo cuántas personas respondieron.
                  </p>
                  {own.map((q, i) => <div className="campaign-own-item" key={i}>
                    <label htmlFor={`own-text-${i}`}>Pregunta propia {i + 1}</label>
                    <input id={`own-text-${i}`} value={q.text} onChange={(e) => setOwnAt(i, { text: e.target.value })} maxLength={200} required minLength={3} />
                    <label htmlFor={`own-kind-${i}`}>Tipo de la pregunta {i + 1}</label>
                    <select id={`own-kind-${i}`} value={q.kind} onChange={(e) => setOwnAt(i, { kind: e.target.value as CustomQuestion["kind"] })}>
                      <option value="escala">Escala de acuerdo (1 a 4 y «No lo sé»)</option>
                      <option value="abierta">Respuesta abierta</option>
                    </select>
                    <button type="button" className="ws-link-button" onClick={() => setOwn((list) => list.filter((_, j) => j !== i))}>Quitar la pregunta {i + 1}</button>
                  </div>)}
                  {own.length < 5
                    ? <button type="button" className="ws-button ws-button-secondary" onClick={() => setOwn((list) => [...list, { text: "", kind: "escala" }])}>Añadir pregunta propia</button>
                    : <p className="ws-note">Has llegado al máximo de 5 preguntas propias.</p>}
                </fieldset>
              </CampaignBlock>
            </>}
            {phase === "cierre" && <>
              <CampaignBlock id="agradecimiento" n={1} title="Agradecimiento" pending={block.agradecimiento}
                note="Lo que lee la plantilla al enviar. Un mensaje breve y cercano; sin nombres ni datos personales.">
                <label htmlFor="campaign-thanks">Agradecimiento, tras enviar (opcional)</label>
                <textarea id="campaign-thanks" value={thanks} onChange={(e) => setThanks(e.target.value)} maxLength={300} rows={3} aria-describedby="campaign-thanks-help" />
                <p id="campaign-thanks-help" className="ws-note">{thanks.length} de 300 caracteres. {thanks.trim() ? "Aparece encima de la confirmación." : "Sin mensaje: solo se muestra la confirmación."}</p>
              </CampaignBlock>
              <CampaignBlock id="confirmacion" n={2} title="Confirmación" note="Se muestra siempre después de tu mensaje y no se puede modificar.">
                <p className="campaign-fixed-text">{SENT_TEXT}</p>
              </CampaignBlock>
            </>}
            {fixed}
            <div className="campaign-savebar">
              <p className="campaign-save-state" aria-live="polite">
                <span className="ws-status">{open ? `Abierta · versión ${version}` : "Borrador"}</span>{" "}
                {dirty ? <span className="campaign-pending-text">Cambios sin guardar en {pendingNames}. La plantilla no los verá hasta que los guardes.</span> : <span className="campaign-saved-text">Todos los cambios están guardados.</span>}
              </p>
              <div className="campaign-actions">
                <button type="submit" className="ws-button" disabled={!dirty || busy}>{open ? `Publicar versión ${version + 1}` : "Guardar cambios"}</button>
                {nextPhase
                  ? <button type="button" className="ws-button ws-button-secondary" onClick={() => setPhase(nextPhase.id)}>
                    Siguiente: {nextPhase.title} <span aria-hidden="true">→</span>
                  </button>
                  : open ? null : <button type="button" className="ws-button ws-button-secondary" disabled={busy} onClick={() => (dirty ? save("revisa") : setStep("revisa"))}>
                    {dirty ? "Guardar y revisar" : "Continuar: revisar"} <span aria-hidden="true">→</span>
                  </button>}
              </div>
              {confirming === "version" && <div className="campaign-confirm" role="group" aria-label="Confirmar nueva versión">
                <p><strong>¿Publicar la versión {version + 1} de «{settings.label}»?</strong> El enlace mostrará los cambios a quien
                  empiece desde ahora; quien ya empezó termina con la versión {version} y su respuesta cuenta igual.</p>
                <LeftOutNotice changes={baseChanges} />
                {leftOut(savedBase).questions.some((q) => !(q.id in baseChanges)) && <p className="ws-note">
                  Las preguntas cambiadas en versiones anteriores siguen fuera de los indicadores aunque recuperen el texto oficial.
                </p>}
                <button type="button" className="ws-button" disabled={busy} onClick={() => save()}>Sí, publicar la versión {version + 1}</button>
                <button type="button" className="ws-button ws-button-secondary" onClick={() => setConfirming(null)}>Cancelar</button>
              </div>}
            </div>
          </form>
        </section>}
        {step === "personaliza" && !editable && <section className="workspace-card" aria-labelledby="campaign-setup-title">
          <h3 id="campaign-setup-title">Configuración de la encuesta</h3>
          <p className="campaign-readonly" role="note">
            <strong>Solo lectura.</strong> {settings.status === "abierta"
              ? "La encuesta está abierta: su configuración ya no se puede modificar, para que toda la plantilla responda a la misma encuesta."
              : "La encuesta está cerrada: su configuración ya no se puede modificar."}
          </p>
          <CampaignBlock id="bienvenida" n={1} title="Bienvenida">
            <dl className="campaign-data">
              <div><dt>Empresa</dt><dd>{companyName}</dd></div>
              <div><dt>Nombre</dt><dd>{settings.label}</dd></div>
              <div><dt>Fecha prevista de cierre</dt><dd>{settings.closes_on ? longDate(settings.closes_on) : "Sin fecha"}</dd></div>
              <div><dt>Mensaje de bienvenida</dt><dd>{settings.welcome || "Sin mensaje"}</dd></div>
              <div><dt>Propósito{settings.introduction ? " · personalizado" : " · texto oficial"}</dt><dd>{settings.introduction ?? officialIntro}</dd></div>
            </dl>
            {privacy}
          </CampaignBlock>
          <CampaignBlock id="encuesta" n={2} title="Encuesta" note="La pregunta abierta y las preguntas propias no cuentan en los indicadores, la evolución ni los hallazgos.">
            <Journey own={(settings.custom_questions ?? []).length} changes={savedBase} />
            <BaseQuestions version={settings.questionnaire_version} changes={savedBase} />
            <LeftOutNotice changes={savedBase} />
            <dl className="campaign-data">
              <div><dt>Pregunta abierta{settings.open_question ? " · personalizada" : " · texto oficial"}</dt><dd>{settings.open_question ?? officialOpen}</dd></div>
              <div><dt>Preguntas propias</dt><dd>{ownList(settings.custom_questions ?? [])}</dd></div>
            </dl>
          </CampaignBlock>
          <CampaignBlock id="cierre" n={3} title="Cierre">
            <dl className="campaign-data">
              <div><dt>Agradecimiento</dt><dd>{settings.thanks || "Sin mensaje"}</dd></div>
              <div><dt>Confirmación</dt><dd>{SENT_TEXT}</dd></div>
            </dl>
          </CampaignBlock>
          {fixed}
        </section>}
        {step === "revisa" && <section className="workspace-card" aria-labelledby="campaign-review-title">
          <h3 id="campaign-review-title">Revisa lo que verá la plantilla</h3>
          <p>Recorre la vista previa de la derecha como lo haría una persona de {companyName}: la bienvenida, las 12 preguntas, la pregunta abierta y el mensaje final.</p>
          {summary}
          <LeftOutNotice changes={shown.base_changes} />
          {fixed}
          {dirty && <p className="ws-alert" role="note">Tienes cambios sin guardar: la plantilla no los verá hasta que los guardes.</p>}
          <div className="campaign-actions">
            {draft && <button type="button" className="ws-button ws-button-secondary" onClick={() => setStep("personaliza")}><span aria-hidden="true">←</span> Seguir personalizando</button>}
            {dirty
              ? <button type="button" className="ws-button" disabled={busy} onClick={() => save("envia")}>Guardar y continuar <span aria-hidden="true">→</span></button>
              : <button type="button" className="ws-button" onClick={() => setStep("envia")}>Continuar: enviar <span aria-hidden="true">→</span></button>}
          </div>
        </section>}
        {step === "envia" && <section className="workspace-card" aria-labelledby="campaign-send-title">
          <h3 id="campaign-send-title">{draft ? "Enviar a la plantilla" : settings.status === "abierta" ? "Enlace para la plantilla" : "Campaña cerrada"}</h3>
          {draft && <>
            <p>Al abrirla se crea un enlace y un código QR para que la plantilla de {companyName} responda de forma anónima. Desde ese momento la campaña ya no se puede modificar.</p>
            {dirty && <p className="ws-note">Guarda los cambios antes de abrirla.</p>}
            <LeftOutNotice changes={savedBase} />
            {confirming === "open" ? <div className="campaign-confirm" role="group" aria-label="Confirmar apertura">
              <p><strong>¿Abrir «{settings.label}» y generar el enlace?</strong> Ya no podrás cambiar ningún texto ni la fecha.</p>
              <button type="button" className="ws-button" disabled={busy} onClick={() => run(() => api.openCampaign(user, company, settings.id), reload, "Campaña abierta: ya puedes compartir el enlace o el QR.")}>Sí, abrir y generar el enlace</button>
              <button type="button" className="ws-button ws-button-secondary" onClick={() => setConfirming(null)}>Cancelar</button>
            </div> : <button type="button" className="ws-button" disabled={dirty || busy} onClick={() => setConfirming("open")}>Abrir campaña y generar enlace</button>}
            {confirming === "discard" ? <div className="campaign-confirm" role="group" aria-label="Confirmar descarte">
              <p><strong>¿Descartar este borrador?</strong> Se borra la campaña y su personalización.</p>
              <button type="button" className="ws-button" disabled={busy} onClick={() => run(() => api.discardCampaign(user, company, settings.id), () => navigate(`/consultoria/${company}/campanas`))}>Sí, descartar</button>
              <button type="button" className="ws-button ws-button-secondary" onClick={() => setConfirming(null)}>Cancelar</button>
            </div> : <button type="button" className="ws-link-button" onClick={() => setConfirming("discard")}>Descartar borrador</button>}
          </>}
          {settings.status === "abierta" && url && <>
            <label htmlFor="campaign-url">Enlace de la encuesta</label>
            <div className="campaign-url">
              <input id="campaign-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="ws-button" onClick={() => navigator.clipboard?.writeText(url).then(
                () => setMessage({ kind: "status", text: "Enlace copiado." }),
                () => setMessage({ kind: "alert", text: "No se ha podido copiar: selecciónalo y cópialo a mano." }),
              )}>Copiar enlace</button>
            </div>
            <p><a className="ws-button ws-button-secondary" href={invitationMail(settings, companyName, url)}>Preparar correo con el enlace</a></p>
            <CampaignQr url={url} label={settings.label} />
            <p className="ws-note">
              Compártelo con la plantilla de {companyName} por sus canales internos. Es el mismo para todas las personas: no
              identifica a nadie y no pide iniciar sesión. El correo se prepara en tu propio programa de correo: eliges tú los
              destinatarios y la plataforma no guarda ninguna dirección.
            </p>
            <p className="ws-note"><strong>Demostración:</strong> cualquiera con el enlace puede responder, también más de una vez. Antes de un uso real hacen falta códigos de un solo uso.</p>
            {confirming === "close" ? <div className="campaign-confirm" role="group" aria-label="Confirmar cierre">
              <p><strong>¿Cerrar la campaña?</strong> El enlace dejará de funcionar y se calcularán los resultados.</p>
              <button type="button" className="ws-button" disabled={busy} onClick={() => run(() => apiPost(`/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(settings.id)}/close`, user), reload, "Campaña cerrada.")}>Sí, cerrar</button>
              <button type="button" className="ws-button ws-button-secondary" onClick={() => setConfirming(null)}>Cancelar</button>
            </div> : <button type="button" className="ws-button ws-button-secondary" onClick={() => setConfirming("close")}>Cerrar la campaña</button>}
          </>}
          {settings.status === "abierta" && !url && <>
            <p>Esta campaña se abrió antes de que existieran los enlaces. Genera su enlace y su QR para compartirlos con la plantilla de {companyName}; la campaña y sus respuestas no cambian.</p>
            <button type="button" className="ws-button" disabled={busy} onClick={() => run(() => api.campaignLink(user, company, settings.id), reload, "Enlace generado: ya puedes compartirlo o descargar el QR.")}>Generar enlace y QR</button>
          </>}
          {settings.status === "cerrada" && <>
            <p>El enlace ya no admite respuestas.</p>
            <Link className="ws-button" href={`/consultoria/${company}/${settings.id}`}>Ver el análisis <span aria-hidden="true">→</span></Link>
            {(settings.custom_questions ?? []).length > 0 && <CustomResults user={user} company={company} campaign={settings.id} companyName={companyName} />}
          </>}
        </section>}
      </div>
      <aside className="workspace-card pulse-preview campaign-editor-preview" aria-labelledby="campaign-preview-title">
        <h3 id="campaign-preview-title">Vista previa · lo que verá la plantilla{draft && step === "personaliza" ? ` · ${phases.find((p) => p.id === phase)?.title}` : ""}</h3>
        <p className="ws-note">{draft ? "Se actualiza mientras escribes; la plantilla solo verá lo guardado." : settings.status === "abierta" ? "Lo que ve la plantilla." : "Lo que vio la plantilla."} Desde aquí no se envía ninguna respuesta.</p>
        <div role="region" aria-label="Cuestionario en vista previa">
          {/* While personalising a draft, the preview opens on the part being edited. */}
          <Pulse key={previewStart} preview={{ company: companyName, logo, campaign: shown.label, welcome: shown.welcome, closes_on: shown.closes_on, introduction: shown.introduction, open_question: shown.open_question, thanks: shown.thanks, custom_questions: shown.custom_questions, base_changes: shown.base_changes,
            notice: settings.privacy_notice, start: previewStart }} />
        </div>
      </aside>
    </div>
  </>;
}

// One campaign: personalise, review and send while a draft; its link and QR while open.
function CampaignPage({ user }: { user: DemoUser }) {
  const { company = "", campaign = "" } = useParams<{ company: string; campaign: string }>();
  const [reload, setReload] = useState(0);
  // Kept here: the detail remounts with the saved values, and the confirmation and the step must survive it.
  const [message, setMessage] = useState<Notice>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [phase, setPhase] = useState<Phase>("bienvenida");
  const data = useLoad(
    user.role === "consultor"
      ? () => Promise.all([api.campaignSettings(user.id, company, campaign), api.companies(user.id)])
      : null,
    [user.id, company, campaign, reload],
  );
  if (user.role !== "consultor") return <Redirect to="/consultoria/inicio" />;
  return <div className="ws-page">
    <AnalysisHeader title="Campaña Pulse" context="company" />
    <Status load={data}>{([settings, companies]: [CampaignSettings, Company[]]) => (
      <CampaignDetail
        key={JSON.stringify(settings)}
        user={user.id}
        company={company}
        companyName={(companies.find((c) => c.id === company)?.name ?? company).replace(/ \(ficticia.*\)$/, "")}
        settings={settings}
        reload={() => setReload((value) => value + 1)}
        message={message}
        setMessage={setMessage}
        // A draft starts on personalising; an open or closed campaign, on its link or results, with its
        // configuration only to read (it has no review step: nothing is edited any more).
        step={settings.status !== "borrador" ? (step === "personaliza" ? "personaliza" : "envia") : step ?? "personaliza"}
        setStep={setStep}
        phase={phase}
        setPhase={setPhase}
      />
    )}</Status>
  </div>;
}

function CopilotView({ user, companyName }: { user: DemoUser; companyName?: string }) {
  const { company = "" } = useParams<{ company: string }>();
  return <div className="ws-page">
    <AnalysisHeader title="Copilot IA" context="company" />
    <div className="ws-split">
      <section className="workspace-card workspace-copilot-conversation" aria-label="Conversación con el Copilot"><CopilotPanel user={user.id} company={company} audience={user.role === "consultor" ? "consultora" : "empresa"} /></section>
      <aside className="workspace-card ws-side ws-actions" aria-labelledby="copilot-context-title">
        <h3 id="copilot-context-title">Contexto autorizado</h3>
        <ul>
          <li><div><strong>Empresa</strong><span>{(companyName ?? company).replace(/ \(ficticia.*\)$/, "")}</span></div></li>
          <li><div><strong>Modo de respuesta</strong><span>Políticas y resultados publicados</span></div></li>
          <li><div><strong>Fuentes documentales</strong><span>Solo las autorizadas por la API</span></div></li>
          <li><div><strong>Resultados publicados</strong><span>El asistente comprueba su disponibilidad antes de responder</span></div></li>
          <li><div><strong>Protección de datos</strong><span>Sin respuestas individuales ni grupos protegidos</span></div></li>
        </ul>
      </aside>
    </div>
  </div>;
}

// Equipo and Configuración are two menu entries: each shows its own content.
function TeamSettingsView({ user, users, section }: { user: DemoUser | null; users: DemoUser[]; section: "equipo" | "configuracion" }) {
  if (section === "equipo") {
    const consultants = users.filter((candidate) => candidate.role === "consultor");
    const approvers = consultants.filter((candidate) => candidate.permissions?.includes("aprobar") && candidate.permissions.includes("publicar")).map(profileName);
    return <div className="ws-page">
    <AnalysisHeader title="Equipo y permisos" context="none" />
    <section className="workspace-card" aria-labelledby="team-title">
      <h3 id="team-title">Perfiles con acceso</h3>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla de perfiles con acceso">
        <table className="ws-table">
          <caption className="workspace-sr-only">Perfiles de consultoría con acceso y lo que puede hacer cada uno</caption>
          <thead><tr><th scope="col">Perfil</th><th scope="col">Rol</th><th scope="col">Permisos</th></tr></thead>
          <tbody>{consultants.map((candidate) => <tr key={candidate.id}><th scope="row">{profileName(candidate)}</th><td>Consultoría</td><td>{profileAbilities(candidate)}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="ws-note">{approvers.length ? `Solo ${approvers.join(" y ")} aprueba y publica hallazgos, planes, informes y resultados.` : consultants.every((candidate) => candidate.permissions) ? "Ningún perfil tiene permiso para aprobar y publicar." : "Solo el perfil con permisos de aprobación y publicación aprueba y publica hallazgos, planes, informes y resultados."} El servidor lo comprueba en cada acción.</p>
    </section>
  </div>;
  }
  return <div className="ws-page">
    <AnalysisHeader title="Configuración" context="none" />
    <div className="workspace-grid ws-grid-tight">
      <section className="workspace-card ws-actions" aria-labelledby="settings-title"><h3 id="settings-title">Configuración</h3><ul>
        <li><div><strong>Perfil y preferencias</strong><span>La edición del perfil no está disponible en esta versión.</span></div></li>
        <li><div><strong>Conexiones</strong><span>Los datos se obtienen del servidor de la demostración según el perfil seleccionado, sin contraseña.</span></div></li>
        <li><div><strong>Cambio de perfil</strong><span>Desde el menú de usuario. Acceso sin contraseña: no utilices datos reales.</span></div></li>
      </ul></section>
      <section className="workspace-card ws-actions" aria-labelledby="governance-title"><h3 id="governance-title">Gobernanza y auditoría</h3><ul>
        <li><div><strong>Historial de decisiones</strong><span>Las aprobaciones se registran en los flujos de hallazgos, planes e informes</span></div></li>
        <li><div><strong>Metodología</strong><span>Los indicadores y las reglas de privacidad se calculan en el servidor</span></div></li>
        <li><div><strong>Privacidad</strong><span>No se muestran grupos protegidos ni respuestas individuales</span></div></li>
      </ul></section>
    </div>
  </div>;
}

function SessionClosed() {
  return <section className="workspace-session-closed"><div><p className="workspace-product">Compliance Culture Intelligence</p><h2>Has cerrado sesión.</h2><p>Vuelve a iniciar sesión para acceder a tu espacio.</p><Link className="button button-primary" href="/consultoria/inicio">Iniciar sesión <span aria-hidden="true">→</span></Link></div></section>;
}

// Demo only: the fictitious identity chosen in this tab survives a reload, so a deep link or a refresh
// does not send the demo back to the access screen. It is the identity's id and nothing else: no
// session, no token, no secret. The tab forgets it when it closes and on «Cerrar sesión». A tab opened
// from this one may start with a copy (window.open without noopener, or duplicating the tab): from then
// on each tab keeps its own, so signing out in one does not sign out the copy. It is not authentication:
// the API still trusts the X-Demo-User header (H22).
const DEMO_IDENTITY_KEY = "cci.demo-identity";

function storedIdentity() {
  try {
    return sessionStorage.getItem(DEMO_IDENTITY_KEY) ?? "";
  } catch {
    return ""; // storage blocked: the demo just asks again after a reload
  }
}

function rememberIdentity(id: string) {
  try {
    if (id) sessionStorage.setItem(DEMO_IDENTITY_KEY, id);
    else sessionStorage.removeItem(DEMO_IDENTITY_KEY);
  } catch {
    // storage blocked: nothing to remember
  }
}

// Employees never sign in: they answer the Pulse only from their campaign's link or QR.
const canSignIn = (u: DemoUser) => u.role !== "empleado";

export default function Consultancy() {
  const [user, setUserState] = useState(storedIdentity);
  const setUser = (id: string) => {
    rememberIdentity(id);
    setUserState(id);
  };
  const [path] = useLocation();
  const users = useLoad(() => api.demoUsers().then((list) => list.filter(canSignIn)), []);
  // A remembered id that no longer names a selectable identity simply shows the access screen.
  const selected = users?.state === "ready" ? (users.data.find((u) => u.id === user) ?? null) : null;
  const companies = useLoad(selected ? () => api.companies(selected.id) : null, [selected?.id]);
  // The company comes from the route (also the filter of a section overview); it is implicit only for an identity with a single company (the client's own).
  const company = companies?.state === "ready" ? companies.data.find((item) => item.id === routeCompany(path)) ?? (companies.data.length === 1 ? companies.data[0] : undefined) : undefined;
  const campaigns = useLoad(selected?.role === "consultor" && company ? () => api.campaigns(selected.id, company.id) : null, [selected?.id, company?.id]);
  const campaign = campaigns?.state === "ready" ? campaigns.data.find((item) => item.id === path.split("/")[3]) ?? campaigns.data.filter((item) => item.status === "cerrada").at(-1) : undefined;
  if (path === "/consultoria/sesion-cerrada") return <SessionClosed />;
  return (
    <section className="consultancy-root">
      <Status load={users}>{(list: DemoUser[]) => !selected ? <Login users={list} onSignIn={setUser} /> : <WorkspaceContext.Provider value={{ user: selected, companies: companies?.state === "ready" ? companies.data : [], company, campaigns: campaigns?.state === "ready" ? campaigns.data : [], campaign }}><WorkspaceShell users={list} user={selected} companies={companies?.state === "ready" ? companies.data : []} company={company} campaign={campaign} campaigns={campaigns?.state === "ready" ? campaigns.data : []} onUserChange={setUser}>
        <p className="notice">{NO_PASSWORD_NOTICE}</p>
        <Switch>
          <Route path="/consultoria/inicio"><WorkspaceHome user={selected} /></Route>
          <Route path="/consultoria/equipo"><TeamSettingsView user={selected} users={list} section="equipo" /></Route>
          <Route path="/consultoria/configuracion"><TeamSettingsView user={selected} users={list} section="configuracion" /></Route>
          {selected && <Route path={`${OVERVIEW}/:section/:company?`}><SectionOverview user={selected} /></Route>}
          {/* Links shared before preparing and previewing became one page still open it. */}
          {selected && <Route path="/consultoria/:company/campanas/:campaign/vista-previa"><CampaignPage user={selected} /></Route>}
          {selected && <Route path="/consultoria/:company/campanas/:campaign"><CampaignPage user={selected} /></Route>}
          {selected && <Route path="/consultoria/:company/campanas"><CampaignsView user={selected} /></Route>}
          {selected && <Route path="/consultoria/:company/copilot"><CopilotView user={selected} companyName={company && company.id === path.split("/")[2] ? companyName(company) : undefined} /></Route>}
          <Route path="/consultoria/:company/portal">
            {selected ? <PortalView user={selected} /> : <WorkspaceHome user={null} />}
          </Route>
          {selected && <Route path="/consultoria/:company/evolucion"><EvolutionView user={user} /></Route>}
          {selected && <Route path="/consultoria/:company/:campaign/analisis/pregunta/:question"><CampaignView user={user} /></Route>}
          {selected && <Route path="/consultoria/:company/:campaign/analisis/:tab"><CampaignView user={user} /></Route>}
          {selected && <Route path="/consultoria/:company/:campaign/revision"><ReviewView user={user} /></Route>}
          {selected && <Route path="/consultoria/:company/:campaign/planes"><ReviewView user={user} mode="planes" /></Route>}
          {selected && <Route path="/consultoria/:company/:campaign/informes"><ReviewView user={user} mode="informes" /></Route>}
          {selected && <Route path="/consultoria/:company/:campaign"><CampaignView user={user} /></Route>}
          {selected && <Route path="/consultoria/:company">{selected.role === "consultor" ? <CompanySummary key={path} user={selected} /> : <Redirect to="/consultoria/inicio" />}</Route>}
          <Route>{selected ? <Portfolio user={selected} /> : <WorkspaceHome user={null} />}</Route>
        </Switch>
      </WorkspaceShell></WorkspaceContext.Provider>}</Status>
    </section>
  );
}
