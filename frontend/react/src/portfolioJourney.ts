import { api, review, type ActionPlan, type Campaign, type Company, type InsightSummary } from "./consultancyApi";

// Where each evaluation of the portfolio stands in Escucha · Comprende · Actúa, what needs attention and the
// next action available, derived only from data the API already serves: campaigns and their status, the
// findings of each closed campaign, the company's action plans, the results published in the portal (and when),
// the participation of the latest closed campaign and the planned closing date of an open campaign. Nothing is
// estimated: what cannot be loaded is reported as such, and a figure the backend protects is simply not shown.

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
  // When each campaign's results were published in the portal (ISO date), by campaign id.
  publishedAt?: Record<string, string>;
  // Participation of the latest closed campaign, only when the backend publishes it (never a protected group).
  participation?: { campaign: string; responses: number; headcount: number; percent: number } | null;
};

// `state` says exactly what each step counts: an open or draft measurement; a closed evaluation still without
// an action plan; a plan with open actions or with all of them closed.
export type EvaluationState = "abierta" | "borrador" | "analisis" | "plan_en_curso" | "plan_terminado";
// `facts`: checked context for the evaluation (participation, publication date); empty when there is none.
export type Evaluation = { campaign: Campaign; step: Step; kind: "medicion" | "evaluacion" | "plan"; state: EvaluationState; detail: string; facts: string[] };
// inmediata: something is late or stuck and needs acting on now; seguimiento: a task to review or continue;
// informativo: a state worth knowing that is not a problem by itself (results not yet published).
export type Level = "inmediata" | "seguimiento" | "informativo";
export const LEVELS: Record<Level, string> = { inmediata: "Atención inmediata", seguimiento: "Seguimiento", informativo: "Informativo" };
// Each notice says what happens (title), where (company and evaluation), why when there is more to say (reason)
// and what to do (action), which is also where `href` leads.
export type Attention = { company: string; title: string; context: string; reason: string | null; action: string; href: string; order: number; level: Level };
export type NextAction = { label: string; href: string };
export type CompanyJourney = { company: Company; name: string; evaluations: Evaluation[]; attention: Attention[]; next: NextAction; incomplete: boolean };

