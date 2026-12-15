// @vitest-environment jsdom
// Contextual copilot panel (add-consultancy-mvp 7.3): shows the source, the mode and the citations.
import React from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CopilotPanel from "./CopilotPanel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function reply(body: unknown) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

test("labels a fallback answer and keeps its literal citation", async () => {
  const fetch = reply({
    status: "answered",
    answer: "Registra el obsequio en el registro de regalos.",
    source: "politicas",
    mode: "extractivo_respaldo",
    citations: [{ quote: "Todo obsequio se anota en el registro.", label: "Política de regalos" }],
  });
  render(<CopilotPanel user="corporativo-e1" company="empresa-1" />);
  await userEvent.type(screen.getByLabelText("Pregunta"), "¿Dónde registro un obsequio?");
  await userEvent.click(screen.getByRole("button", { name: "Preguntar" }));
  expect(await screen.findByText("Registra el obsequio en el registro de regalos.")).toBeTruthy();
  expect(screen.getByText(/respaldo extractivo/)).toBeTruthy();
  expect(screen.getByText("Todo obsequio se anota en el registro.")).toBeTruthy();
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toContain("/companies/empresa-1/copilot");
  expect(JSON.parse(String(init.body))).toEqual({ question: "¿Dónde registro un obsequio?" });
});

test("shows an abstention reason without values", async () => {
  reply({ status: "abstained", reason: "Aún no hay resultados publicados de tu empresa.", source: "resultados_publicados", mode: "determinista" });
  render(<CopilotPanel user="corporativo-e1" company="empresa-1" />);
  await userEvent.type(screen.getByLabelText("Pregunta"), "¿Qué resultado tenemos?");
  await userEvent.click(screen.getByRole("button", { name: "Preguntar" }));
  expect(await screen.findByText("Aún no hay resultados publicados de tu empresa.")).toBeTruthy();
  expect(screen.getByText(/resultados publicados · modo: abstención, sin valores/)).toBeTruthy();
});

const SUGGESTIONS = [
  { id: "ACC-VIA-1", text: "Revisar si los objetivos y los recursos disponibles permiten cumplir los procedimientos.", status: "prueba" },
  { id: "ACC-VIA-2", text: "Contrastar si los plazos habituales dejan margen para seguir los procedimientos.", status: "prueba" },
];
const ACTIONS_REPLY = {
  status: "answered", source: "catalogo_de_acciones", mode: "determinista", dimension: "viabilidad", framing: "posibilidades_a_contrastar",
  answer: ["Posibles acciones para contrastar en Viabilidad (catálogo de prueba, pendiente de validar):",
    "Resultado publicado: fortaleza 43,3 % en la campaña de noviembre de 2026; por debajo del umbral orientativo de oportunidad de mejora (50 %).",
    `1. ${SUGGESTIONS[0].text}`, `2. ${SUGGESTIONS[1].text}`].join("\n"),
  suggestions: SUGGESTIONS,
  catalog: { version: "acciones-v0", status: "prueba", notice: "Contenido de prueba (sintético), pendiente de validar por Ethical Strategists. No es una recomendación de Ethical Strategists ni debe presentarse como tal." },
  note: "Son posibilidades para contrastar con el contexto, no conclusiones ni causas. Nada se aprueba ni se publica desde aquí.",
  citations: [{ section: "ACC-VIA-1", label: "Catálogo de acciones · Viabilidad · prueba", version: "acciones-v0", quote: SUGGESTIONS[0].text },
    { campaign: "2026-11", label: "Noviembre de 2026" }],
};

function actionsServer() {
  const calls: { method: string; url: string; body?: Record<string, unknown> }[] = [];
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.endsWith("/copilot")) return json(ACTIONS_REPLY);
    if (url.endsWith("/companies/empresa-1/campaigns")) return json([{ id: "2026-02", label: "Febrero de 2026", questionnaire_version: "pulse-v2", status: "cerrada" }, { id: "2026-11", label: "Noviembre de 2026", questionnaire_version: "pulse-v2", status: "cerrada" }, { id: "2026-12", label: "Diciembre de 2026", questionnaire_version: "pulse-v2", status: "abierta" }]);
    if (url.endsWith("/campaigns/2026-11/insights")) return json([
      { id: 7, status: "aprobado", origin: "motor_estadistico", type: "oportunidad", title: "Oportunidad de mejora · Viabilidad", current_version: 2, approved_version: 2, published_version: 2, indicator: { type: "pregunta", id: "P06", label: "P06" } },
      { id: 3, status: "propuesto", origin: "motor_estadistico", type: "fortaleza", title: "Fortaleza · Claridad", current_version: 1, approved_version: null, published_version: null, indicator: { type: "bloque", id: "claridad", label: "Claridad" } },
      { id: 9, status: "descartado", origin: "motor_estadistico", type: "oportunidad", title: "Oportunidad · Viabilidad (descartada)", current_version: 1, approved_version: null, published_version: null, indicator: { type: "bloque", id: "viabilidad", label: "Viabilidad" } },
    ]);
    if (url.endsWith("/insights/7") && method === "GET") return json({ id: 7, current_version: 2, content: { recommendations: [{ origin: "manual", text: "Otra recomendación." }] } });
    if (url.endsWith("/insights/7/versions")) return json({ id: 7, current_version: 3 }, 201);
    return json({}, 404);
  }));
  return calls;
}

