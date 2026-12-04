// Aggregated public indicators and model summary exported by the backend
// (`uv run cci export-panel`). No microdata reaches the frontend.
import indicatorsJson from "../../../shared/panel/public-indicators.json";
import modelJson from "../../../shared/panel/model.json";

export type SourceSheet = {
  source_id: string;
  name: string;
  access_reference: string;
  consulted_on: string;
  license: string;
  participation: string;
  data_reference: string;
  limitations: string[];
};

export type PublicIndicator = {
  indicator_id: string;
  source_id: string;
  dimension: { id: string; label: string };
  question: string;
  population: string;
  weight_column: string | null;
  status: string;
  value_percent: number | null;
  improvement_percent: number | null;
  favorable_responses: number;
  valid_responses: number;
  non_substantive_responses: number;
};

export type ModelSummary = {
  run_id: string;
  task: string;
  intended_use: string;
  excluded_uses: string[];
  selected_model: string;
  metrics: {
    pr_auc: number;
    pr_auc_ci95: [number, number];
    roc_auc: number;
    baseline_pr_auc: number;
    n: number;
    positives: number;
  };
  spain: { pr_auc: number; roc_auc: number; n: number; positives: number };
  associated_factors: { factor: string; importance: number }[];
  fairness: Record<string, { recall_gap: number; calibration_gap: number; flagged: boolean }>;
  limitations: string[];
  source_citation: string;
};

export const panel = indicatorsJson as unknown as {
  note: string;
  sources: SourceSheet[];
  indicators: PublicIndicator[];
};

export const model = modelJson as unknown as ModelSummary;

export const source = (id: string) => panel.sources.find((s) => s.source_id === id);

export const available = (sourceId: string) =>
  panel.indicators.filter(
    (i) => i.source_id === sourceId && i.status === "available" && typeof i.value_percent === "number",
  );

export function byDimension(indicators: PublicIndicator[]) {
  const groups = new Map<string, { label: string; items: PublicIndicator[] }>();
  for (const i of indicators) {
    const group = groups.get(i.dimension.id) ?? { label: i.dimension.label, items: [] };
    group.items.push(i);
    groups.set(i.dimension.id, group);
  }
  return [...groups.entries()].map(([id, g]) => ({ id, ...g }));
}

/** Pairs Spain (`es_*`) and EU-27 (`eu27_*`) indicators measuring the same question. */
export function spainVsEurope(indicators: PublicIndicator[]) {
  const eu = new Map(
    indicators.filter((i) => i.indicator_id.startsWith("eu27_")).map((i) => [i.indicator_id.slice(5), i]),
  );
  return indicators
    .filter((i) => i.indicator_id.startsWith("es_") && eu.has(i.indicator_id.slice(3)))
    .map((es) => ({ es, eu: eu.get(es.indicator_id.slice(3))! }));
}
