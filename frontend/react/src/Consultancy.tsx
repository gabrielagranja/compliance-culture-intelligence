import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, Route, Switch, useParams } from "wouter";
import DotPrompt from "./DotPrompt";
import EditorialPhoto from "./EditorialPhoto";
import Results from "./Results";
import Portal from "./Portal";
import Review from "./Review";
import CopilotPanel from "./CopilotPanel";
// Recharts is only downloaded when the comparison is opened.
const Evolution = lazy(() => import("./Evolution"));
import {
  api,
  apiPost,
  ApiError,
  type Campaign,
  type CampaignResults,
  type Company,
  type DemoUser,
  type EvolutionResult,
  type PortalContent,
} from "./consultancyApi";

type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: T };

function useLoad<T>(load: (() => Promise<T>) | null, deps: unknown[]): Load<T> | null {
  const [value, setValue] = useState<Load<T> | null>(null);
  useEffect(() => {
    if (!load) {
      setValue(null);
      return;
    }
    let active = true;
    setValue({ state: "loading" });
    load().then(
      (data) => active && setValue({ state: "ready", data }),
      (error: unknown) =>
        active &&
        setValue({ state: "error", message: error instanceof ApiError ? error.message : "Error inesperado." }),
    );
    return () => {
      active = false;
    };
  }, deps);
  return value;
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
  const [reload, setReload] = useState(0);
  const campaigns = useLoad(consultant ? () => api.campaigns(user.id, company.id) : null, [user.id, company.id, reload]);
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
            <li>
              <CampaignControl user={user.id} company={company.id} list={list} done={() => setReload((n) => n + 1)} />
            </li>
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
          <div className="landing">
            <div className="landing-hero immersive-hero">
            <div className="hero-copy">
            <h2 className="accent-heading display">La cultura se construye.</h2>
            <p className="landing-lead">{list.length > 1 ? "Elige una empresa para comenzar" : "Tu empresa"}</p>
            {list.length > 1 && (
              <div className="company-tabs" role="group" aria-label="Empresas">
                {list.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={c.id === current.id}
                    onClick={() => setChosen(c.id)}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            {user.role === "consultor" ? (
              <Link className="button button-primary" href={`/consultoria/${current.id}/evolucion`}>
                Explorar {current.name} <span aria-hidden="true">→</span>
              </Link>
            ) : (
              <Link className="button button-primary" href={`/consultoria/${current.id}/portal`}>
                Abrir el portal <span aria-hidden="true">→</span>
              </Link>
            )}
            <p className="fine-print landing-note">Entorno de demostración · Datos sintéticos</p>
            </div>
            <div className="hero-scene">
              <EditorialPhoto slot="cartera" />
              <DotPrompt pose="original" title="Observa, pregunta, contrasta, actúa.">
                <p>
                  Empieza por la evolución de la empresa. Las hipótesis se contrastan y se aprueban antes de llegar
                  al portal.
                </p>
              </DotPrompt>
            </div>
            </div>
            <ul className="portfolio">
              <CompanyCampaigns key={current.id} user={user} company={current} />
            </ul>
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
  const { company = "", campaign = "" } = useParams<{ company: string; campaign: string }>();
  const results = useLoad(() => api.results(user, company, campaign), [user, company, campaign]);
  return (
    <>
      <p>
        <Link href="/consultoria">Volver a las empresas</Link>
      </p>
      <WithCopilot user={user} company={company}>
        <Status load={results}>
          {(data: CampaignResults) => (
            <Results
              key={`${company}/${campaign}`}
              data={data}
              title={`Campaña de ${data.campaign.label.toLowerCase()}`}
              source={`${data.synthetic_notice} Cuestionario ${data.questionnaire_version}. Calculado y protegido en el servidor.`}
            />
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

function ReviewView({ user }: { user: string }) {
  const { company = "", campaign = "" } = useParams<{ company: string; campaign: string }>();
  return (
    <>
      <p>
        <Link href="/consultoria">Volver a las empresas</Link>
      </p>
      <WithCopilot user={user} company={company}>
        <Review user={user} company={company} campaign={campaign} />
      </WithCopilot>
    </>
  );
}

function EvolutionView({ user }: { user: string }) {
  const { company = "" } = useParams<{ company: string }>();
  const evolution = useLoad(() => api.evolution(user, company), [user, company]);
  const companies = useLoad(() => api.companies(user), [user]);
  const name = companies?.state === "ready" ? companies.data.find((c) => c.id === company)?.name : undefined;
  return (
    <>
      <p>
        <Link href="/consultoria">Volver a las empresas</Link>
      </p>
      <div className="analysis-banner"><EditorialPhoto slot="resultados" /></div>
      <WithCopilot user={user} company={company}>
        <Status load={evolution}>
          {(data: EvolutionResult) => (
            <Suspense fallback={<p role="status">Cargando el gráfico…</p>}>
              <Evolution key={company} data={data} company={name} />
            </Suspense>
          )}
        </Status>
      </WithCopilot>
    </>
  );
}

export default function Consultancy() {
  const [user, setUser] = useState("");
  const users = useLoad(() => api.demoUsers(), []);
  const selected = users?.state === "ready" ? (users.data.find((u) => u.id === user) ?? null) : null;
  return (
    <section>
      <p className="notice">
        Identidad de demostración: eliges un usuario ficticio. No es un inicio de sesión ni autenticación de producción.
      </p>
      <Status load={users}>
        {(list: DemoUser[]) => (
          <>

            <label htmlFor="demo-user">Identidad de demostración</label>
            <select id="demo-user" value={user} onChange={(e) => setUser(e.target.value)}>
              <option value="">Selecciona un usuario ficticio</option>
              {list.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </>
        )}
      </Status>
      {user && selected && (
        <Switch>
          <Route path="/consultoria/:company/portal">
            <PortalView user={selected} />
          </Route>
          <Route path="/consultoria/:company/:campaign/revision">
            <ReviewView user={user} />
          </Route>
          <Route path="/consultoria/:company/evolucion">
            <EvolutionView user={user} />
          </Route>
          <Route path="/consultoria/:company/:campaign">
            <CampaignView user={user} />
          </Route>
          <Route>
            <Portfolio user={selected} />
          </Route>
        </Switch>
      )}
    </section>
  );
}
