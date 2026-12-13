// @vitest-environment jsdom
// A campaign that rewrote or removed official questions (REQ-27): the panels say why there is no figure, in text.
import React from "react";
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Results from "./Results";
import DimensionComparison from "./DimensionComparison";
import { aggregated, leftOut, unavailable, type AggregatedResults } from "./pulseData";

afterEach(cleanup);

// The demo output with P06 rewritten: P06 and its dimension (viabilidad) carry no figure, as the backend sends them.
function withP06Rewritten(): AggregatedResults {
  const data = structuredClone(aggregated);
  data.questionnaire_intact = false;
  data.excluded_questions = [{ id: "P06", dimension: "viabilidad", reason: "modificada" }];
  for (const group of [data.company, ...data.areas]) {
    group.questions = group.questions?.map((q) => (q.id === "P06" ? { id: q.id, dimension: q.dimension, status: "excluded", reason: "modificada" } : q));
    group.dimensions = group.dimensions?.map((d) => (d.id === "viabilidad" ? { id: d.id, label: d.label, status: "excluded", reason: "modificada" } : d));
  }
  return data;
}

test("the detail says which question was rewritten and that its dimension is not calculated", async () => {
  const user = userEvent.setup();
  render(<Results data={withP06Rewritten()} source="Prueba." />);
  const viability = screen.getByText(/^Viabilidad:/).closest("details")!;
  expect(viability.querySelector("summary")?.textContent).toContain("No se calcula: se modificó una de sus preguntas");
  await user.click(viability.querySelector("summary")!);
  const p06 = within(viability).getByText(/Pregunta modificada en esta campaña: fuera de los indicadores\./).closest("p")!;
  expect(p06.textContent).toMatch(/^P06/);
  expect(p06.textContent).not.toMatch(/Fortaleza \d/);
  // P05, asked as written, keeps its figure.
  expect(within(viability).getByText(/Fortaleza \d/).closest("p")!.textContent).toMatch(/^P05/);
});

test("the dimension table names the change instead of a lack of answers", () => {
  const data = withP06Rewritten();
  const links = { distribution: "#", evidence: "#", copilot: "#", evolution: "#" };
  render(<DimensionComparison dimensions={data.company.dimensions!} campaignLabel="Mayo de 2027" links={links} />);
  const row = screen.getByRole("row", { name: /Viabilidad/ });
  expect(row.textContent).toContain("No se calcula: se modificó una de sus preguntas");
  expect(screen.getByRole("row", { name: /Claridad/ }).textContent).toMatch(/\d %/);
});

test("the changes of a campaign give the questions and dimensions left out, in the questionnaire's order", () => {
  expect(leftOut({ P11: null, P06: "Otro texto" })).toEqual({
    questions: [{ id: "P06", dimension: "viabilidad", reason: "modificada" }, { id: "P11", dimension: "sancionabilidad", reason: "quitada" }],
    dimensions: [{ id: "viabilidad", label: "Viabilidad" }, { id: "sancionabilidad", label: "Sancionabilidad" }],
  });
  expect(unavailable({ status: "insufficient" }, "dimension")).toBe("Base insuficiente");
  expect(unavailable({ status: "excluded", reason: "quitada" }, "question")).toBe("Pregunta quitada en esta campaña");
});
