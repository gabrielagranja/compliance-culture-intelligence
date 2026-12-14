import { Link, useLocation } from "wouter";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Campaign, Company, DemoUser } from "./consultancyApi";
import { NO_PASSWORD_NOTICE, profileName } from "./profileName";
import { companyName } from "./portfolioJourney";
import { inOverview, sectionHref, type SectionId } from "./sections";
import logo from "../../assets/logos/wordmark-positive.png";
import CopilotPanel from "./CopilotPanel";
import dot from "../../assets/dot/dot-acompana.png";

type Props = {
  users: DemoUser[];
  user: DemoUser | null;
  companies?: Company[];
  company?: Company;
  campaign?: Campaign;
  campaigns?: Campaign[];
  onUserChange: (id: string) => void;
  children: ReactNode;
};

// Line icons (24×24, stroke), decorative: every link keeps its text label.
const paths: Record<string, string> = {
  inicio: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5",
  empresas: "M4 20V6l8-3v17M12 8h8v12M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2M2 20h20",
  campanas: "M2 12h4l2.5-6 4 13 3-9 1.5 2H22",
  analisis: "M5 20v-6M12 20V8M19 20v-9",
  hallazgos: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 21 21",
  planes: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12.5l2.7 2.7L16.5 9.5",
  informes: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  portal: "M3 4h18v12H3zM8 20h8M12 16v4",
  copilot: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 8v8M8 12h8",
  equipo: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5M16 3.5a4 4 0 0 1 0 7.5M18.5 14.5c2 .8 3.5 3 3.5 6.5",
  configuracion: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-2 1.2L14.8 21h-4l-.3-2.4a7 7 0 0 1-2-1.2l-2 .7-2-3.4 1.6-1.2a7 7 0 0 1 0-3L4.6 9.3l2-3.4 1.9.7a7 7 0 0 1 2-1.2L10.8 3h4l.3 2.4a7 7 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3Z",
  pulse: "M4 4h16v12H8l-4 4zM8 9h8M8 12h5",
  salir: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9",
  menu: "M4 7h16M4 12h16M4 17h16",
  contraer: "M15 6l-6 6 6 6M20 4v16",
  expandir: "M9 6l6 6-6 6M4 4v16",
  buscar: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 21 21",
  usuario: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM4 21c0-4.5 3.5-7 8-7s8 2.5 8 7",
  ayuda: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01",
  avisos: "M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9ZM10 20a2 2 0 0 0 4 0",
};

export function Icon({ name }: { name: string }) {
  return (
    <svg className="workspace-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path d={paths[name]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Short name for the user menu, from the profile name: "Alejandro Cuevas · Ethical Strategists" → "Alejandro Cuevas". */
export const firstName = (user: DemoUser) => {
  const head = profileName(user).split(",")[0].replace(/ · Ethical Strategists$/, "");
  return head.length <= 22 ? head : user.role === "consultor" ? "Consultoría" : user.role === "corporativo" ? "Empresa" : "Persona empleada";
};

// Phones (≤640 px) fold the navigation and the search into a «Menú» panel; wider screens keep the sidebar.
const PHONE = "(max-width: 640px)";
function usePhone() {
  const query = () => typeof window.matchMedia === "function" && window.matchMedia(PHONE).matches;
  const [phone, setPhone] = useState(query);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(PHONE);
    const update = () => setPhone(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, []);
  return phone;
}

// Desktop and laptop: the sidebar can fold to its icons. Only this yes/no preference is kept on the device, never any
// content; if the browser refuses storage, the choice simply lasts until the page is reloaded.
const COMPACT_KEY = "cci.menu-compacto";
function useCompactSidebar() {
  const [compact, setCompact] = useState(() => { try { return localStorage.getItem(COMPACT_KEY) === "1"; } catch { return false; } });
  const toggle = () => setCompact((value) => {
    try { if (value) localStorage.removeItem(COMPACT_KEY); else localStorage.setItem(COMPACT_KEY, "1"); } catch { /* the choice still applies to this page */ }
    return !value;
  });
  return [compact, toggle] as const;
}

function Search({ user, companies }: { user: DemoUser; companies: Company[] }) {
  const [, navigate] = useLocation();
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const term = query.trim().toLocaleLowerCase("es");
    if (!term) return;
    const match = companies.find((c) => c.name.toLocaleLowerCase("es").includes(term) || c.id.includes(term));
    if (!match) return setMessage(`Sin resultados para «${query.trim()}» en tu cartera.`);
    setMessage("");
    setQuery("");
    navigate(user.role === "consultor" ? `/consultoria/${match.id}` : `/consultoria/${match.id}/portal`);
  };
  return (
    <form className="workspace-search" role="search" onSubmit={submit}>
      <label htmlFor="workspace-search-input" className="workspace-sr-only">Buscar empresas de tu cartera</label>
      <Icon name="buscar" />
      <input
        id="workspace-search-input"
        type="search"
        list="workspace-search-options"
        placeholder="Buscar empresas, campañas…"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setMessage(""); }}
      />
      <datalist id="workspace-search-options">{companies.map((c) => <option key={c.id} value={companyName(c)} />)}</datalist>
      {message && <p className="workspace-search-message" role="status">{message}</p>}
    </form>
  );
}