async function askActions() {
  const user = userEvent.setup();
  render(<CopilotPanel user="alejandro" company="empresa-1" audience="consultora" />);
  await user.type(screen.getByLabelText("Pregunta"), "¿Qué acciones serían idóneas cuando la viabilidad está por debajo de lo que debería?");
  await user.click(screen.getByRole("button", { name: "Preguntar" }));
  await screen.findByText(/Resultado publicado: fortaleza 43,3 %/);
  return user;
}

test("suggested actions are shown as possibilities from a test catalog, with their citations and no model", async () => {
  actionsServer();
  await askActions();
  expect(screen.getByText(/Posibles acciones para contrastar en Viabilidad \(catálogo de prueba, pendiente de validar\)/)).toBeTruthy();
  expect(screen.getAllByRole("note").some((n) => n.textContent?.includes("No es una recomendación de Ethical Strategists"))).toBe(true);
  expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(expect.arrayContaining([expect.stringContaining(SUGGESTIONS[0].text)]));
  expect(screen.getByText(/Fuente: catálogo de acciones · modo: acciones del catálogo, sin modelo/)).toBeTruthy();
  expect(screen.getByText(/Catálogo de acciones · Viabilidad · prueba · acciones-v0/)).toBeTruthy();
  expect(screen.getByText(/Nada se aprueba ni se publica desde aquí/)).toBeTruthy();
});

test("«Usar como recomendación» propone la acción en una versión en revisión y no aprueba ni publica nada", async () => {
  const calls = actionsServer();
  const user = await askActions();
  await user.click(screen.getAllByRole("button", { name: "Usar como recomendación" })[0]);
  // Only an observation of the same dimension in the latest closed evaluation is offered: not Claridad, not the discarded one.
  const select = await screen.findByLabelText("Observación") as HTMLSelectElement;
  expect([...select.options].map((o) => o.textContent)).toEqual(["Oportunidad de mejora · Viabilidad"]);
  expect(screen.getByText(/No se aprueba ni se publica\. Como la observación está aprobada, volverá a revisión\./)).toBeTruthy();
  expect(calls.some((c) => c.method === "POST" && !c.url.endsWith("/copilot"))).toBe(false); // nothing is sent before confirming
  await user.click(screen.getByRole("button", { name: "Añadir como propuesta" }));
  expect(await screen.findByText(/Añadida como propuesta en la versión 3, en revisión\. No está aprobada ni publicada\./)).toBeTruthy();
  const edit = calls.find((c) => c.url.endsWith("/insights/7/versions"))!;
  expect(edit.body).toEqual({ base_version: 2, note: "Propuesta del Copilot: catálogo de acciones (ACC-VIA-1)", recommendations: ["Otra recomendación.", SUGGESTIONS[0].text] });
  expect(calls.filter((c) => c.method === "POST").map((c) => c.url.split("/").slice(-1)[0])).toEqual(["copilot", "versions"]);
  expect(screen.getByRole("link", { name: "Revisar en Hallazgos" }).getAttribute("href")).toContain("/consultoria/empresa-1/2026-11/revision");
});

test("«Usar como recomendación» says so when there is no observation of that dimension", async () => {
  const calls = actionsServer();
  const original = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) =>
    url.endsWith("/campaigns/2026-11/insights") ? new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }) : original(url, init)));
  const user = await askActions();
  await user.click(screen.getAllByRole("button", { name: "Usar como recomendación" })[0]);
  expect((await screen.findByRole("alert")).textContent).toContain("No hay una observación de esta dimensión");
  expect(calls.some((c) => c.url.endsWith("/versions"))).toBe(false);
});

test("la consultora recibe un resumen de sus hallazgos, una línea por hallazgo, con su fuente y el aviso de que nada se publica", async () => {
  reply({
    status: "answered", source: "analisis_de_la_consultora", mode: "determinista_analisis",
    answer: "En la campaña de noviembre de 2026 hay 3 hallazgos (1 oportunidad de mejora); 2 pendientes de aprobar.\nLos que piden más atención:\n- Oportunidad de mejora en P06 · en revisión (43,3 % de respuestas favorables).",
    citations: [{ campaign: "2026-11", label: "Noviembre de 2026", quote: "Hallazgos de la campaña, también los pendientes de aprobar." }],
    note: "Son lecturas para contrastar, no conclusiones ni causas. Nada se aprueba ni se publica desde aquí.",
  });
  render(<CopilotPanel user="consultora-e1" company="empresa-1" audience="consultora" />);
  await userEvent.type(screen.getByLabelText("Pregunta"), "¿Hay alguna desviación significativa?");
  await userEvent.click(screen.getByRole("button", { name: "Preguntar" }));
  expect(await screen.findByText(/^- Oportunidad de mejora en P06 · en revisión \(43,3 %/)).toBeTruthy();
  expect(screen.getByText(/Fuente: tus hallazgos y planes · modo: datos de tus hallazgos y planes, copiados sin generar nada/)).toBeTruthy();
  expect(screen.getByText(/Nada se aprueba ni se publica desde aquí/)).toBeTruthy();
  expect(screen.getByText("Hallazgos de la campaña, también los pendientes de aprobar.")).toBeTruthy();
});
