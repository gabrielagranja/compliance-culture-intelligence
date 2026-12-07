// Client of the consultancy API (`uv run cci api`, proxied by Vite under /api/v1).
// The demo identity travels in a header; the server authorises every request,
// so this module never decides what a user may see.
import type { AggregatedResults } from "./pulseData";

export const API_PREFIX = "/api/v1";
export const DEMO_HEADER = "X-Demo-User";

export type DemoUser = { id: string; label: string; role: "consultor" | "corporativo" | "empleado" };
export type Company = { id: string; name: string; origin: string };
export type Campaign = { id: string; label: string; questionnaire_version: string; status: string };
export type CampaignResults = AggregatedResults & {
  campaign: { company_id: string; id: string; label: string };
  synthetic_notice: string;
};

export type Series = { values: (number | null)[]; change_points: (number | null)[]; total_change_points: number | null };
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
      company: GroupEvolution;
      areas: ({ id: string; label: string } & GroupEvolution)[];
      scenario: { designed: boolean; declared_trends: Record<string, string>; notice: string };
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

export const api = {
  demoUsers: () => apiGet<DemoUser[]>("/demo-users"),
  companies: (user: string) => apiGet<Company[]>("/companies", user),
  campaigns: (user: string, company: string) =>
    apiGet<Campaign[]>(`/companies/${encodeURIComponent(company)}/campaigns`, user),
  evolution: (user: string, company: string) =>
    apiGet<EvolutionResult>(`/companies/${encodeURIComponent(company)}/evolution`, user),
  results: (user: string, company: string, campaign: string) =>
    apiGet<CampaignResults>(
      `/companies/${encodeURIComponent(company)}/campaigns/${encodeURIComponent(campaign)}/results`,
      user,
    ),
};
