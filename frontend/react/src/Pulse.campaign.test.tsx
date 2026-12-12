// @vitest-environment jsdom
// The Pulse answers a campaign only from that campaign's anonymous link or QR; the public Pulse
// (#/pulse) is a practice that never asks the API for a campaign and never sends anything.
import React from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App, { Pulse } from "./App";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = "";
});

const campaign = {
  company: { name: "Empresa de prueba" },
  campaign: { id: "2027-03", label: "Marzo de 2027" },
  questionnaire_version: "2",
  areas: [{ id: "comercial", label: "Comercial" }],
  notice: "Respuesta anónima (fixture).",
};

// An API with an open campaign, reachable both by its link and by the identity routes that used to exist:
// every request is recorded, so a test can prove which ones the Pulse makes, and with which headers.
function server(open: Record<string, unknown> = campaign) {
  const requests: { url: string; method: string; headers: Record<string, string>; body?: Record<string, string> }[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      requests.push({ url, method, headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith("/demo-users")) return json([{ id: "empleado-fixture", label: "Persona empleada", role: "empleado" }]);
      if (url.endsWith("/pulse/campaign")) return json(open);
      if (url.endsWith("/pulse/responses") || url.endsWith("/pulse/link/codigo/responses")) return json({ status: "recibida" }, 201);
      if (url.endsWith("/pulse/link/codigo")) return json(open);
      return json({ error: "no" }, 404);
    }),
  );
  return requests;
}

async function answerAll(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Empezar la encuesta/ }));
  for (let block = 0; block < 3; block++) {
    for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
    await user.click(screen.getByRole("button", { name: /^(Siguiente|Revisar y enviar)$/ }));
  }
}

test("the campaign link answers its campaign anonymously with only the area, the answers and the comment", async () => {
  const requests = server();
  const user = userEvent.setup();
  render(<Pulse link="codigo" />);
  expect(await screen.findByText("Tu respuesta es anónima.")).toBeTruthy();
  expect(document.querySelector(".pulse-brand")?.textContent).toContain("Empresa de prueba");
  expect(screen.queryByText(/Modo práctica/)).toBeNull();
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await answerAll(user);
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByText(/Tu respuesta se ha enviado de forma anónima/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Gracias por tu respuesta" })).toBeTruthy();
  expect(screen.getByText(/Ya puedes cerrar esta página/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Volver/ })).toBeNull(); // no invitation to answer twice
  const posts = requests.filter((r) => r.method === "POST");
  expect(posts.map((r) => r.url)).toEqual(["/api/v1/pulse/link/codigo/responses"]);
  expect(Object.keys(posts[0].headers)).not.toContain("X-Demo-User"); // no identity travels with the answer
  expect(Object.keys(posts[0].body!).sort()).toEqual(["area", "campaign", ...Array.from({ length: 12 }, (_, i) => `P${String(i + 1).padStart(2, "0")}`)].sort());
  // The link never looks up demo identities nor the routes that answered with one.
  expect(requests.some((r) => /\/demo-users|\/pulse\/campaign|\/pulse\/responses/.test(r.url))).toBe(false);
}, 20000);

test("the public Pulse is a practice: with a campaign open it asks nothing, sends nothing and says so", async () => {
  const requests = server(); // an open campaign is there to be found: the practice must not look for it
  const user = userEvent.setup();
  render(<Pulse />);
  expect(screen.getByText(/Modo práctica\./)).toBeTruthy();
  expect(screen.getByText(/No se envía ni se registra ninguna respuesta en ninguna campaña/)).toBeTruthy();
  expect(screen.getByText(/usa el enlace o el código QR de tu campaña/)).toBeTruthy();
  expect(screen.getByText("Práctica sin envío")).toBeTruthy();
  expect(screen.queryByText("Tu respuesta es anónima.")).toBeNull();
  const area = screen.getByLabelText("Tu área") as HTMLSelectElement;
  await user.selectOptions(area, area.options[1].value);
  await answerAll(user);
  await user.click(screen.getByText("Finalizar la prueba"));
  expect(await screen.findByText(/Era una prueba local: las respuestas se han borrado y no se ha enviado información/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Gracias por probar el Pulse" })).toBeTruthy();
  expect(requests).toHaveLength(0);
}, 20000);

test("showing the practice again never starts looking for a campaign", async () => {
  const requests = server();
  const { rerender } = render(<Pulse visible={false} />);
  rerender(<Pulse visible />);
  rerender(<Pulse visible={false} />);
  rerender(<Pulse visible />);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByLabelText("Tu área")).toBeTruthy();
  expect(screen.queryByText("Tu respuesta es anónima.")).toBeNull();
  expect(requests).toHaveLength(0);
});

test("the company's own questions follow the official twelve; scale ones are required and sent anonymously", async () => {
  const requests = server({
    ...campaign,
    custom_questions: [
      { id: "E1", text: "¿Conoces el nuevo protocolo de regalos?", kind: "escala" },
      { id: "E2", text: "¿Qué formación te gustaría recibir?", kind: "abierta" },
    ],
  });
  const posts = () => requests.filter((r) => r.method === "POST");
  const user = userEvent.setup();
  render(<Pulse link="codigo" />);
  await screen.findByText("Tu respuesta es anónima.");
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await answerAll(user);
  expect(screen.getByRole("heading", { name: "Preguntas de Empresa de prueba" })).toBeTruthy();
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect((await screen.findByRole("alert")).textContent).toContain("Te falta 1 pregunta de Empresa de prueba");
  expect(posts()).toHaveLength(0);
  const own = screen.getByRole("group", { name: "¿Conoces el nuevo protocolo de regalos?" });
  await user.click(within(own).getByRole("radio", { name: "Bastante de acuerdo" }));
  await user.type(screen.getByLabelText("¿Qué formación te gustaría recibir? (Opcional)"), "Casos prácticos");
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByText(/Tu respuesta se ha enviado de forma anónima/)).toBeTruthy();
  expect(posts()).toHaveLength(1);
  expect(posts()[0].url).toBe("/api/v1/pulse/link/codigo/responses");
  expect(posts()[0].body!.E1).toBe("3");
  expect(posts()[0].body!.E2).toBe("Casos prácticos");
  expect(Object.keys(posts()[0].body!).filter((k) => !/^(P\d{2}|E\d)$/.test(k)).sort()).toEqual(["area", "campaign"]);
}, 20000);

test("what the staff reads never speaks of a demo or synthetic data: neither the link nor the practice", async () => {
  server();
  const words = /\bdemo\b|demostración|sintétic/i;
  location.hash = "#/encuesta/codigo";
  render(<App />);
  expect(await screen.findByText("Tu respuesta es anónima.")).toBeTruthy();
  expect(document.body.textContent).not.toMatch(words);
  cleanup();
  location.hash = "#/pulse";
  render(<App />);
  const practice = (await screen.findByText(/Modo práctica\./)).closest("form")!;
  expect(practice.textContent).not.toMatch(words);
  // The practice's page carries no demo notice of its own either.
  expect(document.querySelector("main[data-view='pulse'] > .notice")).toBeNull();
});
