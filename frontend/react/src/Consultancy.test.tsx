// @vitest-environment jsdom
// Consultancy view loaded from the API (add-consultancy-mvp 1.5), with fixtures instead of the real dataset.
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import Login from "./Login";
import results from "./fixtures/campaign-results.json";
import { signIn } from "./testAuth";
import { campaignName } from "./workspaceContext";
import { suggestedMonth } from "./surveys";
import { questionnaire } from "./pulseData";

const users = [
  { id: "consultora", label: "Consultora de prueba", role: "consultor", permissions: [] as string[] },
  { id: "corporativo-otra", label: "Contacto de otra empresa", role: "corporativo" },
  // The API still lists employees (the public Pulse practice uses one); the access screen must not.
  { id: "empleado", label: "Persona empleada de prueba", role: "empleado" },
];
const routes: Record<string, (user: string | null) => [number, unknown]> = {
  "/api/v1/demo-users": () => [200, users],
  "/api/v1/companies": (user) => [200, user === "consultora" ? [{ id: "empresa-fixture", name: "Empresa de prueba", origin: "pulse_simulated" }] : []],
  "/api/v1/companies/empresa-fixture/campaigns": (user) =>
    user === "consultora" ? [200, [{ id: "2026-01", label: "Enero de 2026", questionnaire_version: "pulse-v2", status: "cerrada" }]] : [404, {}],
  "/api/v1/companies/empresa-fixture/campaigns/2026-01/results": (user) => (user === "consultora" ? [200, results] : [404, {}]),
  "/api/v1/companies/empresa-fixture/evolution": (user) =>
    user === "consultora" ? [200, { status: "not_comparable", reason: "Comparación de prueba (fixture).", campaigns: [] }] : [404, {}],
};
const calls: { url: string; user: string | null }[] = [];

beforeEach(() => {
  location.hash = "#/consultoria";
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const user = (init?.headers as Record<string, string> | undefined)?.["X-Demo-User"] ?? null;
    calls.push({ url, user });
    const route = routes[url];
    const [status, body] = route ? route(user) : [404, {}];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = "";
});

// Cartera → company summary → analysis of its latest survey.
async function openCampaign(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("link", { name: /^Ver resumen de Empresa de prueba/ }));
  await screen.findByRole("heading", { level: 2, name: "Resumen de Empresa de prueba" });
  await user.click(await screen.findByRole("link", { name: /^Analizar la encuesta de enero de 2026/ }));
}

test("el resumen de empresa presenta la evolución, la última encuesta y lo que requiere atención, en ese orden", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await user.click(await screen.findByRole("link", { name: /^Ver resumen de Empresa de prueba/ }));
  expect(location.hash).toBe("#/consultoria/empresa-fixture");
  await screen.findByRole("heading", { level: 2, name: "Resumen de Empresa de prueba" });
  const order = [...document.querySelectorAll(".workspace-content h3")].map((h) => h.textContent);
  expect(order.slice(0, 3)).toEqual(["Evolución entre campañas", "Última encuesta: enero de 2026", "Requiere atención"]);
  expect(await screen.findByText("Comparación de prueba (fixture).")).toBeTruthy();
  const next = screen.getByRole("navigation", { name: "Continuar el trabajo" });
  expect(within(next).getByRole("link", { name: /Informes y publicación/ }).getAttribute("href")).toBe("#/consultoria/empresa-fixture/2026-01/informes");
}, 20000);

// A stateful fake of the campaign lifecycle: draft → personalised → open with its link.
function campaignServer(initial: Partial<{ status: string; label: string; welcome: string; closes_on: string | null; custom_questions: { id: string; text: string; kind: string }[]; base_changes: Record<string, string | null>; link_code: string | null; versions: { version: number; published_at: string }[] }> = {}) {
  const state = { status: "", label: "", welcome: "", closes_on: null as string | null, link_code: null as string | null, ...initial };
  const sent: { method: string; url: string; body: unknown; user: string | null }[] = [];
  const settings = () => ({ id: "2027-03", questionnaire_version: "pulse-v2", ...state, link_code: state.status === "abierta" ? state.link_code : null,
    privacy_notice: "No pedimos tu nombre y no guardamos quién responde ni cuándo. Junto a tus respuestas solo se guarda el área que elijas, para comparar resultados." });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const user = (init?.headers as Record<string, string> | undefined)?.["X-Demo-User"] ?? null;
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, user });
    sent.push({ method, url, body, user });
    const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    const base = "/api/v1/companies/empresa-fixture/campaigns";
    if (url === base && method === "GET") {
      const closed = { id: "2026-01", label: "Enero de 2026", questionnaire_version: "pulse-v2", status: "cerrada" };
      return reply(200, state.status ? [closed, { id: "2027-03", label: state.label, questionnaire_version: "pulse-v2", status: state.status }] : [closed]);
    }
    if (url === base && method === "POST") return (Object.assign(state, { status: "borrador", label: body.label }), reply(201, settings()));
    if (url === `${base}/2027-03/settings` && method === "GET") return reply(200, settings());
    if (url === `${base}/2027-03/settings` && method === "PUT") {
      const own = body.custom_questions?.map((q: { text: string; kind: string }, i: number) => ({ id: `E${i + 1}`, ...q }));
      // An open campaign publishes its next version when the edited one is still the latest.
      const versions = (state as { versions?: { version: number; published_at: string }[] }).versions;
      if (state.status === "abierta" && versions) {
        if (body.expected_version !== versions.at(-1)!.version) return reply(409, { error: "Se ha publicado otra versión." });
        versions.push({ version: versions.length + 1, published_at: "2027-03-12T10:00:00Z" });
      }
      const { expected_version: _, ...content } = body;
      return (Object.assign(state, content, own ? { custom_questions: own } : {}), reply(200, settings()));
    }
    if (url === `${base}/2027-03/custom-results`) return reply(200, {
      minimum: 5,
      questions: [
        { id: "E1", text: "¿Conoces el protocolo?", kind: "escala", protected: false, valid: 12, strength: 75, dont_know: 8 },
        { id: "E2", text: "¿Qué formación quieres?", kind: "abierta", protected: true },
      ],
    });
    if (url === `${base}/2027-03/open`) return (Object.assign(state, { status: "abierta", link_code: "codigo-de-prueba-123456" }), reply(200, settings()));
    if (url === `${base}/2027-03/link`) return (Object.assign(state, { link_code: state.link_code ?? "codigo-generado-654321" }), reply(200, settings()));
    if (url === "/api/v1/companies/empresa-fixture/logo") {
      if (method === "PUT") logoState.logo = body.data_url;
      if (method === "DELETE") return (logoState.logo = null, new Response(null, { status: 204 }));
      return reply(200, { logo: logoState.logo });
    }
    const route = routes[url];
    const [status, data] = route ? route(user) : [404, {}];
    return reply(status, data);
  });
  return sent;
}
const logoState: { logo: string | null } = { logo: null };

test("la consultora sube el logo de la empresa: se ve en la vista previa y se puede quitar (REQ-29)", async () => {
  logoState.logo = null;
  const sent = campaignServer({ status: "borrador", label: "Marzo de 2027" });
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas/2027-03";
  await screen.findByRole("heading", { level: 3, name: "Personaliza la encuesta" });
  expect(screen.getByText(/Sin logo: la encuesta muestra solo el nombre/)).toBeTruthy();
  const input = screen.getByLabelText("Subir logo") as HTMLInputElement;
  // A format the server would refuse is stopped before sending.
  await userEvent.setup({ applyAccept: false }).upload(input, new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }));
  expect((await screen.findByRole("alert")).textContent).toContain("PNG, JPEG o WebP");
  expect(sent.some((s) => s.method === "PUT" && s.url.endsWith("/logo"))).toBe(false);
  await user.upload(input, new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "logo.png", { type: "image/png" }));
  expect(await screen.findByText(/Logo guardado/)).toBeTruthy();
  const put = sent.find((s) => s.method === "PUT" && s.url.endsWith("/logo"));
  expect((put?.body as { data_url: string }).data_url).toMatch(/^data:image\/png;base64,/);
  const preview = screen.getByRole("region", { name: "Cuestionario en vista previa" });
  expect(within(preview).getByRole("img", { name: /^Logo de / }).getAttribute("src")).toMatch(/^data:image\/png/);
  await user.click(screen.getByRole("button", { name: "Quitar logo" }));
  expect(await screen.findByText("Logo quitado.")).toBeTruthy();
  expect(within(preview).queryByRole("img", { name: /^Logo de / })).toBeNull();
}, 30000);

