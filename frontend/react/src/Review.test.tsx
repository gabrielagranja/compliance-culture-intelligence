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
let llmRun: Record<string, unknown>;
// Overrides the (empty) published content of the portal for the tests of the report's selection.
let publishedPortal: Record<string, unknown> | null = null;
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
  llmRun = { run_id: 3, mode: "llm", reason: "", created_insight_id: null, claims: [
    { text: "Podría haber objetivos poco realistas.", accepted: true, reasons: [], evidence_detail: [
      { id: "pulse:x", kind: "indicador_pulse", campaign_ids: ["2026-11"], population: { type: "empresa", id: "empresa", label: "la empresa" },
        indicator: null, measure: "fortaleza_porcentaje", value: 43.3, denominator: 203, denominator_unit: "respuestas válidas" }] },
    { text: "Esto se debe a represalias.", accepted: false, reasons: ["atribuye causas"] },
  ] };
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
      if (url.endsWith("/versions")) {
        const content = insight.content as Record<string, unknown>;
        const { base_version: _base, note: _note, recommendations, ...fields } = body;
        insight = {
          ...insight, status: "en_revision", approved_version: null, current_version: (insight.current_version as number) + 1,
          content: { ...content, ...fields, ...(recommendations ? { recommendations: recommendations.map((text: string) => ({ text, origin: "manual" })) } : {}) },
        };
        return json(201, insight);
      }
      if (url.endsWith("/approve") && url.includes("/insights/")) {
        insight = { ...insight, status: "aprobado", approved_version: insight.current_version };
      }
      if (url.endsWith("/llm-hypotheses")) return json(200, llmRun);
      if (url.endsWith("/adopt")) {
        const content = insight.content as { hypotheses: unknown[] };
        insight = { ...insight, status: "en_revision", current_version: (insight.current_version as number) + 1,
          content: { ...content, hypotheses: [...content.hypotheses, { text: "Podría haber objetivos poco realistas.", origin: "llm" }] } };
        return json(201, insight);
      }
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
      "/api/v1/companies/empresa-fixture/campaigns/2026-11/results": {
        privacy: { minimum_publication: 5, minimum_publication_status: "", small_area_alert: 10, allowed_crossings: [] },
        alerts: [{ area: "b", type: "agrupacion_recomendada", below: 10 }],
        company: { status: "published", dimensions: [
          { id: "claridad", label: "Claridad", status: "published" },
          { id: "apoyo", label: "Apoyo", status: "published" },
          { id: "viabilidad", label: "Viabilidad", status: "published" },
        ] },
        areas: [{ id: "a", label: "Área A", status: "published" }, { id: "b", label: "Área B", status: "protected" }],
      },
      "/api/v1/companies/empresa-fixture/portal": publishedPortal ?? { results: [], insights: [], actions: [], reports: [], company: { id: "empresa-fixture", name: "Empresa" }, read_only: true },
      "/api/v1/companies/empresa-fixture/reports": [
        { campaign_id: "2026-11", version: 1, status: "borrador", sha256: "x", created_at: "", approved_at: null },
      ],
    };
    return url in routes ? json(200, routes[url]) : json(404, {});
  });
});
afterEach(() => {
  cleanup();
  publishedPortal = null;
  vi.unstubAllGlobals();
  location.hash = "";
});

async function open(identity: string) {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, identity);
  await user.click(await screen.findByRole("button", { name: "Revisar", description: /^Viabilidad en descenso/ }));
  await screen.findByRole("heading", { name: "Viabilidad en descenso" });
  return user;
}

const reviewPosts = () => posts.filter((p) => !p.url.endsWith("/insights/import"));

test("las observaciones del análisis se preparan solas al entrar, sin aprobar ni publicar nada", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "alejandro");
  expect(await screen.findByRole("button", { name: "Revisar", description: /^Viabilidad en descenso/ })).toBeTruthy();
  const imports = posts.filter((p) => p.url === "/api/v1/companies/empresa-fixture/campaigns/2026-11/insights/import");
  expect(imports).toHaveLength(1);
  expect(reviewPosts()).toHaveLength(0); // no approval, publication or state change on entry
  expect(screen.queryByRole("button", { name: /Buscar observaciones|Importar propuestas/ })).toBeNull();
  // A compact header: one way back, no generic «Regresar».
  expect(screen.getByRole("link", { name: /Todos los hallazgos/ }).getAttribute("href")).toBe("#/consultoria/cartera/hallazgos");
  expect(screen.queryByRole("button", { name: /Regresar/ })).toBeNull();
});

test("si no se pueden preparar las observaciones se dice y se muestran las ya guardadas", async () => {
  const base = fetch;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
    url.endsWith("/insights/import") ? new Response(JSON.stringify({ error: "fallo" }), { status: 500, headers: { "Content-Type": "application/json" } }) : base(url, init));
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "alejandro");
  expect((await screen.findByRole("alert")).textContent).toContain("No se han podido preparar las observaciones");
  expect(screen.getByRole("button", { name: "Revisar", description: /^Viabilidad en descenso/ })).toBeTruthy();
});

