import { review, type Campaign, type Company, type ReportVersion } from "./consultancyApi";
import { companyName, formatDate, loadCompany, type CompanyData } from "./portfolioJourney";
import type { SectionId } from "./sections";

// The portfolio overview of each sidebar section: one row per item of work (a survey, an evaluation, a portal),
// with the company and evaluation it belongs to, where it stands and the link to its own page. Built only from
// what the API serves to the profile; what could not be loaded says so, and a protected figure is not shown.

export type SectionData = CompanyData & { reports?: ReportVersion[] | null };
// tone: "alerta" marks what needs acting on now (overdue or blocked actions), as on the start screen.
export type Row = { key: string; companyId: string; company: string; item: string | null; state: string; detail: string; action: string; href: string; tone?: "alerta" };

/** The column naming each row's item; none where the row is the company itself. */
export const ITEM_COLUMN: Record<SectionId, string | null> = {
  campanas: "Encuesta", analisis: "Evaluación", hallazgos: "Evaluación", planes: "Evaluación", informes: "Evaluación", portal: null, copilot: null,
};

const OPEN_ACTION = ["pendiente", "en_curso", "bloqueada", "cancelacion_propuesta"];
const REVIEWED = ["aprobado", "descartado"];
const STATUS: Record<string, string> = { borrador: "Borrador", abierta: "Abierta", cerrada: "Cerrada" };
const lower = (label: string) => label.toLowerCase();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const newestFirst = (list: Campaign[]) => [...list].sort((a, b) => b.id.localeCompare(a.id));

// What one company needs for the section: the start screen's data, and the report versions for Informes.
export async function loadSection(user: string, company: Company, section: SectionId): Promise<SectionData> {
  const [data, reports] = await Promise.all([
    loadCompany(user, company),
    section === "informes" ? review.reports(user, company.id).catch(() => null) : Promise.resolve(undefined),
  ]);
  return { ...data, reports };
}

/** A company whose data could not be loaded: said so, with its summary as the way on. */
export function unavailableRow(company: Company): Row {
  return { key: company.id, companyId: company.id, company: companyName(company), item: null, state: "No disponible", detail: "No se han podido cargar sus datos.", action: `Ver el resumen de ${companyName(company)}`, href: `/consultoria/${company.id}` };
}