test("la consultora cambia o quita preguntas base y ve, antes de abrir, qué queda fuera de los indicadores", async () => {
  const sent = campaignServer({ status: "borrador", label: "Marzo de 2027" });
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas/2027-03";
  await screen.findByRole("heading", { level: 3, name: "Personaliza la encuesta" });
  await user.click(within(screen.getByRole("navigation", { name: "Partes de la encuesta" })).getByRole("button", { name: /Encuesta/ }));
  await user.click(screen.getByText("Revisar o cambiar las 12 preguntas base"));
  const reworded = "Tengo el tiempo y los medios para cumplir las normas en mi trabajo.";
  const p06 = screen.getByLabelText(/^P06/) as HTMLTextAreaElement;
  await user.clear(p06);
  await user.click(p06);
  await user.paste(reworded);
  await user.click(screen.getByRole("button", { name: "Quitar P11" }));
  // Before saving: the block says it has changes and what will be left out, in text.
  expect(screen.getByRole("heading", { level: 4, name: /Preguntas base.*Sin guardar/ })).toBeTruthy();
  const notice = screen.getByText(/Fuera de los indicadores y de la comparación entre campañas/).closest("[role=note]")!;
  expect(notice.textContent).toContain("P06 (modificada), P11 (quitada)");
  expect(notice.textContent).toContain("Viabilidad, Sancionabilidad");
  expect(screen.getByLabelText(/^P06.*modificada/)).toBeTruthy();
  // The preview follows: 11 base questions and the rewritten wording.
  const preview = screen.getByRole("region", { name: "Cuestionario en vista previa" });
  for (const radio of within(preview).getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(within(preview).getByRole("button", { name: "Siguiente" }));
  expect(within(preview).getByRole("group", { name: reworded })).toBeTruthy();
  // Each part keeps one official question at least.
  for (const id of ["P01", "P02", "P03"]) await user.click(screen.getByRole("button", { name: `Quitar ${id}` }));
  expect(screen.queryByRole("button", { name: "Quitar P04" })).toBeNull();
  expect(screen.getByText(/Es la última pregunta de la parte 1/)).toBeTruthy();
  for (const id of ["P01", "P02", "P03"]) await user.click(screen.getByRole("button", { name: `Volver a incluir ${id}` }));
  await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(await screen.findByText("Cambios guardados.")).toBeTruthy();
  expect(sent.find((s) => s.method === "PUT")?.body).toEqual({ base_changes: { P06: reworded, P11: null } });
  // Review and send repeat it before the campaign opens.
  await user.click(within(screen.getByRole("navigation", { name: "Pasos de la campaña" })).getByRole("button", { name: /Revisa/ }));
  expect(screen.getByText("1 modificada y 1 quitada")).toBeTruthy();
  expect(screen.getByText(/Fuera de los indicadores y de la comparación entre campañas/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /Continuar: enviar/ }));
  expect(screen.getByText(/Fuera de los indicadores y de la comparación entre campañas/)).toBeTruthy();
}, 30000);

test("con la encuesta abierta, guardar publica una versión nueva tras confirmarlo", async () => {
  const sent = campaignServer({ status: "abierta", label: "Marzo de 2027", link_code: "codigo-de-prueba-123456",
    versions: [{ version: 1, published_at: "2027-03-01T09:00:00Z" }] });
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas/2027-03";
  await user.click(await screen.findByRole("button", { name: /Configuración/ }));
  expect(screen.getByText(/Encuesta abierta · versión 1\./)).toBeTruthy();
  expect(screen.getByText(/Quien ya empezó termina con la versión que vio/)).toBeTruthy();
  await user.type(screen.getByLabelText("Mensaje de bienvenida (opcional)"), "Gracias por participar.");
  await user.click(screen.getByRole("button", { name: "Publicar versión 2" }));
  // Nothing is sent before confirming.
  expect(sent.some((s) => s.method === "PUT")).toBe(false);
  const confirm = screen.getByRole("group", { name: "Confirmar nueva versión" });
  expect(confirm.textContent).toContain("quien ya empezó termina con la versión 1");
  await user.click(within(confirm).getByRole("button", { name: "Sí, publicar la versión 2" }));
  expect(await screen.findByText("Versión 2 publicada: el enlace ya la muestra.")).toBeTruthy();
  expect(sent.find((s) => s.method === "PUT")?.body).toEqual({ welcome: "Gracias por participar.", expected_version: 1 });
  expect(await screen.findByText(/Encuesta abierta · versión 2\./)).toBeTruthy();
}, 30000);