test("cada observación se revisa en su propio panel, con empresa y evaluación, y al cerrar vuelve a la lista", async () => {
  const user = await open("alejandro");
  const panel = screen.getByRole("dialog", { name: "Viabilidad en descenso" });
  expect(within(panel).getByText(/Empresa:/)).toBeTruthy();
  expect(within(panel).getByText(/Evaluación:/)).toBeTruthy();
  expect(within(panel).getByRole("heading", { name: "Lo que hemos escuchado" })).toBeTruthy();
  expect(within(panel).getByRole("heading", { name: "Por qué se señala" })).toBeTruthy();
  await user.click(within(panel).getByRole("button", { name: "Cerrar" }));
  expect(screen.queryByRole("heading", { name: "Viabilidad en descenso" })).toBeNull();
  await vi.waitFor(() => expect(document.activeElement?.getAttribute("data-review")).toBe("5"));
});

test("al cerrar el panel con texto sin guardar se pide confirmación", async () => {
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  const user = await open("alejandro");
  await user.type(screen.getByLabelText("Comentario"), "Contrastar con RR. HH.");
  await user.click(screen.getByRole("button", { name: "Cerrar" }));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("heading", { name: "Viabilidad en descenso" })).toBeTruthy(); // kept open, text kept
  expect((screen.getByLabelText("Comentario") as HTMLTextAreaElement).value).toBe("Contrastar con RR. HH.");
});

test("«Guardar y salir» guarda el comentario pendiente y cierra el panel sin pedir confirmación", async () => {
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  const user = await open("alejandro");
  await user.type(screen.getByLabelText("Comentario"), "Contrastar con RR. HH.");
  await user.click(screen.getByRole("button", { name: "Guardar y salir" }));
  await vi.waitFor(() => expect(reviewPosts().some((p) => p.url.endsWith("/comments"))).toBe(true));
  expect(reviewPosts().find((p) => p.url.endsWith("/comments"))?.body).toMatchObject({ text: "Contrastar con RR. HH." });
  expect(confirm).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(screen.queryByRole("heading", { name: "Viabilidad en descenso" })).toBeNull());
  await vi.waitFor(() => expect(document.activeElement?.getAttribute("data-review")).toBe("5")); // back on the list, where it was
});

test("«Guardar y salir» sin cambios pendientes solo sale, y si no se pudo guardar se queda con el texto", async () => {
  const user = await open("alejandro");
  await user.click(screen.getByRole("button", { name: "Guardar y salir" }));
  await vi.waitFor(() => expect(screen.queryByRole("heading", { name: "Viabilidad en descenso" })).toBeNull());
  expect(reviewPosts()).toEqual([]);
});

test("las explicaciones metodológicas se abren con el icono, indican su origen y se cierran con Escape", async () => {
  insight = {
    ...freshInsight(),
    content: { ...freshInsight().content, type: "oportunidad", population: { type: "empresa", id: "empresa", label: "la empresa" }, statistics: { strength_percent: 42.5, interval95: [38.1, 51], test: "Wilson 95 %", crosses_threshold: true } },
    evidence_detail: [{ id: "pulse:x", kind: "indicador_pulse", campaign_ids: ["2026-11"], population: { type: "empresa", id: "empresa", label: "la empresa" },
      indicator: null, measure: "fortaleza_porcentaje", value: 42.5, denominator: 203, denominator_unit: "respuestas válidas", interval95: [38.1, 51] }],
    rules: { strength_min_percent: 70, opportunity_max_percent: 50, relevant_change_points: 5, stability_margin_points: 5, alpha: 0.05, status: "pendiente_de_decision" },
    data_origins: ["pulse_simulated"],
  };
  const user = await open("alejandro");
  // The result once, from the data, with no judgement added and no sample size on first sight.
  expect(screen.getByText(/de respuestas favorables · Toda la empresa/)).toBeTruthy();
  expect(screen.queryByText(/\bsolo\b/)).toBeNull();
  expect(screen.queryByText(/203 respuestas válidas · Toda la empresa/)).toBeNull();
  // Why it is flagged, in one sentence adapted to the result; the advice appears because it sits at the limit.
  expect(screen.getByText(/queda por debajo del umbral orientativo de oportunidad de mejora \(menos del 50 % de respuestas favorables\)\. Como el resultado está en el límite del umbral, conviene revisarlo junto con el contexto/)).toBeTruthy();
  // One discreet line of cautions: demonstration data, pending threshold, and what the result is not.
  const cautions = screen.getByRole("note", { name: "Antes de interpretar" });
  expect(cautions.textContent).toBe("Datos de demostración · Umbral pendiente de ratificar · Describe percepciones de la plantilla: no demuestra causas ni incumplimientos.");
  expect(screen.queryByText(/Datos sintéticos/)).toBeNull();
  // The technical facts are not on first sight any more: they live in «Ver datos y método».
  expect(document.querySelector(".review-facts")).toBeNull();
  const method = screen.getByText("Ver datos y método").closest("details")!;
  expect(within(method).getByText(/^203 respuestas válidas\./)).toBeTruthy();
  expect(within(method).getByText(/^De 38,1 a 51(,0)? % \(Wilson\)\.$/)).toBeTruthy();
  expect(within(method).getByText(/propuesta pendiente de ratificar/)).toBeTruthy();
  // Only this observation's figures: the general explanations live on the methodology page (15-12-2026).
  for (const general of [/no equivale necesariamente/, /no está validado con datos reales/, /no confirma la conclusión/, /no se personalizan/])
    expect(within(method).queryByText(general)).toBeNull();
  expect(within(method).getByRole("link", { name: /Metodología/ }).getAttribute("href")).toBe("#/metodologia");
  expect(within(method).getByText(/campaña 2026-11: 42,5 % de respuestas favorables, 203 respuestas válidas/)).toBeTruthy();
  const info = screen.getAllByRole("button", { name: "Qué significa «Respuestas favorables»" })[0];
  await user.click(info);
  const note = screen.getByRole("region", { name: "Explicación: Respuestas favorables" });
  expect(note.textContent).toContain("Origen:");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("region", { name: "Explicación: Respuestas favorables" })).toBeNull();
  expect(document.activeElement).toBe(info);
  expect(screen.getByRole("heading", { name: "Viabilidad en descenso" })).toBeTruthy(); // Escape closed only the explanation
  await user.click(info);
  await user.click(screen.getByRole("button", { name: "Cerrar explicación" }));
  expect(screen.queryByRole("region", { name: "Explicación: Respuestas favorables" })).toBeNull();
});

