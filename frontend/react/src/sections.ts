// The consultancy sections of the sidebar that work on one company or on one evaluation (closed campaign), and
// where each entry leads. With the context it needs already in the route it opens the section itself; without
// it, the section's portfolio overview (/consultoria/cartera/<section>[/<company>]), which lists the work of every
// company in the portfolio (or of the company already chosen) and leads to each item's own page.

export type SectionId = "campanas" | "analisis" | "hallazgos" | "planes" | "informes" | "portal" | "copilot";
type Section = { label: string; needs: "empresa" | "evaluacion"; to: (company: string, campaign?: string) => string };

export const SECTIONS: Record<SectionId, Section> = {
  campanas: { label: "Encuestas", needs: "empresa", to: (c) => `/consultoria/${c}/campanas` },
  analisis: { label: "Análisis", needs: "evaluacion", to: (c, k) => `/consultoria/${c}/${k}` },
  hallazgos: { label: "Hallazgos", needs: "evaluacion", to: (c, k) => `/consultoria/${c}/${k}/revision` },
  planes: { label: "Planes de acción", needs: "evaluacion", to: (c, k) => `/consultoria/${c}/${k}/planes` },
  informes: { label: "Informes", needs: "evaluacion", to: (c, k) => `/consultoria/${c}/${k}/informes` },
  portal: { label: "Portal del cliente", needs: "empresa", to: (c) => `/consultoria/${c}/portal` },
  copilot: { label: "Copilot IA", needs: "empresa", to: (c) => `/consultoria/${c}/copilot` },
};

export const isSection = (value: string): value is SectionId => Object.prototype.hasOwnProperty.call(SECTIONS, value);

export const OVERVIEW = "/consultoria/cartera";

/** The section's portfolio overview, of every company or of one. */
export const overviewHref = (section: SectionId, company?: string) => `${OVERVIEW}/${section}${company ? `/${company}` : ""}`;

/** Where a sidebar entry leads: the section itself when the route already gives what it needs, else its overview. */
export function sectionHref(section: SectionId, company?: string, campaign?: string) {
  const s = SECTIONS[section];
  if (company && (s.needs === "empresa" || campaign)) return s.to(company, campaign);
  return overviewHref(section, company);
}

/** A section's overview counts as that section in the sidebar (aria-current). */
export const inOverview = (path: string, section: SectionId) => path === `${OVERVIEW}/${section}` || path.startsWith(`${OVERVIEW}/${section}/`);

/** The company a route names: /consultoria/<company>/… or the overview's filter, /consultoria/cartera/<section>/<company>. */
export function routeCompany(path: string) {
  const segments = path.split("/");
  return segments[2] === "cartera" ? segments[4] : segments[2];
}

/** The section a company's own page belongs to, for its «… de toda la cartera» link; none outside the sections. */
export function sectionOf(path: string): SectionId | undefined {
  if (path.startsWith(`${OVERVIEW}/`)) return undefined;
  const page = /^\/consultoria\/[^/]+\/(.+)$/.exec(path)?.[1];
  if (!page) return undefined;
  if (/^campanas(?:\/|$)/.test(page)) return "campanas";
  if (page === "portal") return "portal";
  if (page === "copilot") return "copilot";
  if (page === "evolucion" || /^\d{4}-\d{2}(?:\/analisis(?:\/.*)?)?$/.test(page)) return "analisis";
  const tail = /^\d{4}-\d{2}\/(revision|planes|informes)$/.exec(page)?.[1];
  return tail === "revision" ? "hallazgos" : (tail as SectionId | undefined);
}