/** Header popover: closes on Escape or an outside click. */
function Popover({ id, label, icon, badge, children }: { id: string; label: string; icon: string; badge?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div className="workspace-popover" ref={root}>
      <button type="button" className="workspace-icon-button" aria-label={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <Icon name={icon} />{badge && <span className="workspace-badge" aria-hidden="true" />}
      </button>
      {open && <div id={id} className="workspace-popover-panel" role="region" aria-label={label}>{children}</div>}
    </div>
  );
}

function Help() {
  return (
    <Popover id="workspace-help" label="Ayuda" icon="ayuda">
      <h2>Ayuda</h2>
      <ul>
        {/* New tab: leaving the workspace in this tab would close the demo session. */}
        <li><a href="#/fuentes" target="_blank" rel="noopener">Metodología, referencias y modelo <span className="workspace-sr-only">(se abre en una pestaña nueva)</span></a></li>
        <li><a href="#/asistente" target="_blank" rel="noopener">Asistente documental de políticas <span className="workspace-sr-only">(se abre en una pestaña nueva)</span></a></li>
        <li><a href="#/pulse" target="_blank" rel="noopener">Cómo responde una persona el Pulse <span className="workspace-sr-only">(se abre en una pestaña nueva)</span></a></li>
      </ul>
      <p>Los resultados se calculan y protegen en el servidor: mínimo de 5 respuestas válidas y alerta en áreas de menos de 10 personas.</p>
    </Popover>
  );
}

function Notices({ company, campaigns }: { company?: Company; campaigns: Campaign[] }) {
  const open = campaigns.filter((c) => c.status === "abierta");
  return (
    <Popover id="workspace-notices" label={open.length ? `Avisos: ${open.length} pendientes` : "Avisos"} icon="avisos" badge={open.length > 0}>
      <h2>Avisos</h2>
      {open.length && company ? (
        <ul>{open.map((c) => <li key={c.id}><a href={`#/consultoria/${company.id}/campanas`}>Campaña de {c.label.toLowerCase()} abierta en {companyName(company)}: recogiendo respuestas</a></li>)}</ul>
      ) : <p role="status">No tienes avisos pendientes.</p>}
    </Popover>
  );
}

function UserMenu({ users, user, onUserChange, onSignOut }: { users: DemoUser[]; user: DemoUser; onUserChange: (id: string) => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div className="workspace-user" ref={root}>
      <button type="button" className="workspace-user-button" aria-expanded={open} aria-controls="workspace-user-menu" onClick={() => setOpen((v) => !v)}>
        <Icon name="usuario" /> <span>{firstName(user)}</span> <span aria-hidden="true" className="workspace-caret">▾</span>
      </button>
      {open && (
        <div id="workspace-user-menu" className="workspace-user-menu">
          <p><strong>{profileName(user)}</strong></p>
          <label htmlFor="demo-user">Cambiar de perfil</label>
          <select id="demo-user" value={user.id} onChange={(event) => { onUserChange(event.target.value); setOpen(false); }}>
            {users.map((candidate) => <option key={candidate.id} value={candidate.id}>{profileName(candidate)}</option>)}
          </select>
          <p className="workspace-user-note">{NO_PASSWORD_NOTICE}</p>
          <button type="button" className="workspace-user-signout" onClick={onSignOut}><Icon name="salir" /> Cerrar sesión</button>
        </div>
      )}
    </div>
  );
}

export default function WorkspaceShell({ users, user, companies = [], company, campaign, campaigns = [], onUserChange, children }: Props) {
  const [path, navigate] = useLocation();
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [askCompany, setAskCompany] = useState("");
  // The full Copilot chip only at the top of the page; once the page scrolls it shrinks to Dot so it covers less content.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [path]);
  // Analysis, findings, plans and reports are dense: there the chip stays compact so it never covers links or fields.
  // The start screen and the section overviews are work areas too: the launcher starts compact so it covers none of their controls.
  const workArea = /\/\d{4}-\d{2}(?:\/|$)|\/evolucion$|^\/consultoria\/inicio$|^\/consultoria\/cartera\//.test(path);
  const content = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const [menuOpen, setMenuOpen] = useState(false);
  const [compactChoice, toggleCompact] = useCompactSidebar();
  const compact = compactChoice && !phone; // phones keep their folding «Menú»
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { content.current?.focus({ preventScroll: true }); setCopilotOpen(false); setMenuOpen(false); }, [path]);
  // Escape closes the menu and returns to its button.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenuOpen(false); menuButton.current?.focus(); } };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [menuOpen]);
  const signOut = () => { onUserChange(""); navigate("/consultoria/sesion-cerrada"); };
  // The client company's own sections (its single company is implicit).
  const companyBase = company ? `/consultoria/${company.id}` : "/consultoria";
  const scoped = (suffix: string) => (company ? `${companyBase}${suffix}` : "/consultoria");
  // The consultancy's sections keep the company and the evaluation the route already gives (the company is also
  // implicit for a portfolio of one); without them, each opens its overview of the portfolio (or of that company).
  const segments = path.split("/");
  const routeCampaign = company && campaign && segments[2] === company.id && segments[3] === campaign.id ? campaign.id : undefined;
  const section = (id: SectionId, label: string, icon: string, match: RegExp) => ({
    icon, label, href: sectionHref(id, company?.id, routeCampaign), match: { test: (p: string) => match.test(p) || inOverview(p, id) },
  });
  const consultant = user?.role === "consultor";
  const items = consultant ? [
    { icon: "inicio", label: "Inicio", href: "/consultoria/inicio", match: /^\/consultoria\/inicio$/ },
    { icon: "empresas", label: "Empresas", href: "/consultoria", match: /^\/consultoria(?:\/(?!inicio$|equipo$|configuracion$|cartera$)[^/]+)?$/ },
    // A survey's own page (…/campanas/<id>) is Encuestas, not the analysis of that month.
    section("campanas", "Encuestas", "campanas", /\/campanas(?:\/|$)/),
    section("analisis", "Análisis", "analisis", /\/analisis(?:\/|$)|\/evolucion$|^\/consultoria\/[^/]+\/\d{4}-\d{2}$/),
    section("hallazgos", "Hallazgos", "hallazgos", /\/revision$/),
    section("planes", "Planes de acción", "planes", /\/planes$/),
    section("informes", "Informes", "informes", /\/informes$/),
    section("portal", "Portal del cliente", "portal", /\/portal$/),
    section("copilot", "Copilot IA", "copilot", /\/copilot$/),
    { icon: "equipo", label: "Equipo", href: "/consultoria/equipo", match: /\/equipo$/ },
    { icon: "configuracion", label: "Configuración", href: "/consultoria/configuracion", match: /\/configuracion$/ },
  ] : [
    // The client company: its own portal and the Copilot over what was published.
    { icon: "portal", label: "Portal de tu empresa", href: scoped("/portal"), match: /\/portal$/ },
    { icon: "copilot", label: "Copilot IA", href: scoped("/copilot"), match: /\/copilot$/ },
  ];
  return (
    <div className={compact ? "workspace is-compact" : "workspace"}>
      <header className="workspace-topbar">
        <Link href="/consultoria/inicio" className="workspace-logo" aria-label="Ethical Strategists · Inicio">
          <img src={logo} alt="Ethical Strategists" />
        </Link>
        <span className="workspace-product">Compliance Culture Intelligence</span>
        {user && !phone && <Search user={user} companies={companies} />}
        {user && <div className="workspace-tools"><Help />{user.role === "consultor" && <Notices company={company} campaigns={campaigns} />}</div>}
        {user && <UserMenu users={users} user={user} onUserChange={onUserChange} onSignOut={signOut} />}
        {phone && <button ref={menuButton} type="button" className="workspace-menu-toggle" aria-expanded={menuOpen} aria-controls="workspace-nav" onClick={() => setMenuOpen((value) => !value)}><Icon name="menu" /> Menú</button>}
      </header>
      {/* The same links for every size, by role: the menu only folds them on phones. Choosing one closes it. */}
      <nav id="workspace-nav" className="workspace-sidebar" aria-label={consultant ? "Navegación de consultoría" : "Navegación del portal"} hidden={phone && !menuOpen} onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setMenuOpen(false); }}>
        {phone && <p className="workspace-menu-product">Compliance Culture Intelligence</p>}
        {phone && user && <Search user={user} companies={companies} />}
        {!phone && (
          <button type="button" className="workspace-sidebar-toggle" aria-pressed={compact} onClick={toggleCompact} data-label={compact ? "Expandir menú" : undefined}>
            <Icon name={compact ? "expandir" : "contraer"} /> <span className="workspace-nav-label">{compact ? "Expandir menú" : "Contraer menú"}</span>
          </button>
        )}
        {/* Folded, each link keeps its name for screen readers and shows it as a label on focus and on hover. */}
        {items.map((item) => (
          <Link key={item.label} href={item.href} aria-current={item.match.test(path) ? "page" : undefined} data-label={compact ? item.label : undefined}>
            <Icon name={item.icon} /> <span className="workspace-nav-label">{item.label}</span>
          </Link>
        ))}
        <button type="button" className="workspace-signout" onClick={signOut} data-label={compact ? "Cerrar sesión" : undefined}>
          <Icon name="salir" /> <span className="workspace-nav-label">Cerrar sesión</span>
        </button>
      </nav>
      <div className="workspace-content" ref={content} tabIndex={-1} aria-label={consultant ? "Contenido de consultoría" : "Portal de tu empresa"}><h1 className="workspace-sr-only">{consultant ? "Espacio de consultoría" : "Portal de tu empresa"}</h1>{children}</div>
      {user && !/\/portal$|\/copilot$/.test(path) && <>
        <button type="button" className={`workspace-copilot-launch${(scrolled || workArea) && !copilotOpen ? " is-compact" : ""}`} aria-expanded={copilotOpen} aria-controls="workspace-copilot" onClick={() => setCopilotOpen((value) => !value)}><span aria-hidden="true" className="workspace-copilot-mark"><img src={dot} alt="" width={275} height={230} /><b>IA</b></span> <span className="workspace-copilot-text">Copilot IA <small>Abrir asistente</small></span></button>
        {copilotOpen && <aside id="workspace-copilot" className="workspace-copilot-drawer" aria-label="Copilot IA">
          <button type="button" className="workspace-copilot-close" onClick={() => setCopilotOpen(false)}>Cerrar panel</button>
          {/* Outside a company (home, portfolio) the person chooses which company the question is about: none is preselected. */}
          {!company && <label className="workspace-copilot-company">Empresa sobre la que preguntas
            <select value={askCompany} onChange={(e) => setAskCompany(e.target.value)}>
              <option value="">Elige una empresa</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{companyName(c)}</option>)}
            </select>
          </label>}
          {(company?.id ?? askCompany) ? <CopilotPanel key={company?.id ?? askCompany} user={user.id} company={company?.id ?? askCompany} audience={user.role === "consultor" ? "consultora" : "empresa"} /> : <p className="ws-note">El Copilot responde sobre las políticas y los resultados publicados de una empresa de tu cartera.</p>}
        </aside>}
      </>}
      <footer className="workspace-footer">
        <span>Ayuda · <a href="#/metodologia" target="_blank" rel="noopener" aria-label="Metodología (se abre en una pestaña nueva)">Metodología</a> · Privacidad · Accesibilidad</span>
        <span>© Ethical Strategists</span>
      </footer>
    </div>
  );
}
