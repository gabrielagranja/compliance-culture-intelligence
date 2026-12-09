// @vitest-environment jsdom
// Hash navigation and the Pulse going back (add-react-experience 2.1).
import React from "react";
import { act } from "react";
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App, { Pulse } from "./App";

afterEach(() => {
  cleanup();
  location.hash = "";
});

const navigation = () => screen.getByRole("navigation", { name: "Navegación principal" });

test("el enlace de la vista actual lleva aria-current y el foco pasa al encabezado", async () => {
  location.hash = "#/resumen";
  render(<App />);
  const current = () => [...navigation().querySelectorAll("a[aria-current='page']")].map((a) => a.textContent);
  expect(current()).toEqual(["01Inicio"]);
  await act(async () => {
    location.hash = "#/resultados";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  await waitFor(() => expect(current()).toEqual(["03Resultados"]));
  const heading = screen.getByRole("heading", { level: 1, name: "Resultados" });
  expect(document.activeElement).toBe(heading);
  expect(document.title).toBe("Resultados · Compliance Culture Intelligence");
});

test("el enlace de salto lleva el foco al contenido principal", async () => {
  location.hash = "#/resumen";
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("link", { name: "Saltar al contenido" }));
  expect(document.activeElement).toBe(screen.getByRole("main"));
});

test("al volver a un bloque del Pulse se conservan las respuestas", async () => {
  const user = userEvent.setup();
  render(<Pulse />);
  await user.selectOptions(screen.getByLabelText("Área ficticia"), "operaciones");
  await user.click(screen.getByRole("button", { name: /Comenzar cuestionario/ }));
  const first = screen.getAllByRole("radio", { name: "No lo sé" });
  for (const radio of first) await user.click(radio);
  await user.click(screen.getByText("Continuar"));
  expect(screen.getByText("Bloque 2 de 3")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Volver" }));
  expect(screen.getByText("Bloque 1 de 3")).toBeTruthy();
  expect(screen.getAllByRole("radio", { name: "No lo sé" }).every((r) => (r as HTMLInputElement).checked)).toBe(true);
  await user.click(screen.getByRole("button", { name: "Volver" }));
  expect((screen.getByLabelText("Área ficticia") as HTMLSelectElement).value).toBe("operaciones");
});
