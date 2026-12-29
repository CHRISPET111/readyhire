import { provider, json, LIMITS } from "@/lib/server";
import { take, visitorId, num } from "@/lib/limits";
import { hasClaude, runCopilot } from "@/lib/llm";
import { ruleBasedCopilot } from "@/modules/copilot/rules";
import type { CopilotContext } from "@/modules/copilot/tools";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const lim = take("copilot", visitorId(req), num(process.env.MAX_COPILOT_MESSAGES_PER_DAY, 30));
  if (!lim.ok) return json({ error: `Daily limit of ${lim.max} copilot messages reached.` }, 429);

  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .slice(-12)
    .map((m: any) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content ?? "").slice(0, LIMITS.chat) }));
  if (!messages.length || messages[messages.length - 1].role !== "user") return json({ error: "Ask a question first." }, 400);

  const ctx: CopilotContext = {
    provider: provider(),
    cv: body.cv ? String(body.cv).slice(0, LIMITS.cv) : undefined,
    germanLevel: body.germanLevel,
    jobs: Array.isArray(body.jobs) ? body.jobs.slice(0, 100) : [],
    allowLive: !!body.allowLive,
    creditsLeft: num(process.env.COPILOT_CREDIT_BUDGET, 25),
  };

  try {
    if (!hasClaude()) {
      return json({ reply: await ruleBasedCopilot(messages[messages.length - 1].content, ctx), toolsUsed: [], engine: "rules" });
    }
    const out = await runCopilot(messages, ctx);
    return json({ ...out, engine: "claude" });
  } catch {
    return json({ error: "The copilot failed. Try again." }, 500);
  }
}
