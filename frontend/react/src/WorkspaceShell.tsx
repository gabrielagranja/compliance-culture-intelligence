import { Link, useLocation } from "wouter";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Campaign, Company, DemoUser } from "./consultancyApi";
import logo from "../../assets/logos/wordmark-positive.png";
import CopilotPanel from "./CopilotPanel";

type Props = {
  users: DemoUser[];
  user: DemoUser | null;
  company?: Company;
  campaign?: Campaign;
  onUserChange: (id: string) => void;
  children: ReactNode;
};

export default function WorkspaceShell({ users, user, company, campaign, onUserChange, children }: Props) {
  const [path, navigate] = useLocation();
  const [copilotOpen, setCopilotOpen] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => { content.current?.focus(); setCopilotOpen(false); }, [path]);
  const companyBase = company ? `/consultoria/${company.id}` : "/consultoria";
  const campaignBase = campaign && company ? `${companyBase}/${campaign.id}` : companyBase;
  const campaignDestination = campaign ? campaignBase : `${companyBase}/campanas`;
  const items = [
    { label: "Inicio", href: "/consultoria/inicio", match: /^\/consultoria\/inicio$/ },
    { label: "Empresas", href: "/consultoria", match: /^\/consultoria$/ },
    { label: "Campañas Pulse", href: `${companyBase}/campanas`, match: /\/campanas$/, consultantOnly: true },
    { label: "Análisis", href: campaignDestination, match: /\/analisis(?:\/|$)|\/evolucion$|\/\d{4}-\d{2}$/, consultantOnly: true },
    { label: "Hallazgos", href: campaign ? `${campaignBase}/revision` : campaignDestination, match: /\/revision$/, consultantOnly: true },
    { label: "Planes de acción", href: campaign ? `${campaignBase}/planes` : campaignDestination, match: /\/planes$/, consultantOnly: true },
    { label: "Informes", href: campaign ? `${campaignBase}/informes` : campaignDestination, match: /\/informes$/, consultantOnly: true },
    { label: "Portal del cliente", href: `${companyBase}/portal`, match: /\/portal$/, employeeHidden: true },
    { label: "Copilot IA", href: `${companyBase}/copilot`, match: /\/copilot$/, employeeHidden: true },
    { label: "Equipo", href: "/consultoria/equipo", match: /\/equipo$/, consultantOnly: true },
    { label: "Configuración", href: "/consultoria/configuracion", match: /\/configuracion$/, consultantOnly: true },
    { label: "Responder el Pulse", href: "/pulse", match: /\/pulse$/, employeeOnly: true },
  ];
  return (
    <div className="workspace">
      <header className="workspace-topbar">
        <Link href="/consultoria/inicio" className="workspace-logo" aria-label="Ethical Strategists · Inicio">
          <img src={logo} alt="Ethical Strategists" />
        </Link>
        <span className="workspace-product">Compliance Culture Intelligence</span>
        <span className="workspace-environment">Entorno de demostración</span>
        <label className="workspace-user" htmlFor="demo-user">
          <span>Identidad de demostración</span>
          <select id="demo-user" value={user?.id ?? ""} onChange={(event) => onUserChange(event.target.value)}>
            <option value="">Selecciona un usuario ficticio</option>
            {users.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label}</option>)}
          </select>
        </label>
      </header>
      <nav className="workspace-sidebar" aria-label="Navegación de consultoría">
        {items.filter((item) => (!('consultantOnly' in item) || user?.role === "consultor") && (!('employeeOnly' in item) || user?.role === "empleado") && (!('employeeHidden' in item) || user?.role !== "empleado")).map((item) => (
          <Link key={item.label} href={item.href} aria-current={item.match.test(path) ? "page" : undefined}>
            {item.label}
          </Link>
        ))}
        <button type="button" className="workspace-signout" onClick={() => { onUserChange(""); navigate("/consultoria/sesion-cerrada"); }}>
          Cerrar sesión de demostración
        </button>
      </nav>
      <div className="workspace-content" ref={content} tabIndex={-1} aria-label="Contenido de consultoría"><h1 className="workspace-sr-only">Espacio de consultoría</h1>{children}</div>
      {user && company && !/\/analisis(?:\/|$)|\/evolucion$|\/revision$|\/planes$|\/informes$|\/portal$|\/copilot$|\/\d{4}-\d{2}$/.test(path) && <>
        <button type="button" className="workspace-copilot-launch" aria-expanded={copilotOpen} aria-controls="workspace-copilot" onClick={() => setCopilotOpen((value) => !value)}><span aria-hidden="true" className="workspace-copilot-mark">✦</span> Copilot IA <small>En evaluación</small></button>
        {copilotOpen && <aside id="workspace-copilot" className="workspace-copilot-drawer" aria-label="Copilot IA"><button type="button" className="workspace-copilot-close" onClick={() => setCopilotOpen(false)}>Cerrar panel</button><CopilotPanel user={user.id} company={company.id} audience={user.role === "consultor" ? "consultora" : "empresa"} /></aside>}
      </>}
      <footer className="workspace-footer">
        <span>Ayuda · Metodología · Privacidad · Accesibilidad</span>
        <span>© Ethical Strategists · Datos sintéticos bajo revisión</span>
        <span className="workspace-environment">Datos sintéticos · Demostración</span>
      </footer>
    </div>
  );
}
