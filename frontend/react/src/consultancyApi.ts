// Client of the consultancy API (`uv run cci api`, proxied by Vite under /api/v1).
// The demo identity travels in a header; the server authorises every request,
// so this module never decides what a user may see.
import type { AggregatedResults, BaseChanges } from "./pulseData";

export const API_PREFIX = "/api/v1";
export const DEMO_HEADER = "X-Demo-User";

// permissions: to describe each profile only; the server checks every action.
export type DemoUser = { id: string; label: string; role: "consultor" | "corporativo" | "empleado"; permissions?: string[] };
export type Company = { id: string; name: string; origin: string };
export type Campaign = { id: string; label: string; questionnaire_version: string; status: string };
export type CampaignSettings = {
  id: string;
  label: string;
  status: string;
  questionnaire_version: string;
  welcome: string;
  closes_on: string | null;
  link_code: string | null;
  custom_questions: CustomQuestion[];
  // Official questions rewritten (text) or removed (null) in this campaign: out of its figures.
  base_changes?: BaseChanges;
  // Versions published while open: number and date only, never how many answered each one (#93).
  versions?: { version: number; published_at: string }[];
  // The privacy notice the staff reads: fixed by the platform, shown to the consultant to read only.
  privacy_notice?: string;
} & CampaignTexts;
// Texts the consultancy may rewrite; null keeps the official one.
export type CampaignTexts = { introduction: string | null; open_question: string | null; thanks: string | null };
// A question of the company's own: shown after the official twelve, never part of the indicators.
export type CustomQuestion = { id: string; text: string; kind: "escala" | "abierta" };
export type CustomResult = CustomQuestion & { protected: boolean; changed?: boolean; valid?: number; strength?: number; dont_know?: number; answered?: number; received?: number };
export type CampaignResults = AggregatedResults & {
  campaign: { company_id: string; id: string; label: string };
  synthetic_notice: string;
};

// status "excluded": a dimension changed in some compared campaign, so it is not compared in any.
export type Series = { values: (number | null)[]; change_points: (number | null)[]; total_change_points: number | null; status?: "excluded" };
type GroupEvolution =
  | { status: "published"; participation_percent: number[]; dimensions: Record<string, Series> }
  | { status: "protected"; reason: string };
export type EvolutionResult =
  | { status: "not_comparable"; reason: string; campaigns: { id: string; label: string }[] }
  | {
      status: "comparable";
      campaigns: { id: string; label: string }[];
      questionnaire_version: string;
      privacy: { minimum_publication: number };
      dimensions: { id: string; label: string }[];
      excluded_dimensions?: string[];
      company: GroupEvolution;
      areas: ({ id: string; label: string } & GroupEvolution)[];
      scenario: { designed: boolean; declared_trends: Record<string, string>; notice: string };
    };

