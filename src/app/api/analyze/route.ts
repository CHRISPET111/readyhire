import { provider, json, LIMITS } from "@/lib/server";
import { take, visitorId, num } from "@/lib/limits";
import { refineExtraction } from "@/lib/llm";
import { analyze } from "@/modules/analysis/analyze";
import { CrustdataError } from "@/modules/company-intelligence";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const adText = String(body.adText ?? "").slice(0, LIMITS.ad);
  if (adText.trim().length < 30) return json({ error: "Paste the full job ad first." }, 400);
  const depth = body.depth === "profile" ? "profile" : "full";
  const p = provider();
  const id = visitorId(req);

  if (p.mode === "live") {
    const lim = take("live", id, num(process.env.MAX_LIVE_CHECKS_PER_DAY, 5));
    if (!lim.ok) return json({ error: `Daily limit of ${lim.max} live checks reached. Try the demo companies or come back tomorrow.` }, 429);
  } else if (!take("demo", id, 200).ok) {
    return json({ error: "Too many requests today." }, 429);
  }

  try {
    const extracted = body.company && body.title ? undefined : await refineExtraction(adText);
    const result = await analyze(
      {
        adText,
        cv: String(body.cv ?? "").slice(0, LIMITS.cv),
        germanLevel: body.germanLevel,
        company: body.company ? String(body.company).slice(0, 120) : undefined,
        title: body.title ? String(body.title).slice(0, 160) : undefined,
        depth,
        insiderNote: body.insiderNote ? String(body.insiderNote).slice(0, LIMITS.note) : undefined,
        insiderPoints: [0, 1, 2].includes(body.insiderPoints) ? body.insiderPoints : null,
        responseModel: body.responseModel,
        extracted,
      },
      p,
    );
    return json(result);
  } catch (e) {
    if (e instanceof CrustdataError) return json({ error: e.message }, e.status === 401 || e.status === 402 || e.status === 403 ? 502 : e.status);
    return json({ error: "The check failed. Try again." }, 500);
  }
}
