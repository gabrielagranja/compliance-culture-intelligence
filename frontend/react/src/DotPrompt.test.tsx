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

test("el inicio del Pulse abre con el banner, sin Dot ni pie de foto, y la sugerencia no se puede ocultar", async () => {
  const user = userEvent.setup();
  render(<Pulse />);
  expect(screen.queryByRole("img", { name: /Dot/ })).toBeNull();
  expect(document.querySelector(".pulse-banner figcaption")).toBeNull();
  const tip = screen.getByRole("complementary", { name: "Sugerencia" });
  expect(within(tip).getByText(/tu experiencia es lo que cuenta/)).toBeTruthy();
  expect(within(tip).queryByText("Ocultar sugerencia")).toBeNull();
  await user.selectOptions(screen.getByLabelText("Tu área"), "operaciones");
  await user.click(screen.getByRole("button", { name: /Comenzar cuestionario/ }));
  expect(screen.getByText("Bloque 1 de 3")).toBeTruthy();
  expect(screen.queryByRole("complementary", { name: "Sugerencia" })).toBeNull();
});

test("la vista previa muestra la empresa en el área de personalización y avisa fuera del contenido", () => {
  render(<Pulse preview={{ company: "Empresa 1", campaign: "Diciembre de 2026" }} />);
  expect(document.querySelector(".pulse-brand")?.textContent).toContain("Empresa 1");
  expect(screen.queryByText(/Campaña de diciembre/)).toBeNull();
  const notice = screen.getByText(/Vista previa para la consultora: sin envío ni almacenamiento/);
  expect(notice.closest(".pulse-welcome-frame")).toBeNull();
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
