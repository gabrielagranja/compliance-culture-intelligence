import { api, review, type ActionPlan, type Campaign, type Company, type InsightSummary } from "./consultancyApi";

// Where each evaluation of the portfolio stands in Escucha · Comprende · Actúa, what needs attention and the
// next action available, derived only from data the API already serves: campaigns and their status, the
// findings of each closed campaign, the company's action plans, the results published in the portal and the
// planned closing date of an open campaign. Nothing is estimated: what cannot be loaded is reported as such.

export type Step = "escucha" | "comprende" | "actua";
export const STEPS: { id: Step; label: string; text: string }[] = [
  { id: "escucha", label: "Escucha", text: "Mediciones en preparación o recogiendo respuestas." },
  { id: "comprende", label: "Comprende", text: "Evaluaciones cerradas en análisis y revisión de hallazgos." },
  { id: "actua", label: "Actúa", text: "Planes de acción en curso con cada empresa." },
];

export type CompanyData = {
  company: Company;
  campaigns: Campaign[];
  // Findings of each closed campaign, by campaign id; null when they could not be loaded.
  findings: Record<string, InsightSummary[] | null>;
  actions: ActionPlan[] | null;
  // Campaign ids with results published in the portal; null when the portal could not be loaded.
  published: string[] | null;
  // Planned closing date (YYYY-MM-DD) of the campaign in progress, when it has one.
  closesOn: string | null;
};

export type Evaluation = { campaign: Campaign; step: Step; kind: "medicion" | "evaluacion" | "plan"; detail: string };
export type Attention = { company: string; title: string; note: string; href: string; order: number };
export type NextAction = { label: string; href: string };
export type CompanyJourney = { company: Company; name: string; evaluations: Evaluation[]; attention: Attention[]; next: NextAction; incomplete: boolean };

const OPEN_ACTION = ["pendiente", "en_curso", "bloqueada", "cancelacion_propuesta"];
const REVIEWED = ["aprobado", "descartado"];
const lower = (label: string) => label.toLowerCase();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const companyName = (company: Company) => company.name.replace(/ \(ficticia.*\)$/, "");

export function journeyOf(data: CompanyData, today: string): CompanyJourney {
  const { company, campaigns, findings, actions } = data;
  const name = companyName(company);
  const root = `/consultoria/${company.id}`;
  const closed = campaigns.filter((c) => c.status === "cerrada").sort((a, b) => a.id.localeCompare(b.id));
  const current = campaigns.find((c) => c.status === "abierta") ?? campaigns.find((c) => c.status === "borrador");
  const latest = closed.at(-1);
  // Each action belongs to the campaign whose findings include its finding.
  const campaignOf = (action: ActionPlan) => closed.find((c) => findings[c.id]?.some((f) => f.id === action.insight_id));
  const openActions = (actions ?? []).filter((a) => OPEN_ACTION.includes(a.status));
  const plans = closed
    .map((c) => ({ campaign: c, open: openActions.filter((a) => campaignOf(a)?.id === c.id), all: (actions ?? []).filter((a) => campaignOf(a)?.id === c.id) }))
    .filter((p) => p.all.length > 0);
  const latestPlan = plans.find((p) => p.campaign.id === latest?.id);
  const earlierPlan = plans.filter((p) => p.campaign.id !== latest?.id && p.open.length > 0).at(-1);

  const evaluations: Evaluation[] = [];
  const attention: Attention[] = [];
  const add = (order: number, title: string, note: string, href: string) => attention.push({ company: name, title, note, href, order });

  if (current) {
    const past = current.status === "abierta" && data.closesOn !== null && data.closesOn < today;
    evaluations.push({
      campaign: current, step: "escucha", kind: "medicion",
      detail: current.status === "abierta" ? "Abierta: recoge respuestas. Los resultados se calculan al cerrarla." : "En borrador: todavía no la ha recibido nadie.",
    });
    if (current.status === "borrador") add(4, `Campaña de ${lower(current.label)} en borrador`, `${name} · pendiente de abrir`, `${root}/campanas/${current.id}`);
    if (past) add(1, "Fecha prevista de cierre superada", `${name} · ${current.label}: ciérrala para analizarla`, `${root}/campanas/${current.id}`);
  }

  if (latest) {
    const base = `${root}/${latest.id}`;
    const list = findings[latest.id];
    const pending = list ? list.filter((f) => !REVIEWED.includes(f.status)).length : null;
    const unpublished = data.published ? !data.published.includes(latest.id) : null;
    if (latestPlan) {
      evaluations.push({ campaign: latest, step: "actua", kind: "plan", detail: planDetail(latestPlan.open, latestPlan.all) });
    } else {
      const parts = [
        pending === null ? "Hallazgos no disponibles" : list!.length === 0 ? "Sin hallazgos todavía" : pending > 0 ? plural(pending, "hallazgo por revisar", "hallazgos por revisar") : "Hallazgos revisados",
        unpublished === null ? null : unpublished ? "resultados sin publicar en el portal" : "resultados publicados en el portal",
      ].filter(Boolean);
      evaluations.push({ campaign: latest, step: "comprende", kind: "evaluacion", detail: `${parts.join("; ")}.` });
    }
    if (pending) add(2, plural(pending, "hallazgo por revisar", "hallazgos por revisar"), `${name} · ${latest.label}`, `${base}/revision`);
    if (unpublished) add(3, "Resultados sin publicar en el portal", `${name} · ${latest.label}: la empresa todavía no los ve`, `${base}/informes`);
  }

  if (earlierPlan) evaluations.push({ campaign: earlierPlan.campaign, step: "actua", kind: "plan", detail: planDetail(earlierPlan.open, earlierPlan.all) });

  for (const plan of plans) {
    const href = `${root}/${plan.campaign.id}/planes`;
    const overdue = plan.open.filter((a) => a.overdue).length;
    const blocked = plan.open.filter((a) => a.status === "bloqueada").length;
    const cancel = plan.open.filter((a) => a.status === "cancelacion_propuesta").length;
    if (overdue) add(0, plural(overdue, "acción vencida", "acciones vencidas"), `${name} · plan de ${lower(plan.campaign.label)}`, href);
    if (blocked) add(1, plural(blocked, "acción bloqueada", "acciones bloqueadas"), `${name} · plan de ${lower(plan.campaign.label)}`, href);
    if (cancel) add(2, plural(cancel, "cancelación propuesta", "cancelaciones propuestas"), `${name} · plan de ${lower(plan.campaign.label)}: requiere aprobación`, href);
  }

  attention.sort((a, b) => a.order - b.order);
  const first = attention[0];
  const next: NextAction = first
    ? { label: nextLabel(first), href: first.href }
    : current?.status === "abierta" ? { label: "Ver el enlace y el QR", href: `${root}/campanas/${current.id}` }
    : !campaigns.length ? { label: "Preparar la primera campaña", href: `${root}/campanas` }
    : { label: `Ver el resumen de ${name}`, href: root };
  const incomplete = actions === null || data.published === null || closed.some((c) => findings[c.id] === null);
  return { company, name, evaluations, attention, next, incomplete };
}

