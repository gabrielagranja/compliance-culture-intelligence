// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import App from "./App";
import Home from "./Home";
import PublicIndicators from "./PublicIndicators";
import Results from "./Results";
import { clientQuestions } from "./clientQuestions";

afterEach(() => {
  cleanup();
  location.hash = "";
});

test("la aplicación abre en el inicio que explica el producto", () => {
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
  render(<Results />);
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
