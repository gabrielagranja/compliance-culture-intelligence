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

test("the link asks the campaign's questionnaire: rewritten wording, without the removed question", async () => {
  const reworded = "Tengo el tiempo y los medios para cumplir las normas en mi trabajo.";
  const requests = server({ ...campaign, version: 2, base_changes: { P06: reworded, P11: null } });
  const user = userEvent.setup();
  render(<Pulse link="codigo" />);
  expect(await screen.findByText(/11 preguntas sobre cómo vivimos/)).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await user.click(screen.getByRole("button", { name: /Empezar la encuesta/ }));
  expect(screen.getByText("0 de 12 preguntas respondidas")).toBeTruthy(); // 11 base + the optional open one
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  expect(screen.getByRole("group", { name: reworded })).toBeTruthy();
  expect(screen.getByText("Pregunta 6 de 11")).toBeTruthy();
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  // The third part keeps P09, P10 and P12.
  expect(screen.getAllByRole("radio", { name: "No lo sé" })).toHaveLength(3);
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Revisar y enviar" }));
  expect(screen.getByText(/Has respondido las 11 preguntas/)).toBeTruthy();
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByText(/Tu respuesta se ha enviado de forma anónima/)).toBeTruthy();
  const body = requests.find((r) => r.method === "POST")!.body!;
  expect(Object.keys(body)).not.toContain("P11");
  expect(body.version).toBe(2); // the version this person saw travels with the answer
  expect(Object.keys(body).filter((k) => /^P\d\d$/.test(k))).toHaveLength(11);
}, 20000);

test("a campaign's answers are saved in the tab and resumed, and cleared once sent", async () => {
  server();
  sessionStorage.clear();
  const user = userEvent.setup();
  const first = render(<Pulse link="codigo" />);
  await screen.findByText("Tu respuesta es anónima.");
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await user.click(screen.getByRole("button", { name: /Empezar la encuesta/ }));
  expect(screen.getByText(/Tus respuestas se guardan solo en esta pestaña de tu navegador, sin tu nombre/)).toBeTruthy();
  await user.click(screen.getAllByRole("radio", { name: "No lo sé" })[0]);
  const stored = JSON.parse(sessionStorage.getItem("cci.pulse.answers.codigo")!);
  expect(stored).toMatchObject({ step: 1, area: "comercial" });
  expect(Object.values(stored.answers)).toEqual(["dont_know"]);
  expect(JSON.stringify(stored)).not.toMatch(/nombre|correo|user/i); // nothing that identifies the person
  first.unmount();
  // Coming back to the same link in the same tab continues where it was.
  render(<Pulse link="codigo" />);
  expect(await screen.findByText(/Has retomado la encuesta donde la dejaste/)).toBeTruthy();
  expect(screen.getByText("1 de 13 preguntas respondidas")).toBeTruthy();
  expect((screen.getAllByRole("radio", { name: "No lo sé" })[0] as HTMLInputElement).checked).toBe(true);
  // Sending clears it.
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Revisar y enviar" }));
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByText(/Tu respuesta se ha enviado de forma anónima/)).toBeTruthy();
  expect(sessionStorage.getItem("cci.pulse.answers.codigo")).toBeNull();
}, 30000);

test("the practice and the consultancy preview save nothing", async () => {
  server();
  sessionStorage.clear();
  const user = userEvent.setup();
  render(<Pulse />);
  await user.selectOptions(screen.getByLabelText("Tu área"), "operaciones");
  await user.click(screen.getByRole("button", { name: /Empezar la encuesta/ }));
  await user.click(screen.getAllByRole("radio", { name: "No lo sé" })[0]);
  expect(sessionStorage.length).toBe(0);
  expect(screen.queryByText(/se guardan solo en esta pestaña/)).toBeNull();
});

test("«Prefiero no indicarlo» sends the answers with no area and says what that means", async () => {
  const requests = server();
  const user = userEvent.setup();
  render(<Pulse link="codigo" />);
  expect(await screen.findByText(/cuentan en el total de la empresa pero no en ningún área/)).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Tu área"), "Prefiero no indicarlo");
  await answerAll(user);
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByText(/Tu respuesta se ha enviado de forma anónima/)).toBeTruthy();
  expect(requests.find((r) => r.method === "POST")!.body!.area).toBe("sin_indicar");
}, 30000);

test("the consultancy preview, completed to the end, asks nothing, sends nothing and saves nothing", async () => {
  const requests = server(); // an open campaign with its link exists: the preview must not touch it
  sessionStorage.clear();
  const user = userEvent.setup();
  render(<Pulse preview={{ company: "Empresa de prueba", campaign: "Marzo de 2027", custom_questions: [{ id: "E1", text: "¿Conoces el protocolo?", kind: "escala" }] }} />);
  await user.selectOptions(screen.getByLabelText("Tu área"), "Prefiero no indicarlo");
  await answerAll(user);
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  expect(screen.queryByText("Enviar respuesta anónima")).toBeNull(); // the preview has no way to send
  await user.click(screen.getByText("Finalizar la prueba"));
  expect(await screen.findByRole("heading", { name: "Gracias por tu respuesta" })).toBeTruthy();
  expect(requests).toEqual([]); // no request of any kind: not even to look for the campaign
  expect(sessionStorage.length).toBe(0);
}, 30000);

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

