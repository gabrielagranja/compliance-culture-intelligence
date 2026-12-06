// The client's three questions and how the Pulse, the public references and the model answer them.
// Versioned definition in shared/panel/client-questions.json (pending validation by Ethical Strategists);
// tests/test_panel.py checks that every referenced dimension, question and factor exists.
import definition from "../../../shared/panel/client-questions.json";
import { questionnaire } from "./pulseData";

export type ClientQuestion = {
  id: string;
  number: number;
  title: string;
  meaning: string;
  pulse_dimensions: string[];
  public_dimensions: string[];
  uses_model: boolean;
  gap: string;
};

export type ModelLink = { factor: string; pulse_questions: string[]; reading: string };

export const clientQuestions = definition.questions as ClientQuestion[];
export const modelLinks = definition.model_links as ModelLink[];
export const factorsWithoutPulseQuestion = definition.model_factors_without_pulse_question;
export const definitionStatus = definition.status;

export const questionForPulseDimension = (dimension: string) =>
  clientQuestions.find((q) => q.pulse_dimensions.includes(dimension));

export const questionForPublicDimension = (dimension: string) =>
  clientQuestions.find((q) => q.public_dimensions.includes(dimension));

/** Model factors measured by the Pulse questions of one dimension. */
export function modelFactorsForPulseDimension(dimension: string): ModelLink[] {
  const ids = new Set(questionnaire.questions.filter((q) => q.dimension === dimension).map((q) => q.id));
  return modelLinks.filter((link) => link.pulse_questions.some((id) => ids.has(id)));
}
