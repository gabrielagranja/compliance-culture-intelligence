// @vitest-environment jsdom
// Corporate portal (add-consultancy-mvp 5.1): read-only, only published snapshots, with fixtures.
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { signIn } from "./testAuth";

const users = [
  { id: "corporativo", label: "Usuario corporativo de prueba", role: "corporativo" },
  { id: "consultora", label: "Consultora de prueba", role: "consultor" },
];
const series = (values: number[]) => ({ values, change_points: [null, values[1] - values[0]], total_change_points: values[1] - values[0] });
const portal = {
  company: { id: "empresa-fixture", name: "Empresa de prueba" },
  read_only: true,
  notice: "Contenido publicado (fixture).",
  reports: [{ campaign_id: "2026-06", version: 2, status: "aprobado", sha256: "x", created_at: "", approved_at: "2026-12-07T10:00:00+00:00" }],
  results: [
    {
      campaign: { id: "2026-06", label: "Junio de 2026" },
      dimensions: [{ id: "viabilidad", label: "Viabilidad" }],
      questionnaire_version: "pulse-v2",
      company: {
        status: "published",
        responses: 120,
        headcount: 150,
        participation_percent: 80,
        dimensions: [{ id: "viabilidad", label: "Viabilidad", status: "published", strength_percent: 55.5, improvement_percent: 44.5 }],
        questions: [
          { id: "P05", dimension: "viabilidad", status: "published", strength_percent: 60, valid: 118, dont_know_percent: 1.5 },
          { id: "P06", dimension: "viabilidad", status: "published", strength_percent: 51, valid: 117 },
        ],
      },
      areas: [
        { id: "legal", label: "Legal", status: "protected" },
        { id: "ventas", label: "Ventas", status: "published", responses: 8, participation_percent: 90,
          dimensions: [{ id: "viabilidad", label: "Viabilidad", status: "published", strength_percent: 40 }],
          questions: [{ id: "P05", dimension: "viabilidad", status: "protected" }] },
      ],
      alerts: [{ area: "ventas", type: "agrupacion_recomendada", below: 10 }],
      evolution: {
        status: "comparable",
        campaigns: [
          { id: "2026-01", label: "Enero de 2026" },
          { id: "2026-06", label: "Junio de 2026" },
        ],
        company: { status: "published", dimensions: { viabilidad: series([62, 55.5]) } },
        areas: [{ id: "legal", status: "protected" }, { id: "ventas", status: "protected" }],
      },
      synthetic_notice: "Datos de prueba (fixture).",
      published_at: "2026-12-07T10:00:00+00:00",
    },
  ],
  insights: [
    {
      insight_id: 7,
      version: 2,
      campaign_id: "2026-06",
      type: "deterioro",
      context: [{ kind: "publico", statement: "Contexto de fuentes públicas sobre la viabilidad.", evidence: ["publico:x"] }],
      title: "Viabilidad en descenso",
      observation: "La fortaleza de Viabilidad baja respecto a enero.",
      hypotheses: [{ text: "Podría faltar tiempo para seguir los procedimientos.", kind: "hipotesis" }],
      limitations: ["Con unas 120 respuestas el descenso no es concluyente."],
      recommendations: ["Revisar los objetivos con los mandos.", "Formar en el canal de consultas."],
      evidence: { "pulse:x": { id: "pulse:x", kind: "cambio_pulse" }, "publico:x": { id: "publico:x", kind: "indicador_publico", source: "Encuesta pública de referencia" } },
      published_at: "2026-12-07T10:00:00+00:00",
    },
  ],
  actions: [
    {
      action_id: 3,
      insight_id: 7,
      revision: 2,
      title: "Taller con mandos",
      owner: "Dirección de Operaciones",
      priority: "alta",
      due_date: "2027-01-15",
      status: "en_curso",
      recommendation: "Revisar los objetivos con los mandos.",
    },
  ],
};
const original = structuredClone(portal);
const calls: { url: string; user: string | null }[] = [];

