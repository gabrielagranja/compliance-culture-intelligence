// @vitest-environment jsdom
// Review of insights and action plans in the interface, with a fake API (fixtures).
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { signIn } from "./testAuth";

const users = [
  { id: "consultora", label: "Consultora colaboradora", role: "consultor" },
  { id: "alejandro", label: "Alejandro", role: "consultor" },
];
const permissions: Record<string, string[]> = { consultora: [], alejandro: ["aprobar", "publicar"] };
let insight: Record<string, unknown>;
const posts: { url: string; user: string | null; body: unknown }[] = [];

function freshInsight(status = "propuesto") {
  return {
    id: 5,
    status,
    origin: "motor_estadistico",
    type: "deterioro",
    title: "Viabilidad en descenso",
    current_version: 1,
    approved_version: status === "aprobado" ? 1 : null,
    published_version: null,
    content: {
      title: "Viabilidad en descenso",
      observation: "La fortaleza de Viabilidad baja.",
      evidence: ["pulse:x"],
      hypotheses: [{ text: "Podría faltar tiempo.", origin: "motor_estadistico" }],
      limitations: ["No concluyente."],
      recommendations: [{ text: "Revisar objetivos con los mandos.", origin: "manual" }],
    },
    versions: [{ version: 1, change_kind: "propuesta_automatica", author: "consultora", created_at: "", note: "" }],
    comments: [],
    actions: [] as unknown[],
  };
}

beforeEach(() => {
  location.hash = "#/consultoria/empresa-fixture/2026-11/revision";
  posts.length = 0;
  insight = freshInsight();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const user = (init?.headers as Record<string, string> | undefined)?.["X-Demo-User"] ?? null;
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body ?? "{}"));
      posts.push({ url, user, body });
      if (url.endsWith("/status") && body.status === "descarte_propuesto" && !body.note) {
        return json(422, { error: "Justifica la propuesta de descarte en la nota." });
      }
      if (url.endsWith("/approve") && url.includes("/insights/")) insight = freshInsight("aprobado");
      if (url.endsWith("/actions")) {
        (insight.actions as unknown[]).push({
          id: 9, insight_id: 5, revision: 1, title: body.title, owner: body.owner, priority: body.priority,
          due_date: body.due_date, status: "pendiente", recommendation: "Revisar objetivos con los mandos.",
          overdue: false, recommendation_current: true, approved_revision: null, published_revision: null,
        });
      }
      return json(200, {});
    }
    const routes: Record<string, unknown> = {
      "/api/v1/demo-users": users,
      "/api/v1/me": { ...users.find((u) => u.id === user), company_id: null, permissions: permissions[user ?? ""] ?? [] },
      "/api/v1/companies/empresa-fixture/campaigns/2026-11/insights": [insight],
      "/api/v1/companies/empresa-fixture/insights/5": insight,
      "/api/v1/companies/empresa-fixture/reports": [
        { campaign_id: "2026-11", version: 1, status: "borrador", sha256: "x", created_at: "", approved_at: null },
      ],
    };
    return url in routes ? json(200, routes[url]) : json(404, {});
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = "";
});

async function open(identity: string) {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, identity);
  await user.click(await screen.findByRole("button", { name: /^Viabilidad en descenso/ }));
  await screen.findByRole("heading", { name: "Viabilidad en descenso" });
  return user;
}

