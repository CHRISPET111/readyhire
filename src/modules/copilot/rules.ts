import type { CopilotContext } from "./tools.ts";
import { executeTool } from "./tools.ts";

// Fallback copilot used when no Claude key is configured. It understands a few intents and
// answers only from tool results. Honest about what it cannot do.

export async function ruleBasedCopilot(message: string, ctx: CopilotContext): Promise<string> {
  const q = message.toLowerCase();

  if (/(outstanding|my applications|board|applied|pending)/.test(q)) {
    const r = (await executeTool("list_applications", {}, ctx)) as { count: number; applications: CopilotContext["jobs"] };
    if (!r.count) return "You have no tracked applications yet. Run a company check and save the job to the board.";
    const open = r.applications.filter((a) => a.stage === "Applied" || a.stage === "Interview" || a.stage === "Saved");
    return `You track ${r.count} job(s). Open: ${open.map((a) => `${a.title} at ${a.company} (${a.stage})`).join("; ") || "none"}.`;
  }

  if (/(english[- ]speaking|english companies|find companies)/.test(q)) {
    const list = (await executeTool("list_sample_companies", {}, ctx)) as { companies: string[] };
    const rows: string[] = [];
    for (const c of list.companies) {
      const p = (await executeTool("get_company_profile", { company: c }, ctx)) as { name?: string; language?: { level: string } };
      if (p.language && (p.language.level === "english" || p.language.level === "mixed")) rows.push(`${p.name} (${p.language.level})`);
    }
    return rows.length ? `Companies with English or mixed working language in the demo data: ${rows.join(", ")}.` : "No English-speaking companies in the demo data.";
  }

  if (/(compare)/.test(q)) {
    const list = (await executeTool("list_sample_companies", {}, ctx)) as { companies: string[] };
    const res = (await executeTool("compare_companies", { companies: list.companies.slice(0, 3), job_title: "Solution Architect" }, ctx)) as { rows?: Record<string, unknown>[]; error?: string };
    if (!res.rows) return `I could not compare them: ${res.error}.`;
    return res.rows
      .map((r) => `${r.company}: headcount ${r.headcount ?? "?"}, urgency ${r.urgency ?? "not scored"}/5, top reason: ${r.topReason ?? "unknown"}`)
      .join("\n");
  }

  return "The full copilot needs a Claude API key (ANTHROPIC_API_KEY on the server). Without it I can list your applications, find English-speaking demo companies and compare the demo companies. Try: \"Show my outstanding applications\" or \"Compare these companies\".";
}
