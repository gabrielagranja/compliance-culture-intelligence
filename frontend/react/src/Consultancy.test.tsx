// @vitest-environment jsdom
// Consultancy view loaded from the API (add-consultancy-mvp 1.5), with fixtures instead of the real dataset.
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import results from "./fixtures/campaign-results.json";
import { signIn } from "./testAuth";
import { campaignName } from "./workspaceContext";

const users = [
  { id: "consultora", label: "Consultora de prueba", role: "consultor" },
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
});

test("la consultora ve el cuestionario de una campaña como lo verá la plantilla, sin enviar nada", async () => {
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  location.hash = "#/consultoria/empresa-fixture/campanas";
  await user.click(await screen.findByRole("link", { name: /Ver cuestionario de enero de 2026/ }));
  expect(location.hash).toBe("#/consultoria/empresa-fixture/campanas/2026-01/vista-previa");
  await screen.findByRole("heading", { level: 3, name: "Lo que verá la plantilla · Enero de 2026" });
  const preview = screen.getByRole("region", { name: "Cuestionario en vista previa" });
  expect(within(preview).getByText(/Vista previa para la consultora: sin envío ni almacenamiento/)).toBeTruthy();
  expect(within(preview).getByText("Empresa de prueba")).toBeTruthy();
  await user.selectOptions(within(preview).getByLabelText("Área ficticia"), within(preview).getAllByRole("option")[1]);
  await user.click(within(preview).getByRole("button", { name: /Comenzar cuestionario/ }));
  expect(await within(preview).findByRole("heading", { name: "Bloque 1 de 3" })).toBeTruthy();
  expect(calls.some((c) => c.url.startsWith("/api/v1/pulse"))).toBe(false);
});

test("la consultora navega de su cartera a los resultados de una campaña servidos por la API", async () => {
  const user = userEvent.setup();
  render(<App />);
  expect(await screen.findByText(/no es un inicio de sesión/i)).toBeTruthy();
  await signIn(user, "consultora");
  await openCampaign(user);
  expect(location.hash).toBe("#/consultoria/empresa-fixture/2026-01");
  expect(await screen.findByRole("heading", { level: 2, name: "El pulso de la cultura" })).toBeTruthy();
  await user.click(screen.getByText("Detalle por población, pregunta y metodología"));
  expect(screen.getByText(/Datos de prueba \(fixture\)/)).toBeTruthy();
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
  await signIn(user, "empleado");
  expect(await screen.findByRole("heading", { level: 2, name: "Tu voz importa." })).toBeTruthy();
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
  await user.selectOptions(screen.getByLabelText("Identidad de demostración"), "empleado");
  expect(screen.queryAllByText("Empresa de prueba")).toHaveLength(0);
  expect(await screen.findByRole("heading", { level: 2, name: "Tu voz importa." })).toBeTruthy();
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
  expect(await screen.findByRole("heading", { name: "La cultura se construye." })).toBeTruthy();
  const photo = screen.getByRole("img", { name: /Dot, el personaje de Ethical Strategists, sostiene una tablilla/ });
  expect(photo.closest("figure")?.textContent).toContain("Imagen generada para el piloto · escena ficticia");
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
  await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  expect(location.hash).toBe("#/consultoria/sesion-cerrada");
  expect(screen.getByRole("heading", { name: "Has cerrado sesión." })).toBeTruthy();
  await user.click(screen.getByRole("link", { name: /Iniciar sesión/ }));
  expect(screen.getByRole("heading", { level: 1, name: "Inicia sesión." })).toBeTruthy();
  expect((screen.getByLabelText("Identidad de demostración") as HTMLSelectElement).value).toBe("");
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
  expect(screen.getByText(/no publica los cinco porcentajes individuales/)).toBeTruthy();
});

test("el acceso exige elegir una identidad y explica qué permite cada rol", async () => {
  const user = userEvent.setup();
  render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: "Inicia sesión." })).toBeTruthy();
  expect(screen.queryByLabelText(/contraseña/i)).toBeNull(); // no fake password: the API has no real authentication yet
  await user.click(screen.getByRole("button", { name: /Acceder/ }));
  expect((await screen.findByRole("alert")).textContent).toBe("Selecciona una identidad para continuar.");
  expect(screen.getByLabelText("Identidad de demostración").getAttribute("aria-invalid")).toBe("true");
  await user.selectOptions(screen.getByLabelText("Identidad de demostración"), "empleado");
  expect(screen.getByText(/Responder el Pulse de forma anónima/)).toBeTruthy();
  expect(calls.some((c) => c.url !== "/api/v1/demo-users")).toBe(false); // nothing loads before signing in
});

test("la bienvenida lleva a la cartera completa, sin elegir empresa, y el buscador abre el resumen de la empresa", async () => {
  location.hash = "#/consultoria/inicio";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "consultora");
  expect(await screen.findByRole("heading", { name: "La cultura se construye." })).toBeTruthy();
  expect(screen.getByRole("link", { name: /^Ver la cartera de empresas/ }).getAttribute("href")).toBe("#/consultoria");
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
  expect(screen.getByRole("region", { name: "Identidades de demostración" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Gobernanza y auditoría" })).toBeNull();
  await user.click(screen.getByRole("link", { name: "Configuración" }));
  expect(await screen.findByRole("heading", { level: 2, name: "Configuración" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Gobernanza y auditoría" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Identidades de demostración" })).toBeNull();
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
  await screen.findByRole("heading", { name: "La cultura se construye." });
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

test("la persona empleada entra directamente al Pulse, sin navegación de consultoría", async () => {
  location.hash = "#/consultoria/inicio";
  const user = userEvent.setup();
  render(<App />);
  await signIn(user, "empleado");
  expect(await screen.findByRole("heading", { level: 2, name: "Tu voz importa." })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Comenzar cuestionario/ })).toBeTruthy();
  expect(screen.queryByRole("navigation", { name: /Navegación de consultoría|Navegación del portal/ })).toBeNull();
  expect(screen.queryByLabelText("Buscar empresas de tu cartera")).toBeNull();
  expect(screen.queryByRole("button", { name: /Copilot IA/ })).toBeNull();
  expect(calls.some((c) => c.url.includes("/campaigns") && c.user === "empleado")).toBe(false);
});
