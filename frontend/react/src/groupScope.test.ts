import { expect, test } from "vitest";
import { unbackedGroupMention } from "./groupScope";

const company = [{ kind: "indicador_pulse", population: { type: "empresa" } }];
const area = [{ kind: "indicador_pulse", population: { type: "area" } }];

test("una recomendación que nombra equipos o áreas sin resultado por área publicado se señala para revisión", () => {
  expect(unbackedGroupMention("Revisar con los mandos los recursos y plazos de los equipos con menor valoración.", company)).toBe(true);
  expect(unbackedGroupMention("Reforzar la formación en las áreas comerciales.", company)).toBe(true);
  // Backed by a published area result, or not naming any group: nothing to flag.
  expect(unbackedGroupMention("Revisar los plazos de los equipos con menor valoración.", area)).toBe(false);
  expect(unbackedGroupMention("Revisar los objetivos con los mandos.", company)).toBe(false);
  // External sources never back a statement about the company's groups.
  expect(unbackedGroupMention("Hablar con los equipos.", [{ kind: "indicador_publico", population: { type: "area" } }])).toBe(true);
  // Whole words only.
  expect(unbackedGroupMention("Mejorar el equipamiento.", company)).toBe(false);
});
