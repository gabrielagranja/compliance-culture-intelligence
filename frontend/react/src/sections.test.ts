import { expect, test } from "vitest";
import { inOverview, isSection, routeCompany, sectionHref, sectionOf } from "./sections";

test("cada entrada lleva a su sección si la ruta da el contexto que necesita, y si no, a su visión de la cartera", () => {
  expect(sectionHref("campanas")).toBe("/consultoria/cartera/campanas");
  expect(sectionHref("campanas", "e1")).toBe("/consultoria/e1/campanas");
  expect(sectionHref("portal")).toBe("/consultoria/cartera/portal");
  expect(sectionHref("portal", "e1")).toBe("/consultoria/e1/portal");
  expect(sectionHref("hallazgos")).toBe("/consultoria/cartera/hallazgos");
  expect(sectionHref("hallazgos", "e1")).toBe("/consultoria/cartera/hallazgos/e1");
  expect(sectionHref("hallazgos", "e1", "2026-11")).toBe("/consultoria/e1/2026-11/revision");
  expect(sectionHref("analisis", "e1", "2026-11")).toBe("/consultoria/e1/2026-11");
  expect(sectionHref("planes", "e1", "2026-11")).toBe("/consultoria/e1/2026-11/planes");
  expect(sectionHref("informes", "e1", "2026-11")).toBe("/consultoria/e1/2026-11/informes");
  expect(inOverview("/consultoria/cartera/planes/e1", "planes")).toBe(true);
  expect(inOverview("/consultoria/cartera/planesx", "planes")).toBe(false);
  expect(isSection("hallazgos")).toBe(true);
  expect(isSection("toString")).toBe(false);
});

test("la empresa de la ruta incluye el filtro de la visión de la cartera", () => {
  expect(routeCompany("/consultoria/e1/2026-11/planes")).toBe("e1");
  expect(routeCompany("/consultoria/cartera/planes/e1")).toBe("e1");
  expect(routeCompany("/consultoria/cartera/planes")).toBeUndefined();
});

test("cada página de una empresa sabe a qué sección pertenece", () => {
  expect(sectionOf("/consultoria/e1/campanas")).toBe("campanas");
  expect(sectionOf("/consultoria/e1/campanas/2026-11")).toBe("campanas");
  expect(sectionOf("/consultoria/e1/2026-11")).toBe("analisis");
  expect(sectionOf("/consultoria/e1/2026-11/analisis/bloques")).toBe("analisis");
  expect(sectionOf("/consultoria/e1/evolucion")).toBe("analisis");
  expect(sectionOf("/consultoria/e1/2026-11/revision")).toBe("hallazgos");
  expect(sectionOf("/consultoria/e1/2026-11/planes")).toBe("planes");
  expect(sectionOf("/consultoria/e1/2026-11/informes")).toBe("informes");
  expect(sectionOf("/consultoria/e1/portal")).toBe("portal");
  expect(sectionOf("/consultoria/e1")).toBeUndefined();
  expect(sectionOf("/consultoria/inicio")).toBeUndefined();
  expect(sectionOf("/consultoria/cartera/planes/e1")).toBeUndefined();
});
