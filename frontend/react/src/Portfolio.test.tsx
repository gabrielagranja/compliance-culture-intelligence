// @vitest-environment jsdom
import { expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Portfolio from "./Portfolio";
test("la entrega queda aislada por empresa y versión", async () => {
  const u = userEvent.setup();
  render(<Portfolio />);
  const click = async (n: string) =>
    u.click(screen.getByRole("button", { name: n }));
  await click("Revisar campaña");
  expect(
    (screen.getByText("Vista previa como cliente") as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  await click("Agrupar Servicios y Dirección");
  await click("Vista previa como cliente");
  await click("Aprobar y entregar");
  await u.clear(screen.getByRole("textbox"));
  await u.type(screen.getByRole("textbox"), "Borrador privado");
  await click("Empresa cliente");
  expect(screen.queryByText("Borrador privado")).toBeNull();
  expect(screen.getByText("Servicios y Dirección")).toBeTruthy();
  await u.selectOptions(screen.getByRole("combobox"), "1");
  expect(screen.getByText("Todavía no hay resultados publicados")).toBeTruthy();
});
