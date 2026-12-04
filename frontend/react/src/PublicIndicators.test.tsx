// @vitest-environment jsdom
import { test, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import PublicIndicators from "./PublicIndicators";
import { available, panel, spainVsEurope } from "./panelData";

afterEach(cleanup);

test("muestra las tres fuentes con su ficha y sin vocabulario de riesgo", () => {
  const { container } = render(<PublicIndicators />);
  expect(screen.getByText(/Pymes de Malasia/)).toBeTruthy();
  expect(screen.getByText(/España frente a la UE-27/)).toBeTruthy();
  expect(screen.getByText(/Qué condiciones se asocian/)).toBeTruthy();
  expect(screen.getByText(/546 cuestionarios enviados/)).toBeTruthy();
  expect(screen.getByText("Fortalezas más marcadas")).toBeTruthy();
  expect(screen.getByText("Principales oportunidades de mejora")).toBeTruthy();
  const text = container.textContent!.toLowerCase();
  expect(text).not.toMatch(/\briesgos?\b(?! individual)/);
});

test("compara España y la UE-27 por pares de la misma pregunta", () => {
  const pairs = spainVsEurope(available("osh_pulse_2025"));
  expect(pairs.length).toBe(7);
  render(<PublicIndicators />);
  const rows = within(screen.getByRole("table")).getAllByRole("row");
  expect(rows.length).toBe(pairs.length + 1);
});

test("cada indicador de Malasia aparece con su base de cálculo", () => {
  render(<PublicIndicators />);
  const malaysia = panel.indicators.filter((i) => i.source_id === "malaysia_sme_ethics");
  expect(malaysia.length).toBe(24);
  expect(screen.getAllByText(/respuestas válidas$/).length).toBe(malaysia.length);
});

test("el modelo muestra la referencia sin modelo y los usos excluidos", () => {
  render(<PublicIndicators />);
  expect(screen.getByText("Referencia sin modelo")).toBeTruthy();
  expect(screen.getByText(/Puntuar, clasificar o señalar a personas/)).toBeTruthy();
});
