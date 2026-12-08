// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import App from "./App";
import Home, { offers } from "./Home";
import PublicIndicators from "./PublicIndicators";
import Results from "./Results";
import { clientQuestions } from "./clientQuestions";
import type { AggregatedResults } from "./pulseData";
import fixture from "./fixtures/campaign-results.json";

afterEach(() => {
  cleanup();
  location.hash = "";
});

test("la aplicación abre en el acceso al espacio de trabajo, no en las páginas públicas", () => {
  render(<App />);
  expect(screen.getByRole("main").dataset.view).toBe("consultoria");
  expect(screen.queryByRole("navigation", { name: "Navegación principal" })).toBeNull();
  expect(screen.queryByText("Saber dónde mirar primero.")).toBeNull();
});

test("el inicio público que explica el producto sigue en su ruta", () => {
  location.hash = "#/resumen";
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "Inicio" })).toBeTruthy();
  expect(screen.getByText("Saber dónde mirar primero.")).toBeTruthy();
});

test("el inicio presenta las tres preguntas del cliente, cómo funciona y lo que es demostración", () => {
  render(<Home />);
  for (const q of clientQuestions) expect(screen.getByRole("heading", { name: q.title })).toBeTruthy();
  expect(screen.getByText("Cuatro pasos")).toBeTruthy();
  expect(screen.getByText("Priorizar con evidencia")).toBeTruthy();
  expect(screen.getByText("Qué es demostración y qué llega con el piloto")).toBeTruthy();
  expect(screen.getAllByText(/pendiente de validar con Ethical Strategists/).length).toBeGreaterThan(0);
});

test("los resultados agrupan las dimensiones por pregunta y priorizan con el modelo", () => {
  // Fixture with a chosen order of improvement (H07), independent of the demo export.
  const data = structuredClone(fixture) as unknown as AggregatedResults;
  const improvement: Record<string, number> = { transparencia: 70, sancionabilidad: 65, capacidad_discusion: 60 };
  for (const d of data.company.dimensions ?? []) d.improvement_percent = improvement[d.id] ?? 10;
  render(<Results data={data} />);
  expect(screen.getByText("Las tres preguntas")).toBeTruthy();
  const priorities = screen.getByText("Para revisar primero").closest("div")!;
  const items = within(priorities).getAllByRole("listitem");
  expect(items.map((li) => li.querySelector("strong")!.textContent)).toEqual([
    "Transparencia",
    "Sancionabilidad",
    "Capacidad de discusión",
  ]);
  expect(items[0].textContent).not.toMatch(/Respaldado por el modelo/);
  expect(items[1].textContent).toMatch(/«Falta de reconocimiento» se asocia al acoso/);
  expect(items[2].textContent).toMatch(/«Comunicación o cooperación deficiente» se asocia al acoso/);
});

test("las referencias muestran el análisis exploratorio y qué factores del modelo mide el Pulse", () => {
  render(<PublicIndicators />);
  expect(screen.getByText(/La dirección ve la cultura ética mejor que quienes llevan las cuentas/)).toBeTruthy();
  expect(screen.getByText(/Sesgo de aquiescencia/)).toBeTruthy();
  expect(screen.getByText(/Lo mide el Pulse: P09, P10/)).toBeTruthy();
  expect(screen.getAllByText(/El Pulse no lo pregunta/)).toHaveLength(2); // third-party violence, autonomy
  expect(screen.getAllByText(/^Pregunta [123]$/).length).toBeGreaterThan(0);
});

// add-react-experience 2.2: every capability marked «En la demo» points to a view that shows it.
const shownIn: Record<string, { view: () => React.ReactElement; text: RegExp }> = {
  "Priorizar con evidencia": { view: () => <Results />, text: /Respaldado por el modelo/ },
  "Comparar con referencias externas": { view: () => <PublicIndicators />, text: /España frente a la UE-27/ },
  "Controlar la calidad de la encuesta": { view: () => <PublicIndicators />, text: /Sesgo de aquiescencia/ },
  "Garantizar el anonimato": { view: () => <Results />, text: /Población del indicador/ },
  "Trazabilidad de cada cifra": { view: () => <PublicIndicators />, text: /Ficha de la fuente y limitaciones/ },
};
test.each(offers.filter((o) => o.status === "En la demo"))("«$title» se puede comprobar en la demo", (offer) => {
  const check = shownIn[offer.title];
  expect(check, `sin respaldo verificado para «${offer.title}»`).toBeTruthy();
  expect(offer.evidence).toMatch(/^#(resultados|fuentes)$/);
  render(check.view());
  expect(screen.getAllByText(check.text).length).toBeGreaterThan(0);
});

test("el inicio no afirma reproducibilidad ni controles del Pulse que no están en la demo", () => {
  render(<Home />);
  const text = document.body.textContent!;
  expect(text).not.toMatch(/se reproduce desde cero/);
  expect(text).toMatch(/el mismo control sobre sus respuestas llega con el piloto/);
});