// Corporate portal (5.1): snapshots published by the approver, never live data.
type PortalDimension = {
  id: string;
  label: string;
  status: string;
  strength_percent?: number;
  improvement_percent?: number;
};
export type PortalQuestion = {
  id: string;
  dimension: string;
  status: string;
  strength_percent?: number;
  improvement_percent?: number;
  valid?: number;
  dont_know_percent?: number;
};
export type PortalPopulation = {
  id?: string;
  label?: string;
  status: string;
  responses?: number;
  headcount?: number;
  participation_percent?: number;
  dimensions?: PortalDimension[];
  questions?: PortalQuestion[];
};
export type PortalSeries = { id?: string; label?: string; status: string; participation_percent?: number[]; dimensions?: Record<string, Series> };
export type PortalResults = {
  campaign: { id: string; label: string };
  dimensions: { id: string; label: string }[];
  company: PortalPopulation;
  areas?: PortalPopulation[];
  /** Areas under the small-area threshold: shown with a recommendation to group them. */
  alerts?: { area: string; type: string; below: number }[];
  questionnaire_version?: string;
  privacy?: { minimum_publication: number; minimum_publication_status: string; small_area_alert: number };
  evolution?: {
    campaigns: { id: string; label: string }[];
    status: string;
    company: PortalSeries;
    areas?: PortalSeries[];
  };
  synthetic_notice: string;
  /** How a dimension's percentage was computed; "pooled": answers summed across the block's questions. */
  dimension_method?: string | null;
  published_at: string;
};
export type PortalEvidence = {
  id: string;
  kind: string;
  source?: string;
  scope?: string;
  value?: number;
  denominator?: number;
  denominator_unit?: string;
  indicator?: { id: string; label: string; type: string };
  population?: { id: string; label: string; type: string };
  interval95?: [number, number];
  campaign_ids?: string[];
};
export type PortalInsight = {
  insight_id: number;
  version: number;
  campaign_id?: string;
  type?: string;
  title: string;
  /** True when nobody rewrote the engine's methodological title; absent in older snapshots. */
  title_methodological?: boolean;
  observation: string;
  /** External context: never a comparison with the company. */
  context?: { kind: string; statement: string; evidence: string[] }[];
  hypotheses: { text: string; kind: string }[];
  limitations: string[];
  recommendations: string[];
  evidence: Record<string, PortalEvidence>;
  published_at: string;
};
export type PortalAction = {
  action_id: number;
  insight_id: number;
  revision: number;
  title: string;
  owner: string;
  priority: string;
  due_date: string;
  status: string;
  recommendation: string;
};
export type ReportVersion = {
  campaign_id: string;
  version: number;
  status: "borrador" | "aprobado";
  sha256: string;
  created_at: string;
  approved_at: string | null;
  /** What this version includes among the published material (#95). */
  selection?: ReportSelection | null;
};
export type ReportSelection = { insight_ids: number[]; include_results: boolean; include_evolution: boolean; include_actions: boolean; note: string };
export type PortalContent = {
  reports: ReportVersion[];
  company: { id: string; name: string };
  results: PortalResults[];
  insights: PortalInsight[];
  actions: PortalAction[];
  read_only: true;
  notice: string;
  data_origin?: string;
  /** One notice about where the data come from, only when they are not a real company's. */
  origin_notice?: string | null;
  /** The origin of each published evaluation's answers: its notice is shown with that evaluation only. */
  evaluation_origins?: Record<string, { data_origin: string; origin_notice: string | null }>;
  /** The client questions map that relates external context to the questionnaire. */
  context_map?: { version: string; status: string };
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const messages: Record<number, string> = {
  401: "Selecciona una identidad de demostración.",
  403: "Esta identidad no tiene acceso a este contenido.",
  404: "No se ha encontrado el recurso o no pertenece a tu empresa.",
};

export async function apiGet<T>(path: string, user?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_PREFIX + path, {
      headers: user ? { [DEMO_HEADER]: user, Accept: "application/json" } : { Accept: "application/json" },
    });
  } catch {
    throw new ApiError(0, "La API de consultoría no está disponible. Arráncala con «uv run cci api».");
  }
  if (!response.ok) {
    throw new ApiError(response.status, messages[response.status] ?? "La API ha devuelto un error.");
  }
  return (await response.json()) as T;
}

// Writes (review and action plans). The server decides; its refusal message is shown as is.
export function apiPost<T>(path: string, user: string, body: unknown = {}): Promise<T> {
  return apiSend<T>("POST", path, user, body);
}

// user undefined: the anonymous Pulse link, which sends no identity at all.
export async function apiSend<T>(method: "POST" | "PUT" | "DELETE", path: string, user: string | undefined, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_PREFIX + path, {
      method,
      headers: {
        ...(user ? { [DEMO_HEADER]: user } : {}),
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, "La API de consultoría no está disponible. Arráncala con «uv run cci api».");
  }
  const data = (await response.json().catch(() => ({}))) as { error?: unknown; reasons?: string[] };
  if (!response.ok) {
    const error = typeof data.error === "string" ? data.error : (messages[response.status] ?? "La API ha devuelto un error.");
    throw new ApiError(response.status, data.reasons?.length ? `${error} ${data.reasons.join("; ")}` : error);
  }
  return data as T;
}

