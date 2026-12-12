// Single source of truth for the Pulse: the versioned questionnaire and the
// aggregated demo output produced by the backend (`cci pulse --export`).
import questionnaireJson from "../../../shared/pulse/questionnaire-v2.json";
import demoAreasJson from "../../../shared/pulse/demo-areas.json";
import aggregatedJson from "../../../shared/pulse/demo-aggregated.json";

export const DONT_KNOW = "dont_know";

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

export type QuestionResult = {
  id: string;
  dimension: string;
  status: "published" | "insufficient" | "protected";
  reason?: "supresion_complementaria";
  strength_percent?: number;
  improvement_percent?: number;
  valid?: number;
  dont_know_percent?: number;
  company_strength_percent?: number;
  difference_points?: number;
};

export type DimensionResult = {
  id: string;
  label: string;
  status: "published" | "insufficient";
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
