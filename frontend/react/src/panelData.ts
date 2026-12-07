// Aggregated public indicators and model summary exported by the backend
// (`uv run cci export-panel`). No microdata reaches the frontend.
import indicatorsJson from "../../../shared/panel/public-indicators.json";
import modelJson from "../../../shared/panel/model.json";

export type Participation = {
  status: "calculated" | "not_calculable";
  message: string;
  valid: number;
  denominator: number | null;
  rate_percent: number | null;
  valid_rate_percent: number | null;
};

export type SourceSheet = {
  source_id: string;
  name: string;
  access_reference: string;
  consulted_on: string;
  license: string;
  evaluation_status: string;
  status: "available" | "not_approved" | "validation_failed";
  data_reference?: string;
  participation?: Participation;
  limitations?: string[];
  analysis?: {
    sample: Record<string, number>;
    reliability: { set: string; cronbach_alpha: number }[];
    position_gap: {
      dimension: string;
      owner_managers_percent: number;
      accountants_percent: number;
      difference_points: number;
    }[];
    straight_lining: number;
    acquiescence: { item: string; mean: number; rest_of_block_mean: number; spearman_min: number; spearman_max: number }[];
  };
  validation?: {
    rows_received: number;
    rows_valid: number;
    rows_invalid: number;
    rows_excluded_by_rule: number;
    missing_columns: string[];
  };
};

export type PanelData = {
  note: string;
  sources: SourceSheet[];
  indicators: PublicIndicator[];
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
  spain: { pr_auc: number; roc_auc: number; n: number; positives: number; insufficient_sample?: boolean };
  // Methodological notices (improve-model-evaluation-reporting): no probability is ever shown as risk.
  calibration?: { brier: number; brier_reference: number; worse_than_reference: boolean; notice: string };
  min_positives?: number;
  allowed_reading?: string;
  associated_factors: { factor: string; importance: number }[];
  fairness: Record<string, { recall_gap: number; calibration_gap: number; flagged: boolean }>;
  limitations: string[];
  source_citation: string;
};

export const panel = indicatorsJson as unknown as PanelData;

export const model = modelJson as unknown as ModelSummary;

export const isAvailable = (i: PublicIndicator) => i.status === "available" && typeof i.value_percent === "number";

export const ofSource = (data: PanelData, sourceId: string) => data.indicators.filter((i) => i.source_id === sourceId);

export function byDimension(indicators: PublicIndicator[]) {
  const groups = new Map<string, { label: string; items: PublicIndicator[] }>();
  for (const i of indicators) {
    const group = groups.get(i.dimension.id) ?? { label: i.dimension.label, items: [] };
    group.items.push(i);
    groups.set(i.dimension.id, group);
  }
  return [...groups.entries()].map(([id, g]) => ({ id, ...g }));
}

/** Pairs Spain (`es_*`) and EU-27 (`eu27_*`) indicators measuring the same question; either may lack valid responses. */
export function spainVsEurope(indicators: PublicIndicator[]) {
  const eu = new Map(
    indicators.filter((i) => i.indicator_id.startsWith("eu27_")).map((i) => [i.indicator_id.slice(5), i]),
  );
  return indicators
    .filter((i) => i.indicator_id.startsWith("es_") && eu.has(i.indicator_id.slice(3)))
    .map((es) => ({ es, eu: eu.get(es.indicator_id.slice(3))! }));
}
