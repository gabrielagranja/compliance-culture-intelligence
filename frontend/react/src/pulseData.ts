// Single source of truth for the Pulse: the versioned questionnaire and the
// aggregated demo output produced by the backend (`cci pulse --export`).
import questionnaireJson from "../../../shared/pulse/questionnaire-v2.json";
import demoAreasJson from "../../../shared/pulse/demo-areas.json";
import aggregatedJson from "../../../shared/pulse/demo-aggregated.json";

export const DONT_KNOW = "dont_know";
// «Prefiero no indicarlo»: the answers count in the company total but in no area (#70).
export const UNSPECIFIED_AREA = "sin_indicar";

export type Question = {
  id: string;
  dimension: string;
  text: string;
  options: string[];
};

type RawQuestion = {
  id: string;
  dimension: string;
  text: string;
  options?: string[];
  scale?: string;
};

const scales = questionnaireJson.scales as Record<string, string[]>;

export const questionnaire = {
  version: questionnaireJson.version,
  introduction: questionnaireJson.introduction,
  dontKnowLabel: questionnaireJson.dont_know_label,
  dimensions: questionnaireJson.dimensions,
  openQuestion: questionnaireJson.open_question,
  questions: (questionnaireJson.questions as RawQuestion[]).map(
    (q): Question => ({
      id: q.id,
      dimension: q.dimension,
      text: q.text,
      options: q.options ?? scales[q.scale ?? ""] ?? [],
    }),
  ),
};

export const areas = demoAreasJson.areas.map(({ id, label }) => ({ id, label }));

export const answerValues = ["1", "2", "3", "4", DONT_KNOW];

export function dimensionLabel(id: string): string {
  return questionnaire.dimensions.find((d) => d.id === id)?.label ?? id;
}

export function questionText(id: string): string {
  return questionnaire.questions.find((q) => q.id === id)?.text ?? id;
}

// Official questions changed in one campaign (REQ-27): a new wording, or null when removed.
export type BaseChanges = Record<string, string | null>;
export const PART_SIZE = 4;

/** The official questions a campaign asks, in order: rewritten wording applied, removed ones left out.
 *  ``part`` is the part (1 to 3) the question belongs to in the official questionnaire. */
export function campaignQuestions(changes: BaseChanges = {}): (Question & { part: number; rewritten: boolean })[] {
  return questionnaire.questions
    .map((q, i) => ({ ...q, part: Math.floor(i / PART_SIZE) + 1, rewritten: typeof changes[q.id] === "string",
      text: typeof changes[q.id] === "string" ? (changes[q.id] as string) : q.text }))
    .filter((q) => changes[q.id] !== null);
}

/** Questions and dimensions out of a campaign's figures, from its changes; in the questionnaire's order. */
export function leftOut(changes: BaseChanges = {}) {
  const questions = questionnaire.questions.filter((q) => q.id in changes)
    .map((q) => ({ id: q.id, dimension: q.dimension, reason: changes[q.id] === null ? "quitada" : "modificada" }));
  const dimensions = questionnaire.dimensions.filter((d) => questions.some((q) => q.dimension === d.id));
  return { questions, dimensions };
}

/** Why a question or a dimension shows no figure: changed in this campaign, or the fallback (protection). */
export function unavailable(item: { status: string; reason?: string }, kind: "question" | "dimension", fallback = "Base insuficiente"): string {
  if (item.status !== "excluded") return fallback;
  if (kind === "dimension") return "No se calcula: se modificó una de sus preguntas";
  return item.reason === "quitada" ? "Pregunta quitada en esta campaña" : "Pregunta modificada en esta campaña";
}

export type QuestionResult = {
  id: string;
  dimension: string;
  status: "published" | "insufficient" | "protected" | "excluded";
  reason?: "supresion_complementaria" | "modificada" | "quitada";
  strength_percent?: number;
  improvement_percent?: number;
  valid?: number;
  dont_know_percent?: number;
  /** Share of each of the four options (keys "1" to "4") over the valid answers; the whole company only. */
  option_percent?: Record<string, number | null>;
  company_strength_percent?: number;
  difference_points?: number;
};

export type DimensionResult = {
  id: string;
  label: string;
  status: "published" | "insufficient" | "excluded";
  reason?: string;
  strength_percent?: number | null;
  improvement_percent?: number | null;
  company_strength_percent?: number;
  difference_points?: number;
};

export type GroupResult = {
  id: string;
  label: string;
  status: "published" | "protected";
  reason?: "grupo_pequeno" | "supresion_complementaria" | "sin_respuestas";
  responses?: number;
  headcount?: number;
  participation_percent?: number;
  comments?: number;
  questions?: QuestionResult[];
  dimensions?: DimensionResult[];
};

export type AggregatedResults = {
  questionnaire_version: string;
  /** False when the campaign rewrote or removed official questions; those and their dimensions carry no figure. */
  questionnaire_intact?: boolean;
  excluded_questions?: { id: string; dimension: string; reason: "modificada" | "quitada" }[];
  config: { dont_know: string; dimension_method: string };
  /** Privacy rules decided in the backend (cci.privacy); the interface never fixes them. */
  privacy: {
    minimum_publication: number;
    minimum_publication_status: string;
    small_area_alert: number;
    allowed_crossings: string[][];
  };
  alerts: { area: string; type: "agrupacion_recomendada"; below: number }[];
  origin: string;
  company: Omit<GroupResult, "id" | "label">;
  areas: GroupResult[];
};

export const aggregated = aggregatedJson as unknown as AggregatedResults;

// What the staff reads after sending, with the consultancy's thanks above it. Fixed: never personalised.
export const SENT_TEXT =
  "Tu respuesta se ha enviado de forma anónima. No se ha guardado tu identidad. Ya puedes cerrar esta página.";