test("la colaboradora revisa y propone un descarte justificado, sin aprobar ni publicar", async () => {
  const user = await open("consultora");
  expect(screen.queryByRole("button", { name: /Aprobar versión/ })).toBeNull();
  const state = screen.getByLabelText("Nuevo estado");
  expect(within(state).queryByRole("option", { name: "Descartado" })).toBeNull();
  await user.selectOptions(state, "descarte_propuesto");
  await user.click(screen.getByRole("button", { name: "Cambiar estado" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Justifica la propuesta de descarte");
  await user.type(screen.getByLabelText("Nota o justificación"), "Duplica otro hallazgo.");
  await user.click(screen.getByRole("button", { name: "Cambiar estado" }));
  expect((await screen.findByRole("status")).textContent).toContain("Estado actualizado");
  const last = posts.at(-1)!;
  expect(last.user).toBe("consultora");
  expect(last.body).toEqual({ status: "descarte_propuesto", base_version: 1, note: "Duplica otro hallazgo." });
  expect(screen.getByText(/Las acciones se planifican desde las recomendaciones de un hallazgo aprobado/)).toBeTruthy();
});

test("Alejandro aprueba, y desde la recomendación aprobada se crea un plan de acción", async () => {
  const user = await open("alejandro");
  await user.click(screen.getByRole("button", { name: "Aprobar versión 1" }));
  expect(posts.at(-1)).toMatchObject({ user: "alejandro", body: { version: 1 } });
  expect(await screen.findByRole("button", { name: "Publicar versión 1" })).toBeTruthy();
  await user.type(screen.getByLabelText("Acción"), "Taller con mandos");
  await user.type(screen.getByLabelText("Responsable (persona o rol)"), "Dirección de Operaciones");
  await user.selectOptions(screen.getByLabelText("Prioridad"), "alta");
  await user.click(screen.getByRole("button", { name: "Crear acción" }));
  expect(posts.at(-1)!.url).toBe("/api/v1/companies/empresa-fixture/insights/5/actions");
  expect(posts.at(-1)!.body).toMatchObject({ recommendation: 0, title: "Taller con mandos", priority: "alta" });
  expect(await screen.findByRole("button", { name: "Aprobar revisión 1 de «Taller con mandos»" })).toBeTruthy();
  const state = screen.getByLabelText("Estado de «Taller con mandos»");
  expect(within(state).getByRole("option", { name: "Cancelada" })).toBeTruthy();  // only the approver cancels
});

test("las hipótesis del modelo se presentan como borrador pendiente de revisión", async () => {
  const user = await open("consultora");
  await user.click(screen.getByRole("button", { name: "Proponer hipótesis con el modelo" }));
  expect(posts.at(-1)!.url).toMatch(/\/insights\/5\/llm-hypotheses$/);
  expect(await screen.findByRole("note")).toBeTruthy();
});

async function openReports(identity: string) {
  location.hash = "#/consultoria/empresa-fixture/2026-11/informes";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, identity);
  return user;
}

test("el informe de la campaña: borradores para la consultora y aprobación reservada a Alejandro", async () => {
  await openReports("consultora");
  expect(await screen.findByRole("button", { name: "Descargar borrador v1" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Generar versión PDF" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Aprobar versión/ })).toBeNull();
  cleanup();
  const user = await openReports("alejandro");
  await user.click(await screen.findByRole("button", { name: "Aprobar versión 1" }));
  expect(posts.at(-1)).toMatchObject({ user: "alejandro", url: "/api/v1/companies/empresa-fixture/campaigns/2026-11/reports/1/approve" });
});

test("la ruta de Informes separa el flujo de PDF de la revisión de hallazgos", async () => {
  await openReports("alejandro");
  expect(await screen.findByRole("heading", { level: 2, name: "Informes y publicación" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Descargar borrador v1" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Importar propuestas del motor" })).toBeNull();
  expect(screen.queryByLabelText("Nuevo estado")).toBeNull();
});

test("la revisión no ofrece el informe y Planes sin acciones lleva a la revisión", async () => {
  location.hash = "#/consultoria/empresa-fixture/2026-11/planes";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "alejandro");
  expect(await screen.findByRole("heading", { level: 2, name: "Planes de acción" })).toBeTruthy();
  expect((await screen.findByRole("link", { name: /Revisar y aprobar hallazgos/ })).getAttribute("href")).toBe("#/consultoria/empresa-fixture/2026-11/revision");
  expect(screen.queryByRole("button", { name: /Descargar borrador/ })).toBeNull();
});
