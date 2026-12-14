// @vitest-environment jsdom
// Corporate portal (add-consultancy-mvp 5.1): read-only, only published snapshots, with fixtures.
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { signIn } from "./testAuth";
import { insightTitle } from "./Portal";
import type { PortalInsight } from "./consultancyApi";

const users = [
  { id: "corporativo", label: "Usuario corporativo de prueba", role: "corporativo" },
  { id: "consultora", label: "Consultora de prueba", role: "consultor" },
];
const series = (values: number[]) => ({ values, change_points: [null, values[1] - values[0]], total_change_points: values[1] - values[0] });
const portal = {
  company: { id: "empresa-fixture", name: "Empresa de prueba (ficticia)" },
  read_only: true,
  notice: "Contenido publicado (fixture).",
  data_origin: "simulado",
  origin_notice: "Datos simulados: no corresponden a ninguna empresa real.",
  evaluation_origins: { "2026-06": { data_origin: "simulado", origin_notice: "Datos simulados: no corresponden a ninguna empresa real." } },
  context_map: { version: "2026-12-04", status: "Propuesta de trabajo pendiente de validar con Ethical Strategists" },
  reports: [{ campaign_id: "2026-06", version: 2, status: "aprobado", sha256: "x", created_at: "2026-12-07T09:00:00+00:00", approved_at: "2026-12-07T10:00:00+00:00" }],
  results: [
    {
      campaign: { id: "2026-06", label: "Junio de 2026" },
      dimensions: [{ id: "viabilidad", label: "Viabilidad" }],
      questionnaire_version: "pulse-v2",
      dimension_method: "pooled",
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
      limitations: ["Con unas 120 respuestas el descenso no es concluyente.",
        "Datos sintéticos de un escenario diseñado: no describen ninguna organización real ni validan la metodología."],
      recommendations: ["Revisar los objetivos con los mandos.", "Formar en el canal de consultas a los equipos con menor valoración."],
      evidence: { "pulse:x": { id: "pulse:x", kind: "cambio_pulse", value: -6.5, campaign_ids: ["2026-01", "2026-06"], interval95: [-14, 1],
        indicator: { id: "viabilidad", label: "el bloque Viabilidad", type: "bloque" }, population: { id: "empresa", label: "la empresa", type: "empresa" } },
        "pulse:y": { id: "pulse:y", kind: "indicador_pulse", value: 55.5, denominator: 235, denominator_unit: "respuestas válidas a las preguntas del bloque",
          campaign_ids: ["2026-06"], interval95: [49, 62], indicator: { id: "viabilidad", label: "el bloque Viabilidad", type: "bloque" },
          population: { id: "empresa", label: "la empresa", type: "empresa" } }, "publico:x": { id: "publico:x", kind: "indicador_publico", source: "Encuesta pública de referencia" } },
      published_at: "2026-12-07T11:00:00+00:00",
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
      "/api/v1/companies": [200, [{ id: "empresa-fixture", name: "Empresa de prueba (ficticia)", origin: "pulse_simulated" }]],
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
  await screen.findByRole("heading", { name: "Resultados de tu evaluación" });
  return user;
}

test("la empresa consulta en solo lectura lo publicado: visión general, resultados, conclusiones, plan e informe", async () => {
  const user = await enter();
  // The client company enters its own portal directly: no portfolio, no analysis menu.
  expect(location.hash).toBe("#/consultoria/empresa-fixture/portal");
  const nav = screen.getByRole("navigation", { name: "Navegación del portal" });
  expect(within(nav).getAllByRole("link").map((a) => a.textContent?.trim())).toEqual(["Portal de tu empresa", "Copilot IA"]);
  // From the general to the detail, reachable from the in-page navigation.
  const page = screen.getByRole("navigation", { name: "En esta página" });
  expect(within(page).getAllByRole("button").map((b) => b.textContent)).toEqual(["Resumen", "Resultados", "Conclusiones", "Próximos pasos", "Informe", "Copilot"]);
  expect([...document.querySelectorAll(".workspace-portal > section h3")].map((h) => h.textContent)).toEqual([
    "Empresa de prueba · junio de 2026", "Resultados de la evaluación", "Conclusiones de Ethical Strategists", "Recomendaciones y próximos pasos", "Informe",
  ]);
  // Overview: company as the client knows it, the evaluation, and only published figures.
  expect(screen.getByText("Una visión de lo que ha compartido tu plantilla y de las próximas acciones acordadas.")).toBeTruthy();
  const kpis = [...document.querySelectorAll(".portal-kpis > div")].map((d) => d.textContent);
  expect(kpis).toEqual([
    "Participación80 % 120 personas respondieron de 150 convocadas",
    "Resultados disponibles1 dimensión de las 8 de la cultura ética, publicadas",
    "Acciones publicadas1 acción 1 en marcha",
  ]);
  // Results: chart with a table alternative and the observed variation, never live data.
  expect(screen.getByText(/Selecciona una dimensión para explorar las preguntas que la componen/)).toBeTruthy();
  expect(screen.getByText("Ver datos en tabla")).toBeTruthy();
  const table = screen.getByRole("table", { name: "Porcentaje de respuestas favorables por dimensión · Toda la empresa" });
  expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Dimensión", "Enero de 2026", "Junio de 2026", "Variación observada"]);
  expect(within(table).getByText("55,5 %")).toBeTruthy();
  expect(within(table).getByText("-6,5 puntos")).toBeTruthy();
  expect(screen.getByText(/por sí sola no indica un cambio real ni sus causas/)).toBeTruthy();
  // Answers summed over a block's questions are not people.
  expect(screen.getByText(/Calculado sobre 235 respuestas válidas sumadas de sus 2 preguntas/).textContent).toContain("no son personas");
  // What we heard: the approver's title, the conclusion, its published backing; the rest in a disclosure.
  expect(screen.getByText(/son observaciones revisadas, no una conclusión profesional sobre la empresa/)).toBeTruthy();
  const card = screen.getByRole("listitem", { name: "Viabilidad en descenso" });
  expect(within(card).getByText("Descenso respecto a la evaluación anterior")).toBeTruthy();
  // What is shown is the reviewed observation, never presented as a professional conclusion.
  expect(within(card).getByText("Observación revisada")).toBeTruthy();
  expect(within(card).queryByText("Conclusión")).toBeNull();
  // The publication records the pooled method: the card explains that answers are not people.
  expect(within(card).getByText(/el denominador son respuestas, no personas/)).toBeTruthy();
  expect(within(card).getByText("Variación observada de -6,5 puntos entre enero de 2026 y junio de 2026 · Toda la empresa")).toBeTruthy();
  expect(within(card).getByText("Ver el resultado que lo respalda")).toBeTruthy();
  expect(within(card).getByText("Posibles explicaciones para contrastar")).toBeTruthy();
  expect(within(card).getByText(/No son conclusiones/)).toBeTruthy();
  const external = within(card).getByRole("group", { name: "Contexto de fuentes externas" });
  expect(within(external).getByText(/No describen a tu empresa ni se comparan con ella/)).toBeTruthy();
  expect(within(external).getByText("Relación pendiente de validar")).toBeTruthy();
  expect(within(external).getByText("Fuente: Encuesta pública de referencia")).toBeTruthy();
  // What we will do: recommendations apart from the published actions, with status and next action.
  expect(screen.getByText("Aquí encontrarás las recomendaciones y acciones publicadas para dar continuidad a los resultados.")).toBeTruthy();
  expect([...document.querySelectorAll(".portal-recommendation-text")].map((p) => p.textContent))
    .toEqual(["Revisar los objetivos con los mandos.", "Formar en el canal de consultas a los equipos con menor valoración."]);
  // The flag for the approver never reaches the company.
  expect(screen.queryByText(/Pendiente de revisión por Alejandro/)).toBeNull();
  expect(screen.getByText(/Próxima acción:/).parentElement!.textContent).toContain("Taller con mandos · Dirección de Operaciones · plazo 15/1/2027");
  const plan = screen.getByRole("region", { name: "Acciones publicadas" });
  expect(within(plan).getByText("En curso")).toBeTruthy();
  // Report: the approved version, and a factual note when something was published after it.
  expect(screen.getByText("Informe de resultados · junio de 2026")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Descargar informe en PDF" })).toBeTruthy();
  expect(screen.getByText(/puede no estar incluido/)).toBeTruthy();
  // The origin is stated once, discreetly, and the fixed wording never calls the client fictitious or a demo.
  expect(screen.getAllByText("Datos simulados: no corresponden a ninguna empresa real.")).toHaveLength(1);
  const visible = document.querySelector<HTMLElement>(".workspace-portal")!.textContent!;
  expect(visible).not.toMatch(/ficticia|demostración|sintétic/i);
  // No live data and no write controls: only navigation, chart selection, filters, the download and the copilot.
  expect(calls.some((c) => c.url.includes("/results") || c.url.includes("/campaigns"))).toBe(false);
  const content = document.querySelector<HTMLElement>(".workspace-content")!;
  const header = content.querySelector<HTMLElement>(".ws-page-header")!;
  expect(within(header).getAllByRole("button").map((b) => b.textContent)).toEqual(["← Regresar"]);
  const buttons = within(content).getAllByRole("button").filter((b) => !header.contains(b) && !page.contains(b) && !b.classList.contains("ws-plot-label") && !b.classList.contains("portal-toggle"));
  expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Descargar informe en PDF", "Preguntar", "Más información sobre el Copilot"]);
  // The copilot is labelled as an experimental function with its limitation.
  expect(screen.getByRole("heading", { name: /Compliance Intelligence Copilot BETA/ })).toBeTruthy();
  // Compact version for the company: one line, the field and a short notice; the detail behind an information button.
  expect(screen.getByText("Consulta las políticas disponibles y los resultados publicados de tu empresa.")).toBeTruthy();
  expect(screen.getByText("El Copilot puede cometer errores. Revisa las fuentes de sus respuestas.")).toBeTruthy();
  const info = screen.getByRole("button", { name: "Más información sobre el Copilot" });
  const detail = document.getElementById(info.getAttribute("aria-controls")!)!;
  expect(info.getAttribute("aria-expanded")).toBe("false");
  expect(detail.hidden).toBe(true);
  await user.click(info);
  expect(info.getAttribute("aria-expanded")).toBe("true");
  expect(within(detail).getByText(/Función en evaluación\. Puede equivocarse u omitir información/)).toBeTruthy();
  expect(within(detail).getByText(/No accede a respuestas individuales, grupos protegidos ni contenido sin publicar/)).toBeTruthy();
}, 20000);

test("solo se pueden consultar las áreas publicadas; las protegidas no aparecen y los grupos pequeños llevan aviso", async () => {
  const user = await enter();
  const scope = screen.getByLabelText("Ámbito");
  expect([...scope.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Toda la empresa", "Área Ventas"]);
  expect(screen.getByText("1 área no se muestra para proteger el anonimato.")).toBeTruthy();
  await user.selectOptions(scope, "ventas");
  expect(screen.getByText(/Grupo de menos de 10 personas/)).toBeTruthy();
  // The area's evolution is protected in some campaign: no comparison is shown for it.
  expect(screen.getByText(/La evolución de este ámbito no se publica para proteger el anonimato/)).toBeTruthy();
  expect(within(document.querySelector<HTMLElement>(".portal-results")!).queryByText(/-6,5 puntos/)).toBeNull();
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
    expect(screen.getByText("Las observaciones de esta evaluación todavía no se han publicado.")).toBeTruthy();
    expect(screen.getByText("Todavía no se han publicado recomendaciones para esta evaluación.")).toBeTruthy();
    expect(screen.getByText("Todavía no se han publicado acciones para esta evaluación.")).toBeTruthy();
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
  // A recommendation naming teams without a published area result is flagged for Alejandro, only here.
  const flags = screen.getAllByText(/Pendiente de revisión por Alejandro/);
  expect(flags).toHaveLength(1);
  expect(flags[0].closest("li")!.textContent).toContain("equipos con menor valoración");
});

test("el método de una dimensión y el aviso de origen se muestran solo cuando la publicación de esa evaluación los confirma", async () => {
  const [results] = portal.results as { dimension_method?: string }[];
  delete results.dimension_method;
  Object.assign(portal, { evaluation_origins: { "2026-06": { data_origin: "real", origin_notice: null } } });
  try {
    await enter();
    // Without the method recorded, nothing is said about pooling, in the results or in the observation.
    expect(screen.queryByText(/sumadas de sus/)).toBeNull();
    expect(screen.queryByText(/no son personas/)).toBeNull();
    expect(screen.getByText(/sobre respuestas válidas a las preguntas del bloque\. Intervalo de confianza del 95 %: de 49 a 62 %\./)).toBeTruthy();
    // An evaluation with real answers carries no simulated-data notice, even if the company once had simulated ones.
    expect(screen.queryByText(/Datos simulados/)).toBeNull();
  } finally {
    Object.assign(portal, structuredClone(original));
  }
});

test("un título metodológico sin reescribir se muestra con palabras comprensibles; el redactado se respeta", () => {
  const base = {
    insight_id: 1, version: 1, type: "oportunidad", observation: "", hypotheses: [], limitations: [], recommendations: [], published_at: "",
    evidence: { e: { id: "e", kind: "indicador_pulse", indicator: { id: "P06", label: "P06 (Viabilidad)", type: "pregunta" },
      population: { id: "empresa", label: "la empresa", type: "empresa" } } },
  } satisfies Omit<PortalInsight, "title">;
  expect(insightTitle({ ...base, title: "Oportunidad de mejora en P06 (Viabilidad)", title_methodological: true }))
    .toBe("Oportunidad de mejora en Viabilidad (pregunta 6)");
  // Older snapshots without the flag: recognised by the engine's template.
  expect(insightTitle({ ...base, title: "Oportunidad de mejora en P06 (Viabilidad)" })).toBe("Oportunidad de mejora en Viabilidad (pregunta 6)");
  expect(insightTitle({ ...base, title: "Plazos ajustados en Operaciones", title_methodological: false })).toBe("Plazos ajustados en Operaciones");
  expect(insightTitle({ ...base, title: "Oportunidad de mejora en P06 (Viabilidad)", title_methodological: false }))
    .toBe("Oportunidad de mejora en P06 (Viabilidad)");
});

test("cada tarjeta se abre y se cierra con su título, y la navegación de la página abre la que estaba cerrada", async () => {
  const user = await enter();
  const toggles = [...document.querySelectorAll<HTMLButtonElement>(".portal-toggle")];
  expect(toggles.map((t) => t.textContent)).toEqual([
    "Resultados de la evaluación", "Conclusiones de Ethical Strategists", "Recomendaciones y próximos pasos", "Informe", "Compliance Intelligence Copilot BETA",
  ]);
  // All open on entry; each heading keeps its name and points to the content it controls.
  for (const toggle of toggles) {
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)!.hidden).toBe(false);
  }
  const report = toggles[3];
  const body = document.getElementById(report.getAttribute("aria-controls")!)!;
  await user.click(report);
  expect(report.getAttribute("aria-expanded")).toBe("false");
  expect(body.hidden).toBe(true);
  expect(screen.queryByRole("button", { name: "Descargar informe en PDF" })).toBeNull();
  // Keyboard: the toggle is a real button.
  report.focus();
  await user.keyboard("{Enter}");
  expect(body.hidden).toBe(false);
  // Closed results keep their scope; the navigation reopens a closed card.
  const results = screen.getByRole("button", { name: "Resultados de la evaluación" });
  await user.selectOptions(screen.getByLabelText("Ámbito"), "ventas");
  await user.click(results);
  expect(screen.queryByLabelText("Ámbito")).toBeNull();
  const nav = screen.getByRole("navigation", { name: "En esta página" });
  await user.click(within(nav).getByRole("button", { name: "Resultados" }));
  expect(results.getAttribute("aria-expanded")).toBe("true");
  expect((screen.getByLabelText("Ámbito") as HTMLSelectElement).value).toBe("ventas");
  // The copilot card closes too.
  const copilot = screen.getByRole("button", { name: "Compliance Intelligence Copilot BETA" });
  await user.click(copilot);
  expect(document.getElementById("copilot-body")!.hidden).toBe(true);
});
