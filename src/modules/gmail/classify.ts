import type { Stage } from "../shared/types.ts";

// Rule-based classifier for application emails (English and German). The Gmail OAuth fetch is
// phase 2 (read-only scope gmail.readonly). This part works on any list of {from, subject, snippet}
// and only ever SUGGESTS board moves; the user confirms or corrects each one.

export type EmailKind = "application_confirmation" | "interview_invite" | "rejection" | "other";

export interface EmailLite {
  id: string;
  from: string;
  subject: string;
  snippet: string;
}

const RULES: [EmailKind, RegExp][] = [
  ["rejection", /(unfortunately|regret to inform|not (be )?moving forward|other candidates|decided not to|will not be (moving|proceeding)|leider|absage|nicht berücksichtigen|andere bewerber|haben uns für .* entschieden)/i],
  ["interview_invite", /(interview|invite you|schedule a (call|chat)|next step|vorstellungsgespräch|gespräch|einladen|termin(vorschlag)?|kennenlern)/i],
  ["application_confirmation", /(thank you for (applying|your application)|application received|we('| ha)ve received your application|bewerbung (ist )?eingegangen|vielen dank für ihre bewerbung|eingangsbestätigung)/i],
];

export function classifyEmail(e: EmailLite): { kind: EmailKind; confidence: number } {
  const text = `${e.subject}\n${e.snippet}`;
  // Rejections win over invites ("unfortunately ... interview"), invites win over confirmations.
  for (const [kind, re] of RULES) if (re.test(text)) return { kind, confidence: kind === "interview_invite" ? 0.7 : 0.8 };
  return { kind: "other", confidence: 0.5 };
}

const STAGE_FOR: Record<EmailKind, Stage | null> = {
  application_confirmation: "Applied",
  interview_invite: "Interview",
  rejection: "Rejected",
  other: null,
};

export interface Suggestion {
  emailId: string;
  jobId: string;
  kind: EmailKind;
  suggestedStage: Stage;
  confidence: number;
  subject: string;
}

const norm = (s: string) => s.toLowerCase().replace(/\b(gmbh|ag|se|inc|ltd|ug|co|kg)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Match emails to tracked jobs by company name in the sender, subject or text. */
export function suggestBoardUpdates(emails: EmailLite[], jobs: { id: string; company: string; stage: Stage }[]): Suggestion[] {
  const out: Suggestion[] = [];
  for (const e of emails) {
    const { kind, confidence } = classifyEmail(e);
    const stage = STAGE_FOR[kind];
    if (!stage) continue;
    const hay = norm(`${e.from} ${e.subject} ${e.snippet}`);
    const job = jobs.find((j) => {
      const c = norm(j.company);
      return c.length >= 3 && hay.includes(c);
    });
    if (!job || job.stage === stage) continue;
    out.push({ emailId: e.id, jobId: job.id, kind, suggestedStage: stage, confidence, subject: e.subject });
  }
  return out;
}