// Binary download with the demo identity header (a plain link cannot send it).
export async function apiDownload(path: string, user: string, filename: string): Promise<void> {
  const response = await fetch(API_PREFIX + path, { headers: { [DEMO_HEADER]: user } });
  if (!response.ok) throw new ApiError(response.status, messages[response.status] ?? "La API ha devuelto un error.");
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const reportPath = (c: string, k: string, v: number) =>
  `/companies/${encodeURIComponent(c)}/campaigns/${encodeURIComponent(k)}/reports/${v}/pdf`;
export const reportFile = (c: string, k: string, v: number) => `informe-${c}-${k}-v${v}.pdf`;

// Pulse connected to campaigns (6.1): only the open campaign and its areas, never data.
export type PulseCampaign = {
  company: { id?: string; name: string; logo?: string | null };
  campaign: { id: string; label: string };
  welcome?: string;
  closes_on?: string | null;
  introduction?: string | null;
  open_question?: string | null;
  thanks?: string | null;
  custom_questions?: CustomQuestion[];
  base_changes?: BaseChanges;
  // The version shown; the response carries it back (#93).
  version?: number | null;
  questionnaire_version: string;
  areas: { id: string; label: string }[];
  notice: string;
};
export type Me = DemoUser & { company_id: string | null; permissions: string[] };
export type Origin = "motor_estadistico" | "manual" | "llm";
export type InsightSummary = {
  id: number;
  status: string;
  origin: Origin;
  type: string;
  title: string;
  current_version: number;
  approved_version: number | null;
  published_version: number | null;
  // What the insight measures and for whom (only in the list; the detail carries them in its content).
  indicator?: InsightIndicator | null;
  population?: InsightPopulation | null;
  title_edited?: boolean;
};
export type InsightIndicator = { type: "pregunta" | "bloque"; id: string; label: string };
export type InsightPopulation = { type: "empresa" | "area"; id: string; label: string };
export type InsightContext = { kind: "publico" | "modelo" | "independiente"; statement: string; evidence: string[]; limitations: string[] };
export type ActionPlan = {
  id: number;
  insight_id: number;
  revision: number;
  title: string;
  owner: string;
  priority: string;
  due_date: string;
  status: string;
  recommendation: string;
  overdue: boolean;
  recommendation_current: boolean;
  approved_revision: number | null;
  published_revision: number | null;
};
export type InsightDetail = InsightSummary & {
  /** Recommendations of the version to publish that name groups without published area backing (orientative check). */
  publish_check?: { version: number; flagged_recommendations: string[]; notice: string };
  content: {
    title: string;
    type?: string;
    observation: string;
    evidence: string[];
    indicator?: InsightIndicator | null;
    population?: InsightPopulation | null;
    context?: InsightContext[];
    hypotheses: { text: string; origin: Origin }[];
    limitations: string[];
    recommendations: { text: string; origin: Origin }[];
    /** The engine's figures as stored with the proposal (strength, interval, adjusted probability…). */
    statistics?: Record<string, unknown>;
  };
  original?: { title: string; observation?: string };
  /** Each cited value as the verification catalog holds it: published values only. */
  evidence_detail?: InsightEvidence[];
  /** The engine's thresholds and whether they are ratified. */
  rules?: { strength_min_percent: number; opportunity_max_percent: number; relevant_change_points: number; stability_margin_points: number; alpha: number; status: string };
  /** Origin of the campaign's answers (e.g. «pulse_simulated»). */
  data_origins?: string[];
  /** Per context item, in order: its catalog sources and, for public-source and model context, the client-questions map it rests on. */
  context_detail?: { sources: string[]; map_version: string | null; map_status: string | null }[];
  versions: { version: number; change_kind: string; author: string; created_at: string; note: string }[];
  comments: { id: number; author: string; created_at: string; text: string }[];
  actions: ActionPlan[];
  /** What the staff read, in the campaign's questionnaire version; no text when it cannot be known for certain. */
  survey?: InsightSurvey | null;
};
export type InsightEvidence = {
  id: string;
  kind: "indicador_pulse" | "cambio_pulse" | "indicador_publico" | "factor_modelo";
  campaign_ids: string[];
  population?: InsightPopulation | null;
  indicator?: InsightIndicator | null;
  measure: string;
  value?: number | null;
  denominator?: number | null;
  denominator_unit?: string | null;
  interval95?: [number, number] | null;
  source?: string | null;
};
export type InsightSurvey = {
  questionnaire_version: string | null;
  available_version: string;
  certain: boolean;
  dimension: { id: string; label: string } | null;
  questions: { id: string; text: string; options: string[] }[];
};
export type InsightEdit = {
  base_version: number;
  note: string;
  title?: string;
  observation?: string;
  limitations?: string[];
  hypotheses?: string[];
  recommendations?: string[];
};
export type LlmRun = {
  run_id: number;
  mode: "llm" | "determinista";
  reason: string;
  created_insight_id: number | null;
  abstained?: boolean;
  claims?: { text: string; accepted: boolean; reasons: string[]; evidence?: string[]; evidence_detail?: InsightEvidence[] }[];
};

const company = (id: string) => `/companies/${encodeURIComponent(id)}`;

export const review = {
  me: (user: string) => apiGet<Me>("/me", user),
  list: (user: string, c: string, k: string) =>
    apiGet<InsightSummary[]>(`${company(c)}/campaigns/${encodeURIComponent(k)}/insights`, user),
  import: (user: string, c: string, k: string) =>
    apiPost<{ created: number[] }>(`${company(c)}/campaigns/${encodeURIComponent(k)}/insights/import`, user),
  detail: (user: string, c: string, id: number) => apiGet<InsightDetail>(`${company(c)}/insights/${id}`, user),
  status: (user: string, c: string, id: number, body: { status: string; base_version: number; note: string }) =>
    apiPost(`${company(c)}/insights/${id}/status`, user, body),
  // New version of the insight (existing contract): only the fields sent change; evidence is kept.
  edit: (user: string, c: string, id: number, body: InsightEdit) =>
    apiPost<InsightDetail>(`${company(c)}/insights/${id}/versions`, user, body),
  comment: (user: string, c: string, id: number, text: string) =>
    apiPost(`${company(c)}/insights/${id}/comments`, user, { text }),
  approve: (user: string, c: string, id: number, version: number) =>
    apiPost(`${company(c)}/insights/${id}/approve`, user, { version }),
  publish: (user: string, c: string, id: number, reviewed: string[] = []) =>
    apiPost(`${company(c)}/insights/${id}/publish`, user, { reviewed_recommendations: reviewed }),
  withdraw: (user: string, c: string, id: number) => apiPost(`${company(c)}/insights/${id}/withdraw`, user),
  llm: (user: string, c: string, id: number) => apiPost<LlmRun>(`${company(c)}/insights/${id}/llm-hypotheses`, user),
  /** Adds one verified idea of a recorded run to the insight (a new version); the server takes the text from the run. */
  adoptIdea: (user: string, c: string, id: number, run: number, claim: number, base_version: number) =>
    apiPost<InsightDetail>(`${company(c)}/insights/${id}/llm-hypotheses/${run}/adopt`, user, { claim, base_version }),
  createAction: (
    user: string,
    c: string,
    id: number,
    body: { recommendation: number; title: string; owner: string; priority: string; due_date: string },
  ) => apiPost(`${company(c)}/insights/${id}/actions`, user, body),
  updateAction: (user: string, c: string, action: number, body: { base_revision: number; status: string; note: string }) =>
    apiPost(`${company(c)}/actions/${action}/revisions`, user, body),
  approveAction: (user: string, c: string, action: number, revision: number) =>
    apiPost(`${company(c)}/actions/${action}/approve`, user, { revision }),
  publishAction: (user: string, c: string, action: number) => apiPost(`${company(c)}/actions/${action}/publish`, user),
  // Results for the portal (existing contract): the server cuts the snapshot from the protected outputs.
  publishResults: (
    user: string,
    c: string,
    k: string,
    body: { dimensions: string[]; include_areas: boolean; include_evolution: boolean; note: string },
  ) => apiPost<PortalResults & { publication_id: number }>(`${company(c)}/campaigns/${encodeURIComponent(k)}/results-publications`, user, body),
  withdrawResults: (user: string, c: string, k: string) =>
    apiPost(`${company(c)}/campaigns/${encodeURIComponent(k)}/results-publications/withdraw`, user),
  reports: (user: string, c: string) => apiGet<ReportVersion[]>(`${company(c)}/reports`, user),
  createReport: (user: string, c: string, k: string, selection?: ReportSelection) =>
    apiPost<{ version: number }>(`${company(c)}/campaigns/${encodeURIComponent(k)}/reports`, user, selection),
  approveReport: (user: string, c: string, k: string, v: number) =>
    apiPost(`${company(c)}/campaigns/${encodeURIComponent(k)}/reports/${v}/approve`, user),
};

export const api = {
  demoUsers: () => apiGet<DemoUser[]>("/demo-users"),
  companies: (user: string) => apiGet<Company[]>("/companies", user),
  campaigns: (user: string, company: string) =>
    apiGet<Campaign[]>(`/companies/${encodeURIComponent(company)}/campaigns`, user),
  campaignSettings: (user: string, company: string, campaign: string) =>
    apiGet<CampaignSettings>(`/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(campaign)}/settings`, user),
  personaliseCampaign: (user: string, company: string, campaign: string, body: Partial<Pick<CampaignSettings, "label" | "welcome">> & { closes_on?: string } & Partial<Record<keyof CampaignTexts, string>> & { custom_questions?: Omit<CustomQuestion, "id">[]; base_changes?: BaseChanges; expected_version?: number }) =>
    apiSend<CampaignSettings>("PUT", `/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(campaign)}/settings`, user, body),
  openCampaign: (user: string, company: string, campaign: string) =>
    apiPost<CampaignSettings>(`/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(campaign)}/open`, user),
  customResults: (user: string, company: string, campaign: string) =>
    apiGet<{ minimum: number; questions: CustomResult[] }>(`/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(campaign)}/custom-results`, user),
  // For a campaign opened before links existed; asking again returns the same link.
  campaignLink: (user: string, company: string, campaign: string) =>
    apiPost<CampaignSettings>(`/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(campaign)}/link`, user),
  discardCampaign: (user: string, company: string, campaign: string) =>
    apiSend<unknown>("DELETE", `/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(campaign)}`, user),
  // The company's logo on its surveys (REQ-29): a data URL, or null when it has none.
  companyLogo: (user: string, company: string) =>
    apiGet<{ logo: string | null }>(`/companies/${encodeURIComponent(company)}/logo`, user),
  setCompanyLogo: (user: string, company: string, dataUrl: string) =>
    apiSend<{ logo: string | null }>("PUT", `/companies/${encodeURIComponent(company)}/logo`, user, { data_url: dataUrl }),
  removeCompanyLogo: (user: string, company: string) =>
    apiSend<unknown>("DELETE", `/companies/${encodeURIComponent(company)}/logo`, user),
  pulseLink: (code: string) => apiGet<PulseCampaign>(`/pulse/link/${encodeURIComponent(code)}`),
  answerPulseLink: (code: string, body: Record<string, string | number>) =>
    apiSend<{ status: string }>("POST", `/pulse/link/${encodeURIComponent(code)}/responses`, undefined, body),
  portal: (user: string, company: string) =>
    apiGet<PortalContent>(`/companies/${encodeURIComponent(company)}/portal`, user),
  // The company's whole action plan (consultancy only), open work first.
  actions: (user: string, company: string) =>
    apiGet<{ actions: ActionPlan[]; counts: Record<string, number>; overdue: number }>(`/companies/${encodeURIComponent(company)}/actions`, user),
  evolution: (user: string, company: string) =>
    apiGet<EvolutionResult>(`/companies/${encodeURIComponent(company)}/evolution`, user),
  results: (user: string, company: string, campaign: string) =>
    apiGet<CampaignResults>(
      `/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(campaign)}/results`,
      user,
    ),
};
