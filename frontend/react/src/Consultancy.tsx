import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, Route, Switch, useLocation, useParams } from "wouter";
import Portal from "./Portal";
import Review from "./Review";
import CopilotPanel from "./CopilotPanel";
import WorkspaceShell from "./WorkspaceShell";
import Login from "./Login";
import AnalysisHeader from "./AnalysisHeader";
import { WorkspaceContext } from "./workspaceContext";
import AnalysisWorkspace from "./AnalysisWorkspace";
import EditorialPhoto from "./EditorialPhoto";
// Recharts is only downloaded when the comparison is opened.
const Evolution = lazy(() => import("./Evolution"));
import {
  api,
  apiPost,
  ApiError,
  review,
  type Campaign,
  type CampaignResults,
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

// 6.1: the consultant opens one campaign at a time for the employees' Pulse and closes it;
// an open campaign is never analysed.
function CampaignControl({ user, company, list, done }: { user: string; company: string; list: Campaign[]; done: () => void }) {
  const open = list.find((c) => c.status === "abierta");
  const [id, setId] = useState("");
  const [label, setLabel] = useState("");
  const [message, setMessage] = useState("");
  const send = async (path: string, body: unknown = {}) => {
    setMessage("");
    try {
      await apiPost(path, user, body);
      done();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Error inesperado.");
    }
  };
  const base = `/companies/${encodeURIComponent(company)}/campaigns`;
  return (
    <div className="campaign-control ws-form">
      {open ? (
        <p>
          Campaña de {open.label.toLowerCase()} abierta: la plantilla responde en «Responder el Pulse». Sus resultados se
          calculan al cerrarla.{" "}
          <button type="button" className="ws-button" onClick={() => send(`${base}/${encodeURIComponent(open.id)}/close`)}>
            Cerrar la campaña
          </button>
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(base, { id, label });
          }}
        >
          <label htmlFor={`campaign-id-${company}`}>Mes de la nueva campaña (AAAA-MM)</label>
          <input id={`campaign-id-${company}`} value={id} onChange={(e) => setId(e.target.value)} pattern="\d{4}-\d{2}" required />
          <label htmlFor={`campaign-label-${company}`}>Nombre</label>
          <input id={`campaign-label-${company}`} value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={60} />
          <button type="submit" className="ws-button">Abrir campaña</button>
        </form>
      )}
      {message && <p role="alert">{message}</p>}
    </div>
  );
}

function CompanyCampaigns({ user, company }: { user: DemoUser; company: Company }) {
  const consultant = user.role === "consultor";
  const campaigns = useLoad(consultant ? () => api.campaigns(user.id, company.id) : null, [user.id, company.id]);
  return (
    <div className="ws-activity">
      <p className="ws-strong">{company.name}</p>
      <ul className="ws-rows">
        <li>
          <Link href={`/consultoria/${company.id}/portal`}>{consultant ? "Vista previa del portal corporativo" : "Portal corporativo"}</Link>
          <span className="ws-note">Solo contenido publicado</span>
        </li>
        <Status load={campaigns}>
          {(list: Campaign[]) => <>
            {list.filter((c) => c.status !== "abierta").reverse().map((c) => (
              <li key={c.id}>
                <Link href={`/consultoria/${company.id}/${c.id}`}>Campaña de {c.label.toLowerCase()}</Link>
                <Link className="ws-row-secondary" href={`/consultoria/${company.id}/${c.id}/revision`}>Revisión de hallazgos y planes <span aria-hidden="true">→</span></Link>
              </li>
            ))}
            {list.filter((c) => c.status === "abierta").map((c) => (
              <li key={c.id}>
                <Link href={`/consultoria/${company.id}/campanas`}>Campaña de {c.label.toLowerCase()}</Link>
                <span className="ws-note">Abierta: recogiendo respuestas</span>
              </li>
            ))}
          </>}
        </Status>
      </ul>
    </div>
  );
}

