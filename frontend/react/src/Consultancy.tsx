import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, Route, Switch, useLocation, useParams } from "wouter";
import Portal from "./Portal";
import Review from "./Review";
import CopilotPanel from "./CopilotPanel";
import WorkspaceShell from "./WorkspaceShell";
import Login from "./Login";
import AnalysisWorkspace from "./AnalysisWorkspace";
import EditorialPhoto from "./EditorialPhoto";
import dot from "../../assets/dot/dot-acompana.png";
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
    <div className="campaign-control">
      {open ? (
        <p>
          Campaña de {open.label.toLowerCase()} abierta: la plantilla responde en «Responder el Pulse». Sus resultados se
          calculan al cerrarla.{" "}
          <button type="button" onClick={() => send(`${base}/${encodeURIComponent(open.id)}/close`)}>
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
          <button type="submit">Abrir campaña</button>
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
    <li>
      <strong>{company.name}</strong>
      <ul>
        <li>
          <Link href={`/consultoria/${company.id}/portal`}>
            {consultant ? "Vista previa del portal corporativo" : "Portal corporativo"}
          </Link>
        </li>
      </ul>
      <Status load={campaigns}>
        {(list: Campaign[]) => (
          <ul>
            {list.filter((c) => c.status !== "abierta").map((c) => (
              <li key={c.id}>
                <Link href={`/consultoria/${company.id}/${c.id}`}>Campaña de {c.label.toLowerCase()}</Link>
                {" · "}
                <Link href={`/consultoria/${company.id}/${c.id}/revision`}>Revisión de hallazgos y planes</Link>
              </li>
            ))}
            <li><Link href={`/consultoria/${company.id}/campanas`}>Gestionar campañas Pulse</Link></li>
            {list.filter((c) => c.status !== "abierta").length > 1 && (
              <li>
                <Link href={`/consultoria/${company.id}/evolucion`}>Evolución entre campañas</Link>
              </li>
            )}
          </ul>
        )}
      </Status>
    </li>
  );
}

// 8.1 "La cultura se construye": choose a company, then its campaigns, review and portal.
function Portfolio({ user }: { user: DemoUser }) {
  const companies = useLoad(() => api.companies(user.id), [user.id]);
  const [chosen, setChosen] = useState("");
  return (
    <Status load={companies}>
      {(list: Company[]) => {
        if (!list.length) return <p role="status">Esta identidad no tiene acceso a datos de ninguna empresa.</p>;
        const current = list.find((c) => c.id === chosen) ?? list[0];
        return (
          <div className="landing workspace-stack">
            <header className="workspace-heading">
              <p>Empresas · Cartera de demostración</p>
              <h2>Cartera de empresas</h2>
              <p>Selecciona una empresa para consultar sus campañas y resultados protegidos.</p>
            </header>
            <div className="workspace-card table-scroll" tabIndex={0} role="region" aria-label="Cartera de empresas">
              <table>
                <caption>Empresas disponibles para esta identidad</caption>
                <thead><tr><th scope="col">Empresa</th><th scope="col">Campañas</th><th scope="col">Acción</th></tr></thead>
                <tbody>{list.map((company) => <tr key={company.id}>
                  <th scope="row">{company.name}</th>
                  <td>Consultar campañas</td>
                  <td><button type="button" className="link-button" onClick={() => setChosen(company.id)} aria-pressed={company.id === current.id}>Ver detalle de {company.name}</button></td>
                </tr>)}</tbody>
              </table>
            </div>
            <div className="workspace-grid">
              <div className="workspace-card">
                <h3>Actividad reciente</h3>
                <p>Consulta las campañas de {current.name} y continúa el trabajo desde su estado actual.</p>
                <ul className="portfolio"><CompanyCampaigns key={current.id} user={user} company={current} /></ul>
              </div>
              <div className="workspace-card">
                <h3>Acciones rápidas</h3>
                <ul>
                  <li><Link href={`/consultoria/${current.id}/campanas`}>Gestionar campañas Pulse</Link></li>
                  <li><Link href={`/consultoria/${current.id}/evolucion`}>Revisar evolución</Link></li>
                  <li><Link href={`/consultoria/${current.id}/portal`}>Ver portal del cliente</Link></li>
                </ul>
              </div>
            </div>
          </div>
        );
      }}
    </Status>
  );
}