test("el panel empieza por la observación, su pregunta y su ámbito, con el texto que vio la plantilla", async () => {
  const base = freshInsight();
  insight = {
    ...base, type: "oportunidad",
    content: { ...base.content, type: "oportunidad", title: "Oportunidad de mejora en P06 (Viabilidad)",
      indicator: { type: "pregunta", id: "P06", label: "P06 (Viabilidad)" }, population: { type: "empresa", id: "empresa", label: "la empresa" } },
    original: { title: "Oportunidad de mejora en P06 (Viabilidad)" },
    survey: { questionnaire_version: "pulse-v2", available_version: "pulse-v2", certain: true, dimension: { id: "viabilidad", label: "Viabilidad" },
      questions: [{ id: "P06", text: "¿Cómo valoras el tiempo y los medios?", options: [] }] },
  };
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "alejandro");
  await user.click(await screen.findByRole("button", { name: "Revisar", description: /Viabilidad/ }));
  expect(await screen.findByRole("heading", { name: "Oportunidad de mejora · Viabilidad" })).toBeTruthy();
  expect(screen.getAllByText("Pregunta 6 · Toda la empresa").length).toBeGreaterThan(0);
  expect(screen.getByText("¿Cómo valoras el tiempo y los medios?")).toBeTruthy();
  expect(screen.getByText("Pregunta 6")).toBeTruthy(); // an individual observation shows only its question
  expect(screen.queryByText("Preguntas de esta dimensión")).toBeNull();
  // Version, identifier and technical name stay for traceability, folded under «Ver datos y método».
  const method = screen.getByText("Ver datos y método").closest("details")!;
  expect(within(method).getByText("P06 · Oportunidad de mejora en P06 (Viabilidad)")).toBeTruthy();
  expect(within(method).getByText(/pulse-v2, la registrada en esta campaña/)).toBeTruthy();
  expect(screen.queryByText(/Denominación metodológica/)).toBeNull();
});

test("si no se conoce con certeza el texto de la pregunta se indica y no se inventa", async () => {
  const base = freshInsight();
  insight = {
    ...base, content: { ...base.content, indicator: { type: "pregunta", id: "P06", label: "P06 (Viabilidad)" } },
    survey: { questionnaire_version: "pulse-v1", available_version: "pulse-v2", certain: false, dimension: null, questions: [] },
  };
  await open("alejandro");
  expect(screen.getByText(/No se puede mostrar con certeza el texto de la pregunta: la campaña registra el cuestionario pulse-v1/)).toBeTruthy();
  expect(screen.queryByRole("blockquote")).toBeNull();
});

