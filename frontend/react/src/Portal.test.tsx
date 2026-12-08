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
      company: {
        status: "published",
        responses: 120,
        participation_percent: 80,
        dimensions: [{ id: "viabilidad", label: "Viabilidad", status: "published", strength_percent: 55.5, improvement_percent: 44.5 }],
      },
      areas: [{ id: "legal", label: "Legal", status: "protected" }],
      evolution: {
        campaigns: [
          { id: "2026-01", label: "Enero de 2026" },
          { id: "2026-06", label: "Junio de 2026" },
        ],
        company: { status: "published", dimensions: { viabilidad: series([62, 55.5]) } },
      },
      synthetic_notice: "Datos de prueba (fixture).",
      published_at: "2026-12-07T10:00:00+00:00",
    },
  ],
  insights: [
    {
      insight_id: 7,
      version: 2,
      title: "Viabilidad en descenso",
      observation: "La fortaleza de Viabilidad baja respecto a enero.",
      hypotheses: [{ text: "Podría faltar tiempo para seguir los procedimientos.", kind: "hipotesis" }],
      limitations: ["Con unas 120 respuestas el descenso no es concluyente."],
      recommendations: ["Revisar los objetivos con los mandos.", "Formar en el canal de consultas."],
      evidence: { "pulse:x": {} },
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

test("la empresa consulta en solo lectura lo publicado: resultados, evolución, conclusiones y planes", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "corporativo");
  // The client company enters its own portal directly: no portfolio, no analysis menu.
  expect(await screen.findByRole("heading", { name: "Portal de Empresa de prueba" })).toBeTruthy();
  expect(location.hash).toBe("#/consultoria/empresa-fixture/portal");
  const nav = screen.getByRole("navigation", { name: "Navegación del portal" });
  expect(within(nav).getAllByRole("link").map((a) => a.textContent?.trim())).toEqual(["Portal de tu empresa", "Copilot IA"]);
  const sections = [...document.querySelectorAll(".workspace-portal h3")].map((h) => h.id).filter(Boolean);
  expect(sections.indexOf("portal-results")).toBeLessThan(sections.indexOf("portal-insights"));
  expect(screen.getByText(/Solo lectura/)).toBeTruthy();
  expect(within(screen.getByRole("table", { name: "Fortaleza por dimensión seleccionada" })).getByText("55,5 %")).toBeTruthy();
  const evolution = screen.getByRole("table", { name: "Evolución de la fortaleza entre campañas" });
  expect(within(evolution).getByText("-6,5 p.p.")).toBeTruthy();
  expect(screen.getByText(/1 áreas no se muestran por protección/)).toBeTruthy();
  expect(screen.getByText("Hipótesis para contrastar (no son conclusiones)")).toBeTruthy();
  const first = screen.getByRole("region", { name: "Recomendación: Revisar los objetivos con los mandos." });
  expect(within(first).getByRole("rowheader", { name: "Taller con mandos" })).toBeTruthy();
  expect(within(first).getByText("En curso")).toBeTruthy();
  const second = screen.getByRole("region", { name: "Recomendación: Formar en el canal de consultas." });
  expect(within(second).getByText(/Sin plan de acción publicado/)).toBeTruthy();
  // No live data and no write controls.
  expect(calls.some((c) => c.url.includes("/results") || c.url.includes("/campaigns"))).toBe(false);
  // The portal only offers an approved download and the copilot; the page header only navigates back,
  // and the shared shell can also end the demo session.
  const content = document.querySelector<HTMLElement>(".workspace-content")!;
  const header = content.querySelector<HTMLElement>(".ws-page-header")!;
  expect(within(header).getAllByRole("button").map((b) => b.textContent)).toEqual(["← Regresar"]);
  expect(within(content).getAllByRole("button").filter((b) => !header.contains(b)).map((b) => b.textContent)).toEqual([
    "Descargar informe de junio de 2026, versión 2 (PDF)",
    "Preguntar",
  ]);
});

test("la consultora ve la vista previa del portal tal como la verá la empresa", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await user.click(await screen.findByRole("link", { name: /^Ver resumen de Empresa de prueba/ }));
  await user.click(await screen.findByRole("link", { name: /^Vista previa del portal/ }));
  expect(await screen.findByText(/Vista previa de la consultora/)).toBeTruthy();
});
