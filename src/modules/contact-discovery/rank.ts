import type { ContactSuggestion, CvMatch, JobInput, Person } from "../shared/types.ts";
import { isLeader, isRecruiting } from "../recruitment-analytics/title.ts";

// Picks who to contact from a list of REAL people returned by the data provider.
// It never invents a person. If the list is empty, the result is empty.

const FUNCTION_HINTS: [RegExp, RegExp][] = [
  [/solution|presales|implementation|consult|integration/i, /solution|customer|delivery|professional services|operations|cto|engineering|technical|growth|success|revenue/i],
  [/engineer|developer|software|data|devops/i, /engineering|technology|cto|data|platform|software/i],
  [/customer success|account manager|support/i, /customer|success|revenue|cro|growth/i],
  [/sales|business development|account executive/i, /sales|revenue|cro|growth|commercial/i],
  [/product|designer|ux/i, /product|design|cpo/i],
  [/marketing|growth/i, /marketing|growth|cmo/i],
];

function hiringManagerScore(p: Person, jobTitle: string): number {
  const t = p.title.toLowerCase();
  let s = 0;
  for (const [job, boss] of FUNCTION_HINTS) if (job.test(jobTitle) && boss.test(t)) s += 3;
  if (/\b(head|director|lead|principal|vp|vice president|manager)\b/.test(t)) s += 1;
  if (isLeader(p.title)) s += 1;
  if (isRecruiting(p.title)) s -= 5;
  if (/\b(founder|ceo|managing director|geschäftsführer)\b/.test(t)) s -= 1;
  return s;
}

export function draftNote(p: Person, role: ContactSuggestion["role"], job: JobInput, cv: CvMatch | null): string {
  const first = p.name.split(" ")[0];
  const proof = cv?.matches[0]?.split(": ").slice(1).join(": ").trim();
  const strength = proof ? ` In my work, ${proof.charAt(0).toLowerCase()}${proof.slice(1).replace(/[.]+$/, "")}.` : "";
  const ask =
    role === "recruiter"
      ? "Could you tell me who is handling applications and the expected timeline?"
      : role === "hiring manager"
        ? "Would you have 15 minutes for a short call about what the team needs most?"
        : "I would value your view on where the team is heading.";
  return `Hi ${first}, I'm applying for the ${job.title} role at ${job.company}.${strength} ${ask} Thank you, [Your name]`;
}

export function rankContacts(people: Person[], job: JobInput, cv: CvMatch | null): ContactSuggestion[] {
  const seen = new Set<string>();
  const unique = people.filter((p) => {
    const k = `${p.name}|${p.title}`.toLowerCase();
    if (!p.name || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const safeUrl = (u?: string) => (u && /^https:\/\//.test(u) ? u : undefined);

  const recruiters = unique.filter((p) => isRecruiting(p.title)).slice(0, 2);
  const managers = unique
    .filter((p) => !isRecruiting(p.title))
    .map((p) => ({ p, s: hiringManagerScore(p, job.title) }))
    .filter((x) => x.s >= 2)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2)
    .map((x) => x.p);
  const taken = new Set([...recruiters, ...managers]);
  const leaders = unique.filter((p) => !taken.has(p) && /\b(founder|ceo|chief executive|managing director|geschäftsführer|cto|coo)\b/i.test(p.title)).slice(0, 1);

  const out: ContactSuggestion[] = [];
  const add = (list: Person[], role: ContactSuggestion["role"], why: string) =>
    list.forEach((p) =>
      out.push({ role, name: p.name, title: p.title, profileUrl: safeUrl(p.profileUrl), why, note: draftNote(p, role, job, cv) }),
    );
  add(recruiters, "recruiter", "Handles applications and can confirm timing.");
  add(managers, "hiring manager", "Leads the function this role most likely sits in.");
  add(leaders, "leader", "Senior sponsor. Best for small companies or when no manager is listed.");
  return out;
}