beforeEach(() => {
  location.hash = "#/consultoria";
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const user = (init?.headers as Record<string, string> | undefined)?.["X-Demo-User"] ?? null;
    calls.push({ url, user });
    const routes: Record<string, [number, unknown]> = {
      "/api/v1/demo-users": [200, users],
      "/api/v1/companies": [200, [{ id: "empresa-fixture", name: "Empresa de prueba", origin: "pulse_simulated" }]],
      "/api/v1/companies/empresa-fixture/portal": [200, portal],
      "/api/v1/companies/empresa-fixture/campaigns": [200, []],
    };
    const [status, body] = routes[url] ?? [404, {}];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = "";
});

async function enter() {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "corporativo");
  await screen.findByRole("heading", { name: "Visión general" });
  return user;
}

test("la empresa consulta en solo lectura lo publicado: visión general, resultados, conclusiones, plan e informe", async () => {
  await enter();
  // The client company enters its own portal directly: no portfolio, no analysis menu.
  expect(location.hash).toBe("#/consultoria/empresa-fixture/portal");
  const nav = screen.getByRole("navigation", { name: "Navegación del portal" });
  expect(within(nav).getAllByRole("link").map((a) => a.textContent?.trim())).toEqual(["Portal de tu empresa", "Copilot IA"]);
  // From the general to the detail, reachable from the in-page navigation.
  const page = screen.getByRole("navigation", { name: "En esta página" });
  expect(within(page).getAllByRole("button").map((b) => b.textContent)).toEqual(["Visión general", "Resultados", "Lo que hemos escuchado", "Lo que vamos a hacer", "Informe"]);
  expect([...document.querySelectorAll(".workspace-portal > section h3")].map((h) => h.textContent)).toEqual(["Visión general", "Resultados", "Lo que hemos escuchado", "Lo que vamos a hacer", "Informe"]);
  // Overview: company, evaluation, participation from the published snapshot.
  expect(document.querySelector(".portal-company")!.textContent).toBe("Empresa de prueba");
  expect(screen.getByText(/Evaluación:/).textContent).toContain("junio de 2026");
  expect(screen.getByText("120 respuestas de 150 personas convocadas")).toBeTruthy();
  expect(screen.getByText(/Solo lectura/)).toBeTruthy();
  // Results: chart with a table alternative and the evolution, never live data.
  const table = screen.getByRole("table", { name: "Respuestas favorables por dimensión · Toda la empresa" });
  expect(within(table).getByText("55,5 %")).toBeTruthy();
  expect(within(table).getByText("-6,5 puntos")).toBeTruthy();
  expect(screen.getByText(/por sí solas no indican un cambio real ni sus causas/)).toBeTruthy();
  // What we heard: perceptions, not facts or causes; external context kept apart.
  expect(screen.getByText(/no son hechos comprobados ni establecen causas/)).toBeTruthy();
  expect(screen.getByText("Descenso respecto a la evaluación anterior")).toBeTruthy();
  expect(screen.getByText("Posibles explicaciones para contrastar")).toBeTruthy();
  expect(screen.getByText("Es contexto de fuentes públicas: no describe a tu empresa ni se compara con ella.")).toBeTruthy();
  // What we will do: status and next action, and a recommendation without actions says so.
  expect(screen.getByText(/Próxima acción:/).parentElement!.textContent).toContain("Taller con mandos · Dirección de Operaciones · plazo 15/1/2027");
  const plan = screen.getByRole("region", { name: "Acciones de la recomendación: Revisar los objetivos con los mandos." });
  expect(within(plan).getByText("En curso")).toBeTruthy();
  expect(screen.getByText("Todavía no hay acciones publicadas para esta recomendación.")).toBeTruthy();
  // Report: the approved version only.
  expect(screen.getByRole("button", { name: "Descargar informe (PDF)" })).toBeTruthy();
  // No live data and no write controls: only navigation, chart selection, filters, the download and the copilot.
  expect(calls.some((c) => c.url.includes("/results") || c.url.includes("/campaigns"))).toBe(false);
  const content = document.querySelector<HTMLElement>(".workspace-content")!;
  const header = content.querySelector<HTMLElement>(".ws-page-header")!;
  expect(within(header).getAllByRole("button").map((b) => b.textContent)).toEqual(["← Regresar"]);
  const buttons = within(content).getAllByRole("button").filter((b) => !header.contains(b) && !page.contains(b) && !b.classList.contains("ws-plot-label"));
  expect(buttons.map((b) => b.textContent)).toEqual(["Descargar informe (PDF)", "Preguntar"]);
  // The copilot is labelled as an experimental function with its limitation.
  expect(screen.getByRole("heading", { name: /Compliance Intelligence Copilot BETA/ })).toBeTruthy();
  expect(screen.getByText(/puede equivocarse u omitir información/)).toBeTruthy();
});