const OPEN_ACTION = ["pendiente", "en_curso", "bloqueada", "cancelacion_propuesta"];
const REVIEWED = ["aprobado", "descartado"];
const lower = (label: string) => label.toLowerCase();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The company as the client knows it: the pilot's naming suffix «(ficticia…)» is not part of its name. */
export const companyName = (company: Pick<Company, "name">) => company.name.replace(/ \(ficticia.*\)$/, "");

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
  const add = (order: number, level: Level, title: string, context: string, reason: string | null, action: string, href: string) => attention.push({ company: name, title, context, reason, action, href, order, level });
  const facts = (campaign: Campaign) => [
    data.participation?.campaign === campaign.id ? `Participación: ${data.participation.responses} de ${data.participation.headcount} (${formatPercent(data.participation.percent)})` : null,
    data.publishedAt?.[campaign.id] ? `Publicada en el portal el ${formatDate(data.publishedAt[campaign.id])}` : null,
  ].filter((f): f is string => f !== null);

  if (current) {
    const past = current.status === "abierta" && data.closesOn !== null && data.closesOn < today;
    evaluations.push({
      campaign: current, step: "escucha", kind: "medicion", state: current.status === "abierta" ? "abierta" : "borrador",
      detail: current.status === "abierta" ? "Abierta: recoge respuestas. Los resultados se calculan al cerrarla." : "En borrador: todavía no la ha recibido nadie.",
      facts: current.status === "abierta" && data.closesOn ? [`Cierre previsto el ${formatDate(data.closesOn)}`] : [],
    });
    const where = `Medición de ${lower(current.label)}`;
    if (current.status === "borrador") add(4, "seguimiento", `Campaña de ${lower(current.label)} en borrador`, where, "Todavía no la ha recibido nadie.", "Continuar preparando la campaña", `${root}/campanas/${current.id}`);
    if (past) add(1, "inmediata", "Fecha prevista de cierre superada", where, `Debía cerrarse el ${formatDate(data.closesOn!)}; sin cerrarla no se puede analizar.`, "Cerrar la campaña", `${root}/campanas/${current.id}`);
  }

  if (latest) {
    const base = `${root}/${latest.id}`;
    const list = findings[latest.id];
    const pending = list ? list.filter((f) => !REVIEWED.includes(f.status)).length : null;
    const unpublished = data.published ? !data.published.includes(latest.id) : null;
    if (latestPlan) {
      evaluations.push({ campaign: latest, step: "actua", kind: "plan", state: latestPlan.open.length ? "plan_en_curso" : "plan_terminado", detail: planDetail(latestPlan.open, latestPlan.all), facts: facts(latest) });
    } else {
      const parts = [
        pending === null ? "Hallazgos no disponibles" : list!.length === 0 ? "Sin hallazgos todavía" : pending > 0 ? plural(pending, "hallazgo por revisar", "hallazgos por revisar") : "Hallazgos revisados",
        unpublished === null ? null : unpublished ? "resultados sin publicar en el portal" : "resultados publicados en el portal",
      ].filter(Boolean);
      evaluations.push({ campaign: latest, step: "comprende", kind: "evaluacion", state: "analisis", detail: `${parts.join("; ")}.`, facts: facts(latest) });
    }
    const where = `Evaluación de ${lower(latest.label)}`;
    if (pending) add(2, "seguimiento", plural(pending, "hallazgo por revisar", "hallazgos por revisar"), where, "Pendientes de aprobar o descartar.", "Revisar los hallazgos", `${base}/revision`);
    if (unpublished) add(5, "informativo", "Resultados sin publicar en el portal", where, "La empresa todavía no los ve.", "Ver informes y publicación", `${base}/informes`);
  }

  if (earlierPlan) evaluations.push({ campaign: earlierPlan.campaign, step: "actua", kind: "plan", state: "plan_en_curso", detail: planDetail(earlierPlan.open, earlierPlan.all), facts: facts(earlierPlan.campaign) });

  for (const plan of plans) {
    const href = `${root}/${plan.campaign.id}/planes`;
    const overdue = plan.open.filter((a) => a.overdue).length;
    const blocked = plan.open.filter((a) => a.status === "bloqueada").length;
    const cancel = plan.open.filter((a) => a.status === "cancelacion_propuesta").length;
    const where = `Plan de ${lower(plan.campaign.label)}`;
    if (overdue) add(0, "inmediata", plural(overdue, "acción vencida", "acciones vencidas"), where, "Han superado su fecha límite sin completarse.", "Revisar el plan de acción", href);
    if (blocked) add(1, "inmediata", plural(blocked, "acción bloqueada", "acciones bloqueadas"), where, null, "Revisar el plan de acción", href);
    if (cancel) add(2, "seguimiento", plural(cancel, "cancelación propuesta", "cancelaciones propuestas"), where, "Requiere aprobación.", "Revisar el plan de acción", href);
  }

  attention.sort((a, b) => a.order - b.order);
  const first = attention[0];
  const next: NextAction = first
    ? { label: first.action, href: first.href }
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

export function evaluationTitle(e: Pick<Evaluation, "campaign" | "kind">) {
  const when = lower(e.campaign.label);
  return e.kind === "medicion" ? `Medición de ${when}` : e.kind === "plan" ? `Plan de ${when}` : `Evaluación de ${when}`;
}

const formatPercent = (n: number) => `${n.toLocaleString("es-ES", { maximumFractionDigits: 0 })} %`;
// "2026-12-08T21:15:05+00:00" or "2026-12-10" → "8 de diciembre de 2026" (a bare date is read as a local date).
export function formatDate(value: string) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return date.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
}

// Portfolio totals for the journey summary: evaluations at each step, broken down by the states they include.
export function stepCounts(journeys: CompanyJourney[]) {
  const counts: Record<Step, number> = { escucha: 0, comprende: 0, actua: 0 };
  for (const j of journeys) for (const e of j.evaluations) counts[e.step] += 1;
  return counts;
}

