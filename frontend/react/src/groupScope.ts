// A recommendation may point at teams or areas only when a published area result backs it (#94). The check only
// signals the text for the approver's review: it never edits or hides what was written.
const GROUP_WORDS = /(?<!\p{L})(equipos?|áreas?|departamentos?|sedes?|unidades|grupos?)(?!\p{L})/iu;

type Backing = { kind: string; population?: { type: string } | null };

export function unbackedGroupMention(text: string, evidence: Backing[]): boolean {
  if (!GROUP_WORDS.test(text)) return false;
  return !evidence.some((e) => (e.kind === "indicador_pulse" || e.kind === "cambio_pulse") && e.population && e.population.type !== "empresa");
}

export const GROUP_REVIEW_NOTE =
  "Pendiente de revisión por Alejandro: menciona equipos o áreas, pero ningún resultado por área publicado la respalda.";
/** Said wherever the flag appears: the check helps the review, it guarantees nothing. */
export const GROUP_DETECTOR_NOTICE =
  "El detector es orientativo: busca palabras como «equipo», «área» o «departamento» y puede no identificar todas las referencias. No es una garantía de privacidad.";
