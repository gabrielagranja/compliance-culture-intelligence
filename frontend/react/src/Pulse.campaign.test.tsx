// @vitest-environment jsdom
// Pulse connected to an open campaign (add-consultancy-mvp 6.1): same journey, anonymous submission.
import React from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Pulse } from "./App";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const campaign = {
  company: { id: "empresa-fixture", name: "Empresa de prueba" },
  campaign: { id: "2027-03", label: "Marzo de 2027" },
  questionnaire_version: "2",
  areas: [{ id: "comercial", label: "Comercial" }],
  notice: "Respuesta anónima (fixture).",
};

function server() {
  const posts: { url: string; headers: Record<string, string>; body: Record<string, string> }[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/demo-users")) return json([{ id: "empleado-fixture", label: "Persona empleada", role: "empleado" }]);
      if (url.endsWith("/pulse/campaign")) return json(campaign);
      if (url.endsWith("/pulse/responses")) {
        posts.push({ url, headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) });
        return json({ status: "recibida" }, 201);
      }
      return json({ error: "no" }, 404);
    }),
  );
  return posts;
}

test("answers the open campaign anonymously with only the area, the answers and the comment", async () => {
  const posts = server();
  const user = userEvent.setup();
  render(<Pulse />);
  expect(await screen.findByText(/Campaña abierta: Marzo de 2027 · Empresa de prueba/)).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await user.click(screen.getByRole("button", { name: /Comenzar cuestionario/ }));
  for (let block = 0; block < 3; block++) {
    for (const radio of screen.getAllByRole("radio", { name: "No lo sé" })) await user.click(radio);
    await user.click(screen.getByText("Continuar"));
  }
  await user.click(screen.getByText("Enviar respuesta anónima"));
  expect(await screen.findByText(/Tu respuesta se ha enviado de forma anónima/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Gracias por tu respuesta" })).toBeTruthy();
  expect(screen.queryByText(/probar el Pulse/)).toBeNull();
  expect(posts).toHaveLength(1);
  const { body } = posts[0];
  expect(Object.keys(body).sort()).toEqual(["area", "campaign", ...Array.from({ length: 12 }, (_, i) => `P${String(i + 1).padStart(2, "0")}`)].sort());
  expect(body.campaign).toBe("2027-03");
});

test("without the API the journey stays a local practice that sends nothing", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
  render(<Pulse />);
  expect(screen.getByText(/Solo prueba local: sin envío ni almacenamiento/)).toBeTruthy();
  expect(screen.getByLabelText("Área ficticia")).toBeTruthy();
});

test("a campaign opened while the app is running is picked up when the Pulse is shown again", async () => {
  let open = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/demo-users")) return json([{ id: "empleado-fixture", label: "Persona empleada", role: "empleado" }]);
      if (url.endsWith("/pulse/campaign")) return open ? json(campaign) : json({ detail: "Sin campaña abierta" }, 404);
      return json({}, 404);
    }),
  );
  const { rerender } = render(<Pulse visible={false} />);
  rerender(<Pulse visible />);
  expect(await screen.findByLabelText("Área ficticia")).toBeTruthy();
  open = true; // the consultancy opens a campaign in another view
  rerender(<Pulse visible={false} />);
  rerender(<Pulse visible />);
  expect(await screen.findByText(/Campaña abierta: Marzo de 2027 · Empresa de prueba/)).toBeTruthy();
});