function planDetail(open: ActionPlan[], all: ActionPlan[]) {
  if (!open.length) return `Plan de acción: ${plural(all.length, "acción cerrada", "acciones cerradas")}.`;
  const overdue = open.filter((a) => a.overdue).length;
  return `Plan de acción en curso: ${plural(open.length, "acción abierta", "acciones abiertas")}${overdue ? `, ${plural(overdue, "vencida", "vencidas")}` : ""}.`;
}

function nextLabel(item: Attention) {
  if (item.href.endsWith("/revision")) return "Revisar los hallazgos";
  if (item.href.endsWith("/informes")) return "Ver informes y publicación";
  if (item.href.endsWith("/planes")) return "Revisar el plan de acción";
  return item.title.startsWith("Fecha prevista") ? "Cerrar la campaña" : "Continuar preparando la campaña";
}

// Portfolio totals for the journey summary: evaluations at each step.
export function stepCounts(journeys: CompanyJourney[]) {
  const counts: Record<Step, number> = { escucha: 0, comprende: 0, actua: 0 };
  for (const j of journeys) for (const e of j.evaluations) counts[e.step] += 1;
  return counts;
}

// Everything one company needs, in parallel; a part that fails is reported as unavailable, never guessed.
export async function loadCompany(user: string, company: Company): Promise<CompanyData> {
  const campaigns = await api.campaigns(user, company.id);
  const closed = campaigns.filter((c) => c.status === "cerrada");
  const open = campaigns.find((c) => c.status === "abierta");
  const [findingLists, actions, portal, settings] = await Promise.all([
    Promise.all(closed.map((c) => review.list(user, company.id, c.id).catch(() => null))),
    api.actions(user, company.id).then((r) => r.actions).catch(() => null),
    api.portal(user, company.id).catch(() => null),
    open ? api.campaignSettings(user, company.id, open.id).catch(() => null) : Promise.resolve(null),
  ]);
  return {
    company,
    campaigns,
    findings: Object.fromEntries(closed.map((c, i) => [c.id, findingLists[i]])),
    actions,
    published: portal ? portal.results.map((r) => r.campaign.id) : null,
    closesOn: settings?.closes_on ?? null,
  };
}

// The notices shown before «Ver todos»: the important ones (overdue or blocked actions, a closing date already
// passed) always, whatever their number; the others fill up to `limit`. `all` is already in priority order.
export const IMPORTANT = 1;
export function priorityNotices(all: Attention[], limit = 3) {
  const important = all.filter((a) => a.order <= IMPORTANT);
  return [...important, ...all.filter((a) => a.order > IMPORTANT).slice(0, Math.max(0, limit - important.length))];
}