test("la consultora crea la encuesta, la personaliza, la previsualiza y la abre con enlace y QR", async () => {
  // Only the date is fixed (March 2027), so «Crear encuesta» suggests that month.
  vi.useFakeTimers({ now: new Date("2027-03-10T10:00:00"), toFake: ["Date"] });
  const sent = campaignServer();
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas";
  // «Crear encuesta» creates the draft right away and opens it on «Personaliza».
  await user.click(await screen.findByRole("button", { name: "Crear encuesta" }));
  expect(await screen.findByRole("heading", { level: 3, name: "Marzo de 2027" })).toBeTruthy();
  expect(location.hash).toBe("#/consultoria/empresa-fixture/campanas/2027-03");
  expect(sent.find((s) => s.method === "POST")?.body).toEqual({ id: "2027-03", label: "Marzo de 2027" });
  expect(screen.getByRole("heading", { level: 3, name: "Personaliza la encuesta" })).toBeTruthy();
  expect(screen.getByText("Todos los cambios están guardados.")).toBeTruthy();
  // Steps on the left, starting on personalising; the live preview on the right.
  const steps = screen.getByRole("navigation", { name: "Pasos de la campaña" });
  expect(within(steps).getByRole("button", { name: /Personaliza/ }).getAttribute("aria-current")).toBe("step");
  // Personalising goes in the staff's order: welcome, survey, closing; it starts on the welcome.
  const phaseNav = screen.getByRole("navigation", { name: "Partes de la encuesta" });
  expect(within(phaseNav).getAllByRole("button").map((b) => b.querySelector("strong")?.textContent)).toEqual(["Bienvenida", "Encuesta", "Cierre"]);
  expect(within(phaseNav).getByRole("button", { name: /Bienvenida/ }).getAttribute("aria-current")).toBe("step");
  expect(screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent?.replace(/^\d+ /, ""))).toEqual(["Datos", "Mensaje de bienvenida", "Propósito", "Privacidad"]);
  // The privacy notice is fixed: read here and shown in the preview exactly as the staff reads it.
  const preview = screen.getByRole("region", { name: "Cuestionario en vista previa" });
  expect(screen.getAllByText(/No pedimos tu nombre y no guardamos quién responde ni cuándo/)).toHaveLength(2);
  expect(within(preview).getByText(/No pedimos tu nombre/)).toBeTruthy();
  await user.type(screen.getByLabelText("Nombre de la encuesta"), " · Pulse");
  // Each block and its phase say when they have changes not saved, and so does the save bar.
  expect(screen.getByRole("heading", { level: 4, name: /Datos.*Sin guardar/ })).toBeTruthy();
  expect(within(phaseNav).getByRole("button", { name: /Bienvenida.*Sin guardar/ })).toBeTruthy();
  expect(screen.getByText(/Cambios sin guardar en Bienvenida\./)).toBeTruthy();
  await user.type(screen.getByLabelText("Mensaje de bienvenida (opcional)"), "Gracias por participar.");
  const intro = screen.getByLabelText("Propósito de la encuesta") as HTMLTextAreaElement;
  expect(intro.value).toBe(questionnaire.introduction);
  await user.clear(intro);
  await user.click(intro);
  await user.paste("Cinco minutos para mejorar juntos.");
  // The preview follows what is typed, before saving.
  expect(within(preview).getByText("Cinco minutos para mejorar juntos.")).toBeTruthy();
  expect(within(preview).getByText(/Vista previa para la consultora: sin envío ni almacenamiento/)).toBeTruthy();
  expect(screen.getByText(/No se editan la escala de respuesta del Pulse pulse-v2/)).toBeTruthy();
  // The draft cannot be sent with unsaved changes.
  await user.click(within(steps).getByRole("button", { name: /Envía/ }));
  expect((screen.getByRole("button", { name: "Abrir campaña y generar enlace" }) as HTMLButtonElement).disabled).toBe(true);
  await user.click(within(steps).getByRole("button", { name: /Personaliza/ }));
  expect((screen.getByLabelText("Propósito de la encuesta") as HTMLTextAreaElement).value).toBe("Cinco minutos para mejorar juntos.");
  // The closing: the thanks, then the fixed confirmation; the preview opens on the closing screen.
  await user.click(within(screen.getByRole("navigation", { name: "Partes de la encuesta" })).getByRole("button", { name: /Cierre/ }));
  await user.type(screen.getByLabelText("Agradecimiento, tras enviar (opcional)"), "¡Mil gracias!");
  const closing = screen.getByRole("region", { name: "Cuestionario en vista previa" });
  expect(within(closing).getByRole("heading", { name: "Gracias por tu respuesta" })).toBeTruthy();
  expect(within(closing).getByText("¡Mil gracias!")).toBeTruthy();
  expect(within(closing).getByText(/Ya puedes cerrar esta página/)).toBeTruthy();
  expect(within(closing).getByText(/Vista previa para la consultora/)).toBeTruthy(); // still marked as a preview
  expect(screen.getByText(/Cambios sin guardar en Bienvenida, Cierre\./)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(await screen.findByText("Cambios guardados.")).toBeTruthy();
  expect(sent.find((s) => s.method === "PUT")?.body).toEqual({ label: "Marzo de 2027 · Pulse", welcome: "Gracias por participar.", introduction: "Cinco minutos para mejorar juntos.", thanks: "¡Mil gracias!" });
  // After saving, the editor stays on the same phase.
  expect(within(screen.getByRole("navigation", { name: "Partes de la encuesta" })).getByRole("button", { name: /Cierre/ }).getAttribute("aria-current")).toBe("step");
  expect(screen.getByText("Todos los cambios están guardados.")).toBeTruthy();
  // Review, then send: opening asks for confirmation, then shows the link and its QR.
  await user.click(screen.getByRole("button", { name: /Continuar: revisar/ }));
  expect(await screen.findByRole("heading", { level: 3, name: "Revisa lo que verá la plantilla" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /Continuar: enviar/ }));
  await user.click(screen.getByRole("button", { name: "Abrir campaña y generar enlace" }));
  expect(sent.some((s) => s.url.endsWith("/open"))).toBe(false);
  await user.click(screen.getByRole("button", { name: "Sí, abrir y generar el enlace" }));
  const link = (await screen.findByLabelText("Enlace de la encuesta")) as HTMLInputElement;
  expect(link.value).toMatch(/#\/encuesta\/codigo-de-prueba-123456$/);
  expect(await screen.findByRole("img", { name: /Código QR que abre la encuesta de marzo de 2027/ })).toBeTruthy();
  // The email is drafted in the consultant's own mail program: no recipient, the welcome and the link.
  const mail = new URL(screen.getByRole("link", { name: "Preparar correo con el enlace" }).getAttribute("href") ?? "");
  expect(mail.protocol).toBe("mailto:");
  expect(mail.pathname).toBe("");
  expect(mail.searchParams.get("subject")).toBe("Encuesta Pulse · Marzo de 2027 · Pulse");
  expect(mail.searchParams.get("body")).toContain("Gracias por participar.");
  expect(mail.searchParams.get("body")).toContain(link.value);
  expect(screen.getByText(/cualquiera con el enlace puede responder, también más de una vez/)).toBeTruthy();
  expect(screen.queryByLabelText("Nombre de la encuesta")).toBeNull();
  expect(sent.some((s) => s.url.startsWith("/api/v1/pulse"))).toBe(false);
  vi.useRealTimers();
}, 20000);

test("con una encuesta abierta, «Crear encuesta» explica la regla en un diálogo accesible y no crea nada", async () => {
  const sent = campaignServer({ status: "abierta", label: "Diciembre de 2026" });
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas";
  const create = await screen.findByRole("button", { name: "Crear encuesta" });
  await waitFor(() => expect(create.getAttribute("aria-haspopup")).toBe("dialog"));
  expect(screen.queryByText(/Solo puede haber una encuesta en curso/)).toBeNull(); // no fixed notice on the page
  await user.click(create);
  const dialog = screen.getByRole("dialog", { name: "Ya hay una encuesta abierta" });
  expect(dialog.getAttribute("aria-modal")).toBe("true");
  expect(within(dialog).getByText("Solo puede haber una encuesta en curso por empresa y la de diciembre de 2026 está abierta: ciérrala antes de crear otra.")).toBeTruthy();
  const open = within(dialog).getByRole("link", { name: "Ver encuesta abierta" });
  expect(open.getAttribute("href")).toBe("#/consultoria/empresa-fixture/campanas/2027-03");
  // Keyboard: the focus starts inside, Tab stays inside, Escape closes and returns to the button.
  expect(document.activeElement).toBe(open);
  await user.tab();
  expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Volver" }));
  await user.tab();
  expect(document.activeElement).toBe(open);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(create);
  await user.click(create);
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Volver" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent.some((s) => s.method === "POST")).toBe(false);
});

test("sin empresa elegida, «Crear encuesta» pide la empresa de la cartera y abre el borrador en «Personaliza»", async () => {
  vi.useFakeTimers({ now: new Date("2027-03-10T10:00:00"), toFake: ["Date"] });
  try {
    const sent = campaignServer();
    const user = userEvent.setup();
    render(<App />);
    await signIn(user, "consultora");
    location.hash = "#/consultoria/cartera/campanas";
    const create = await screen.findByRole("button", { name: "Crear encuesta" });
    expect(create.getAttribute("aria-expanded")).toBe("false");
    await user.click(create);
    const company = screen.getByRole("combobox", { name: "Empresa" }) as HTMLSelectElement;
    expect([...company.options].map((o) => o.textContent)).toEqual(["Elige una empresa de tu cartera", "Empresa de prueba"]);
    await user.click(await screen.findByRole("button", { name: "Crear el borrador" }));
    expect(await screen.findByRole("heading", { level: 3, name: "Personaliza la encuesta" })).toBeTruthy();
    expect(location.hash).toBe("#/consultoria/empresa-fixture/campanas/2027-03");
    expect(sent.filter((s) => s.method === "POST").map((s) => s.user)).toEqual(["consultora"]);
  } finally {
    vi.useRealTimers();
  }
});

test("el mes que propone una encuesta nueva es el actual o el siguiente libre", () => {
  const c = (id: string) => ({ id, label: id, questionnaire_version: "pulse-v2", status: "cerrada" });
  const today = new Date("2026-12-12T10:00:00");
  expect(suggestedMonth([], today)).toBe("2026-12");
  expect(suggestedMonth([c("2026-10")], today)).toBe("2026-12");
  expect(suggestedMonth([c("2026-12")], today)).toBe("2027-01");
  expect(suggestedMonth([c("2027-01"), c("2026-11")], today)).toBe("2027-02");
});

test("la consultora añade preguntas propias: se ven en la vista previa al escribirlas y se guardan con la campaña", async () => {
  const sent = campaignServer({ status: "borrador", label: "Marzo de 2027" });
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas/2027-03";
  await screen.findByRole("heading", { level: 3, name: "Personaliza la encuesta" });
  await user.click(within(screen.getByRole("navigation", { name: "Partes de la encuesta" })).getByRole("button", { name: /Encuesta/ }));
  expect(screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent?.replace(/^\d+ /, ""))).toEqual(
    ["Recorrido de la plantilla", "Área", "Preguntas base · Pulse pulse-v2", "Pregunta abierta", "Preguntas propias de Empresa de prueba"]);
  expect(screen.getByText(/Se muestran en el último paso y no cuentan en los indicadores, la evolución ni los hallazgos/)).toBeTruthy();
  expect(screen.getByText("12 preguntas base + 1 abierta opcional · 6 pantallas")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Añadir pregunta propia" }));
  await user.click(screen.getByLabelText("Pregunta propia 1"));
  await user.paste("¿Conoces el protocolo de regalos?");
  await user.click(screen.getByRole("button", { name: "Añadir pregunta propia" }));
  await user.click(screen.getByLabelText("Pregunta propia 2"));
  await user.paste("¿Qué formación quieres?");
  await user.selectOptions(screen.getByLabelText("Tipo de la pregunta 2"), "abierta");
  // The journey follows the configuration: the own questions join the last step.
  expect(screen.getByText("12 preguntas base + 2 propias + 1 abierta opcional · 6 pantallas")).toBeTruthy();
  expect(screen.getByText("2 preguntas propias y la pregunta abierta (opcional)")).toBeTruthy();
  // The preview opens on the first part and walks the staff journey: the own questions after the official twelve.
  const preview = screen.getByRole("region", { name: "Cuestionario en vista previa" });
  expect(within(preview).getByRole("heading", { name: "Parte 1 de 3" })).toBeTruthy();
  for (let block = 0; block < 3; block++) {
    for (const radio of within(preview).getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
    await user.click(within(preview).getByRole("button", { name: /^(Siguiente|Revisar y enviar)$/ }));
  }
  expect(within(preview).getByRole("group", { name: "¿Conoces el protocolo de regalos?" })).toBeTruthy();
  expect(within(preview).getByLabelText("¿Qué formación quieres? (Opcional)")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(await screen.findByText("Cambios guardados.")).toBeTruthy();
  expect(sent.find((s) => s.method === "PUT")?.body).toEqual({
    custom_questions: [{ text: "¿Conoces el protocolo de regalos?", kind: "escala" }, { text: "¿Qué formación quieres?", kind: "abierta" }],
  });
  expect(sent.some((s) => s.url.startsWith("/api/v1/pulse"))).toBe(false);
}, 30000);

test("una campaña cerrada muestra sus preguntas propias solo agregadas y protegidas", async () => {
  campaignServer({ status: "cerrada", label: "Marzo de 2027", custom_questions: [
    { id: "E1", text: "¿Conoces el protocolo?", kind: "escala" },
    { id: "E2", text: "¿Qué formación quieres?", kind: "abierta" },
  ] });
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas/2027-03";
  const table = await screen.findByRole("region", { name: "Resultados de las preguntas propias" });
  // Its configuration is only read: no editor, and it says why.
  const sections = screen.getByRole("navigation", { name: "Secciones de la campaña" });
  await user.click(within(sections).getByRole("button", { name: /Configuración/ }));
  expect(screen.getByRole("heading", { level: 3, name: "Configuración de la encuesta" })).toBeTruthy();
  expect(screen.getByText(/La encuesta está cerrada: su configuración ya no se puede modificar/)).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull();
  expect(screen.getByText("¿Conoces el protocolo?")).toBeTruthy();
  await user.click(within(sections).getByRole("button", { name: /Resultados/ }));
  await screen.findByRole("region", { name: "Resultados de las preguntas propias" });
  expect(within(table).getByText(/Fortaleza 75 %/)).toBeTruthy();
  expect(within(table).getByText("Protegida: menos de 5 respuestas")).toBeTruthy();
  expect(screen.getByText(/sin desglose por área/)).toBeTruthy();
});

test("una campaña abierta sin enlace lo genera a petición, también desde la antigua URL de vista previa", async () => {
  const sent = campaignServer({ status: "abierta", label: "Diciembre de 2026" });
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas/2027-03/vista-previa";
  expect(await screen.findByRole("heading", { level: 3, name: "Diciembre de 2026" })).toBeTruthy();
  expect(screen.queryByLabelText("Enlace de la encuesta")).toBeNull();
  expect(sent.some((s) => s.url.endsWith("/link"))).toBe(false);
  await user.click(screen.getByRole("button", { name: "Generar enlace y QR" }));
  const link = (await screen.findByLabelText("Enlace de la encuesta")) as HTMLInputElement;
  expect(link.value).toMatch(/#\/encuesta\/codigo-generado-654321$/);
  expect(await screen.findByText(/Enlace generado/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Preparar correo con el enlace" })).toBeTruthy();
  expect(sent.filter((s) => s.url.endsWith("/link")).every((s) => s.method === "POST" && s.user === "consultora")).toBe(true);
});

test("el enlace anónimo abre solo el Pulse de su campaña y responde sin ninguna identidad", async () => {
  const pulse = { company: { name: "Empresa de prueba" }, campaign: { id: "2027-03", label: "Marzo de 2027" }, welcome: "Gracias por participar.", closes_on: "2099-03-31", introduction: "Cinco minutos para mejorar juntos.", questionnaire_version: "pulse-v2", areas: [{ id: "a", label: "Área A" }], notice: "Respuesta anónima." };
  const sent: { url: string; user: string | null; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const user = (init?.headers as Record<string, string> | undefined)?.["X-Demo-User"] ?? null;
    sent.push({ url, user, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url === "/api/v1/pulse/link/codigo-valido") return new Response(JSON.stringify(pulse), { status: 200 });
    return new Response(JSON.stringify({ error: "Este enlace no corresponde a ninguna campaña abierta." }), { status: 404 });
  });
  location.hash = "#/encuesta/codigo-valido";
  render(<App />);
  expect(await screen.findByText("Gracias por participar.")).toBeTruthy();
  expect(screen.getByText(/Puedes responder hasta el 31 de marzo de 2099/)).toBeTruthy();
  // The staff sees the introduction the consultancy wrote, not the official one.
  expect(screen.getByText("Cinco minutos para mejorar juntos.")).toBeTruthy();
  expect(screen.queryByText(questionnaire.introduction)).toBeNull();
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.queryByText(/Modo práctica/)).toBeNull();
  expect(sent.every((s) => s.user === null)).toBe(true);
  cleanup();
  location.hash = "#/encuesta/codigo-caducado";
  render(<App />);
  expect(await screen.findByRole("heading", { name: "Encuesta no disponible" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Empezar la encuesta/ })).toBeNull();
});

test("la consultora navega de su cartera a los resultados de una campaña servidos por la API", async () => {
  const user = userEvent.setup();
  render(<App />);
  expect(await screen.findByText("Acceso sin contraseña. No utilices datos reales.")).toBeTruthy();
  await signIn(user, "consultora");
  await openCampaign(user);
  expect(location.hash).toBe("#/consultoria/empresa-fixture/2026-01");
  expect(await screen.findByRole("heading", { level: 2, name: "El pulso de la cultura" })).toBeTruthy();
  await user.click(screen.getByText("Detalle por población, pregunta y metodología"));
  expect(screen.getByText(/Cuestionario pulse-v2\. Calculado y protegido en el servidor/)).toBeTruthy(); // the version stays in the details
  await user.selectOptions(screen.getByLabelText("Población del indicador"), "fixture-b");
  expect(screen.getByRole("status").textContent).toContain("menos de 5 respuestas");
  expect(screen.getByText(/menos de 10 personas en\s+plantilla/)).toBeTruthy();
  const companyCalls = calls.filter((c) => c.url.startsWith("/api/v1/companies"));
  expect(companyCalls.every((c) => c.user === "consultora")).toBe(true);
  await user.click(screen.getByRole("link", { name: "Empresas" }));
  expect(location.hash).toBe("#/consultoria");
});

test("una identidad sin acceso no ve datos y la denegación del servidor se muestra", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "corporativo-otra");
  expect(await screen.findByText("Esta identidad no tiene empresas disponibles.")).toBeTruthy();
  location.hash = "#/consultoria/empresa-fixture/2026-01";
  expect((await screen.findByRole("alert")).textContent).toContain("no pertenece a tu empresa");
  expect(screen.queryByText(/Fortaleza/)).toBeNull();
});

test("al cambiar de identidad se retiran los datos de la cartera anterior", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  expect((await screen.findAllByText("Empresa de prueba")).length).toBeGreaterThan(0);
  await user.click(document.querySelector<HTMLButtonElement>(".workspace-user-button")!);
  // The internal menu uses the same names and the same no-password warning as the access screen.
  const menu = document.getElementById("workspace-user-menu")!;
  expect(within(menu).getByText("Acceso sin contraseña. No utilices datos reales.")).toBeTruthy();
  expect(within(menu).getByRole("option", { name: "Contacto de otra empresa" })).toBeTruthy();
  expect(menu.textContent).not.toMatch(/Identidad de demostración|Usuario ficticio|autenticación de producción/);
  await user.selectOptions(screen.getByLabelText("Cambiar de perfil"), "corporativo-otra");
  expect(screen.queryAllByText("Empresa de prueba")).toHaveLength(0);
  await vi.waitFor(() => expect(calls.some((c) => c.url === "/api/v1/companies" && c.user === "corporativo-otra")).toBe(true));
  expect(screen.queryAllByText("Empresa de prueba")).toHaveLength(0);
});

test("si la API no responde se indica cómo arrancarla", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("network");
  });
  render(<App />);
  expect((await screen.findByRole("alert")).textContent).toContain("uv run cci api");
});

