// Job title helpers: similarity (for "did someone in a similar role leave?") and seniority
// (to tell a promotion from a departure).

const STOP = new Set([
  "m", "f", "d", "w", "x", "mfd", "gn", "all", "genders", "and", "of", "the", "for", "at", "in",
  "a", "an", "und", "der", "die", "das", "remote", "hybrid", "fulltime", "full", "time",
]);

const LEVEL_WORDS = new Set([
  "senior", "junior", "principal", "lead", "staff", "associate", "sr", "jr", "head", "vice",
  "president", "chief", "vp", "director", "intern", "working", "student", "werkstudent", "trainee",
]);

const stem = (t: string) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t);

export function coreTokens(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .split(/[^a-zäöüß0-9]+/)
    .filter((t) => t && !STOP.has(t) && !LEVEL_WORDS.has(t))
    .map(stem);
}

/** True when two titles describe the same or a close role, ignoring seniority. */
export function similarRole(a: string, b: string): boolean {
  const A = new Set(coreTokens(a));
  const B = new Set(coreTokens(b));
  if (!A.size || !B.size) return false;
  let shared = 0;
  for (const t of A) if (B.has(t)) shared++;
  return shared >= 1 && shared / Math.min(A.size, B.size) >= 0.5;
}

/** Exactly the same role once seniority and filler words are removed. */
export function sameRole(a: string, b: string): boolean {
  const A = coreTokens(a).sort().join(" ");
  const B = coreTokens(b).sort().join(" ");
  return A.length > 0 && A === B;
}

export function seniorityRank(title: string): number {
  const t = title.toLowerCase();
  if (/\b(chief|ceo|cto|coo|cfo|cro|founder|managing director|geschäftsführer)\b/.test(t)) return 6;
  if (/\b(vp|vice president)\b/.test(t)) return 5;
  if (/\b(head of|director|head)\b/.test(t)) return 4;
  if (/\b(principal|staff|lead)\b/.test(t)) return 3;
  if (/\b(senior|sr)\b/.test(t)) return 2;
  if (/\b(junior|jr|intern|working student|werkstudent|trainee)\b/.test(t)) return 0;
  return 1;
}

export function isLeader(title: string): boolean {
  return seniorityRank(title) >= 4;
}

export function isRecruiting(title: string): boolean {
  return /\b(talent|recruit|hr|human resources|people|personal|hiring|acquisition)\b/i.test(title);
}
