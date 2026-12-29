import type { AnalysisResult, CompanyFacts, ContactSuggestion, CvMatch, Depth, GermanLevel, Points } from "../shared/types.ts";
import type { CompanyProvider } from "../company-intelligence/provider.ts";
import { extractCompanyAndTitle } from "../cv-matching/extract.ts";
import { matchCv } from "../cv-matching/match.ts";
import { rankContacts } from "../contact-discovery/rank.ts";
import { computeUrgency, urgencyShare, DEFAULT_WEIGHTS } from "../recruitment-analytics/urgency.ts";
import { explainHiring } from "../recruitment-analytics/reasons.ts";
import { fillPrediction, predictResponse, newResponseModel } from "../recruitment-analytics/predict.ts";
import type { ResponseModel } from "../recruitment-analytics/predict.ts";

export interface AnalyzeRequest {
  adText: string;
  cv?: string;
  germanLevel?: GermanLevel;
  company?: string;
  title?: string;
  depth: Depth;
  insiderNote?: string;
  insiderPoints?: Points | null;
  responseModel?: ResponseModel;
  /** Optional model-refined extraction (set by the server when a Claude key exists). */
  extracted?: { company?: string; title?: string };
}

/** The orchestrator: one pass through every module. Pure apart from the provider calls. */
export async function analyze(req: AnalyzeRequest, provider: CompanyProvider, now = new Date()): Promise<AnalysisResult> {
  const warnings: string[] = [];
  const guess = extractCompanyAndTitle(req.adText);
  const company = (req.company?.trim() || req.extracted?.company || guess.company || "").trim();
  const title = (req.title?.trim() || req.extracted?.title || guess.title || "this role").trim();

  let facts: CompanyFacts | null = null;
  let match: AnalysisResult["companyMatch"];
  let contacts: ContactSuggestion[] = [];
  let people: Awaited<ReturnType<CompanyProvider["getContacts"]>> = [];

  if (!company) {
    warnings.push("The ad does not name the company. Type the company name to get the background check.");
  } else {
    const m = await provider.findCompany(company);
    if (!m) {
      warnings.push(
        provider.mode === "demo"
          ? `"${company}" is not in the demo data. Try one of: ${provider.sampleCompanies().join(", ")}.`
          : `No company found for "${company}". Try the exact registered name.`,
      );
    } else if (m.confidence < 0.8) {
      warnings.push(`Best match "${m.name}" is only ${Math.round(m.confidence * 100)}% sure. Check the name before trusting the result.`);
    } else {
      match = { name: m.name, confidence: m.confidence };
      facts = await provider.getFacts(m.id, req.depth, now);
      if (req.depth === "full") people = await provider.getContacts(m.id);
    }
  }

  const job = { title, company: company || "Unknown company", adText: req.adText };
  const urgency = computeUrgency(job, facts, now, {
    insiderPoints: req.insiderPoints,
    insiderNote: req.insiderNote,
    weights: DEFAULT_WEIGHTS,
  });
  const reasons = explainHiring(job, facts, now, { insiderNote: req.insiderNote });
  const fill = fillPrediction(job, facts, now);

  let cv: CvMatch | null = null;
  if (req.cv?.trim()) cv = matchCv(req.adText, req.cv, req.germanLevel ?? "None", now);
  else warnings.push("No CV added, so there is no fit score or interview prep yet.");

  contacts = rankContacts(people, job, cv);

  const responseLikelihood = predictResponse(req.responseModel ?? newResponseModel(), {
    urgencyShare: urgencyShare(urgency),
    postingAgeDays: fill.openDays,
    fit: cv?.score ?? 50,
    hasContact: contacts.length > 0,
  });

  if (req.depth === "profile") warnings.push("Profile-only check: hires, leavers, postings and contacts were not fetched, so urgency may be unscored.");

  return {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now.toISOString(),
    job: { title, company: company || "Unknown company" },
    company: facts,
    companyMatch: match,
    urgency,
    reasons,
    fill,
    responseLikelihood,
    cv,
    contacts,
    warnings,
    creditsUsed: provider.mode === "live" ? provider.creditsEstimate(req.depth) : 0,
    mode: provider.mode,
  };
}