// 8.1: the analysis screens keep the review at one click and the contextual copilot at hand.
function WithCopilot({ user, company, children }: { user: string; company: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const campaigns = useLoad(() => api.campaigns(user, company), [user, company]);
  const latest = campaigns?.state === "ready" ? campaigns.data.filter((c) => c.status !== "abierta").at(-1) : undefined;
  return (
    <div className="analysis-layout">
      <div>{children}</div>
      <aside aria-label="Copiloto durante el análisis">
        {latest && (
          <nav aria-label="Seguir el análisis" className="next-steps">
            <h2 className="accent-heading">Hallazgos y siguientes pasos</h2>
            <ul>
              <li>
                <Link href={`/consultoria/${company}/${latest.id}/revision`}>
                  Revisión de hallazgos · {latest.label.toLowerCase()} <span aria-hidden="true">→</span>
                </Link>
              </li>
              <li>
                <Link href={`/consultoria/${company}/${latest.id}`}>
                  Resultados por bloque y pregunta <span aria-hidden="true">→</span>
                </Link>
              </li>
              <li>
                <Link href={`/consultoria/${company}/evolucion`}>
                  Comparativa de campañas <span aria-hidden="true">→</span>
                </Link>
              </li>
              <li>
                <Link href={`/consultoria/${company}/portal`}>
                  Vista previa del portal <span aria-hidden="true">→</span>
                </Link>
              </li>
            </ul>
          </nav>
        )}
        <button type="button" className="button-primary copilot-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Ocultar el copiloto" : "Consultar al copiloto"} <span aria-hidden="true">{open ? "↑" : "→"}</span>
        </button>
        {open && <CopilotPanel user={user} company={company} audience="consultora" />}
      </aside>
    </div>
  );
}

function CampaignView({ user }: { user: string }) {
  const { company = "", campaign = "", tab, question } = useParams<{ company: string; campaign: string; tab?: string; question?: string }>();
  const results = useLoad(() => api.results(user, company, campaign), [user, company, campaign]);
  const campaignList = useLoad(() => api.campaigns(user, company), [user, company]);
  const findings = useLoad(() => review.list(user, company, campaign), [user, company, campaign]);
  const evolution = useLoad(() => api.evolution(user, company), [user, company]);
  return (
    <>
      <p>
        <Link href="/consultoria">Volver a las empresas</Link>
      </p>
      <WithCopilot user={user} company={company}>
        <Status load={results}>
          {(data: CampaignResults) => (
            <AnalysisWorkspace key={`${company}/${campaign}/${tab ?? "resumen"}/${question ?? ""}`} data={data} company={company} campaign={campaign} tab={question ? "detalle-pregunta" : tab} questionId={question} evolution={evolution?.state === "ready" ? evolution.data : undefined} campaignsCount={campaignList?.state === "ready" ? campaignList.data.filter((item) => item.status !== "abierta").length : undefined} findingsCount={findings?.state === "ready" ? findings.data.length : undefined} />
          )}
        </Status>
      </WithCopilot>
    </>
  );
}

function PortalView({ user }: { user: DemoUser }) {
  const { company = "" } = useParams<{ company: string }>();
  const portal = useLoad(() => api.portal(user.id, company), [user.id, company]);
  return (
    <>
      <p>
        <Link href="/consultoria">Volver a las empresas</Link>
      </p>
      <Status load={portal}>
        {(data: PortalContent) => <Portal data={data} preview={user.role === "consultor"} user={user.id} />}
      </Status>
      <CopilotPanel user={user.id} company={company} />
    </>
  );
}

function ReviewView({ user, mode = "hallazgos" }: { user: string; mode?: "hallazgos" | "planes" | "informes" }) {
  const { company = "", campaign = "" } = useParams<{ company: string; campaign: string }>();
  return (
    <>
      <p>
        <Link href="/consultoria">Volver a las empresas</Link>
      </p>
      <WithCopilot user={user} company={company}>
        <Review key={`${user}/${company}/${campaign}/${mode}`} user={user} company={company} campaign={campaign} mode={mode} />
      </WithCopilot>
    </>
  );
}

