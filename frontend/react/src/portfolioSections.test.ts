import { expect, test } from "vitest";
import type { ActionPlan, Campaign, InsightSummary } from "./consultancyApi";
import { sectionRows, unavailableRow, type SectionData } from "./portfolioSections";

const campaign = (id: string, label: string, status: string): Campaign => ({ id, label, status, questionnaire_version: "pulse-v2" });
const finding = (id: number, status: string, published: number | null = null): InsightSummary =>
  ({ id, status, origin: "motor_estadistico", type: "t", title: `H${id}`, current_version: 1, approved_version: null, published_version: published });
const action = (id: number, insight: number, status: string, overdue = false): ActionPlan =>
  ({ id, insight_id: insight, revision: 1, title: "A", owner: "O", priority: "alta", due_date: "2026-12-01", status, recommendation: "r", overdue, recommendation_current: true, approved_revision: null, published_revision: null });

const data = (over: Partial<SectionData> = {}): SectionData => ({
  company: { id: "e1", name: "Empresa 1 (ficticia)", origin: "pulse_simulated" },
  campaigns: [campaign("2026-06", "Junio de 2026", "cerrada"), campaign("2026-11", "Noviembre de 2026", "cerrada"), campaign("2026-12", "Diciembre de 2026", "abierta")],
  findings: { "2026-06": [finding(1, "aprobado", 1)], "2026-11": [finding(2, "propuesto"), finding(3, "descartado")] },
  actions: [action(10, 1, "en_curso", true), action(11, 1, "completada")],
  published: ["2026-06"],
  closesOn: "2026-12-20",
  publishedAt: { "2026-06": "2026-07-02T10:00:00+00:00" },
  participation: { campaign: "2026-11", responses: 215, headcount: 250, percent: 86 },
  reports: [{ campaign_id: "2026-06", version: 1, status: "borrador", sha256: "x", created_at: "", approved_at: null }, { campaign_id: "2026-06", version: 2, status: "aprobado", sha256: "y", created_at: "", approved_at: "" }],
  ...over,
});

test("cada fila nombra la empresa y la evaluación, y lleva a su propia página; la más reciente primero", () => {
  const rows = sectionRows("analisis", data());
  expect(rows.map((r) => [r.company, r.item, r.href])).toEqual([
    ["Empresa 1", "Noviembre de 2026", "/consultoria/e1/2026-11"],
    ["Empresa 1", "Junio de 2026", "/consultoria/e1/2026-06"],
  ]);
  expect(rows[0].detail).toBe("Participación: 215 de 250 (86 %) · 2 hallazgos");
});

test("Encuestas: borrador, abierta y cerrada, con la acción de cada una", () => {
  const rows = sectionRows("campanas", data());
  expect(rows.map((r) => [r.item, r.state, r.action, r.href])).toEqual([
    ["Diciembre de 2026", "Abierta", "Ver el enlace y el QR", "/consultoria/e1/campanas/2026-12"],
    ["Noviembre de 2026", "Cerrada", "Ver los resultados", "/consultoria/e1/2026-11"],
    ["Junio de 2026", "Cerrada", "Ver los resultados", "/consultoria/e1/2026-06"],
  ]);
  expect(rows[0].detail).toContain("cierre previsto el 20 de diciembre de 2026");
  expect(sectionRows("campanas", data({ campaigns: [] }))).toMatchObject([{ state: "Sin encuestas", action: "Preparar la primera campaña", href: "/consultoria/e1/campanas" }]);
});

test("Hallazgos, Planes e Informes cuentan solo lo que sirve la API", () => {
  const findings = sectionRows("hallazgos", data());
  expect(findings.map((r) => [r.state, r.detail])).toEqual([
    ["1 por revisar", "2 hallazgos · 0 aprobados · 0 publicados · 1 descartado"],
    ["Revisados", "1 hallazgo · 1 aprobado · 1 publicado · 0 descartados"],
  ]);
  const plans = sectionRows("planes", data());
  expect(plans.map((r) => [r.item, r.state, r.detail, r.action, r.tone])).toEqual([
    ["Noviembre de 2026", "Sin plan", "Las acciones se crean desde hallazgos aprobados, y todavía no hay ninguno.", "Revisar los hallazgos", undefined],
    ["Junio de 2026", "En curso", "1 abierta · 1 vencida · 1 cerrada", "Abrir el plan de acción", "alerta"],
  ]);
  const reports = sectionRows("informes", data());
  expect(reports.map((r) => [r.state, r.detail])).toEqual([
    ["Sin informe", "Resultados sin publicar en el portal"],
    ["Informe aprobado (v2)", "Resultados publicados en el portal el 2 de julio de 2026"],
  ]);
});

test("lo que no se pudo cargar se dice, sin suponer nada", () => {
  expect(sectionRows("hallazgos", data({ findings: { "2026-06": null, "2026-11": [] } })).map((r) => r.state)).toEqual(["Sin hallazgos", "No disponible"]);
  expect(sectionRows("planes", data({ actions: null }))[0].state).toBe("No disponible");
  expect(sectionRows("informes", data({ reports: null, published: null }))[0]).toMatchObject({ state: "No disponible", detail: "Publicación en el portal no disponible" });
  expect(sectionRows("portal", data({ published: null }))[0]).toMatchObject({ state: "No disponible", href: "/consultoria/e1/portal" });
  expect(unavailableRow(data().company)).toMatchObject({ company: "Empresa 1", state: "No disponible", href: "/consultoria/e1" });
});

test("sin evaluaciones cerradas, la siguiente acción son las encuestas de la empresa", () => {
  const rows = sectionRows("informes", data({ campaigns: [campaign("2027-01", "Enero de 2027", "borrador")] }));
  expect(rows).toMatchObject([{ item: null, state: "Sin evaluaciones cerradas", detail: "La encuesta de enero de 2027 está en borrador; se analiza al cerrarla.", action: "Ver las encuestas de Empresa 1", href: "/consultoria/e1/campanas" }]);
});

test("Portal: una fila por empresa, con lo publicado y el portal que abre", () => {
  expect(sectionRows("portal", data())).toMatchObject([{ item: null, state: "1 evaluación publicada", detail: "Última: junio de 2026, publicada el 2 de julio de 2026.", action: "Ver el portal de Empresa 1", href: "/consultoria/e1/portal" }]);
  expect(sectionRows("portal", data({ published: [] }))[0].state).toBe("Sin resultados publicados");
});