test("la ruta de evolución carga la comparación desde la API y no la confunde con una campaña", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/evolucion";
  expect((await screen.findByText("Comparación de prueba (fixture).")).textContent).toBeTruthy();
  expect(calls.some((c) => c.url.endsWith("/evolution") && c.user === "consultora")).toBe(true);
  expect(calls.some((c) => c.url.includes("/campaigns/evolucion"))).toBe(false);
});

test("Alejandro analiza la campaña con el Copilot a un clic y la revisión en «Requiere atención» (8.1)", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await openCampaign(user);
  await screen.findByRole("heading", { level: 2, name: "El pulso de la cultura" });
  const attention = screen.getByRole("navigation", { name: "Requiere atención" });
  expect(within(attention).getByRole("link", { name: /Revisar hallazgos/ }).getAttribute("href")).toBe("#/consultoria/empresa-fixture/2026-01/revision");
  expect(screen.getByRole("group", { name: "Contexto del análisis" }).textContent).toContain("Campaña cerrada");
  await user.click(screen.getByRole("button", { name: /Copilot IA/ }));
  const drawer = await screen.findByRole("complementary", { name: "Copilot IA" });
  expect(drawer.textContent).toContain("Las cifras se copian de la última publicación");
  expect(screen.getByRole("heading", { level: 2, name: "El pulso de la cultura" })).toBeTruthy();
}, 15000);

