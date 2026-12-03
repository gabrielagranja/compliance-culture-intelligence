// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Pulse } from "./App";
afterEach(cleanup);
test("corregir respuestas elimina errores y finalizar borra el borrador", async () => {
  const user = userEvent.setup();
  render(<Pulse />);
  await user.click(screen.getByText("Continuar"));
  expect(screen.getByRole("alert")).toBeTruthy();
  await user.selectOptions(
    screen.getByLabelText("Área ficticia"),
    "operaciones",
  );
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(screen.getByText("Continuar"));
  for (let block = 0; block < 3; block++) {
    await user.click(screen.getByText("Continuar"));
    expect(screen.getByRole("alert")).toBeTruthy();
    for (const radio of screen.getAllByRole("radio", { name: "No lo sé" }))
      await user.click(radio);
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByText("Continuar"));
  }
  await user.type(screen.getByRole("textbox"), "<script>alert(1)</script>");
  expect(document.querySelector("script")).toBeNull();
  await user.click(screen.getByText("Finalizar la prueba"));
  await user.click(screen.getByText("Volver a probar"));
  expect(
    (screen.getByLabelText("Área ficticia") as HTMLSelectElement).value,
  ).toBe("");
});

import Results from "./Results";
test("muestra la base por pregunta y oculta cifras al cambiar a grupos protegidos", async () => {
  const user = userEvent.setup();
  render(<Results />);
  await user.click(screen.getByText(/Claridad:/));
  expect(
    screen.getByText(/32 favorables de 38 respuestas válidas/),
  ).toBeTruthy();
  for (const area of ["direccion", "servicios"]) {
    await user.selectOptions(
      screen.getByLabelText("Población del indicador"),
      area,
    );
    expect(screen.getByRole("status").textContent).toContain("Grupo protegido");
    expect(screen.queryByText(/Participación:/)).toBeNull();
  }
  await user.selectOptions(screen.getByRole("combobox"), "empty");
  expect(screen.getByRole("status").textContent).toContain("No hay resultados");
});