// 8.1 "La cultura se construye": choose a company, then its campaigns, review and portal.
function Portfolio({ user }: { user: DemoUser }) {
  const companies = useLoad(() => api.companies(user.id), [user.id]);
  const [chosen, setChosen] = useState("");
  const consultant = user.role === "consultor";
  return (
    <div className="ws-page">
      <AnalysisHeader title="Cartera de empresas" context="none" />
      <Status load={companies}>
        {(list: Company[]) => {
          if (!list.length) return <p role="status">Esta identidad no tiene acceso a datos de ninguna empresa.</p>;
          const current = list.find((c) => c.id === chosen) ?? list[0];
          return <>
            <section className="workspace-card" aria-labelledby="portfolio-title">
              <h3 id="portfolio-title">Empresas de tu cartera</h3>
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Cartera de empresas">
                <table className="ws-table">
                  <caption className="workspace-sr-only">Empresas disponibles para esta identidad</caption>
                  <thead><tr><th scope="col">Empresa</th><th scope="col">{consultant ? "Campañas" : "Acceso"}</th><th scope="col">Acción</th></tr></thead>
                  <tbody>{list.map((company) => <tr key={company.id} className={company.id === current.id ? "ws-row-current" : undefined}>
                    <th scope="row">{company.name}</th>
                    <td>{consultant ? <Link href={`/consultoria/${company.id}/campanas`}>Ver campañas <span aria-hidden="true">→</span></Link> : "Contenido publicado"}</td>
                    <td><button type="button" className="ws-link-button" onClick={() => setChosen(company.id)} aria-pressed={company.id === current.id}>Ver detalle de {company.name}</button></td>
                  </tr>)}</tbody>
                </table>
              </div>
            </section>
            <div className="ws-split">
              <section className="workspace-card" aria-labelledby="activity-title">
                <h3 id="activity-title">Actividad reciente</h3>
                <CompanyCampaigns key={current.id} user={user} company={current} />
              </section>
              <nav className="workspace-card ws-side ws-actions" aria-labelledby="quick-title">
                <h3 id="quick-title">Acciones rápidas</h3>
                <ul>
                  {consultant && <li><Link href={`/consultoria/${current.id}/campanas`}><strong>Gestionar campañas Pulse</strong><span>Abrir, cerrar y consultar</span></Link></li>}
                  {consultant && <li><Link href={`/consultoria/${current.id}/evolucion`}><strong>Revisar evolución</strong><span>Comparación entre campañas</span></Link></li>}
                  <li><Link href={`/consultoria/${current.id}/copilot`}><strong>Consultar al Copilot</strong><span>Evidencias y políticas</span></Link></li>
                </ul>
              </nav>
            </div>
          </>;
        }}
      </Status>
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
        <AnalysisWorkspace key={`${company}/${campaign}/${tab ?? "resumen"}/${question ?? ""}`} data={data} company={company} campaign={campaign} tab={question ? "detalle-pregunta" : tab} questionId={question} evolution={evolution?.state === "ready" ? evolution.data : undefined} campaignsCount={campaignList?.state === "ready" ? campaignList.data.filter((item) => item.status !== "abierta").length : undefined} pendingFindings={pending} />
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
  const name = companies?.state === "ready" ? companies.data.find((c) => c.id === company)?.name : undefined;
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
  const [chosen, setChosen] = useState("");
  if (!user) return <div className="workspace-card"><h2>La cultura se construye.</h2><p>Inicia sesión con una identidad de demostración para abrir su cartera.</p></div>;
  // The employee only answers the Pulse: their home leads there instead of an empty portfolio.
  if (user.role === "empleado") return <div className="ws-page"><section className="workspace-card ws-employee-home" aria-labelledby="employee-home-title">
    <h2 id="employee-home-title">Tu voz importa.</h2>
    <p>12 preguntas para conocer cómo vivimos la cultura de cumplimiento. La encuesta es anónima y dura unos 3 minutos.</p>
    <p className="ws-note">Participación voluntaria · Respuestas anónimas y agregadas</p>
    <Link className="button button-primary" href="/pulse">Responder el Pulse <span aria-hidden="true">→</span></Link>
  </section></div>;
  return <Status load={companies}>{(list: Company[]) => {
    if (!list.length) return <p role="status">Esta identidad no tiene empresas disponibles.</p>;
    const company = list.find((item) => item.id === chosen) ?? list[0];
    return <HomeCompany key={company.id} user={user} company={company} companies={list} onCompany={setChosen} />;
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

function HomeCompany({ user, company, companies, onCompany }: { user: DemoUser; company: Company; companies: Company[]; onCompany: (id: string) => void }) {
  const consultant = user.role === "consultor";
  const campaigns = useLoad(consultant ? () => api.campaigns(user.id, company.id) : null, [user.id, company.id]);
  const latest = campaigns?.state === "ready" ? campaigns.data.filter((item) => item.status !== "abierta").at(-1) : undefined;
  const results = useLoad(latest ? () => api.results(user.id, company.id, latest.id) : null, [user.id, company.id, latest?.id]);
  const group = results?.state === "ready" && results.data.company.status === "published" ? results.data.company : null;
  const name = user.label.split(",")[0];
  return <div className="workspace-home">
    <div className="workspace-hero">
      <EditorialPhoto slot="consultoria-inicio" />
      <div className="workspace-hero-copy">
        <h2>La cultura se construye.</h2>
        <p>{greeting()}{name.length <= 22 ? `, ${name}` : ""}.</p>
        <Link className="button button-primary" href={consultant ? `/consultoria/${company.id}/campanas` : `/consultoria/${company.id}/portal`}>Explorar {company.name.replace(/ \(ficticia\)$/, "")} <span aria-hidden="true">→</span></Link>
      </div>
    </div>
    <section className="workspace-overview" aria-labelledby="overview-title">
      <div className="workspace-overview-intro">
        <h3 id="overview-title">Visión operativa</h3>
        <p>Participación, estado de la campaña y próximos pasos de tu empresa.</p>
      </div>
      <div className="workspace-overview-company">
        <label htmlFor="home-company">Empresa</label>
        <select id="home-company" value={company.id} onChange={(e) => onCompany(e.target.value)}>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="workspace-overview-metric">
        {group && typeof group.responses === "number" && typeof group.headcount === "number" && typeof group.participation_percent === "number"
          ? <Participation responses={group.responses} headcount={group.headcount} percent={group.participation_percent} />
          : <p role="status">{!consultant ? "La participación se consulta en el portal." : results?.state === "loading" || campaigns?.state === "loading" ? "Cargando participación…" : "Sin campaña cerrada publicable."}</p>}
        {latest && <small>{latest.label}</small>}
      </div>
      <ul className="workspace-overview-links">
        {consultant ? <>
          {latest && <li><Link href={`/consultoria/${company.id}/${latest.id}/revision`}>Revisar hallazgos <span aria-hidden="true">→</span></Link></li>}
          <li><Link href={`/consultoria/${company.id}/campanas`}>Gestionar campañas <span aria-hidden="true">→</span></Link></li>
        </> : <li><Link href={`/consultoria/${company.id}/portal`}>Abrir el portal <span aria-hidden="true">→</span></Link></li>}
      </ul>
      {results?.state === "error" && <p role="alert">{results.message}</p>}
    </section>
  </div>;
}

function CampaignsView({ user }: { user: DemoUser }) {
  const { company = "" } = useParams<{ company: string }>();
  const [reload, setReload] = useState(0);
  const campaigns = useLoad(user.role === "consultor" ? () => api.campaigns(user.id, company) : null, [user.id, company, reload]);
  if (user.role !== "consultor") return <p role="status">Esta identidad no gestiona campañas. Puedes consultar el portal de tu empresa.</p>;
  return <div className="ws-page">
    <AnalysisHeader title="Campañas Pulse" context="company" />
    <Status load={campaigns}>{(list: Campaign[]) => <>
      <section className="workspace-card" aria-labelledby="campaigns-title">
        <h3 id="campaigns-title">Campañas de la empresa</h3>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Campañas Pulse">
          <table className="ws-table">
            <caption className="workspace-sr-only">Campañas de la empresa</caption>
            <thead><tr><th scope="col">Campaña</th><th scope="col">Estado</th><th scope="col">Análisis</th><th scope="col">Revisión</th></tr></thead>
            <tbody>{[...list].sort((a, b) => b.id.localeCompare(a.id)).map((item) => <tr key={item.id}>
              <th scope="row">{item.label}</th>
              <td><span className="ws-status">{item.status === "abierta" ? "Abierta" : item.status === "cerrada" ? "Cerrada" : item.status}</span></td>
              <td>{item.status !== "abierta" ? <Link href={`/consultoria/${company}/${item.id}`}>Ver análisis <span aria-hidden="true">→</span></Link> : "Disponible al cerrar"}</td>
              <td>{item.status !== "abierta" ? <Link href={`/consultoria/${company}/${item.id}/revision`}>Revisar hallazgos <span aria-hidden="true">→</span></Link> : "Pendiente"}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="workspace-card" aria-labelledby="campaign-manage-title">
        <h3 id="campaign-manage-title">Gestionar campaña</h3>
        <p className="ws-note">Una campaña abierta recoge respuestas; sus resultados solo se calculan y se analizan al cerrarla.</p>
        <CampaignControl user={user.id} company={company} list={list} done={() => setReload((value) => value + 1)} />
      </section>
    </>}</Status>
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
  const me = useLoad(user && section === "equipo" ? () => review.me(user.id) : null, [user?.id, section]);
  if (section === "equipo") return <div className="ws-page">
    <AnalysisHeader title="Equipo y permisos" context="none" />
    <section className="workspace-card" aria-labelledby="team-title">
      <h3 id="team-title">Accesos de la demostración</h3>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Identidades de demostración">
        <table className="ws-table">
          <caption className="workspace-sr-only">Identidades de consultoría de la demostración</caption>
          <thead><tr><th scope="col">Identidad</th><th scope="col">Rol</th><th scope="col">Permisos</th><th scope="col">Estado</th></tr></thead>
          <tbody>{users.filter((candidate) => candidate.role === "consultor").map((candidate) => <tr key={candidate.id}><th scope="row">{candidate.label}</th><td>Consultoría</td><td>{candidate.id === user?.id && me?.state === "ready" ? me.data.permissions.join(" · ") || "Consulta" : "Se comprueban al usar esa identidad"}</td><td>Demo</td></tr>)}</tbody>
        </table>
      </div>
      <p className="ws-note">Solo la identidad con permiso de aprobación aprueba y publica; el servidor lo comprueba en cada acción.</p>
    </section>
  </div>;
  return <div className="ws-page">
    <AnalysisHeader title="Configuración" context="none" />
    <div className="workspace-grid ws-grid-tight">
      <section className="workspace-card ws-actions" aria-labelledby="settings-title"><h3 id="settings-title">Configuración</h3><ul>
        <li><div><strong>Perfil y preferencias</strong><span>La API del piloto no ofrece edición de perfil</span></div></li>
        <li><div><strong>Conexiones</strong><span>Los datos se consultan mediante la API de demostración</span></div></li>
        <li><div><strong>Identidad de demo</strong><span>Se cambia en el menú de usuario; no es autenticación de producción</span></div></li>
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

export default function Consultancy() {
  const [user, setUser] = useState("");
  const [path] = useLocation();
  const users = useLoad(() => api.demoUsers(), []);
  const selected = users?.state === "ready" ? (users.data.find((u) => u.id === user) ?? null) : null;
  const companies = useLoad(selected ? () => api.companies(selected.id) : null, [selected?.id]);
  const company = companies?.state === "ready" ? companies.data.find((item) => item.id === path.split("/")[2]) ?? companies.data[0] : undefined;
  const campaigns = useLoad(selected?.role === "consultor" && company ? () => api.campaigns(selected.id, company.id) : null, [selected?.id, company?.id]);
  const campaign = campaigns?.state === "ready" ? campaigns.data.find((item) => item.id === path.split("/")[3]) ?? campaigns.data.filter((item) => item.status !== "abierta").at(-1) : undefined;
  if (path === "/consultoria/sesion-cerrada") return <SessionClosed />;
  return (
    <section className="consultancy-root">
      <Status load={users}>{(list: DemoUser[]) => !selected ? <Login users={list} onSignIn={setUser} /> : <WorkspaceContext.Provider value={{ user: selected, companies: companies?.state === "ready" ? companies.data : [], company, campaigns: campaigns?.state === "ready" ? campaigns.data : [], campaign }}><WorkspaceShell users={list} user={selected} companies={companies?.state === "ready" ? companies.data : []} company={company} campaign={campaign} campaigns={campaigns?.state === "ready" ? campaigns.data : []} onUserChange={setUser}>
        <p className="notice">Identidad de demostración: eliges un usuario ficticio. No es un inicio de sesión ni autenticación de producción.</p>
        <Switch>
          <Route path="/consultoria/inicio"><WorkspaceHome user={selected} /></Route>
          <Route path="/consultoria/equipo"><TeamSettingsView user={selected} users={list} section="equipo" /></Route>
          <Route path="/consultoria/configuracion"><TeamSettingsView user={selected} users={list} section="configuracion" /></Route>
          {selected && <Route path="/consultoria/:company/campanas"><CampaignsView user={selected} /></Route>}
          {selected && <Route path="/consultoria/:company/copilot"><CopilotView user={selected} companyName={company && company.id === path.split("/")[2] ? company.name : undefined} /></Route>}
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
          <Route>{selected ? <Portfolio user={selected} /> : <WorkspaceHome user={null} />}</Route>
        </Switch>
      </WorkspaceShell></WorkspaceContext.Provider>}</Status>
    </section>
  );
}
