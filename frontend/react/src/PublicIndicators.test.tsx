// @vitest-environment jsdom
import { test, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import PublicIndicators from "./PublicIndicators";
import { isAvailable, ofSource, panel, spainVsEurope, type PanelData, type SourceSheet } from "./panelData";

afterEach(cleanup);

const OSH_TABLE = /Respuestas favorables por indicador/;
const oshTable = () => screen.getByRole("table", { name: OSH_TABLE });

const withSource = (id: string, change: Partial<SourceSheet>, keepIndicators = false): PanelData => ({
  ...panel,
  sources: panel.sources.map((s) => (s.source_id === id ? { ...s, ...change } : s)),
  indicators: keepIndicators ? panel.indicators : panel.indicators.filter((i) => i.source_id !== id),
});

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

test("indicador disponible: valor, respuestas válidas y denominador de participación", () => {
  render(<PublicIndicators />);
  const malaysia = ofSource(panel, "malaysia_sme_ethics");
  expect(malaysia.length).toBe(24);
  expect(screen.getAllByText(/respuestas válidas$/).length).toBe(malaysia.length);
  expect(screen.getByText(/546 cuestionarios enviados; 218 respondidos/)).toBeTruthy();
});

test("tasa de participación no calculable: respuestas válidas y aviso explícito", () => {
  render(<PublicIndicators />);
  expect(screen.getByText(/28\.204 respuestas válidas\. La tasa de participación no se puede calcular/)).toBeTruthy();
});

test("compara España y la UE-27 por pares de la misma pregunta", () => {
  const pairs = spainVsEurope(ofSource(panel, "osh_pulse_2025"));
  expect(pairs.length).toBe(7);
  render(<PublicIndicators />);
  const rows = within(oshTable()).getAllByRole("row");
  expect(rows.length).toBe(pairs.length + 1);
});

test("fuente no aprobada: sin indicadores y con el motivo", () => {
  render(<PublicIndicators data={withSource("malaysia_sme_ethics", { status: "not_approved", evaluation_status: "candidate" })} />);
  expect(screen.getByText("Fuente no aprobada")).toBeTruthy();
  expect(screen.queryByText("Fortalezas más marcadas")).toBeNull();
  expect(oshTable()).toBeTruthy();
});

test("validación fallida: resumen de la validación en lugar de indicadores", () => {
  const validation = { rows_received: 3, rows_valid: 0, rows_invalid: 3, rows_excluded_by_rule: 0, missing_columns: ["e2_2"] };
  render(<PublicIndicators data={withSource("osh_pulse_2025", { status: "validation_failed", validation })} />);
  expect(screen.getByText("La validación de los datos ha fallado")).toBeTruthy();
  expect(screen.getByText(/Columnas obligatorias ausentes: e2_2/)).toBeTruthy();
  expect(screen.queryByRole("table", { name: OSH_TABLE })).toBeNull();
});

test("indicador sin respuestas válidas se muestra sin valor", () => {
  const data: PanelData = {
    ...panel,
    indicators: panel.indicators.map((i) =>
      i.indicator_id === "es_no_harassment" ? { ...i, status: "no_valid_responses", value_percent: null } : i,
    ),
  };
  expect(data.indicators.filter(isAvailable).length).toBe(panel.indicators.length - 1);
  render(<PublicIndicators data={data} />);
  expect(within(oshTable()).getByText("Sin respuestas válidas")).toBeTruthy();
});

test("el modelo muestra la referencia sin modelo y los usos excluidos", () => {
  render(<PublicIndicators />);
  expect(screen.getByText("Referencia sin modelo")).toBeTruthy();
  expect(screen.getByText(/Puntuar, clasificar o señalar a personas/)).toBeTruthy();
});

test("la ficha del modelo muestra los avisos de calibración y de muestra insuficiente, sin probabilidades como riesgo", () => {
  render(<PublicIndicators />);
  const notes = screen.getByRole("note", { name: "Avisos metodológicos del modelo" });
  expect(notes.textContent).toContain("no son estimaciones de riesgo individual");
  expect(notes.textContent).toContain("España");
  expect(notes.textContent).toContain("muestra insuficiente");
  expect(notes.textContent).toContain("Nunca una probabilidad para valorar a una persona");
});