test("la bienvenida solo muestra el logotipo y Dot; ninguna foto en el inicio (8.1)", async () => {
  location.hash = "#/resumen";
  render(<App />);
  // The Pulse section stays mounted but hidden; only visible photos count.
  expect([...document.querySelectorAll("figure.editorial-photo")].filter((f) => !f.closest("[hidden]"))).toHaveLength(0);
  expect(screen.getAllByRole("img").map((i) => i.getAttribute("alt"))).toEqual([
    "Ethical Strategists",
    "Dot, el personaje de Ethical Strategists, con un cuaderno",
  ]);
});

test("la experiencia de Alejandro separa Inicio de Empresas y mantiene la identidad de demostración", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await user.click(screen.getByRole("link", { name: "Inicio" }));
  expect(await screen.findByRole("heading", { level: 2, name: /^(Buenos días|Buenas tardes|Buenas noches), Consultora de prueba.$/ })).toBeTruthy();
  // No image on the start screen for now (the photo stays in the project for later use).
  expect(document.querySelector("figure.editorial-photo-consultoria-inicio")).toBeNull();
  expect(screen.getByText("Aquí puedes seguir las evaluaciones de tus empresas y ver qué necesita tu atención.")).toBeTruthy();
  await user.click(screen.getByRole("link", { name: "Empresas" }));
  expect(await screen.findByRole("heading", { name: "Cartera de empresas" })).toBeTruthy();
  await openCampaign(user);
  await screen.findByRole("heading", { level: 2, name: "El pulso de la cultura" });
  expect(screen.queryByRole("complementary", { name: "Sugerencia de Dot" })).toBeNull();
  expect(screen.queryByRole("img", { name: /Dot/ })).toBeNull();
});

test("las pestañas del análisis mantienen los grupos protegidos fuera de la tabla y permiten cerrar la demo", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await openCampaign(user);
  await user.click(await screen.findByRole("link", { name: "Áreas" }));
  expect(location.hash).toBe("#/consultoria/empresa-fixture/2026-01/analisis/areas");
  expect(await screen.findByRole("heading", { name: "Áreas y privacidad" })).toBeTruthy();
  const protectedRow = screen.getByRole("row", { name: /Área de prueba B/i });
  expect(protectedRow.textContent).toContain("Protegido");
  expect(protectedRow.textContent).not.toMatch(/\b4\b/);
  expect(screen.getByRole("row", { name: /Área de prueba A/i }).textContent).toContain("80 %");
  // A discreet demo notice instead of the scenario text, and no questionnaire version in the main view.
  expect(screen.getByText("Datos de demostración")).toBeTruthy();
  expect(screen.queryByText(/Datos de prueba \(fixture\)/)).toBeNull();
  // The table keeps the area, its participation and the way to the detail; the protection stays in text.
  expect(screen.queryByRole("columnheader", { name: "Publicación" })).toBeNull();
  expect(screen.queryByText("Agregado")).toBeNull();
  expect(protectedRow.textContent).toContain("Sin detalle: grupo protegido");
  // The detail compares the area with the company, dimension by dimension, with a table as the text alternative.
  await user.click(screen.getByRole("button", { name: /Ver detalle de Área de prueba A/ }));
  expect(await screen.findByRole("heading", { name: "Área de prueba A frente a la empresa" })).toBeTruthy();
  expect(screen.getByText(/Participación 80 %: dato aparte/)).toBeTruthy();
  const comparison = screen.getByRole("region", { name: /Fortaleza por dimensión: Área de prueba A y empresa/ });
  expect(within(comparison).getByRole("columnheader", { name: "Empresa" })).toBeTruthy();
  expect(within(comparison).getAllByRole("row").length).toBeGreaterThan(2);
  await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  expect(location.hash).toBe("#/consultoria/sesion-cerrada");
  expect(screen.getByRole("heading", { name: "Has cerrado sesión." })).toBeTruthy();
  await user.click(screen.getByRole("link", { name: /Iniciar sesión/ }));
  expect(screen.getByRole("heading", { level: 1, name: "Escuchar para fortalecer la cultura ética." })).toBeTruthy();
  expect((screen.getByLabelText("Selecciona tu perfil") as HTMLSelectElement).value).toBe("");
  expect(screen.queryByRole("heading", { name: "Cartera de empresas" })).toBeNull();
});

test("las preguntas enlazan con un detalle que usa únicamente los agregados publicados", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await openCampaign(user);
  await user.click(await screen.findByRole("link", { name: "12 preguntas" }));
  expect(await screen.findByRole("heading", { name: "Distribución de respuestas" })).toBeTruthy();
  await user.click(screen.getAllByRole("link", { name: "Consultar detalle" })[0]);
  expect(location.hash).toBe("#/consultoria/empresa-fixture/2026-01/analisis/pregunta/P01");
  expect(await screen.findByRole("heading", { name: "Pregunta P01 / Claridad" })).toBeTruthy();
  // The five shares of the design: the four options of the scale with their group, and «No lo sé» apart.
  expect(screen.queryByText(/no publica los cinco porcentajes/)).toBeNull();
  const rows = [...document.querySelectorAll(".ws-option")].map((r) => r.textContent);
  expect(rows).toEqual([
    expect.stringMatching(/^Nada claro · Oportunidad de mejora.*10 %/),
    expect.stringMatching(/^Algo claro · Oportunidad de mejora.*40 %/),
    expect.stringMatching(/^Bastante claro · Fortaleza.*30 %/),
    expect.stringMatching(/^Muy claro · Fortaleza.*20 %/),
    expect.stringMatching(/^No lo sé · sobre las respuestas recibidas.*10 %/),
  ]);
  expect(screen.getByText(/Las cuatro opciones suman el 100 % de las respuestas válidas/)).toBeTruthy();
});

