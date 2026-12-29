import type { CompanyProvider } from "../company-intelligence/provider.ts";
import type { Depth, GermanLevel, Stage } from "../shared/types.ts";
import { analyze } from "../analysis/analyze.ts";

// The copilot's tools. Each one wraps an existing module, so the chatbot can only say what the
// analytics modules can back up. Tool results are plain JSON and are the only source of facts.

export interface CopilotContext {
  provider: CompanyProvider;
  cv?: string;
  germanLevel?: GermanLevel;
  jobs: { id: string; title: string; company: string; stage: Stage; fit: number | null; urgency: number | null; appliedOn?: string; note?: string }[];
  /** Live data costs credits. The user must switch this on in the UI. */
  allowLive: boolean;
  /** Credits the copilot may still spend this session. */
  creditsLeft: number;
  now?: Date;
}

export const TOOL_DEFS = [
  {
    name: "get_company_profile",
    description: "Headcount, headcount trend, funding, reviews and working language for one company.",
    input_schema: { type: "object", properties: { company: { type: "string" } }, required: ["company"] },
  },
  {
    name: "compare_companies",
    description: "Compare 2-4 companies on headcount, funding, language and hiring urgency for a given job title.",
    input_schema: {
      type: "object",
      properties: { companies: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 4 }, job_title: { type: "string" } },
      required: ["companies"],
    },
  },
  {
    name: "analyze_hiring_reasons",
    description: "Why a company may be hiring for a job title: ranked reasons with evidence, urgency 1-5, risks and time-to-fill.",
    input_schema: { type: "object", properties: { company: { type: "string" }, job_title: { type: "string" } }, required: ["company", "job_title"] },
  },
  {
    name: "find_contacts",
    description: "Real people to contact at a company for a job: recruiter, likely hiring manager, a leader. Never invents people.",
    input_schema: { type: "object", properties: { company: { type: "string" }, job_title: { type: "string" } }, required: ["company", "job_title"] },
  },
  {
    name: "list_applications",
    description: "The user's tracked applications, optionally filtered by stage (Saved, Applied, Interview, Offer, Rejected).",
    input_schema: { type: "object", properties: { stage: { type: "string" } } },
  },
  {
    name: "match_cv_to_job",
    description: "Score the user's CV against pasted job ad text (fit %, must-haves, gaps, German requirement).",
    input_schema: { type: "object", properties: { ad_text: { type: "string" } }, required: ["ad_text"] },
  },
  {
    name: "list_sample_companies",
    description: "Companies available in the demo data. Use when the user asks to find or compare companies and no live data is connected.",
    input_schema: { type: "object", properties: {} },
  },
] as const;

type Input = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function guard(ctx: CopilotContext, depth: Depth, count = 1): { error: string; credits?: number } | null {
  if (ctx.provider.mode === "demo") return null;
  const cost = ctx.provider.creditsEstimate(depth) * count;
  if (!ctx.allowLive) return { error: "needs_confirmation", credits: cost };
  if (cost > ctx.creditsLeft) return { error: "credit_limit", credits: cost };
  ctx.creditsLeft -= cost;
  return null;
}

async function resolve(ctx: CopilotContext, company: string) {
  const m = await ctx.provider.findCompany(company);
  if (!m) return { error: `No company found for "${company}".` } as const;
  if (m.confidence < 0.8) return { error: `Only a weak match ("${m.name}", ${Math.round(m.confidence * 100)}%). Ask the user to confirm the name.` } as const;
  return m;
}

export async function executeTool(name: string, input: Input, ctx: CopilotContext): Promise<unknown> {
  const now = ctx.now ?? new Date();
  switch (name) {
    case "list_sample_companies":
      return { mode: ctx.provider.mode, companies: ctx.provider.sampleCompanies() };

    case "list_applications": {
      const rows = input.stage ? ctx.jobs.filter((j) => j.stage.toLowerCase() === String(input.stage).toLowerCase()) : ctx.jobs;
      return { count: rows.length, applications: rows };
    }

    case "get_company_profile": {
      const g = guard(ctx, "profile");
      if (g) return g;
      const m = await resolve(ctx, String(input.company ?? ""));
      if ("error" in m) return m;
      const f = await ctx.provider.getFacts(m.id, "profile", now);
      return { name: f.name, headcount: f.headcount, headcountChange6mPct: f.headcountChange6mPct, funding: f.funding, reviews: f.reviews, language: f.language, source: f.source, notes: f.notes };
    }

    case "compare_companies": {
      const names: string[] = (input.companies ?? []).slice(0, 4);
      const depth: Depth = ctx.provider.mode === "demo" ? "full" : "profile";
      const g = guard(ctx, depth, names.length);
      if (g) return g;
      const rows = [];
      for (const n of names) {
        const r = await analyze({ adText: `${input.job_title ?? "Open role"}\nAt ${n} we hire.`, company: n, title: input.job_title, depth }, ctx.provider, now);
        rows.push({
          company: r.company?.name ?? n,
          found: !!r.company,
          headcount: r.company?.headcount,
          headcountChange6mPct: r.company?.headcountChange6mPct,
          funding: r.company?.funding,
          language: r.company?.language,
          urgency: r.urgency.dataScore,
          topReason: r.reasons.reasons[0]?.label,
          risks: r.reasons.risks.map((x) => x.label),
        });
      }
      return { depth, rows };
    }

    case "analyze_hiring_reasons": {
      const g = guard(ctx, "full");
      if (g) return g;
      const r = await analyze({ adText: `${input.job_title}\nAt ${input.company} we hire.`, company: String(input.company), title: String(input.job_title), depth: "full" }, ctx.provider, now);
      if (!r.company) return { error: r.warnings[0] ?? "Company not found." };
      return {
        company: r.company.name,
        urgency: { dataScore: r.urgency.dataScore, confidence: r.urgency.confidence, signals: r.urgency.signals },
        headline: r.reasons.headline,
        reasons: r.reasons.reasons,
        risks: r.reasons.risks,
        fill: r.fill,
        disclaimer: r.reasons.disclaimer,
      };
    }

    case "find_contacts": {
      const g = guard(ctx, "full");
      if (g) return g;
      const r = await analyze({ adText: `${input.job_title}\nAt ${input.company} we hire.`, company: String(input.company), title: String(input.job_title), depth: "full" }, ctx.provider, now);
      return { company: r.company?.name, contacts: r.contacts.map(({ note: _n, ...c }) => c), warnings: r.warnings };
    }

    case "match_cv_to_job": {
      if (!ctx.cv?.trim()) return { error: "The user has not added a CV yet." };
      const r = await analyze({ adText: String(input.ad_text), cv: ctx.cv, germanLevel: ctx.germanLevel ?? "None", depth: "profile" }, ctx.provider, now);
      return { job: r.job, cv: r.cv };
    }

    default:
      return { error: `Unknown tool ${name}` };
  }
}

export function trimResult(x: unknown, max = 6000): string {
  const s = JSON.stringify(x);
  return s.length > max ? s.slice(0, max) + '..."truncated"' : s;
}
