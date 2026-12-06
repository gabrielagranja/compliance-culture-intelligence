// @vitest-environment jsdom
// The thresholds the panel cites come from the backend output, never from the interface.
import React from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../../../shared/pulse/demo-aggregated.json", async (importOriginal) => {
  const original = (await importOriginal()) as { default: Record<string, unknown> };
  const data = structuredClone(original.default) as Record<string, any>;
  data.privacy = { ...data.privacy, minimum_publication: 7, small_area_alert: 13 };
  return { default: data };
});

afterEach(cleanup);

test("el motivo de protección y la alerta citan los umbrales recibidos del backend", async () => {
  const { default: Results } = await import("./Results");
  const user = userEvent.setup();
  render(<Results />);
  await user.selectOptions(screen.getByLabelText("Población del indicador"), "direccion");
  expect(screen.getByRole("status").textContent).toContain("menos de 7 respuestas");
  expect(screen.getByText(/menos de 13 personas en\s+plantilla/)).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Población del indicador"), "comercial");
  expect(screen.getByText(/número de comentarios abiertos no se muestra/)).toBeTruthy();
});
