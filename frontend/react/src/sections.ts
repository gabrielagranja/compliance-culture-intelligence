// The consultancy sections of the sidebar that work on one company or on one evaluation (closed campaign), and
// where each entry leads. With the context it needs already in the route it opens the section; without it, it
// opens the chooser (/consultoria/elegir/<section>[/<company>]), which asks for the company and, when needed, the
// evaluation, and then opens the section asked for. Nothing is chosen silently for the user.

export type SectionId = "campanas" | "analisis" | "hallazgos" | "planes" | "informes" | "portal" | "copilot";
type Section = { label: string; needs: "empresa" | "evaluacion"; to: (company: string, campaign?: string) => string };

export const SECTIONS: Record<SectionId, Section> = {
  campanas: { label: "Campañas Pulse", needs: "empresa", to: (c) => `/consultoria/${c}/campanas` },
  analisis: { label: "Análisis", needs: "evaluacion", to: (c, k) => `/consultoria/${c}/${k}` },
  hallazgos: { label: "Hallazgos", needs: "evaluacion", to: (c, k) => `/consultoria/${c}/${k}/revision` },
  planes: { label: "Planes de acción", needs: "evaluacion", to: (c, k) => `/consultoria/${c}/${k}/planes` },
  informes: { label: "Informes", needs: "evaluacion", to: (c, k) => `/consultoria/${c}/${k}/informes` },
  portal: { label: "Portal del cliente", needs: "empresa", to: (c) => `/consultoria/${c}/portal` },
  copilot: { label: "Copilot IA", needs: "empresa", to: (c) => `/consultoria/${c}/copilot` },
};

export const isSection = (value: string): value is SectionId => Object.prototype.hasOwnProperty.call(SECTIONS, value);

export const CHOOSER = "/consultoria/elegir";

/** Where a sidebar entry leads: the section itself when the route already gives what it needs, else the chooser. */
export function sectionHref(section: SectionId, company?: string, campaign?: string) {
  const s = SECTIONS[section];
  if (company && (s.needs === "empresa" || campaign)) return s.to(company, campaign);
  return `${CHOOSER}/${section}${company ? `/${company}` : ""}`;
}

/** The chooser for a section counts as that section in the sidebar (aria-current). */
export const inChooser = (path: string, section: SectionId) => path === `${CHOOSER}/${section}` || path.startsWith(`${CHOOSER}/${section}/`);
