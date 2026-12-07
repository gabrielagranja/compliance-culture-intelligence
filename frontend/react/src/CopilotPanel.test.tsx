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
