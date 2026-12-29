import { json } from "@/lib/server";
import { suggestBoardUpdates } from "@/modules/gmail/classify";

// Phase 1: classify emails the CLIENT sends (for example pasted or exported subjects).
// Phase 2: add Google OAuth with the read-only gmail.readonly scope and fetch messages here.
// This route only ever returns suggestions. It never moves a card or sends mail.
export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const emails = (Array.isArray(body.emails) ? body.emails : []).slice(0, 200).map((e: any, i: number) => ({
    id: String(e.id ?? i),
    from: String(e.from ?? "").slice(0, 200),
    subject: String(e.subject ?? "").slice(0, 300),
    snippet: String(e.snippet ?? "").slice(0, 500),
  }));
  const jobs = (Array.isArray(body.jobs) ? body.jobs : []).slice(0, 200).map((j: any) => ({ id: String(j.id), company: String(j.company ?? ""), stage: j.stage }));
  return json({ suggestions: suggestBoardUpdates(emails, jobs) });
}
