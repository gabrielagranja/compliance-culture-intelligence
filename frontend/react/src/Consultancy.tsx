import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, Route, Switch, useParams } from "wouter";
import Results from "./Results";
import Portal from "./Portal";
import Review from "./Review";
import CopilotPanel from "./CopilotPanel";
// Recharts is only downloaded when the comparison is opened.
const Evolution = lazy(() => import("./Evolution"));
import {
  api,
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
            {list.map((c) => (
              <li key={c.id}>
                <Link href={`/consultoria/${company.id}/${c.id}`}>Campaña de {c.label.toLowerCase()}</Link>
                {" · "}
                <Link href={`/consultoria/${company.id}/${c.id}/revision`}>Revisión de hallazgos y planes</Link>
              </li>
            ))}
            {list.length > 1 && (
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

function Portfolio({ user }: { user: DemoUser }) {
  const companies = useLoad(() => api.companies(user.id), [user.id]);
  return (
    <Status load={companies}>
      {(list: Company[]) =>
        list.length ? (
          <>
            <h2>Empresas</h2>
            <ul className="portfolio">
              {list.map((company) => (
                <CompanyCampaigns key={company.id} user={user} company={company} />
              ))}
            </ul>
          </>
        ) : (
          <p role="status">Esta identidad no tiene acceso a datos de ninguna empresa.</p>
        )
      }
    </Status>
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
      <Review user={user} company={company} campaign={campaign} />
    </>
  );
}

function EvolutionView({ user }: { user: string }) {
  const { company = "" } = useParams<{ company: string }>();
  const evolution = useLoad(() => api.evolution(user, company), [user, company]);
  return (
    <>
      <p>
        <Link href="/consultoria">Volver a las empresas</Link>
      </p>
      <Status load={evolution}>
        {(data: EvolutionResult) => (
          <Suspense fallback={<p role="status">Cargando el gráfico…</p>}>
            <Evolution key={company} data={data} />
          </Suspense>
        )}
      </Status>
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
