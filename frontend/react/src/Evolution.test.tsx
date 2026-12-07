// @vitest-environment jsdom
// Comparison between campaigns (add-consultancy-mvp 2.2), with a fixture instead of the scenario.
import React from "react";
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Evolution from "./Evolution";
import type { EvolutionResult } from "./consultancyApi";

afterEach(cleanup);

const series = (values: (number | null)[], total: number | null) => ({ values, change_points: [], total_change_points: total });
const fixture: EvolutionResult = {
  status: "comparable",
  campaigns: [
    { id: "c1", label: "Primera" },
    { id: "c2", label: "Segunda" },
  ],
  questionnaire_version: "pulse-v2",
  privacy: { minimum_publication: 5 },
  dimensions: [
    { id: "claridad", label: "Claridad" },
    { id: "apoyo", label: "Apoyo" },
  ],
  company: {
    status: "published",
    participation_percent: [70, 75],
    dimensions: { claridad: series([50, 62.5], 12.5), apoyo: series([null, 40], null) },
  },
  areas: [{ id: "pequena", label: "Área pequeña", status: "protected", reason: "protegido_en_alguna_campana" }],
  scenario: { designed: true, declared_trends: { claridad: "mejora", apoyo: "estable" }, notice: "Tendencia diseñada (fixture)." },
};

test("la tabla equivalente muestra valores, huecos, cambio y tendencia diseñada", () => {
  render(<Evolution data={fixture} />);
  expect(screen.getByText("Tendencia diseñada (fixture).")).toBeTruthy();
  const row = (name: string) => within(screen.getByRole("rowheader", { name }).closest("tr")!).getAllByRole("cell");
  expect(row("Claridad").map((c) => c.textContent)).toEqual(["50 %", "62,5 %", "+12,5 p.p.", "mejora"]);
  expect(row("Apoyo").map((c) => c.textContent)).toEqual(["No publicado", "40 %", "—", "estable"]);
  expect(screen.getByText(/Claridad: fortaleza por campaña/)).toBeTruthy();
});

test("un grupo protegido en alguna campaña no muestra su evolución", async () => {
  const user = userEvent.setup();
  render(<Evolution data={fixture} />);
  await user.selectOptions(screen.getByLabelText("Población"), "pequena");
  expect(screen.getByRole("status").textContent).toContain("menos de 5 respuestas en alguna campaña");
  expect(screen.queryByRole("table")).toBeNull();
});

test("campañas con cuestionarios distintos no se comparan", () => {
  render(<Evolution data={{ status: "not_comparable", reason: "Versiones distintas (fixture).", campaigns: [] }} />);
  expect(screen.getByRole("status").textContent).toBe("Versiones distintas (fixture).");
});