test("progress counts the real total: base, own and optional open questions, with the area as the first step", async () => {
  server({
    ...campaign,
    custom_questions: [
      { id: "E1", text: "¿Conoces el nuevo protocolo de regalos?", kind: "escala" },
      { id: "E2", text: "¿Qué formación te gustaría recibir?", kind: "abierta" },
    ],
  });
  const user = userEvent.setup();
  render(<Pulse link="codigo" />);
  await screen.findByText("Tu respuesta es anónima.");
  // The company's identity is its name: no placeholder pretends a logo exists.
  expect(document.querySelector(".pulse-brand")?.textContent).toBe("Empresa de prueba");
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await user.click(screen.getByRole("button", { name: /Empezar la encuesta/ }));
  expect(screen.getByText("0 de 15 preguntas respondidas")).toBeTruthy(); // 12 base + 2 own + 1 open
  const steps = screen.getByRole("list", { name: "Pasos de la encuesta" });
  expect(within(steps).getByText("Área").closest("li")!.className).toBe("done");
  expect(within(steps).getByText("Parte 1").closest("li")!.getAttribute("aria-current")).toBe("step");
  await user.click(screen.getAllByRole("radio", { name: "No lo sé" })[0]);
  expect(screen.getByText("1 de 15 preguntas respondidas")).toBeTruthy();
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
  await user.click(screen.getByRole("button", { name: "Revisar y enviar" }));
  expect(screen.getByText("12 de 15 preguntas respondidas")).toBeTruthy();
  await user.click(within(screen.getByRole("group", { name: "¿Conoces el nuevo protocolo de regalos?" })).getByRole("radio", { name: "Bastante de acuerdo" }));
  await user.type(screen.getByLabelText(/\(Opcional\)$/, { selector: "#comment" }), "Más ejemplos"); // the open question
  expect(screen.getByText("14 de 15 preguntas respondidas")).toBeTruthy();
  expect(within(screen.getByRole("list", { name: "Pasos de la encuesta" })).getByText("Último paso").closest("li")!.getAttribute("aria-current")).toBe("step");
}, 20000);

// An API whose answers fail as given, in order, and then succeed.
function failingServer(failures: number[]) {
  const posts: Record<string, string>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        const status = failures.shift();
        return status ? json({ error: "Field 'area': unknown area" }, status) : json({ status: "recibida" }, 201);
      }
      return json(campaign);
    }),
  );
  return posts;
}

test("a failed submission keeps the answers, explains it plainly and can be retried", async () => {
  const posts = failingServer([500]);
  const user = userEvent.setup();
  render(<Pulse link="codigo" />);
  await screen.findByText("Tu respuesta es anónima.");
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await answerAll(user);
  await user.type(screen.getByLabelText(/\(Opcional\)$/), "Comentario");
  await user.click(screen.getByText("Enviar respuesta anónima"));
  const alert = await screen.findByText(/No se ha podido enviar tu respuesta\. Tus respuestas siguen aquí/);
  expect(document.activeElement).toBe(alert); // heard at once, and the retry is right there
  expect(screen.queryByText(/Field/)).toBeNull(); // never the server's technical text
  expect((screen.getByLabelText(/\(Opcional\)$/) as HTMLTextAreaElement).value).toBe("Comentario");
  await user.click(screen.getByRole("button", { name: "Anterior" }));
  expect(screen.getAllByRole("radio", { name: "No lo sé", checked: true })).toHaveLength(4); // kept when going back
  await user.click(screen.getByRole("button", { name: "Revisar y enviar" }));
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByRole("heading", { name: "Gracias por tu respuesta" })).toBeTruthy();
  expect(posts).toHaveLength(2);
  expect(posts[1]).toEqual(posts[0]); // the retry sends the very same answers
}, 20000);

test("a campaign closed while answering, or an invalid answer, is explained without technical text", async () => {
  failingServer([404, 422]);
  const user = userEvent.setup();
  render(<Pulse link="codigo" />);
  await screen.findByText("Tu respuesta es anónima.");
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await answerAll(user);
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByText("La encuesta se ha cerrado y ya no admite respuestas. Tu respuesta no se ha guardado.")).toBeTruthy();
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByText(/alguna respuesta no es válida\. Revisa tus respuestas y vuelve a intentarlo/)).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Gracias por tu respuesta" })).toBeNull(); // thanks only after a real send
}, 20000);

test("a link with no open campaign says so and tells the person what to do", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "no" }), { status: 404, headers: { "Content-Type": "application/json" } })));
  render(<Pulse link="caducado" />);
  expect(await screen.findByRole("heading", { name: "Encuesta no disponible" })).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toMatch(/no corresponde a ninguna campaña abierta/);
  expect(screen.getByText(/pide el enlace actualizado a quien te lo envió/)).toBeTruthy();
  expect(screen.queryByLabelText("Tu área")).toBeNull();
});

test("the link shows the company's logo next to its name, and no image when it has none (REQ-29)", async () => {
  const logo = "data:image/png;base64,iVBORw0KGgo=";
  server({ ...campaign, company: { name: "Empresa de prueba", logo } });
  render(<Pulse link="codigo" />);
  const image = (await screen.findByAltText("Logo de Empresa de prueba")) as HTMLImageElement;
  expect(image.getAttribute("src")).toBe(logo);
  cleanup();
  server();
  render(<Pulse link="codigo" />);
  expect(await screen.findByText("Tu respuesta es anónima.")).toBeTruthy();
  expect(document.querySelector(".pulse-brand img")).toBeNull();
});

test("the survey link shows the white version of the Ethical Strategists wordmark on the navy header", async () => {
  server();
  location.hash = "#/encuesta/codigo";
  render(<App />);
  expect((await screen.findByAltText("Ethical Strategists")).classList.contains("brand-logo-negative")).toBe(true);
});
