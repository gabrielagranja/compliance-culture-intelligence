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
