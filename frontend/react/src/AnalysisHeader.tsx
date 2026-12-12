import { Link, useLocation } from "wouter";
import { api } from "./consultancyApi";
import { firstName } from "./WorkspaceShell";
import { isCampaignId, useWorkspace } from "./workspaceContext";
import { overviewHref, SECTIONS, sectionOf } from "./sections";

export type AnalysisTab = "resumen" | "bloques" | "preguntas" | "areas" | "evolucion";

/**
 * Page header shared by the analysis, findings, plans and reports screens (approved Figma, 8-12-2026):
 * title, "← Regresar · Espacio de trabajo", the company / campaign context bar and, for analysis, the tabs.
 */
/** context: "campaign" shows company, campaign and status; "company" only the company; "none" no context bar. */
export default function AnalysisHeader({ title, tab, context = "campaign" }: { title: string; tab?: AnalysisTab; context?: "campaign" | "company" | "none" }) {
  const [path, navigate] = useLocation();
  const { user, companies, company, campaigns, campaign } = useWorkspace();
  const segments = path.split("/"); // ["", "consultoria", company, campaign | section, ...]
  const closed = campaigns.filter((c) => c.status === "cerrada");
  const changeCompany = (id: string) => {
    if (!user || id === company?.id) return;
    const rest = segments.slice(3);
    if (!isCampaignId(rest[0])) return navigate(rest.length ? `/consultoria/${id}/${rest.join("/")}` : `/consultoria/${id}`);
    api.campaigns(user.id, id).then(
      (list) => {
        const latest = list.filter((c) => c.status === "cerrada").at(-1);
        navigate(latest ? `/consultoria/${id}/${[latest.id, ...rest.slice(1)].join("/")}` : `/consultoria/${id}/campanas`);
      },
      () => navigate(`/consultoria/${id}/campanas`),
    );
  };
  const changeCampaign = (id: string) => {
    if (!company) return;
    const rest = segments.slice(3);
    navigate(isCampaignId(rest[0]) ? `/consultoria/${company.id}/${[id, ...rest.slice(1)].join("/")}` : `/consultoria/${company.id}/${id}`);
  };
  // A consultant on one company's page of a section can go back to that section across the whole portfolio.
  const section = user?.role === "consultor" ? sectionOf(path) : undefined;
  const base = company && campaign ? `/consultoria/${company.id}/${campaign.id}` : undefined;
  const tabs: { key: AnalysisTab; label: string; href?: string }[] = [
    { key: "resumen", label: "Resumen", href: base },
    { key: "bloques", label: "8 bloques", href: base && `${base}/analisis/bloques` },
    { key: "preguntas", label: "12 preguntas", href: base && `${base}/analisis/preguntas` },
    { key: "areas", label: "Áreas", href: base && `${base}/analisis/areas` },
    { key: "evolucion", label: "Evolución", href: company && `/consultoria/${company.id}/evolucion` },
  ];
  return (
    <header className="ws-page-header">
      <h2>{title}</h2>
      <p className="ws-crumbs">
        <button type="button" className="ws-back" onClick={() => history.back()}>← Regresar</button>
        <span aria-hidden="true"> · </span>
        <Link href="/consultoria/inicio">Espacio de trabajo / {user ? firstName(user) : "demostración"}</Link>
        {section && <><span aria-hidden="true"> · </span><Link href={overviewHref(section)}>{SECTIONS[section].label}: toda la cartera</Link></>}
      </p>
      {context !== "none" && <div className="ws-context" role="group" aria-label={context === "company" ? "Empresa" : "Contexto del análisis"}>
        {companies.length > 0 && company && (
          <span className="ws-chip ws-chip-select">
            <label htmlFor="ws-company" className="workspace-sr-only">Empresa</label>
            <select id="ws-company" value={company.id} onChange={(e) => changeCompany(e.target.value)}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name.replace(/ \(ficticia.*\)$/, "")}</option>)}
            </select>
          </span>
        )}
        {context === "campaign" && campaign && closed.length > 0 && (
          <span className="ws-chip ws-chip-select">
            <label htmlFor="ws-campaign" className="workspace-sr-only">Campaña</label>
            <select id="ws-campaign" value={campaign.id} onChange={(e) => changeCampaign(e.target.value)}>
              {(closed.some((c) => c.id === campaign.id) ? closed : [...closed, campaign]).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </span>
        )}
        {context === "campaign" && campaign && <span className="ws-chip">{campaign.status === "abierta" ? "Campaña abierta" : "Campaña cerrada"}</span>}
      </div>}
      {tab && (
        <nav className="ws-tabs" aria-label="Secciones del análisis">
          {tabs.map((t) => t.href
            ? <Link key={t.key} href={t.href} aria-current={t.key === tab ? "page" : undefined}>{t.label}</Link>
            : <span key={t.key} className="ws-tab-disabled">{t.label}</span>)}
        </nav>
      )}
    </header>
  );
}