test("el acceso exige elegir una identidad y explica qué permite cada rol", async () => {
  const user = userEvent.setup();
  render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: "Escuchar para fortalecer la cultura ética." })).toBeTruthy();
  expect(screen.queryByLabelText(/contraseña/i)).toBeNull(); // no fake password: the API has no real authentication yet
  await user.click(screen.getByRole("button", { name: /Acceder/ }));
  expect((await screen.findByRole("alert")).textContent).toBe("Selecciona tu perfil para continuar.");
  expect(screen.getByLabelText("Selecciona tu perfil").getAttribute("aria-invalid")).toBe("true");
  await user.selectOptions(screen.getByLabelText("Selecciona tu perfil"), "corporativo-otra");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Acceso sin contraseña. No utilices datos reales.")).toBeTruthy();
  expect(calls.some((c) => c.url !== "/api/v1/demo-users")).toBe(false); // nothing loads before signing in
});

test("la bienvenida presenta la plataforma sin los avisos de entorno de demostración, datos sintéticos ni producción", async () => {
  render(<App />);
  const welcome = (await screen.findByRole("heading", { level: 1, name: "Escuchar para fortalecer la cultura ética." })).closest("section")!;
  expect(within(welcome).getByText("Comprende cómo las personas perciben las condiciones de su trabajo que facilitan o dificultan hacer lo correcto.")).toBeTruthy();
  const steps = within(welcome).getByRole("list", { name: "Escucha, comprende y actúa" });
  expect(steps.tagName).toBe("OL"); // a numbered flow: screen readers announce the order too
  const blocks = within(steps).getAllByRole("listitem");
  expect(blocks.map((b) => b.querySelector("strong")?.textContent)).toEqual(["Escucha", "Comprende", "Actúa"]);
  expect(blocks[0].textContent).toContain("Personaliza la encuesta para cada empresa y recoge cómo perciben las personas su entorno de trabajo.");
  expect(blocks[1].textContent).toContain("Explora esas percepciones a través de ocho dimensiones de cultura ética.");
  expect(blocks[2].textContent).toContain("Revisa los hallazgos y define próximos pasos con cada empresa.");
  expect(within(welcome).getByRole("button", { name: /Acceder a la plataforma/ })).toBeTruthy();
  const footer = welcome.querySelector(".workspace-login-footer")!;
  expect(footer.textContent).toBe("Ayuda · Metodología · Privacidad · Accesibilidad© Ethical Strategists");
  expect(within(welcome).getAllByRole("list")).toHaveLength(1); // only the three steps: no extra guarantee blocks
  // Panel order: logo and platform, title and description, the flow, profile and access, participation note, footer.
  const order = [welcome.querySelector("img"), within(welcome).getByRole("heading", { level: 1 }), steps, within(welcome).getByLabelText("Selecciona tu perfil"),
    within(welcome).getByRole("button", { name: /Acceder a la plataforma/ }), within(welcome).getByText("¿Cómo participan las personas?"), within(welcome).getByText(/Ayuda · Metodología/)];
  order.slice(1).forEach((node, i) => expect(order[i]!.compareDocumentPosition(node!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
  expect(within(welcome).getByText("Acceso sin contraseña. No utilices datos reales.")).toBeTruthy();
  expect(within(welcome).queryByText(/Acceso de demostración/)).toBeNull();
  // The photo's generation with AI is recorded in the authorisation register; no "piloto" nor "escena ficticia" here.
  expect(within(welcome).getByRole("img", { name: /Tres personas conversan/ }).closest("figure")?.textContent).toBe("Imagen generada con IA");
  expect(within(welcome).getByLabelText("Selecciona tu perfil")).toBeTruthy();
  expect(within(welcome).getByRole("option", { name: "Elige cómo quieres acceder" })).toBeTruthy();
  const survey = within(welcome).getByText("¿Cómo participan las personas?").closest("p")!;
  expect(survey.textContent).toBe("¿Cómo participan las personas? La encuesta se comparte con la plantilla mediante un enlace o código QR. Las personas responden sin crear una cuenta.");
  // No technical explanations, no fictitious users, no product name for the survey aimed at employees.
  expect(welcome.textContent).not.toMatch(/Entorno de demostración|Datos sintéticos|En producción|usuario ficticio|servidor|permisos|Pulse|piloto|escena ficticia/i);
});

test("el selector muestra cada perfil con su organización, y los colaboradores por su cartera, sin permisos entre paréntesis", async () => {
  const signedIn: string[] = [];
  render(<Login onSignIn={(id) => signedIn.push(id)} users={[
    { id: "alejandro", label: "Alejandro, responsable de Ethical Strategists (aprueba y publica; cartera: Empresas 1 y 2)", role: "consultor" },
    { id: "consultor-e2", label: "Consultor colaborador de Ethical Strategists (cartera: Empresa 2)", role: "consultor" },
    { id: "consultora-e1", label: "Consultora colaboradora de Ethical Strategists (cartera: Empresa 1)", role: "consultor" },
    { id: "corporativo-e1", label: "Usuario corporativo de la Empresa 1", role: "corporativo" },
  ]} />);
  const options = within(screen.getByLabelText("Selecciona tu perfil")).getAllByRole("option");
  expect(options.map((o) => [o.getAttribute("value"), o.textContent])).toEqual([
    ["", "Elige cómo quieres acceder"],
    ["alejandro", "Alejandro Cuevas · Ethical Strategists"],
    ["consultor-e2", "Consultor · Empresa 2"],
    ["consultora-e1", "Consultora · Empresa 1"],
    ["corporativo-e1", "Usuario corporativo de la Empresa 1"],
  ]);
  // Same identities underneath: choosing the simplified name signs in with that profile, permissions and all.
  const user = userEvent.setup();
  await user.selectOptions(screen.getByLabelText("Selecciona tu perfil"), "alejandro");
  await user.click(screen.getByRole("button", { name: /Acceder a la plataforma/ }));
  await user.selectOptions(screen.getByLabelText("Selecciona tu perfil"), "Consultor · Empresa 2");
  await user.click(screen.getByRole("button", { name: /Acceder a la plataforma/ }));
  expect(signedIn).toEqual(["alejandro", "consultor-e2"]);
});

test("la bienvenida lleva a la cartera completa, sin elegir empresa, y el buscador abre el resumen de la empresa", async () => {
  location.hash = "#/consultoria/inicio";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  expect(await screen.findByRole("heading", { level: 2, name: /^(Buenos días|Buenas tardes|Buenas noches), Consultora de prueba.$/ })).toBeTruthy();
  expect(screen.getByRole("link", { name: /^Ver la cartera completa/ }).getAttribute("href")).toBe("#/consultoria");
  expect(screen.queryByRole("link", { name: /^Explorar/ })).toBeNull();
  expect(screen.queryByLabelText("Empresa")).toBeNull();
  await user.type(screen.getByLabelText("Buscar empresas de tu cartera"), "inexistente{Enter}");
  expect(screen.getByText("Sin resultados para «inexistente» en tu cartera.")).toBeTruthy();
  await user.clear(screen.getByLabelText("Buscar empresas de tu cartera"));
  await user.type(screen.getByLabelText("Buscar empresas de tu cartera"), "prueba{Enter}");
  expect(location.hash).toBe("#/consultoria/empresa-fixture");
});

test("Equipo y Configuración son pantallas distintas con la cabecera aprobada", async () => {
  location.hash = "#/consultoria/equipo";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  expect(await screen.findByRole("heading", { level: 2, name: "Equipo y permisos" })).toBeTruthy();
  const team = screen.getByRole("region", { name: "Tabla de perfiles con acceso" });
  expect(within(team).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Perfil", "Rol", "Permisos"]);
  expect(within(team).getAllByRole("row").slice(1).map((r) => [...r.children].map((c) => c.textContent))).toEqual([
    ["Consultora de prueba", "Consultoría", "Gestiona campañas y prepara hallazgos, planes e informes. No aprueba ni publica."],
  ]);
  expect(screen.getByText("Ningún perfil tiene permiso para aprobar y publicar. El servidor lo comprueba en cada acción.")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Gobernanza y auditoría" })).toBeNull();
  await user.click(screen.getByRole("link", { name: "Configuración" }));
  expect(await screen.findByRole("heading", { level: 2, name: "Configuración" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Gobernanza y auditoría" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Tabla de perfiles con acceso" })).toBeNull();
  expect(screen.getByText("Desde el menú de usuario. Acceso sin contraseña: no utilices datos reales.")).toBeTruthy();
  expect(screen.getByText("La edición del perfil no está disponible en esta versión.")).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/Identidad de demo|autenticación de producción|API de demostración|API del piloto/);
});

test("Equipo describe lo que puede hacer cada perfil según sus permisos y dice quién aprueba y publica", async () => {
  location.hash = "#/consultoria/equipo";
  users.push({ id: "alejandro", label: "Alejandro, responsable de Ethical Strategists (aprueba y publica)", role: "consultor", permissions: ["aprobar", "publicar"] } as (typeof users)[number]);
  try {
    const user = userEvent.setup();
    render(<App />);
    await signIn(user, "consultora");
    const team = await screen.findByRole("region", { name: "Tabla de perfiles con acceso" });
    expect(within(team).getAllByRole("row").slice(1).map((r) => [...r.children].map((c) => c.textContent))).toEqual([
      ["Consultora de prueba", "Consultoría", "Gestiona campañas y prepara hallazgos, planes e informes. No aprueba ni publica."],
      ["Alejandro Cuevas · Ethical Strategists", "Consultoría", "Gestiona campañas y prepara hallazgos, planes e informes. Aprueba y publica."],
    ]);
    expect(screen.getByText("Solo Alejandro Cuevas · Ethical Strategists aprueba y publica hallazgos, planes, informes y resultados. El servidor lo comprueba en cada acción.")).toBeTruthy();
    // The workspace carries the single approved notice, and its footer only the signature.
    expect(screen.getByText("Acceso sin contraseña. No utilices datos reales.", { selector: ".notice" })).toBeTruthy();
    expect(document.querySelector(".workspace-footer")!.textContent).toBe("Ayuda · Metodología · Privacidad · Accesibilidad© Ethical Strategists");
    expect(document.body.textContent).not.toMatch(/Datos sintéticos|Identidad de demostración|usuario ficticio/);
  } finally {
    users.pop();
  }
});

test("el Copilot flotante queda compacto en el análisis para no tapar contenido y sigue abriendo el panel", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await screen.findByRole("heading", { level: 2, name: "Cartera de empresas" });
  const launcher = () => screen.getByRole("button", { name: /Copilot IA/ });
  await user.click(await screen.findByRole("link", { name: /^Ver resumen de Empresa de prueba/ }));
  await screen.findByRole("heading", { level: 2, name: "Resumen de Empresa de prueba" });
  expect(launcher().classList.contains("is-compact")).toBe(false);
  await user.click(await screen.findByRole("link", { name: /^Analizar la encuesta de enero de 2026/ }));
  await screen.findByRole("heading", { level: 2, name: "El pulso de la cultura" });
  expect(launcher().classList.contains("is-compact")).toBe(true);
  expect(launcher().textContent).toContain("Abrir asistente"); // the accessible name keeps the text
  await user.click(launcher());
  expect(await screen.findByRole("complementary", { name: "Copilot IA" })).toBeTruthy();
});

test("el Copilot con Dot está en el inicio (con una sola empresa en cartera responde sobre ella)", async () => {
  location.hash = "#/consultoria/inicio";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  await screen.findByRole("heading", { level: 2, name: /^(Buenos días|Buenas tardes|Buenas noches), Consultora de prueba.$/ });
  const launcher = screen.getByRole("button", { name: /Copilot IA/ });
  expect(launcher.querySelector("img")).toBeTruthy(); // Dot
  await user.click(launcher);
  const drawer = await screen.findByRole("complementary", { name: "Copilot IA" });
  expect(within(drawer).getByText(/Las cifras se copian de la última publicación/)).toBeTruthy();
});

test("los identificadores de campaña se muestran como mes y año", () => {
  expect(campaignName("2026-06")).toBe("junio de 2026");
  expect(campaignName("otra")).toBe("otra");
});

test("la persona empleada no inicia sesión: el acceso no la ofrece y la remite al enlace o QR de su campaña", async () => {
  location.hash = "#/consultoria/inicio";
  render(<App />);
  const select = await screen.findByLabelText("Selecciona tu perfil");
  const options = within(select).getAllByRole("option").map((o) => o.getAttribute("value"));
  expect(options).toEqual(["", "consultora", "corporativo-otra"]);
  expect(screen.getByText(/La encuesta se comparte con la plantilla mediante un enlace o código QR. Las personas responden sin crear una cuenta./)).toBeTruthy();
  expect(calls.some((c) => c.url !== "/api/v1/demo-users")).toBe(false);
});

test("una identidad de empleado recordada en la pestaña no abre el espacio de trabajo", async () => {
  sessionStorage.setItem("cci.demo-identity", "empleado");
  location.hash = "#/consultoria/inicio";
  render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: "Escuchar para fortalecer la cultura ética." })).toBeTruthy();
  expect(calls.some((c) => c.user === "empleado")).toBe(false);
});

