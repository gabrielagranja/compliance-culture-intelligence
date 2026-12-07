// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App, { Pulse } from "./App";

afterEach(() => {
  cleanup();
  location.hash = "";
});

const dot = () => screen.queryByRole("complementary", { name: "Sugerencia de Dot" });

test("Dot aparece en la bienvenida con nombre accesible y se puede ocultar", async () => {
  location.hash = "#resumen";
  render(<App />);
  expect(dot()).toBeTruthy();
  const image = screen.getByRole("img", { name: /Dot, el personaje de Ethical Strategists/ });
  expect(Number(image.getAttribute("width"))).toBeGreaterThanOrEqual(96);
  await userEvent.click(within(dot()!).getByText("Ocultar sugerencia"));
  expect(dot()).toBeNull();
});

test("Dot solo acompaña el inicio del Pulse, no las preguntas", async () => {
  const user = userEvent.setup();
  render(<Pulse />);
  expect(dot()).toBeTruthy();
  expect(screen.getByText(/«No lo sé» también es una respuesta válida/)).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Área ficticia"), "operaciones");
  await user.click(screen.getByRole("button", { name: /Comenzar cuestionario/ }));
  expect(screen.getByText("Bloque 1 de 3")).toBeTruthy();
  expect(dot()).toBeNull();
});

test.each(["resultados", "fuentes", "asistente"])("Dot no aparece en la vista %s", (view) => {
  location.hash = "#" + view;
  render(<App />);
  // The Pulse section is mounted but hidden in every view; only visible prompts count.
  const visible = screen
    .queryAllByRole("complementary", { name: "Sugerencia de Dot", hidden: true })
    .filter((el) => !el.closest("[hidden]"));
  expect(visible).toHaveLength(0);
});
