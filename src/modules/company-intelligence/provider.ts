import type { CompanyFacts, Depth, Person } from "../shared/types.ts";

export interface CompanyMatch {
  id: string;
  name: string;
  domain?: string;
  confidence: number; // 0-1
}

/** The one seam between ReadyHire and any data vendor. Demo and Crustdata both implement it. */
export interface CompanyProvider {
  mode: "demo" | "live";
  creditsEstimate(depth: Depth): number;
  findCompany(name: string): Promise<CompanyMatch | null>;
  getFacts(id: string, depth: Depth, now: Date): Promise<CompanyFacts>;
  getContacts(id: string): Promise<Person[]>;
  /** Names the demo provider can answer for, so the UI can offer them. Empty for live. */
  sampleCompanies(): string[];
}
