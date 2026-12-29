import type { CompanyFacts, HiringReason, JobInput, ReasonsResult, Risk } from "../shared/types.ts";
import { daysAgo, monthsAgo } from "../shared/time.ts";
import { similarRole, isLeader } from "./title.ts";
import { fillPrediction } from "./predict.ts";

// "Why is this company hiring?" A diagnostic ranking of possible reasons. Each reason has a
// 0-100 strength built from named evidence. Reasons that cannot be judged from the data are
// shown as "can't tell" and never as zero.

const GROWTH_WORDS = /\b(growing|growth|scal(e|ing)|expan(d|sion)|new (team|market|office)|rapid(ly)?|wachs|expandier|aufbau)\b/i;
const LOAD_WORDS = /\b(many projects|multiple projects|backlog|rollouts?|onboarding|customers?|implementations?|workload|projekte|kunden)\b/i;

function conf(known: boolean, strong: boolean): HiringReason["confidence"] {
  if (!known) return "low";
  return strong ? "high" : "medium";
}

export function explainHiring(
  job: JobInput,
  c: CompanyFacts | null,
  now: Date,
  opts: { insiderNote?: string } = {},
): ReasonsResult {
  const reasons: HiringReason[] = [];
  const risks: Risk[] = [];
  const dep = c?.departures ?? null;
  const posts = c?.postings ?? null;

  // 1. Replacement for a similar role
  {
    let strength: HiringReason["strength"] = null;
    const evidence: string[] = [];
    if (dep) {
      const similar = dep.filter((d) => similarRole(d.title, job.title) && daysAgo(d.endedAt, now) <= 365);
      const firm = similar.filter((d) => !d.maybePromotion);
      const recent = firm.filter((d) => daysAgo(d.endedAt, now) <= 180);
      if (recent.length) { strength = 85; evidence.push(`${recent.length} similar role(s) left in the last 6 months.`); }
      else if (firm.length) { strength = 55; evidence.push(`A similar role left ${daysAgo(firm[0].endedAt, now)} days ago.`); }
      else if (similar.length) { strength = 30; evidence.push("A similar role ended, but it may be a promotion inside the company."); }
      else { strength = 5; evidence.push("No similar role left in the last 12 months."); }
    }
    reasons.push({ id: "replacement", label: "Replacing someone who left", strength, confidence: conf(dep !== null, strength !== null && strength >= 55), evidence: evidence.length ? evidence : ["Departure data was not fetched."] });
  }

  // 2. Rebuilding after leadership or heavy churn
  {
    let strength: HiringReason["strength"] = null;
    const evidence: string[] = [];
    if (dep) {
      const last12 = dep.filter((d) => daysAgo(d.endedAt, now) <= 365 && !d.maybePromotion);
      const leaders = last12.filter((d) => d.leader ?? isLeader(d.title));
      strength = Math.min(90, (last12.length >= 5 ? 45 : last12.length >= 2 ? 25 : 5) + leaders.length * 20);
      evidence.push(`${last12.length} people left in 12 months.`);
      if (leaders.length) evidence.push(`Leadership roles that left: ${leaders.map((l) => l.title).join(", ")}.`);
    }
    reasons.push({ id: "rebuild", label: "Rebuilding the team after churn", strength, confidence: conf(dep !== null, (strength ?? 0) >= 60), evidence: evidence.length ? evidence : ["Departure data was not fetched."] });
  }

  // 3. Growth and new money
  {
    let strength: HiringReason["strength"] = null;
    const evidence: string[] = [];
    const known = c && (c.headcountChange6mPct !== undefined || c.funding?.date || posts !== null || c.hires !== null);
    if (c && known) {
      let s = 0;
      if (c.headcountChange6mPct !== undefined) {
        if (c.headcountChange6mPct >= 10) { s += 40; evidence.push(`Headcount up ${c.headcountChange6mPct}% in 6 months.`); }
        else if (c.headcountChange6mPct <= -5) { evidence.push(`Headcount down ${Math.abs(c.headcountChange6mPct)}% in 6 months: not a growth pattern.`); }
        else evidence.push(`Headcount roughly flat (${c.headcountChange6mPct}% in 6 months).`);
      }
      if (c.funding?.date && monthsAgo(c.funding.date, now) <= 12) { s += 30; evidence.push(`Raised ${c.funding.round ?? "a round"} ${monthsAgo(c.funding.date, now)} months ago.`); }
      const live = (posts ?? []).filter((p) => p.live !== false).length;
      if (live >= 3) { s += 20; evidence.push(`${live} open postings at once.`); }
      const recentHires = (c.hires ?? []).filter((h) => daysAgo(h.startedAt, now) <= 180).length;
      if (recentHires >= 3) { s += 20; evidence.push(`${recentHires} people started in the last 6 months.`); }
      strength = Math.min(100, s);
    }
    reasons.push({ id: "growth", label: "Growing or newly funded", strength, confidence: conf(!!known, (strength ?? 0) >= 60), evidence: evidence.length ? evidence : ["No growth data."] });
  }

  // 4. Hard to fill: reposted or overdue
  {
    let strength: HiringReason["strength"] = null;
    const evidence: string[] = [];
    if (posts) {
      const same = posts.filter((p) => similarRole(p.title, job.title));
      const last12 = same.filter((p) => daysAgo(p.postedAt, now) <= 365);
      const fill = fillPrediction(job, c, now);
      if (last12.length >= 2) { strength = 70; evidence.push(`Posted ${last12.length} times in 12 months.`); }
      else if (fill.overdue) { strength = 60; evidence.push(`Open ${fill.openDays} days, longer than the usual ${fill.typicalDays}.`); }
      else { strength = 10; evidence.push("First posting and still within the usual time."); }
    }
    reasons.push({ id: "hard_to_fill", label: "Role is hard to fill", strength, confidence: conf(posts !== null, (strength ?? 0) >= 60), evidence: evidence.length ? evidence : ["Posting history was not fetched."] });
  }

  // 5. Workload or expansion mentioned in the ad or by the user
  {
    const evidence: string[] = [];
    let s = 0;
    const g = job.adText.match(GROWTH_WORDS);
    const l = job.adText.match(LOAD_WORDS);
    if (g) { s += 25; evidence.push(`The ad mentions growth ("${g[0]}").`); }
    if (l) { s += 15; evidence.push(`The ad mentions delivery load ("${l[0]}").`); }
    if (opts.insiderNote?.trim()) { s += 35; evidence.push("You reported workload or open roles yourself (unverified)."); }
    reasons.push({ id: "workload", label: "Workload or expansion mentioned", strength: Math.min(100, s), confidence: opts.insiderNote?.trim() ? "medium" : "low", evidence: evidence.length ? evidence : ["Nothing about workload or growth in the ad."] });
  }

  // Risks (kept apart from reasons: they affect whether the job is safe, not why it exists)
  if (c?.funding?.date) {
    const m = monthsAgo(c.funding.date, now);
    const down = c.headcountChange6mPct !== undefined && c.headcountChange6mPct <= -5;
    if (m >= 24) {
      risks.push({
        id: "budget",
        label: "Budget risk",
        level: down ? "high" : "medium",
        evidence: [`Last funding round ${m} months ago${down ? ` and headcount is down ${Math.abs(c.headcountChange6mPct as number)}%` : ""}.`, "Ask how the role is funded."],
      });
    }
  }
  const fill = fillPrediction(job, c, now);
  if (fill.possiblyFilled) {
    risks.push({ id: "filled", label: "Role may already be filled", level: "medium", evidence: [fill.possiblyFilledWhy] });
  }

  const known = reasons.filter((r) => r.strength !== null).sort((a, b) => (b.strength as number) - (a.strength as number));
  const unknown = reasons.filter((r) => r.strength === null);
  const top = known[0];
  const headline =
    !top || (top.strength as number) < 40
      ? "No clear reason stands out in the data. Run the full check or add what you know."
      : `Most likely: ${top.label.toLowerCase()}. ${top.evidence[0]}`;

  return {
    headline,
    reasons: [...known, ...unknown],
    risks,
    disclaimer: "These are inferences from public data, not confirmed causes. Treat them as questions to ask.",
  };
}
