import { expect, test } from "vitest";
import { inChooser, isSection, sectionHref } from "./sections";

test("cada entrada lleva a su sección si la ruta da el contexto que necesita, y si no, al selector", () => {
  expect(sectionHref("campanas")).toBe("/consultoria/elegir/campanas");
  expect(sectionHref("campanas", "e1")).toBe("/consultoria/e1/campanas");
  expect(sectionHref("portal", "e1")).toBe("/consultoria/e1/portal");
  expect(sectionHref("hallazgos")).toBe("/consultoria/elegir/hallazgos");
  expect(sectionHref("hallazgos", "e1")).toBe("/consultoria/elegir/hallazgos/e1");
  expect(sectionHref("hallazgos", "e1", "2026-11")).toBe("/consultoria/e1/2026-11/revision");
  expect(sectionHref("analisis", "e1", "2026-11")).toBe("/consultoria/e1/2026-11");
  expect(sectionHref("planes", "e1", "2026-11")).toBe("/consultoria/e1/2026-11/planes");
  expect(sectionHref("informes", "e1", "2026-11")).toBe("/consultoria/e1/2026-11/informes");
  expect(inChooser("/consultoria/elegir/planes/e1", "planes")).toBe(true);
  expect(inChooser("/consultoria/elegir/planesx", "planes")).toBe(false);
  expect(isSection("hallazgos")).toBe(true);
  expect(isSection("toString")).toBe(false);
});