test("solo se pueden consultar las áreas publicadas; las protegidas no aparecen y los grupos pequeños llevan aviso", async () => {
  const user = await enter();
  const scope = screen.getByLabelText("Ámbito");
  expect([...scope.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Toda la empresa", "Área Ventas"]);
  expect(screen.getByText("1 área no se muestra para proteger el anonimato.")).toBeTruthy();
  await user.selectOptions(scope, "ventas");
  expect(screen.getByText(/Grupo de menos de 10 personas/)).toBeTruthy();
  // The area's evolution is protected in some campaign: no comparison is shown for it.
  expect(screen.getByText(/La evolución de este ámbito no se publica para proteger el anonimato/)).toBeTruthy();
  expect(screen.queryByText(/-6,5 puntos/)).toBeNull();
  // A protected question keeps only its status.
  expect(screen.getByText("No se publica para proteger el anonimato.")).toBeTruthy();
});

test("las dimensiones se eligen con el teclado y muestran sus preguntas con el texto de la versión publicada", async () => {
  const user = await enter();
  const dimension = screen.getByRole("button", { name: "Viabilidad" });
  dimension.focus();
  await user.keyboard("{Enter}");
  expect(dimension.getAttribute("aria-pressed")).toBe("true");
  const side = screen.getByRole("complementary", { name: "Viabilidad" });
  expect(within(side).getByText("Pregunta 6")).toBeTruthy();
  expect(within(side).getByText(/51 %/).parentElement!.textContent).toContain("117 respuestas válidas");
  expect(within(side).getByRole("img", { name: "60 % de respuestas favorables" })).toBeTruthy();
});

test("sin nada publicado, el portal lo explica en cada apartado sin inventar datos", async () => {
  Object.assign(portal, { results: [], insights: [], actions: [], reports: [] });
  try {
    await enter();
    expect(screen.getByText(/Aparecerán aquí en cuanto se publiquen/)).toBeTruthy();
    expect(screen.getByText("Los resultados de esta evaluación todavía no se han publicado.")).toBeTruthy();
    expect(screen.getByText("Las conclusiones de esta evaluación todavía no se han publicado.")).toBeTruthy();
    expect(screen.getByText("Las recomendaciones y el plan de acción todavía no se han publicado.")).toBeTruthy();
    expect(screen.getByText("El informe de esta evaluación todavía no está disponible.")).toBeTruthy();
    expect(screen.queryByText("%")).toBeNull();
  } finally {
    Object.assign(portal, structuredClone(original));
  }
});

test("la consultora ve la vista previa del portal tal como la verá la empresa", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await user.click(await screen.findByRole("link", { name: /^Ver resumen de Empresa de prueba/ }));
  await user.click(await screen.findByRole("link", { name: /^Vista previa del portal/ }));
  expect(await screen.findByText(/Vista previa de la consultora/)).toBeTruthy();
});