function EvolutionView({ user }: { user: string }) {
  const { company = "" } = useParams<{ company: string }>();
  const evolution = useLoad(() => api.evolution(user, company), [user, company]);
  const companies = useLoad(() => api.companies(user), [user]);
  const campaigns = useLoad(() => api.campaigns(user, company), [user, company]);
  const name = companies?.state === "ready" ? companies.data.find((c) => c.id === company)?.name : undefined;
  const latest = campaigns?.state === "ready" ? campaigns.data.filter((item) => item.status !== "abierta").at(-1) : undefined;
  return (
    <div className="workspace-stack workspace-evolution">
      <header className="workspace-heading"><p>Análisis · {name ?? company}</p><h2>Evolución de la cultura</h2><p>Comparación de campañas y dimensiones publicables.</p></header>
      <nav className="workspace-tabs" aria-label="Secciones del análisis"><Link href={latest ? `/consultoria/${company}/${latest.id}` : `/consultoria/${company}/campanas`}>Resumen</Link><Link href={latest ? `/consultoria/${company}/${latest.id}/analisis/bloques` : `/consultoria/${company}/campanas`}>8 bloques</Link><Link href={latest ? `/consultoria/${company}/${latest.id}/analisis/preguntas` : `/consultoria/${company}/campanas`}>12 preguntas</Link><Link href={latest ? `/consultoria/${company}/${latest.id}/analisis/areas` : `/consultoria/${company}/campanas`}>Áreas</Link><Link href={`/consultoria/${company}/evolucion`} aria-current="page">Evolución</Link></nav>
      <WithCopilot user={user} company={company}>
        <Status load={evolution}>
          {(data: EvolutionResult) => (
            <Suspense fallback={<p role="status">Cargando el gráfico…</p>}>
              <div className="workspace-card"><Evolution key={company} data={data} company={name} /></div>
            </Suspense>
          )}
        </Status>
      </WithCopilot>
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
      <EditorialPhoto slot="cartera" />
      <div className="workspace-hero-copy">
        <h2>La cultura se construye.</h2>
        <p>{greeting()}{name.length <= 22 ? `, ${name}` : ""}.</p>
        <Link className="button button-primary" href={consultant ? `/consultoria/${company.id}/campanas` : `/consultoria/${company.id}/portal`}>Explorar {company.name.replace(/ \(ficticia\)$/, "")} <span aria-hidden="true">→</span></Link>
      </div>
      <img className="workspace-hero-dot" src={dot} alt="Dot, el personaje de Ethical Strategists, en la bienvenida de consultoría" width={275} height={230} />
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

function CampaignsView({ user, companyName }: { user: DemoUser; companyName?: string }) {
  const { company = "" } = useParams<{ company: string }>();
  const [reload, setReload] = useState(0);
  const campaigns = useLoad(user.role === "consultor" ? () => api.campaigns(user.id, company) : null, [user.id, company, reload]);
  if (user.role !== "consultor") return <p role="status">Esta identidad no gestiona campañas. Puedes consultar el portal de tu empresa.</p>;
  return <div className="workspace-stack">
    <header className="workspace-heading"><p>Campañas Pulse · {companyName ?? company}</p><h2>Campañas Pulse</h2><p>Abre una campaña, consulta las cerradas y sigue su análisis.</p></header>
    <Status load={campaigns}>{(list: Campaign[]) => <>
      <div className="workspace-card table-scroll" tabIndex={0} role="region" aria-label="Campañas Pulse"><table><caption>Campañas de la empresa</caption><thead><tr><th scope="col">Campaña</th><th scope="col">Estado</th><th scope="col">Análisis</th><th scope="col">Revisión</th></tr></thead><tbody>{list.map((item) => <tr key={item.id}><th scope="row">{item.label}</th><td>{item.status === "abierta" ? "Abierta" : item.status === "cerrada" ? "Cerrada" : item.status}</td><td>{item.status !== "abierta" ? <Link href={`/consultoria/${company}/${item.id}`}>Ver análisis</Link> : "Disponible al cerrar"}</td><td>{item.status !== "abierta" ? <Link href={`/consultoria/${company}/${item.id}/revision`}>Revisar hallazgos</Link> : "Pendiente"}</td></tr>)}</tbody></table></div>
      <div className="workspace-card"><h3>Gestionar campaña</h3><CampaignControl user={user.id} company={company} list={list} done={() => setReload((value) => value + 1)} /></div>
    </>}</Status>
  </div>;
}

function CopilotView({ user, companyName }: { user: DemoUser; companyName?: string }) {
  const { company = "" } = useParams<{ company: string }>();
  return <div className="workspace-stack">
    <header className="workspace-heading"><p>Copilot IA · {companyName ?? company}</p><h2>Copilot IA</h2><p>Consulta el contenido autorizado para esta identidad y empresa.</p></header>
    <div className="workspace-copilot-grid">
      <div className="workspace-card"><h3>Contexto autorizado</h3><dl className="workspace-context-list"><div><dt>Empresa y campaña</dt><dd>{companyName ?? company}</dd></div><div><dt>Modo de respuesta</dt><dd>Políticas y resultados publicados</dd></div><div><dt>Fuentes documentales</dt><dd>Solo las autorizadas por la API</dd></div><div><dt>Resultados publicados</dt><dd>El asistente comprueba su disponibilidad antes de responder.</dd></div><div><dt>Protección de datos</dt><dd>Sin respuestas individuales ni grupos protegidos.</dd></div></dl></div>
      <div className="workspace-card workspace-copilot-conversation"><CopilotPanel user={user.id} company={company} audience={user.role === "consultor" ? "consultora" : "empresa"} /></div>
    </div>
  </div>;
}

function TeamSettingsView({ user, users }: { user: DemoUser | null; users: DemoUser[] }) {
  const me = useLoad(user ? () => review.me(user.id) : null, [user?.id]);
  return <div className="workspace-stack">
    <header className="workspace-heading"><p>Equipo · Configuración · Auditoría</p><h2>Equipo, configuración y auditoría</h2><p>Identidades de demostración y estado de las funciones del piloto.</p></header>
    <div className="workspace-card table-scroll" tabIndex={0} role="region" aria-label="Identidades de demostración"><h3>Equipo y permisos</h3><table><caption>Accesos de la demostración</caption><thead><tr><th scope="col">Identidad</th><th scope="col">Rol</th><th scope="col">Permisos</th><th scope="col">Estado</th></tr></thead><tbody>{users.filter((candidate) => candidate.role === "consultor").map((candidate) => <tr key={candidate.id}><th scope="row">{candidate.label}</th><td>Consultoría</td><td>{candidate.id === user?.id && me?.state === "ready" ? me.data.permissions.join(" · ") || "Consulta" : "Verificar con su identidad"}</td><td>Demo</td></tr>)}</tbody></table></div>
    <div className="workspace-grid"><div className="workspace-card"><h3>Configuración</h3><dl className="workspace-context-list"><div><dt>Perfil y preferencias</dt><dd>La API del piloto no ofrece edición de perfil.</dd></div><div><dt>Conexiones</dt><dd>Los datos se consultan mediante la API de demostración.</dd></div><div><dt>Identidad de demo</dt><dd>Se cambia en la cabecera; no es autenticación de producción.</dd></div></dl></div><div className="workspace-card"><h3>Gobernanza y auditoría</h3><dl className="workspace-context-list"><div><dt>Historial de decisiones</dt><dd>Las aprobaciones se registran en los flujos de hallazgos, planes e informes.</dd></div><div><dt>Metodología</dt><dd>Los indicadores y las reglas de privacidad se calculan en el servidor.</dd></div><div><dt>Privacidad</dt><dd>No se muestran grupos protegidos ni respuestas individuales.</dd></div></dl></div></div>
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
      <Status load={users}>{(list: DemoUser[]) => !selected ? <Login users={list} onSignIn={setUser} /> : <WorkspaceShell users={list} user={selected} companies={companies?.state === "ready" ? companies.data : []} company={company} campaign={campaign} campaigns={campaigns?.state === "ready" ? campaigns.data : []} onUserChange={setUser}>
        <p className="notice">Identidad de demostración: eliges un usuario ficticio. No es un inicio de sesión ni autenticación de producción.</p>
        <Switch>
          <Route path="/consultoria/inicio"><WorkspaceHome user={selected} /></Route>
          <Route path="/consultoria/equipo"><TeamSettingsView user={selected} users={list} /></Route>
          <Route path="/consultoria/configuracion"><TeamSettingsView user={selected} users={list} /></Route>
          {selected && <Route path="/consultoria/:company/campanas"><CampaignsView user={selected} companyName={company && company.id === path.split("/")[2] ? company.name : undefined} /></Route>}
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
      </WorkspaceShell>}</Status>
    </section>
  );
}
