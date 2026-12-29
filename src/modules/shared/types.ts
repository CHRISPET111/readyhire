// Shared domain types. Pure TypeScript, no framework imports, so every module can be
// unit-tested with plain Node and later extracted into its own service.

export type LanguageLevel = "english" | "mixed" | "german" | "unclear";
export type Depth = "profile" | "full";

export interface Posting {
  title: string;
  postedAt: string; // ISO date
  url?: string;
  live?: boolean; // false when the posting is known to be closed
}

export interface Departure {
  title: string;
  endedAt: string; // ISO date, usually month precision
  leader?: boolean;
  maybePromotion?: boolean; // same person still works at the company
}

export interface Hire {
  title: string;
  startedAt: string;
}

export interface Funding {
  round?: string;
  amount?: number; // in `currency`
  currency?: string;
  date?: string;
  total?: number;
}

export interface CompanyFacts {
  id: string;
  name: string;
  domain?: string;
  source: "demo" | "crustdata";
  fetchedAt: string;
  depth: Depth;
  headcount?: number;
  headcountChange6mPct?: number;
  headcountChange12mPct?: number;
  funding?: Funding;
  reviews?: { rating: number; count: number };
  language?: { level: LanguageLevel; evidence: string };
  // null = not fetched (profile-only mode). [] = fetched, none found.
  postings: Posting[] | null;
  departures: Departure[] | null;
  hires: Hire[] | null;
  notes: string[];
}

export interface Person {
  name: string;
  title: string;
  profileUrl?: string;
}

export interface JobInput {
  title: string;
  company: string;
  adText: string;
  url?: string;
}

export type Points = 0 | 1 | 2;

export interface SignalResult {
  key: SignalKey;
  label: string;
  points: Points | null; // null = unknown (never shown as zero)
  why: string;
}

export type SignalKey = "stated" | "history" | "departure" | "churn" | "insider";

export interface UrgencyResult {
  signals: SignalResult[];
  dataScore: number | null; // 1-5 from data only
  withInsiderScore: number | null; // 1-5 including the user's own notes
  knownDataSignals: number;
  confidence: number; // 1-5
  explanation: string;
}

export type Strength = number | null; // 0-100, null = cannot tell from the data

export interface HiringReason {
  id: string;
  label: string;
  strength: Strength;
  confidence: "low" | "medium" | "high";
  evidence: string[];
}

export interface Risk {
  id: string;
  label: string;
  level: "low" | "medium" | "high";
  evidence: string[];
}

export interface ReasonsResult {
  headline: string;
  reasons: HiringReason[]; // sorted, strongest first; unknown last
  risks: Risk[];
  disclaimer: string;
}

export interface FillPrediction {
  typicalDays: number;
  basis: string;
  openDays: number | null;
  overdue: boolean;
  expectedRemainingDays: number | null;
  possiblyFilled: boolean;
  possiblyFilledWhy: string;
}

export interface Requirement {
  req: string;
  status: "met" | "partial" | "missing";
  evidence: string;
}

export interface CvMatch {
  score: number; // 0-100 on the 35/30/20/15 rubric
  parts: { skills: number; projects: number; experience: number; preferred: number };
  mustHave: Requirement[];
  niceToHave: Requirement[];
  matches: string[];
  gaps: string[];
  yearsAsked: string;
  cvYears: number | null;
  language: LanguageCheck;
}

export type GermanLevel = "None" | "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export interface LanguageCheck {
  requirement: string; // "C1", "B2", "plus", "not stated"
  verdict: "english_enough" | "meets" | "too_high" | "learning" | "unclear";
  quote: string;
  adLanguage: "english" | "german" | "unknown";
}

export interface ContactSuggestion {
  role: "recruiter" | "hiring manager" | "leader";
  name: string;
  title: string;
  profileUrl?: string;
  why: string;
  note: string; // draft outreach message
}

export interface AnalysisResult {
  id: string;
  createdAt: string;
  job: { title: string; company: string };
  company: CompanyFacts | null;
  companyMatch?: { name: string; confidence: number };
  urgency: UrgencyResult;
  reasons: ReasonsResult;
  fill: FillPrediction;
  responseLikelihood: number; // 0-1, separate from urgency
  cv: CvMatch | null;
  contacts: ContactSuggestion[];
  warnings: string[];
  creditsUsed: number;
  mode: "demo" | "live";
}

export type Stage = "Saved" | "Applied" | "Interview" | "Offer" | "Rejected";
export const STAGES: Stage[] = ["Saved", "Applied", "Interview", "Offer", "Rejected"];

export interface TrackedJob {
  id: string;
  stage: Stage;
  title: string;
  company: string;
  fit: number | null;
  urgency: number | null;
  savedAt: string;
  appliedOn?: string;
  stageOn?: string;
  note?: string;
  outcome?: "replied" | "no_reply" | "closed";
  analysis?: AnalysisResult;
}
