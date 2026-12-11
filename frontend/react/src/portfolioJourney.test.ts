import { expect, test } from "vitest";
import { journeyOf, priorityNotices, stepCounts, type Attention, type CompanyData } from "./portfolioJourney";
import type { ActionPlan, Campaign, InsightSummary } from "./consultancyApi";

const campaign = (id: string, label: string, status: string): Campaign => ({ id, label, questionnaire_version: "pulse-v2", status });
const finding = (id: number, status: string): InsightSummary => ({ id, status, origin: "motor_estadistico", type: "fortaleza", title: `H${id}`, current_version: 1, approved_version: null, published_version: null });
const action = (id: number, insight_id: number, status: string, overdue = false): ActionPlan => ({ id, insight_id, revision: 1, title: `A${id}`, owner: "Compliance", priority: "media", due_date: "2027-03-31", status, recommendation: "", overdue, recommendation_current: true, approved_revision: null, published_revision: null });
const base = (over: Partial<CompanyData>): CompanyData => ({ company: { id: "e1", name: "Empresa 1", origin: "pulse_simulated" }, campaigns: [], findings: {}, actions: [], published: [], closesOn: null, ...over });

test("una medición en curso convive con el plan de la evaluación anterior: Escucha y Actúa a la vez", () => {
  const j = journeyOf(base({
    campaigns: [campaign("2026-06", "Junio de 2026", "cerrada"), campaign("2026-11", "Noviembre de 2026", "cerrada"), campaign("2026-12", "Diciembre de 2026", "abierta")],
    findings: { "2026-06": [finding(1, "aprobado")], "2026-11": [finding(2, "aprobado"), finding(3, "propuesto")] },
    actions: [action(10, 2, "en_curso"), action(11, 2, "pendiente", true)],
    published: ["2026-11"],
  }), "2026-12-11");
  expect(j.evaluations.map((e) => [e.campaign.id, e.step, e.kind])).toEqual([["2026-12", "escucha", "medicion"], ["2026-11", "actua", "plan"]]);
  expect(j.evaluations[1].detail).toBe("Plan de acción en curso: 2 acciones abiertas, 1 vencida.");
  // The overdue action comes first, then the finding still to review; the next action follows the first.
  expect(j.attention.map((a) => [a.title, a.href])).toEqual([
    ["1 acción vencida", "/consultoria/e1/2026-11/planes"],
    ["1 hallazgo por revisar", "/consultoria/e1/2026-11/revision"],
  ]);
  expect(j.next).toEqual({ label: "Revisar el plan de acción", href: "/consultoria/e1/2026-11/planes" });
  expect(stepCounts([j])).toEqual({ escucha: 1, comprende: 0, actua: 1 });
});

test("un plan de una medición anterior sigue visible cuando la última evaluación aún se está comprendiendo", () => {
  const j = journeyOf(base({
    campaigns: [campaign("2026-06", "Junio de 2026", "cerrada"), campaign("2026-11", "Noviembre de 2026", "cerrada")],
    findings: { "2026-06": [finding(1, "aprobado")], "2026-11": [] },
    actions: [action(10, 1, "bloqueada")],
    published: [],
  }), "2026-12-11");
  expect(j.evaluations.map((e) => [e.campaign.id, e.step])).toEqual([["2026-11", "comprende"], ["2026-06", "actua"]]);
  // No findings is said as such, never as «revisados».
  expect(j.evaluations[0].detail).toBe("Sin hallazgos todavía; resultados sin publicar en el portal.");
  expect(j.attention.map((a) => a.title)).toEqual(["1 acción bloqueada", "Resultados sin publicar en el portal"]);
});

test("lo que no se pudo cargar se declara, y una fecha de cierre superada pide cerrar la campaña", () => {
  const j = journeyOf(base({
    campaigns: [campaign("2026-11", "Noviembre de 2026", "cerrada"), campaign("2026-12", "Diciembre de 2026", "abierta")],
    findings: { "2026-11": null },
    actions: null,
    published: null,
    closesOn: "2026-12-10",
  }), "2026-12-11");
  expect(j.incomplete).toBe(true);
  expect(j.evaluations[1].detail).toBe("Hallazgos no disponibles.");
  expect(j.attention.map((a) => a.title)).toEqual(["Fecha prevista de cierre superada"]);
  expect(j.next).toEqual({ label: "Cerrar la campaña", href: "/consultoria/e1/campanas/2026-12" });
});

test("sin campañas, la siguiente acción es preparar la primera; un borrador pide continuar", () => {
  expect(journeyOf(base({}), "2026-12-11").next).toEqual({ label: "Preparar la primera campaña", href: "/consultoria/e1/campanas" });
  const draft = journeyOf(base({ campaigns: [campaign("2027-01", "Enero de 2027", "borrador")] }), "2026-12-11");
  expect(draft.evaluations.map((e) => [e.step, e.detail])).toEqual([["escucha", "En borrador: todavía no la ha recibido nadie."]]);
  expect(draft.next.label).toBe("Continuar preparando la campaña");
});

test("los avisos importantes se muestran siempre; los demás completan hasta tres y el resto queda en «Ver todos»", () => {
  const n = (order: number, title: string): Attention => ({ company: "E", title, note: "", href: "#", order });
  const all = [n(0, "vencida"), n(1, "bloqueada"), n(1, "cierre superado"), n(1, "otra bloqueada"), n(2, "hallazgos"), n(3, "sin publicar")];
  expect(priorityNotices(all).map((a) => a.title)).toEqual(["vencida", "bloqueada", "cierre superado", "otra bloqueada"]);
  expect(priorityNotices(all.slice(4)).map((a) => a.title)).toEqual(["hallazgos", "sin publicar"]);
  expect(priorityNotices([n(0, "vencida"), n(2, "a"), n(3, "b"), n(4, "c")]).map((a) => a.title)).toEqual(["vencida", "a", "b"]);
});
