import { expect, test } from "vitest";
import { journeyOf, priorityNotices, stateCounts, stepCounts, stepDescription, type Attention, type CompanyData, type Level } from "./portfolioJourney";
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
  expect(j.attention.map((a) => [a.title, a.level, a.href])).toEqual([
    ["1 acción vencida", "inmediata", "/consultoria/e1/2026-11/planes"],
    ["1 hallazgo por revisar", "seguimiento", "/consultoria/e1/2026-11/revision"],
  ]);
  expect(j.next).toEqual({ label: "Revisar el plan de acción", href: "/consultoria/e1/2026-11/planes" });
  // Each notice carries its context, reason and the action its link leads to.
  expect(j.attention[0]).toMatchObject({ company: "Empresa 1", context: "Plan de noviembre de 2026", reason: "Han superado su fecha límite sin completarse.", action: "Revisar el plan de acción" });
  expect(j.attention[1]).toMatchObject({ context: "Evaluación de noviembre de 2026", reason: "Pendientes de aprobar o descartar.", action: "Revisar los hallazgos" });
  expect(stepCounts([j])).toEqual({ escucha: 1, comprende: 0, actua: 1 });
  // Each number says which states it includes.
  const states = stateCounts([j]);
  expect(stepDescription("escucha", states)).toBe("Encuesta abierta, recogiendo respuestas");
  expect(stepDescription("comprende", states)).toBe("Ninguna cerrada pendiente de plan");
  expect(stepDescription("actua", states)).toBe("Con plan de acción en curso");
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
  // Unpublished results are a state to know, not a problem: informative, after what asks for action.
  expect(j.attention.map((a) => [a.title, a.level])).toEqual([["1 acción bloqueada", "inmediata"], ["Resultados sin publicar en el portal", "informativo"]]);
  expect(j.next.label).toBe("Revisar el plan de acción");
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
  expect(j.attention.map((a) => [a.title, a.level])).toEqual([["Fecha prevista de cierre superada", "inmediata"]]);
  expect(j.next).toEqual({ label: "Cerrar la campaña", href: "/consultoria/e1/campanas/2026-12" });
});

test("sin campañas, la siguiente acción es preparar la primera; un borrador pide continuar", () => {
  expect(journeyOf(base({}), "2026-12-11").next).toEqual({ label: "Preparar la primera campaña", href: "/consultoria/e1/campanas" });
  const draft = journeyOf(base({ campaigns: [campaign("2027-01", "Enero de 2027", "borrador")] }), "2026-12-11");
  expect(draft.evaluations.map((e) => [e.step, e.detail])).toEqual([["escucha", "En borrador: todavía no la ha recibido nadie."]]);
  expect(draft.next.label).toBe("Continuar preparando la campaña");
  expect(draft.attention.map((a) => a.level)).toEqual(["seguimiento"]);
  expect(stepDescription("escucha", stateCounts([draft]))).toBe("Encuesta en borrador, sin abrir");
});

test("los avisos de atención inmediata se muestran siempre; los de seguimiento completan hasta tres; los informativos nunca se mezclan", () => {
  const n = (level: Level, title: string): Attention => ({ company: "E", title, context: "", reason: null, action: "", href: "#", order: 0, level });
  const all = [n("inmediata", "vencida"), n("inmediata", "bloqueada"), n("inmediata", "cierre superado"), n("inmediata", "otra bloqueada"), n("seguimiento", "hallazgos"), n("informativo", "sin publicar")];
  expect(priorityNotices(all).map((a) => a.title)).toEqual(["vencida", "bloqueada", "cierre superado", "otra bloqueada"]);
  expect(priorityNotices(all.slice(4)).map((a) => a.title)).toEqual(["hallazgos"]);
  expect(priorityNotices([n("inmediata", "vencida"), n("seguimiento", "a"), n("seguimiento", "b"), n("seguimiento", "c")]).map((a) => a.title)).toEqual(["vencida", "a", "b"]);
});

test("cada recuento describe solo los estados que incluye", () => {
  const zero = { abierta: 0, borrador: 0, analisis: 0, plan_en_curso: 0, plan_terminado: 0 };
  expect(stepDescription("escucha", zero)).toBe("Ninguna encuesta abierta ni en borrador");
  expect(stepDescription("escucha", { ...zero, abierta: 1, borrador: 2 })).toBe("1 abierta, recogiendo respuestas · 2 en borrador");
  expect(stepDescription("comprende", { ...zero, analisis: 2 })).toBe("Cerradas, en análisis; aún sin plan de acción");
  expect(stepDescription("actua", zero)).toBe("Ninguna con plan de acción");
  expect(stepDescription("actua", { ...zero, plan_terminado: 1 })).toBe("Con plan de acción terminado");
  expect(stepDescription("actua", { ...zero, plan_en_curso: 2, plan_terminado: 1 })).toBe("Con plan de acción: 2 en curso · 1 terminado");
});

test("cada evaluación muestra solo el contexto comprobado: participación publicada, fecha de publicación y cierre previsto", () => {
  const campaigns = [campaign("2026-11", "Noviembre de 2026", "cerrada"), campaign("2026-12", "Diciembre de 2026", "abierta")];
  const j = journeyOf(base({
    campaigns, findings: { "2026-11": [] }, published: ["2026-11"], closesOn: "2026-12-20",
    publishedAt: { "2026-11": "2026-12-08T21:15:05+00:00" },
    participation: { campaign: "2026-11", responses: 215, headcount: 250, percent: 86 },
  }), "2026-12-11");
  expect(j.evaluations.map((e) => e.facts)).toEqual([
    ["Cierre previsto el 20 de diciembre de 2026"],
    ["Participación: 215 de 250 (86 %)", "Publicada en el portal el 8 de diciembre de 2026"],
  ]);
  // Without those data (a protected population, nothing published), nothing is shown in their place.
  const bare = journeyOf(base({ campaigns, findings: { "2026-11": [] }, published: [], participation: null }), "2026-12-11");
  expect(bare.evaluations.map((e) => e.facts)).toEqual([[], []]);
  // A closing date already passed says when it was due.
  const late = journeyOf(base({ campaigns, findings: { "2026-11": [] }, published: ["2026-11"], closesOn: "2026-12-10" }), "2026-12-11");
  expect(late.attention[0]).toMatchObject({ level: "inmediata", reason: "Debía cerrarse el 10 de diciembre de 2026; sin cerrarla no se puede analizar.", action: "Cerrar la campaña" });
});
