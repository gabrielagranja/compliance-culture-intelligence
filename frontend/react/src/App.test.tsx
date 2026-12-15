// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App, { Pulse } from "./App";
afterEach(cleanup);
test("corregir respuestas elimina errores y finalizar borra el borrador", async () => {
  const user = userEvent.setup();
  render(<Pulse />);
  await user.click(screen.getByRole("button", { name: /Empezar la encuesta/ }));
  expect(screen.getByRole("alert")).toBeTruthy();
  await user.selectOptions(
    screen.getByLabelText("Tu área"),
    "operaciones",
  );
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(screen.getByRole("button", { name: /Empezar la encuesta/ }));
  for (let block = 0; block < 3; block++) {
    await user.click(screen.getByRole("button", { name: /^(Siguiente|Revisar y enviar)$/ }));
    expect(screen.getByRole("alert")).toBeTruthy();
    for (const radio of screen.getAllByRole("radio", { name: "No lo sé" }))
      await user.click(radio);
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^(Siguiente|Revisar y enviar)$/ }));
  }
  await user.type(screen.getByRole("textbox"), "<script>alert(1)</script>");
  expect(document.querySelector("script")).toBeNull();
  await user.click(screen.getByText("Finalizar la prueba"));
  expect(screen.getByRole("heading", { name: "Gracias por probar el Pulse" })).toBeTruthy();
  expect(screen.getByText(/Era una prueba local/)).toBeTruthy();
  expect(screen.queryByText(/se ha enviado de forma anónima/)).toBeNull();
  await user.click(screen.getByText("Volver a probar"));
  expect(
    (screen.getByLabelText("Tu área") as HTMLSelectElement).value,
  ).toBe("");
}, 15_000); // It answers the whole questionnaire key by key: several seconds when the suite runs in parallel.

import shared from "../../../shared/pulse/questionnaire-v2.json";
test("muestra las preguntas y opciones de la definición compartida v2", async () => {
  const user = userEvent.setup();
  render(<Pulse />);
  await user.selectOptions(screen.getByLabelText("Tu área"), "comercial");
  await user.click(screen.getByRole("button", { name: /Empezar la encuesta/ }));
  const legends = [...document.querySelectorAll("legend")].map((l) => l.textContent);
  expect(legends).toEqual(shared.questions.slice(0, 4).map((q) => q.text));
  for (const label of [...shared.questions[0].options!, shared.dont_know_label])
    expect(screen.getAllByRole("radio", { name: label }).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("radio", { name: "Siempre o casi siempre" }).length).toBe(2);
  expect(screen.queryByText(/desacuerdo/)).toBeNull();
});

import Results from "./Results";
import type { AggregatedResults } from "./pulseData";
import fixture from "./fixtures/campaign-results.json";
// Fixture instead of the demo export (H07): the assertions do not depend on the dataset's figures.
test("muestra fortalezas del backend y oculta cifras al cambiar a grupos protegidos", async () => {
  const user = userEvent.setup();
  render(<Results data={fixture as unknown as AggregatedResults} />);
  await user.click(screen.getByText(/Claridad:/));
  const p01 = screen.getByText("P01").closest("p")!.textContent;
  expect(p01).toContain("Fortaleza 50 % de 20 respuestas válidas");
  expect(p01).toContain("«No lo sé»: 10 % de las recibidas");
  expect(screen.queryByText(/favorable/i)).toBeNull();
  await user.selectOptions(screen.getByLabelText("Población del indicador"), "fixture-a");
  expect(screen.getAllByText(/Fortaleza 60 %/).length).toBeGreaterThan(0);
  await user.selectOptions(screen.getByLabelText("Población del indicador"), "fixture-b");
  expect(screen.getByRole("status").textContent).toContain("Grupo protegido");
  expect(screen.queryByText(/Fortaleza/)).toBeNull();
  expect(screen.queryByText(/Participación:/)).toBeNull();
});

test("«Metodología» es una página pública que explica cómo se calculan las observaciones, sin datos", async () => {
  location.hash = "#/metodologia";
  render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: "Metodología de las observaciones" })).toBeTruthy();
  for (const name of ["Base de respuestas", "Intervalo orientativo del 95 %", "Umbrales y comparaciones", "Privacidad y datos comprobados", "Límites de la lectura"])
    expect(screen.getByRole("heading", { level: 2, name })).toBeTruthy();
  expect(screen.getByText(/no está validado con datos reales/)).toBeTruthy();
  location.hash = "";
});

test("«Metodología» reúne las limitaciones generales que ya no se repiten en cada observación", async () => {
  location.hash = "#/metodologia";
  render(<App />);
  expect(await screen.findByText("Los hallazgos describen asociaciones y diferencias agregadas; no establecen causas.")).toBeTruthy();
  expect(screen.getByText("Una fortaleza agregada puede ocultar diferencias entre grupos que no se publican por privacidad.")).toBeTruthy();
  expect(screen.queryByText(/^Datos sintéticos/)).toBeNull();
  location.hash = "";
});