test("la identidad de demo se conserva al recargar la pestaña y se olvida al cerrar sesión", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  expect((await screen.findAllByText("Empresa de prueba")).length).toBeGreaterThan(0);
  expect(sessionStorage.getItem("cci.demo-identity")).toBe("consultora"); // only the fictitious id: no token, no secret
  cleanup(); // a reload: the app mounts again in the same tab
  location.hash = "#/consultoria/empresa-fixture";
  render(<App />);
  expect((await screen.findAllByText("Empresa de prueba")).length).toBeGreaterThan(0);
  expect(screen.queryByRole("heading", { level: 1, name: "Escuchar para fortalecer la cultura ética." })).toBeNull();
  await user.click(screen.getByRole("button", { name: /Cerrar sesión/ }));
  expect(await screen.findByRole("heading", { name: "Has cerrado sesión." })).toBeTruthy();
  expect(sessionStorage.getItem("cci.demo-identity")).toBeNull();
  cleanup();
  location.hash = "#/consultoria/inicio";
  render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: "Escuchar para fortalecer la cultura ética." })).toBeTruthy();
});

test("el inicio del consultor muestra el recorrido, la atención y la cartera solo con datos de la API, y declara lo que no pudo cargar", async () => {
  location.hash = "#/consultoria/inicio";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  const journey = await screen.findByRole("list", { name: "Evaluaciones en cada paso del recorrido" });
  expect(within(journey).getAllByRole("listitem").map((li) => li.querySelector("strong")?.textContent)).toEqual(["Escucha", "Comprende", "Actúa"]);
  const [escucha, comprende, actua] = within(journey).getAllByRole("listitem");
  await waitFor(() => expect(comprende.textContent).toBe("Comprende1 evaluaciónCerrada, en análisis; aún sin plan de acción"));
  expect(escucha.textContent).toBe("Escucha0 evaluacionesNinguna encuesta abierta ni en borrador");
  expect(actua.textContent).toBe("Actúa0 evaluacionesNinguna con plan de acción");
  expect(screen.getByText("Una empresa puede aparecer en más de un paso.")).toBeTruthy();
  const card = screen.getByRole("heading", { level: 4, name: "Empresa de prueba" }).closest("li")!;
  expect(within(card).getByText(/Evaluación de enero de 2026/).textContent).toContain("Comprende");
  // The fixture serves neither findings, nor portal, nor plans: the card says so instead of guessing.
  expect(within(card).getByText("Hallazgos no disponibles.")).toBeTruthy();
  expect(within(card).getByText("Parte del estado no se pudo cargar; consulta el resumen de la empresa.")).toBeTruthy();
  expect(within(card).getByRole("link", { name: /Ver el resumen de Empresa de prueba/ }).getAttribute("href")).toBe("#/consultoria/empresa-fixture");
  // Nor does it claim that nothing is pending.
  expect(screen.getByText("No se pudo comprobar todo lo pendiente; revisa el resumen de cada empresa.")).toBeTruthy();
  expect(screen.queryByText("Nada requiere tu atención ahora.")).toBeNull();
});

// Phones fold the navigation into «Menú»: matchMedia answers as a 390 px screen.
function asPhone() {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(max-width: 640px)", media: query, addEventListener: () => {}, removeEventListener: () => {} }));
}