export function stateCounts(journeys: CompanyJourney[]) {
  const counts: Record<EvaluationState, number> = { abierta: 0, borrador: 0, analisis: 0, plan_en_curso: 0, plan_terminado: 0 };
  for (const j of journeys) for (const e of j.evaluations) counts[e.state] += 1;
  return counts;
}

// What each step's number includes, in words, from the states counted (never a state that is not there).
export function stepDescription(step: Step, c: Record<EvaluationState, number>) {
  if (step === "escucha") {
    if (!c.abierta && !c.borrador) return "Ninguna encuesta abierta ni en borrador";
    if (!c.borrador) return c.abierta === 1 ? "Encuesta abierta, recogiendo respuestas" : "Encuestas abiertas, recogiendo respuestas";
    if (!c.abierta) return c.borrador === 1 ? "Encuesta en borrador, sin abrir" : "Encuestas en borrador, sin abrir";
    return `${c.abierta} ${c.abierta === 1 ? "abierta" : "abiertas"}, recogiendo respuestas · ${c.borrador} en borrador`;
  }
  if (step === "comprende") {
    if (!c.analisis) return "Ninguna cerrada pendiente de plan";
    return c.analisis === 1 ? "Cerrada, en análisis; aún sin plan de acción" : "Cerradas, en análisis; aún sin plan de acción";
  }
  if (!c.plan_en_curso && !c.plan_terminado) return "Ninguna con plan de acción";
  if (!c.plan_terminado) return "Con plan de acción en curso";
  if (!c.plan_en_curso) return c.plan_terminado === 1 ? "Con plan de acción terminado" : "Con planes de acción terminados";
  return `Con plan de acción: ${c.plan_en_curso} en curso · ${c.plan_terminado} ${c.plan_terminado === 1 ? "terminado" : "terminados"}`;
}

// Everything one company needs, in parallel; a part that fails is reported as unavailable, never guessed.
export async function loadCompany(user: string, company: Company): Promise<CompanyData> {
  const campaigns = await api.campaigns(user, company.id);
  const closed = campaigns.filter((c) => c.status === "cerrada");
  const open = campaigns.find((c) => c.status === "abierta");
  const latest = [...closed].sort((a, b) => a.id.localeCompare(b.id)).at(-1);
  const [findingLists, actions, portal, settings, results] = await Promise.all([
    Promise.all(closed.map((c) => review.list(user, company.id, c.id).catch(() => null))),
    api.actions(user, company.id).then((r) => r.actions).catch(() => null),
    api.portal(user, company.id).catch(() => null),
    open ? api.campaignSettings(user, company.id, open.id).catch(() => null) : Promise.resolve(null),
    latest ? api.results(user, company.id, latest.id).catch(() => null) : Promise.resolve(null),
  ]);
  const population = results?.company;
  return {
    company,
    campaigns,
    findings: Object.fromEntries(closed.map((c, i) => [c.id, findingLists[i]])),
    actions,
    published: portal ? portal.results.map((r) => r.campaign.id) : null,
    closesOn: settings?.closes_on ?? null,
    publishedAt: portal ? Object.fromEntries(portal.results.map((r) => [r.campaign.id, r.published_at])) : {},
    // Only a published population carries its figures; a protected one shows nothing.
    participation: latest && population?.status === "published" && population.responses !== undefined && population.headcount !== undefined && population.participation_percent !== undefined
      ? { campaign: latest.id, responses: population.responses, headcount: population.headcount, percent: population.participation_percent }
      : null,
  };
}

// The notices that ask for action, shown before «Ver todos»: those needing immediate attention (overdue or
// blocked actions, a closing date already passed) always, whatever their number; follow-up ones fill up to
// `limit`. Informative states are never mixed in: they are listed apart. `all` is already in priority order.
export function priorityNotices(all: Attention[], limit = 3) {
  const actionable = all.filter((a) => a.level !== "informativo");
  const important = actionable.filter((a) => a.level === "inmediata");
  return [...important, ...actionable.filter((a) => a.level === "seguimiento").slice(0, Math.max(0, limit - important.length))];
}