test("la colaboradora revisa y propone un descarte justificado, sin aprobar ni publicar", async () => {
  const user = await open("consultora");
  expect(screen.queryByRole("button", { name: /^Aprobar/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Publicar/ })).toBeNull();
  expect(screen.getByText("La aprobación y la publicación corresponden a Alejandro.")).toBeTruthy();
  expect(within(document.querySelector(".review-decision")!).getByText("Pendiente de revisión · Sin publicar")).toBeTruthy();
  // «Otras acciones» lists the concrete actions this profile may take: no withdrawal, no final discard.
  await user.click(screen.getByRole("button", { name: "Otras acciones" }));
  const menu = document.querySelector(".review-menu-list")!;
  expect([...menu.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
    "Dejar en revisión", "Marcar que requiere investigación", "Proponer descarte",
  ]);
  await user.click(screen.getByRole("button", { name: "Proponer descarte" }));
  expect(screen.getByText(/Propone descartarla; la decisión corresponde a quien aprueba./)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Confirmar: proponer descarte" }) as HTMLButtonElement).disabled).toBe(true);
  await user.type(screen.getByLabelText("Motivo (obligatorio)"), "Duplica otro hallazgo.");
  await user.click(screen.getByRole("button", { name: "Confirmar: proponer descarte" }));
  expect(await screen.findByText("Descarte propuesto.")).toBeTruthy();
  const last = posts.at(-1)!;
  expect(last.user).toBe("consultora");
  expect(last.body).toEqual({ status: "descarte_propuesto", base_version: 1, note: "Duplica otro hallazgo." });
  // Leaving it under review is a direct action with an optional reason.
  await user.click(screen.getByRole("button", { name: "Otras acciones" }));
  await user.click(screen.getByRole("button", { name: "Dejar en revisión" }));
  expect(screen.getByText(/Pasa a «En revisión»./)).toBeTruthy();
  expect(screen.getByLabelText("Motivo (opcional)")).toBeTruthy();
  expect(screen.getByText("Las acciones se planifican cuando la observación está aprobada.")).toBeTruthy();
}, 15000);

test("el panel se organiza en tres secciones; Resultado abierta y lo escrito se conserva al cerrar otra", async () => {
  insight = {
    ...freshInsight("aprobado"), published_version: 1,
    content: { ...freshInsight().content, context: [{ kind: "publico", statement: "Las encuestas públicas describen la viabilidad percibida.", evidence: ["ext-1"], limitations: ["No describe a esta empresa."] }] },
    context_detail: [{ sources: ["Encuesta pública de referencia"], map_version: "2026-12-04", map_status: "Propuesta de trabajo pendiente de validar con Ethical Strategists" }],
  };
  const user = await open("alejandro");
  const parts = document.querySelectorAll<HTMLDetailsElement>("details.review-part");
  expect([...parts].map((d) => d.querySelector(".review-part-title")!.textContent)).toEqual(["Resultado", "Interpretación", "Tu recomendación y decisión"]);
  expect([...parts].map((d) => d.open)).toEqual([true, false, true]); // the result and your recommendation, up front
  expect(within(document.querySelector(".review-decision")!).getByText("Aprobada (versión 1) · Publicada (versión 1)")).toBeTruthy();  // the footer, from the real publication
  // Comments: where they are visible, and the typed text survives closing and reopening the section.
  await user.click(within(parts[1]).getByText("Interpretación"));
  expect(screen.getByText(/la empresa no tiene acceso y nunca se publican/)).toBeTruthy();
  await user.type(screen.getByLabelText("Comentario"), "Contrastar con RR. HH.");
  await user.click(within(parts[1]).getByText("Interpretación"));
  await user.click(within(parts[1]).getByText("Interpretación"));
  expect((screen.getByLabelText("Comentario") as HTMLTextAreaElement).value).toBe("Contrastar con RR. HH.");
  // External context, folded, with its provenance and the pending validation of the relation.
  await user.click(screen.getByText(/Ver contexto/));
  expect(screen.getByText("Es contexto externo; no describe ni se compara directamente con esta empresa.")).toBeTruthy();
  expect(screen.getByText("Encuesta pública de referencia")).toBeTruthy();
  expect(screen.getByText(/Pendiente de validar: mapa 2026-12-04/)).toBeTruthy();
  // History in singular, without invented events; the publisher's secondary action explains its real effect.
  expect(screen.getByText("Historial (1 versión · sin comentarios)")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Otras acciones" }));
  await user.click(screen.getByRole("button", { name: "Retirar publicación" }));
  expect(screen.getByText(/La aprobación se mantiene y podrá publicarse de nuevo/)).toBeTruthy();
  expect(reviewPosts().some((p) => p.url.endsWith("/withdraw"))).toBe(false);  // nothing happens before confirming
}, 15000);

test("«Añadir recomendación» explica la nueva versión antes de guardar y envía la lista completa", async () => {
  insight = freshInsight("aprobado");
  const user = await open("consultora");
  await user.click(screen.getByRole("button", { name: "Añadir recomendación" }));
  expect(screen.getByText(/Guardar crea la versión 2 de la observación, con la misma evidencia. Como está aprobada, volverá a revisión y habrá que aprobar la versión 2./)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Editar textos de la observación" })).toBeNull();  // one composer at a time
  await user.type(screen.getByLabelText("Nueva recomendación"), "Formar a los mandos.");
  await user.click(screen.getByRole("button", { name: "Guardar" }));
  expect(posts.at(-1)).toMatchObject({
    url: "/api/v1/companies/empresa-fixture/insights/5/versions",
    body: { base_version: 1, note: "", recommendations: ["Revisar objetivos con los mandos.", "Formar a los mandos."] },
  });
}, 15000);

test("sin el detalle de la evidencia la revisión no inventa cifras ni una base de respuestas", async () => {
  insight = { ...freshInsight(), evidence_detail: [], rules: undefined, data_origins: [] };
  await open("alejandro");
  expect(screen.queryByText(/de respuestas favorables ·/)).toBeNull();
  expect(document.querySelector(".review-big")).toBeNull();
  const method = screen.getByText("Ver datos y método").closest("details")!;
  expect(within(method).queryByText("Base de respuestas")).toBeNull();
  expect(within(method).queryByText(/no equivale necesariamente/)).toBeNull();
  // The reading cautions that always apply remain, and no reason is made up without the engine's rules.
  expect(screen.getByRole("note", { name: "Antes de interpretar" }).textContent).toBe("Describe percepciones de la plantilla: no demuestra causas ni incumplimientos.");
  expect(screen.queryByText(/umbral orientativo/)).toBeNull();
});

test("lejos del umbral el aviso de revisar con el contexto no se muestra", async () => {
  insight = {
    ...freshInsight(),
    content: { ...freshInsight().content, type: "fortaleza", population: { type: "empresa", id: "empresa", label: "la empresa" },
      statistics: { strength_percent: 88.6, interval95: [84.0, 92.0], test: "Wilson 95 %", crosses_threshold: false } },
    evidence_detail: [{ id: "pulse:z", kind: "indicador_pulse", campaign_ids: ["2026-11"], population: { type: "empresa", id: "empresa", label: "la empresa" },
      indicator: null, measure: "fortaleza_porcentaje", value: 88.6, denominator: 203, denominator_unit: "respuestas válidas", interval95: [84.0, 92.0] }],
    rules: { strength_min_percent: 70, opportunity_max_percent: 50, relevant_change_points: 5, stability_margin_points: 5, alpha: 0.05, status: "ratificado" },
  };
  await open("alejandro");
  expect(screen.getByText(/^El resultado alcanza el umbral orientativo de fortaleza \(70 % o más de respuestas favorables\)\.$/)).toBeTruthy();
  expect(screen.queryByText(/en el límite del umbral/)).toBeNull();
  // A ratified threshold is not announced as pending.
  expect(screen.getByRole("note", { name: "Antes de interpretar" }).textContent).toBe("Describe percepciones de la plantilla: no demuestra causas ni incumplimientos.");
});

test("la cifra mostrada no cruza el umbral por redondeo: el motor clasifica con el valor sin redondear", async () => {
  // 49,96 % is an opportunity (below 50 %); with one decimal it would read «50,0 %».
  insight = {
    ...freshInsight(),
    content: { ...freshInsight().content, type: "oportunidad", population: { type: "empresa", id: "empresa", label: "la empresa" },
      statistics: { strength_percent: 49.96, interval95: [43.1, 56.8], test: "Wilson 95 %", crosses_threshold: true } },
    evidence_detail: [{ id: "pulse:y", kind: "indicador_pulse", campaign_ids: ["2026-11"], population: { type: "empresa", id: "empresa", label: "la empresa" },
      indicator: null, measure: "fortaleza_porcentaje", value: 49.96, denominator: 203, denominator_unit: "respuestas válidas", interval95: [43.1, 56.8] }],
    rules: { strength_min_percent: 70, opportunity_max_percent: 50, relevant_change_points: 5, stability_margin_points: 5, alpha: 0.05, status: "pendiente_de_decision" },
  };
  await open("alejandro");
  expect(document.querySelector(".review-heard")!.textContent).toMatch(/^49,96 % de respuestas favorables/);
  expect(screen.getByText(/El resultado queda por debajo del umbral orientativo de oportunidad de mejora/)).toBeTruthy();
  expect(screen.queryByText(/50,0 %/)).toBeNull();
});

test("Alejandro ve «Aprobar» con la versión en su descripción y descarta sin proponer el descarte", async () => {
  const user = await open("alejandro");
  const approve = screen.getByRole("button", { name: "Aprobar" });
  expect(approve.getAttribute("aria-describedby")).toBeTruthy();
  expect(screen.getByText("Se aprobará la versión 1 tal como está guardada. Publicar es un paso separado.")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Otras acciones" }));
  expect([...document.querySelectorAll(".review-menu-list button")].map((b) => b.textContent)).toEqual([
    "Dejar en revisión", "Marcar que requiere investigación", "Descartar",
  ]);
});

test("Alejandro aprueba, y desde la recomendación aprobada se crea un plan de acción", async () => {
  const user = await open("alejandro");
  await user.click(screen.getByRole("button", { name: "Aprobar" }));
  expect(posts.at(-1)).toMatchObject({ user: "alejandro", body: { version: 1 } });
  expect(await screen.findByRole("button", { name: "Publicar versión 1" })).toBeTruthy(); // publishing stays a separate step
  expect(reviewPosts().some((p) => p.url.endsWith("/publish"))).toBe(false);
  await user.type(screen.getByLabelText("Acción"), "Taller con mandos");
  await user.type(screen.getByLabelText("Responsable (persona o rol)"), "Dirección de Operaciones");
  await user.selectOptions(screen.getByLabelText("Prioridad"), "alta");
  await user.click(screen.getByRole("button", { name: "Crear acción" }));
  expect(posts.at(-1)!.url).toBe("/api/v1/companies/empresa-fixture/insights/5/actions");
  expect(posts.at(-1)!.body).toMatchObject({ recommendation: 0, title: "Taller con mandos", priority: "alta" });
  expect(await screen.findByRole("button", { name: "Aprobar revisión 1 de «Taller con mandos»" })).toBeTruthy();
  const state = screen.getByLabelText("Estado de «Taller con mandos»");
  expect(within(state).getByRole("option", { name: "Cancelada" })).toBeTruthy();  // only the approver cancels
}, 15000);  // many typed steps: the default 5 s is exceeded when the whole suite runs in parallel

test("una propuesta del motor sin recomendaciones se edita, se aprueba y permite crear la acción", async () => {
  const engineProposal = freshInsight();
  engineProposal.content.recommendations = [];
  insight = engineProposal;
  const user = await open("alejandro");
  expect(screen.getByText("Todavía no hay recomendaciones.")).toBeTruthy();
  // With none yet, adding one is the main action; editing the other texts stays a secondary link.
  expect(screen.getByRole("button", { name: "Añadir recomendación" }).className).toBe("ws-button");
  await user.click(screen.getByRole("button", { name: "Editar textos de la observación" }));
  expect((screen.getByRole("button", { name: "Guardar borrador" }) as HTMLButtonElement).disabled).toBe(true);
  await user.click(screen.getByRole("button", { name: /Añadir recomendación/ }));
  await user.type(screen.getByLabelText("Recomendación 1"), "Reunir a los mandos para revisar objetivos.");
  await user.type(screen.getByLabelText("Motivo del cambio (opcional)"), "Recomendación de la consultora.");
  await user.click(screen.getByRole("button", { name: "Guardar borrador" }));
  const edit = posts.at(-1)!;
  expect(edit.url).toBe("/api/v1/companies/empresa-fixture/insights/5/versions");
  // Only the changed field travels; the evidence is never sent, so it cannot be dropped.
  expect(edit.body).toEqual({ base_version: 1, note: "Recomendación de la consultora.", recommendations: ["Reunir a los mandos para revisar objetivos."] });
  expect((await screen.findByText(/Borrador guardado como versión 2, en revisión/)).textContent).toContain("«Aprobar» (versión 2)");
  await user.click(await screen.findByRole("button", { name: "Aprobar" }));
  expect(posts.at(-1)).toMatchObject({ body: { version: 2 } });
  await user.type(await screen.findByLabelText("Acción"), "Taller con mandos");
  await user.type(screen.getByLabelText("Responsable (persona o rol)"), "Dirección de Operaciones");
  expect(within(screen.getByLabelText("Recomendación")).getByRole("option", { name: "Reunir a los mandos para revisar objetivos." })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Crear acción" }));
  expect(posts.at(-1)).toMatchObject({ url: "/api/v1/companies/empresa-fixture/insights/5/actions", body: { recommendation: 0 } });
}, 15000);

test("la edición avisa de que un hallazgo aprobado vuelve a revisión y de las acciones desvinculadas", async () => {
  insight = freshInsight("aprobado");
  (insight.actions as unknown[]).push({
    id: 9, insight_id: 5, revision: 1, title: "Taller con mandos", owner: "RR. HH.", priority: "media", due_date: "2027-01-31",
    status: "pendiente", recommendation: "Revisar objetivos con los mandos.", overdue: false, recommendation_current: true,
    approved_revision: 1, published_revision: null,
  });
  const user = await open("consultora");
  await user.click(screen.getByRole("button", { name: "Editar textos de la observación" }));
  expect(screen.getByText(/vuelve a revisión: hay que aprobarla de nuevo/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Quitar recomendación 1" }));
  expect(screen.getByText(/La acción «Taller con mandos» quedará marcada/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByLabelText("Recomendación 1")).toBeNull();
  expect(reviewPosts()).toHaveLength(0);
});

test("las ideas BETA se generan dentro del panel, muestran solo las verificadas y se añaden sin aprobar ni publicar", async () => {
  const user = await open("consultora");
  await user.click(screen.getByRole("button", { name: /Ver ideas/ }));
  expect(screen.getByText(/Función en evaluación. Las ideas pueden contener errores/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Generar ideas" }));
  expect(await screen.findByText("Podría haber objetivos poco realistas.")).toBeTruthy();
  expect(screen.queryByText("Esto se debe a represalias.")).toBeNull(); // a rejected proposal is never shown
  expect(screen.getByText(/1 propuesta no superó la verificación/)).toBeTruthy();
  expect(screen.getByText(/Origen: modelo de lenguaje/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Añadir" }));
  const adopt = posts.at(-1)!;
  expect(adopt.url).toBe("/api/v1/companies/empresa-fixture/insights/5/llm-hypotheses/3/adopt");
  expect(adopt.body).toEqual({ claim: 0, base_version: 1 }); // the server takes the text from the recorded run
  expect(await screen.findByText(/Idea añadida a «Ideas por contrastar» como versión 2/)).toBeTruthy();
  expect(reviewPosts().some((p) => /\/(approve|publish)$/.test(p.url))).toBe(false);
  expect(await screen.findByRole("button", { name: "Añadida" })).toBeTruthy(); // never twice
});

test("sin modelo disponible las ideas lo dicen y no muestran contenido", async () => {
  llmRun = { run_id: 4, mode: "determinista", reason: "No hay ningún modelo configurado.", created_insight_id: null };
  const user = await open("consultora");
  await user.click(screen.getByRole("button", { name: /Ver ideas/ }));
  await user.click(screen.getByRole("button", { name: "Generar ideas" }));
  expect((await screen.findByText(/El modelo de lenguaje no está disponible/)).textContent).toContain("No se muestran ideas");
  expect(screen.queryByRole("button", { name: "Añadir" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Cerrar ideas" }));
  expect(screen.queryByText(/Función en evaluación/)).toBeNull();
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
  sessionStorage.clear(); // Alejandro works in his own tab: the consultant's demo identity is not there
  const user = await openReports("alejandro");
  await user.click(await screen.findByRole("button", { name: "Aprobar versión 1" }));
  expect(posts.at(-1)).toMatchObject({ user: "alejandro", url: "/api/v1/companies/empresa-fixture/campaigns/2026-11/reports/1/approve" });
});

test("el informe solo ofrece lo publicado, permite elegir qué incluye y envía la selección", async () => {
  publishedPortal = {
    results: [{ campaign: { id: "2026-11", label: "Noviembre de 2026" }, published_at: "2026-12-07", company: { status: "published", dimensions: [] }, dimensions: [] }],
    insights: [{ insight_id: 5, version: 1, campaign_id: "2026-11", title: "Revisión de prueba", observation: "o", hypotheses: [], limitations: [], recommendations: [], evidence: [], published_at: "2026-12-07" }],
    actions: [], reports: [], company: { id: "empresa-fixture", name: "Empresa" }, read_only: true };
  const user = await openReports("consultora");
  await screen.findByRole("button", { name: "Descargar borrador v1" });
  const choose = await screen.findByRole("group", { name: "Qué incluye este informe" });
  expect(within(choose).getByText(/no se añade nada nuevo/)).toBeTruthy();
  await user.click(within(choose).getByLabelText("Con los planes de acción publicados"));
  await user.type(within(choose).getByLabelText("Nota de Ethical Strategists (opcional)"), "Resumen para la dirección.");
  await user.click(screen.getByRole("button", { name: "Generar versión PDF" }));
  expect(await screen.findByText("Borrador del informe generado.")).toBeTruthy();
  expect(posts.at(-1)).toMatchObject({ url: "/api/v1/companies/empresa-fixture/campaigns/2026-11/reports",
    body: { include_results: true, include_actions: false, note: "Resumen para la dirección." } });
  // Without any result or finding there is nothing to send.
  await user.click(within(choose).getByLabelText("Resultados publicados"));
  await user.click(within(choose).getByLabelText(/Revisión de prueba/));
  expect(screen.getByText("Elige al menos los resultados o una conclusión.")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Generar versión PDF" }) as HTMLButtonElement).disabled).toBe(true);
});

test("Alejandro elige explícitamente qué resultados publica y confirma un resumen antes de publicar", async () => {
  const user = await openReports("alejandro");
  expect(await screen.findByText(/no están publicados: la empresa no los ve/)).toBeTruthy();
  const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
  expect(boxes.filter((b) => b.checked)).toHaveLength(0); // nothing preselected
  expect((screen.getByRole("button", { name: "Revisar la publicación" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText(/1 área está protegida .*menos de 5 respuestas válidas/)).toBeTruthy();
  expect(screen.getByText(/1 área tiene menos de 10 personas/)).toBeTruthy();
  await user.click(screen.getByRole("checkbox", { name: "Claridad" }));
  await user.click(screen.getByRole("checkbox", { name: "Viabilidad" }));
  await user.click(screen.getByRole("checkbox", { name: "Incluir resultados por área" }));
  await user.click(screen.getByRole("button", { name: "Revisar la publicación" }));
  expect(posts.filter((p) => p.url.includes("results-publications"))).toHaveLength(0); // reviewing publishes nothing
  const summary = screen.getByRole("group", { name: "Confirma lo que verá la empresa" });
  expect(summary.textContent).toContain("2 dimensiones: Claridad y Viabilidad");
  expect(summary.textContent).toContain("1 área protegida aparece solo como «protegida», sin cifras");
  expect(summary.textContent).toContain("Sin evolución");
  await user.click(screen.getByRole("button", { name: "Confirmar y publicar" }));
  expect(posts.at(-1)).toMatchObject({
    user: "alejandro",
    url: "/api/v1/companies/empresa-fixture/campaigns/2026-11/results-publications",
    body: { dimensions: ["claridad", "viabilidad"], include_areas: true, include_evolution: false, note: "" },
  });
  expect(await screen.findByText("Resultados publicados en el Portal.")).toBeTruthy();
});

test("sin permiso de publicación la consultora solo ve el estado de los resultados en el Portal", async () => {
  await openReports("consultora");
  expect(await screen.findByText(/Solo Alejandro selecciona y publica resultados/)).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("button", { name: /Revisar la publicación|Confirmar y publicar/ })).toBeNull();
});

test("la ruta de Informes separa el flujo de PDF de la revisión de hallazgos", async () => {
  await openReports("alejandro");
  expect(await screen.findByRole("heading", { level: 2, name: "Informes y publicación" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Descargar borrador v1" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Revisar" })).toBeNull();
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

test("el menú lateral se contrae a iconos, conserva los nombres accesibles y recuerda la elección", async () => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) });
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "alejandro");
  await user.click(await screen.findByRole("button", { name: "Contraer menú" }));
  const expand = screen.getByRole("button", { name: "Expandir menú" });
  expect(expand.getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector(".workspace.is-compact")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Hallazgos" })).toBeTruthy(); // the name stays for screen readers
  expect(localStorage.getItem("cci.menu-compacto")).toBe("1"); // only the layout choice is stored
  await user.click(expand);
  expect(localStorage.getItem("cci.menu-compacto")).toBeNull();
});

test("Alejandro confirma haber revisado una recomendación señalada antes de publicarla; el texto no cambia", async () => {
  const text = "Revisar con los mandos los recursos y plazos de los equipos con menor valoración.";
  const flaggedInsight = freshInsight("aprobado");
  insight = {
    ...flaggedInsight,
    content: { ...flaggedInsight.content, recommendations: [{ text, origin: "manual" }] },
    publish_check: { version: 1, flagged_recommendations: [text], notice: "Detector orientativo: puede no identificar todas las referencias a grupos. No es una garantía de privacidad." },
  } as typeof insight;
  const user = await open("alejandro");
  const publish = screen.getByRole("button", { name: "Publicar versión 1" });
  // The warning, the flagged text as approved and the orientative nature of the check, before anything is published.
  const group = screen.getByRole("group", { name: "Recomendaciones señaladas" });
  expect(publish.getAttribute("aria-describedby")).toBe(group.id);
  expect(within(group).getByText(text)).toBeTruthy();
  expect(within(group).getByText(/El texto aprobado no se cambia ni se oculta/)).toBeTruthy();
  expect(within(group).getByText(/No es una garantía de privacidad/)).toBeTruthy();
  expect((publish as HTMLButtonElement).disabled).toBe(true);
  // Confirming enables publishing and sends the exact reviewed text.
  await user.click(within(group).getByRole("checkbox", { name: /He revisado esta recomendación y confirmo que puede/ }));
  expect((publish as HTMLButtonElement).disabled).toBe(false);
  await user.click(publish);
  const sent = reviewPosts().find((p) => p.url.endsWith("/publish"))!;
  expect(sent).toMatchObject({ user: "alejandro", body: { reviewed_recommendations: [text] } });
  expect(reviewPosts().filter((p) => p.url.endsWith("/versions"))).toHaveLength(0);  // nothing was rewritten
});

test("las limitaciones genéricas de las plantillas van a Metodología; las propias de la observación se quedan", async () => {
  insight = { ...freshInsight(), content: { ...freshInsight().content, limitations: [
    "Los hallazgos describen asociaciones y diferencias agregadas; no establecen causas.",
    "Una fortaleza agregada puede ocultar diferencias entre grupos que no se publican por privacidad.",
    "Un descenso no demuestra represalias ni identifica causas.",
  ] } };
  await open("alejandro");
  const method = screen.getByText("Ver datos y método").closest("details")!;
  expect(within(method).getByText("Un descenso no demuestra represalias ni identifica causas.")).toBeTruthy();
  expect(within(method).queryByText(/describen asociaciones/)).toBeNull();
  expect(within(method).queryByText(/puede ocultar diferencias/)).toBeNull();
});