export function sectionRows(section: SectionId, data: SectionData): Row[] {
  const { company, campaigns } = data;
  const name = companyName(company);
  const root = `/consultoria/${company.id}`;
  const row = (key: string, item: string | null, state: string, detail: string, action: string, href: string, tone?: "alerta"): Row =>
    ({ key: `${company.id}/${key}`, companyId: company.id, company: name, item, state, detail, action, href, tone });
  const closed = newestFirst(campaigns.filter((c) => c.status === "cerrada"));
  const participation = (c: Campaign) => data.participation?.campaign === c.id
    ? `Participación: ${data.participation.responses} de ${data.participation.headcount} (${data.participation.percent.toLocaleString("es-ES", { maximumFractionDigits: 0 })} %)` : null;
  const publication = (c: Campaign) => data.published === null ? "Publicación en el portal no disponible"
    : data.published.includes(c.id) ? `Resultados publicados en el portal${data.publishedAt?.[c.id] ? ` el ${formatDate(data.publishedAt[c.id])}` : ""}` : "Resultados sin publicar en el portal";

  if (section === "campanas") {
    if (!campaigns.length) return [row("vacia", null, "Sin encuestas", "Todavía no hay ninguna campaña.", "Preparar la primera campaña", `${root}/campanas`)];
    return newestFirst(campaigns).map((c) => c.status === "cerrada"
      ? row(c.id, c.label, STATUS.cerrada, participation(c) ?? "Resultados disponibles en Análisis.", "Ver los resultados", `${root}/${c.id}`)
      : row(c.id, c.label, STATUS[c.status] ?? c.status,
        c.status === "abierta" ? (data.closesOn ? `Recoge respuestas; cierre previsto el ${formatDate(data.closesOn)}.` : "Recoge respuestas; los resultados se calculan al cerrarla.") : "Todavía no la ha recibido nadie.",
        c.status === "abierta" ? "Ver el enlace y el QR" : "Continuar el borrador", `${root}/campanas/${c.id}`));
  }

  if (section === "portal" || section === "copilot") {
    const published = data.published === null ? null : newestFirst(campaigns.filter((c) => data.published!.includes(c.id)));
    const state = published === null ? "No disponible" : published.length ? plural(published.length, "evaluación publicada", "evaluaciones publicadas") : "Sin resultados publicados";
    const latest = published?.[0];
    const detail = published === null ? "No se ha podido consultar su portal."
      : latest ? `Última: ${lower(latest.label)}${data.publishedAt?.[latest.id] ? `, publicada el ${formatDate(data.publishedAt[latest.id])}` : ""}.`
      : "La empresa todavía no ve resultados; se publican desde Informes.";
    return section === "portal"
      ? [row("portal", null, state, detail, `Ver el portal de ${name}`, `${root}/portal`)]
      : [row("copilot", null, state, published?.length ? "El Copilot responde sobre lo publicado." : detail, `Abrir el Copilot de ${name}`, `${root}/copilot`)];
  }

  // Analysis, findings, plans and reports exist only for closed campaigns.
  if (!closed.length) {
    const current = campaigns.find((c) => c.status === "abierta") ?? campaigns.find((c) => c.status === "borrador");
    const detail = current ? `La encuesta de ${lower(current.label)} está ${current.status === "abierta" ? "abierta" : "en borrador"}; se analiza al cerrarla.` : "Los resultados se calculan al cerrar una encuesta.";
    return [row("vacia", null, "Sin evaluaciones cerradas", detail, `Ver las encuestas de ${name}`, `${root}/campanas`)];
  }
  return closed.map((c) => {
    const base = `${root}/${c.id}`;
    const findings = data.findings[c.id];
    if (section === "analisis") {
      const count = findings ? plural(findings.length, "hallazgo", "hallazgos") : null;
      return row(c.id, c.label, "Cerrada", [participation(c), count].filter(Boolean).join(" · ") || "Bloques, preguntas y áreas.", "Abrir el análisis", base);
    }
    if (section === "hallazgos") {
      if (!findings) return row(c.id, c.label, "No disponible", "No se han podido cargar sus hallazgos.", "Revisar los hallazgos", `${base}/revision`);
      const pending = findings.filter((f) => !REVIEWED.includes(f.status)).length;
      const approved = findings.filter((f) => f.status === "aprobado").length;
      const published = findings.filter((f) => f.published_version !== null).length;
      const discarded = findings.filter((f) => f.status === "descartado").length;
      const state = !findings.length ? "Sin hallazgos" : pending ? `${pending} por revisar` : "Revisados";
      const detail = !findings.length ? "Todavía no hay hallazgos; en la revisión puedes importar las propuestas del motor." : [plural(findings.length, "hallazgo", "hallazgos"), plural(approved, "aprobado", "aprobados"), plural(published, "publicado", "publicados"), plural(discarded, "descartado", "descartados")].join(" · ");
      return row(c.id, c.label, state, detail, "Revisar los hallazgos", `${base}/revision`);
    }
    if (section === "planes") {
      if (data.actions === null || !findings) return row(c.id, c.label, "No disponible", "No se ha podido cargar su plan de acción.", "Abrir el plan de acción", `${base}/planes`);
      const ids = new Set(findings.map((f) => f.id));
      const all = data.actions.filter((a) => ids.has(a.insight_id));
      const open = all.filter((a) => OPEN_ACTION.includes(a.status));
      // Actions are created from approved findings: without any, the way on is the review.
      const approved = findings.filter((f) => f.status === "aprobado").length;
      if (!all.length) return approved
        ? row(c.id, c.label, "Sin plan", `${plural(approved, "hallazgo aprobado", "hallazgos aprobados")}; las acciones se crean desde ellos.`, "Crear acciones", `${base}/planes`)
        : row(c.id, c.label, "Sin plan", "Las acciones se crean desde hallazgos aprobados, y todavía no hay ninguno.", "Revisar los hallazgos", `${base}/revision`);
      const overdue = open.filter((a) => a.overdue).length;
      const blocked = open.filter((a) => a.status === "bloqueada").length;
      const detail = [plural(open.length, "abierta", "abiertas"), overdue ? plural(overdue, "vencida", "vencidas") : null, blocked ? plural(blocked, "bloqueada", "bloqueadas") : null, plural(all.length - open.length, "cerrada", "cerradas")].filter(Boolean).join(" · ");
      return row(c.id, c.label, open.length ? "En curso" : "Terminado", detail, "Abrir el plan de acción", `${base}/planes`, overdue || blocked ? "alerta" : undefined);
    }
    // informes
    const versions = data.reports === null || data.reports === undefined ? null : data.reports.filter((v) => v.campaign_id === c.id).sort((a, b) => b.version - a.version);
    const approved = versions?.find((v) => v.status === "aprobado");
    const draft = versions?.find((v) => v.status === "borrador");
    const state = versions === null ? "No disponible" : approved ? `Informe aprobado (v${approved.version})` : draft ? `Borrador (v${draft.version})` : "Sin informe";
    return row(c.id, c.label, state, publication(c), "Ver informes y publicación", `${base}/informes`);
  });
}