test("en un teléfono la navegación se pliega en «Menú» con las mismas opciones, y se cierra con Escape o al elegir destino", async () => {
  location.hash = "#/consultoria/inicio";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  const desktop = within(await screen.findByRole("navigation", { name: "Navegación de consultoría" })).getAllByRole("link").map((a) => a.textContent);
  expect(screen.queryByRole("button", { name: "Menú" })).toBeNull(); // wide screens keep the sidebar
  cleanup();
  asPhone();
  render(<App />);
  const toggle = await screen.findByRole("button", { name: "Menú" });
  const nav = document.getElementById("workspace-nav")!;
  expect(toggle.getAttribute("aria-controls")).toBe("workspace-nav");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(nav.hidden).toBe(true);
  expect(screen.queryByRole("search")).toBeNull(); // the search lives in the menu
  await user.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(nav.hidden).toBe(false);
  expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(desktop);
  expect(within(nav).getByRole("search")).toBeTruthy();
  expect(within(nav).getByRole("button", { name: "Cerrar sesión" })).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(nav.hidden).toBe(true);
  expect(document.activeElement).toBe(toggle);
  await user.click(toggle);
  await user.click(within(nav).getByRole("link", { name: "Equipo" }));
  expect(location.hash).toBe("#/consultoria/equipo");
  expect(nav.hidden).toBe(true);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
});

// Without the evaluation they work on, the sidebar sections open their overview of the portfolio, never a
// company or evaluation picked silently; each row names its company and evaluation and leads to its page.
test("desde Inicio, Hallazgos abre la visión de la cartera; la empresa única se conserva", async () => {
  location.hash = "#/consultoria/inicio";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  const nav = await screen.findByRole("navigation", { name: "Navegación de consultoría" });
  // A portfolio of one: the company is the context, so company sections open directly.
  expect(within(nav).getByRole("link", { name: "Encuestas" }).getAttribute("href")).toBe("#/consultoria/empresa-fixture/campanas");
  expect(within(nav).getByRole("link", { name: "Hallazgos" }).getAttribute("href")).toBe("#/consultoria/cartera/hallazgos/empresa-fixture");
  await user.click(within(nav).getByRole("link", { name: "Hallazgos" }));
  expect(await screen.findByRole("heading", { level: 3, name: "Hallazgos de Empresa de prueba" })).toBeTruthy();
  expect(within(nav).getByRole("link", { name: "Hallazgos" }).getAttribute("aria-current")).toBe("page");
  expect(screen.queryByRole("combobox", { name: "Empresa" })).toBeNull(); // nothing to change in a portfolio of one
  const open = await screen.findByRole("link", { name: /Revisar los hallazgos · Empresa de prueba, enero de 2026/ }, { timeout: 4000 });
  expect(open.getAttribute("href")).toBe("#/consultoria/empresa-fixture/2026-01/revision");
  // The findings could not be loaded (the fixture serves none): said so, nothing assumed.
  expect(within(open.closest("tr")!).getByText("No disponible")).toBeTruthy();
});

test("con una evaluación en la ruta, el menú la conserva", async () => {
  location.hash = "#/consultoria/empresa-fixture/2026-01/analisis/bloques";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  const nav = await screen.findByRole("navigation", { name: "Navegación de consultoría" });
  expect(within(nav).getByRole("link", { name: "Planes de acción" }).getAttribute("href")).toBe("#/consultoria/empresa-fixture/2026-01/planes");
  expect(within(nav).getByRole("link", { name: "Informes" }).getAttribute("href")).toBe("#/consultoria/empresa-fixture/2026-01/informes");
  // And the page leads back to its section across the portfolio.
  expect(screen.getByRole("link", { name: "Análisis: toda la cartera" }).getAttribute("href")).toBe("#/consultoria/cartera/analisis");
});

test("la visión de la cartera lista todas sus empresas, se filtra por una y no carga ninguna ajena", async () => {
  const saved = { ...routes };
  routes["/api/v1/companies"] = (u) => [200, u === "consultora" ? [{ id: "empresa-fixture", name: "Empresa de prueba", origin: "pulse_simulated" }, { id: "empresa-b", name: "Empresa B (ficticia)", origin: "pulse_simulated" }] : []];
  routes["/api/v1/companies/empresa-b/campaigns"] = (u) => (u === "consultora" ? [200, [{ id: "2027-01", label: "Enero de 2027", questionnaire_version: "pulse-v2", status: "abierta" }]] : [404, {}]);
  try {
    location.hash = "#/consultoria/inicio";
    const user = userEvent.setup();
    render(<App />);
    await signIn(user, "consultora");
    const nav = await screen.findByRole("navigation", { name: "Navegación de consultoría" });
    expect(within(nav).getByRole("link", { name: "Informes" }).getAttribute("href")).toBe("#/consultoria/cartera/informes");
    await user.click(within(nav).getByRole("link", { name: "Informes" }));
    expect(await screen.findByRole("heading", { level: 3, name: "Informes de tu cartera" })).toBeTruthy();
    const table = await screen.findByRole("table", { name: "Informes de tu cartera" }, { timeout: 4000 });
    expect(within(table).getAllByRole("rowheader").map((h) => h.textContent)).toEqual(["Empresa de prueba", "Empresa B"]);
    expect(within(table).getByRole("link", { name: /Ver informes y publicación · Empresa de prueba, enero de 2026/ }).getAttribute("href")).toBe("#/consultoria/empresa-fixture/2026-01/informes");
    // A company without closed evaluations: a clear state and the next action available.
    expect(within(table).getByText("Sin evaluaciones cerradas")).toBeTruthy();
    expect(within(table).getByText("La encuesta de enero de 2027 está abierta; se analiza al cerrarla.")).toBeTruthy();
    expect(within(table).getByRole("link", { name: /Ver las encuestas de Empresa B/ }).getAttribute("href")).toBe("#/consultoria/empresa-b/campanas");
    // Filtered by one company, which the sidebar then keeps; and back to every company.
    await user.selectOptions(screen.getByRole("combobox", { name: "Empresa" }), "empresa-b");
    expect(location.hash).toBe("#/consultoria/cartera/informes/empresa-b");
    expect(await screen.findByRole("heading", { level: 3, name: "Informes de Empresa B" })).toBeTruthy();
    await waitFor(() => expect(within(nav).getByRole("link", { name: "Encuestas" }).getAttribute("href")).toBe("#/consultoria/empresa-b/campanas"));
    expect(within(nav).getByRole("link", { name: "Hallazgos" }).getAttribute("href")).toBe("#/consultoria/cartera/hallazgos/empresa-b");
    await user.click(screen.getByRole("link", { name: "Ver todas las empresas" }));
    expect(location.hash).toBe("#/consultoria/cartera/informes");
    // Portal: one row per company, each opening that company's portal.
    await user.click(within(nav).getByRole("link", { name: "Portal del cliente" }));
    expect(await screen.findByRole("link", { name: /Ver el portal de Empresa B/ }, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Ver el portal de Empresa de prueba/ }).getAttribute("href")).toBe("#/consultoria/empresa-fixture/portal");
    // A company outside the portfolio is never loaded: the overview says so and lists the portfolio.
    calls.length = 0;
    location.hash = "#/consultoria/cartera/analisis/empresa-ajena";
    expect(await screen.findByText("Esa empresa no está en tu cartera: se muestran todas las de tu cartera.")).toBeTruthy();
    await screen.findByRole("table", { name: "Análisis de tu cartera" }, { timeout: 4000 });
    expect(calls.some((c) => c.url.includes("empresa-ajena"))).toBe(false);
    // An empty portfolio.
    cleanup();
    routes["/api/v1/companies"] = () => [200, []];
    location.hash = "#/consultoria/cartera/planes";
    render(<App />);
    expect(await screen.findByRole("heading", { level: 3, name: "Tu cartera no tiene empresas" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Volver al inicio/ }).getAttribute("href")).toBe("#/consultoria/inicio");
  } finally {
    Object.assign(routes, saved);
    delete routes["/api/v1/companies/empresa-b/campaigns"];
  }
});

test("un perfil de empresa cliente no abre la visión de la cartera ni ve otras empresas", async () => {
  location.hash = "#/consultoria/cartera/portal";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "corporativo-otra");
  await waitFor(() => expect(calls.some((c) => c.url === "/api/v1/companies" && c.user === "corporativo-otra")).toBe(true));
  await waitFor(() => expect(location.hash.startsWith("#/consultoria/cartera")).toBe(false));
  expect(screen.queryByRole("heading", { level: 3, name: /de tu cartera/ })).toBeNull();
  expect(calls.filter((c) => c.user === "corporativo-otra").every((c) => !c.url.includes("empresa-fixture"))).toBe(true);
});
