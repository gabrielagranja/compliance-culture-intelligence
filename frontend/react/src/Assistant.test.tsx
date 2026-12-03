// @vitest-environment jsdom
import { test, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Assistant from "./Assistant";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
test("ejemplos locales sin red y abstención sin citas anteriores", async () => {
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  render(<Assistant enabled={false} />);
  await userEvent.click(screen.getByText(/Ejemplo: ¿Dónde/));
  expect(screen.getByText("Pasajes citados")).toBeTruthy();
  await userEvent.click(screen.getByText(/Ejemplo sin evidencia/));
  expect(screen.queryByText("Pasajes citados")).toBeNull();
  expect(f).not.toHaveBeenCalled();
});
test("descarta respuestas sin citas y permite reintentar", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        status: "answered",
        answer: "No mostrar",
        citations: [],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        status: "answered",
        answer: "Registrar",
        citations: [{ section: "1", quote: "Registrar regalos" }],
      }),
    );
  vi.stubGlobal("fetch", f);
  render(<Assistant enabled />);
  await userEvent.type(screen.getByRole("textbox"), "¿Regalos?");
  await userEvent.click(screen.getByText("Consultar"));
  expect(await screen.findByText(/No se pudo verificar/)).toBeTruthy();
  expect(screen.queryByText("No mostrar")).toBeNull();
  await userEvent.click(screen.getByText("Consultar"));
  expect(await screen.findByText("Pasajes citados")).toBeTruthy();
});
