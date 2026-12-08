import { createContext, useContext } from "react";
import type { Campaign, Company, DemoUser } from "./consultancyApi";

// What the consultancy workspace knows about the current screen: the signed-in demo identity,
// its portfolio, and the company and campaign named in the route (or the latest closed one).
export type WorkspaceState = {
  user: DemoUser | null;
  companies: Company[];
  company?: Company;
  campaigns: Campaign[];
  campaign?: Campaign;
};

export const WorkspaceContext = createContext<WorkspaceState>({ user: null, companies: [], campaigns: [] });

export const useWorkspace = () => useContext(WorkspaceContext);

export const isCampaignId = (segment?: string) => !!segment && /^\d{4}-\d{2}$/.test(segment);

/** "2026-06" → "junio de 2026": campaign ids are never shown raw. */
export function campaignName(id: string): string {
  if (!isCampaignId(id)) return id;
  const [year, month] = id.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
}
