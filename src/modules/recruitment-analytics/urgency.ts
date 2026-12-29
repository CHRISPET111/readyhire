import type { CompanyFacts, JobInput, Points, SignalResult, UrgencyResult } from "../shared/types.ts";
import { daysAgo } from "../shared/time.ts";
import { similarRole, isLeader } from "./title.ts";
import { fillPrediction } from "./predict.ts";

const URGENCY_WORDS = [
  /\bimmediate(ly)?\b/i, /\basap\b/i, /as soon as possible/i, /\burgent(ly)?\b/i, /ab sofort/i,
  /dringend/i, /nächstmöglich/i, /schnellstmöglich/i, /kurzfristig/i, /\bstart(ing)? date\b/i,
];

export const SIGNAL_KEYS = ["stated", "history", "departure", "churn"] as const;
export type Weights = Record<"stated" | "history" | "departure" | "churn" | "insider", number>;
export const DEFAULT_WEIGHTS: Weights = { stated: 1, history: 1, departure: 1, churn: 1, insider: 1 };

function stated(job: JobInput, c: CompanyFacts | null, now: Date): SignalResult {
  const hit = URGENCY_WORDS.find((r) => r.test(job.adText));
  const liveSame = (c?.postings ?? []).filter(
    (p) => p.live !== false && similarRole(p.title, job.title) && daysAgo(p.postedAt, now) <= 365,
  );
  if (hit) {
    const m = job.adText.match(hit);
    return { key: "stated", label: "Stated urgency", points: 2, why: `The ad says "${m?.[0]}".` };
  }
  if (liveSame.length >= 2) {
    return { key: "stated", label: "Stated urgency", points: 2, why: `${liveSame.length} live postings for the same role at the same time.` };
  }
  const live = (c?.postings ?? []).filter((p) => p.live !== false).length;
  if (live >= 4) {
    return { key: "stated", label: "Stated urgency", points: 1, why: `${live} open postings across the company: a hiring push.` };
  }
  return { key: "stated", label: "Stated urgency", points: 0, why: "No urgency wording in the ad and no duplicate postings." };
}

function history(job: JobInput, c: CompanyFacts | null, now: Date): SignalResult {
  const label = "Posting history";
  if (!c || c.postings === null) return { key: "history", label, points: null, why: "Posting history not fetched." };
  const same = c.postings.filter((p) => similarRole(p.title, job.title));
  const last12 = same.filter((p) => daysAgo(p.postedAt, now) <= 365);
  const typical = fillPrediction(job, c, now).typicalDays;
  const liveAges = same.filter((p) => p.live !== false).map((p) => daysAgo(p.postedAt, now));
  const oldest = liveAges.length ? Math.max(...liveAges) : 0;
  if (last12.length >= 2) {
    return { key: "history", label, points: 2, why: `Same role posted ${last12.length} times in 12 months (reposted).` };
  }
  if (oldest > typical) {
    return { key: "history", label, points: 2, why: `Open ${oldest} days, longer than the usual ${typical} days to fill.` };
  }
  if (oldest > typical * 0.6 || same.length >= 2) {
    return { key: "history", label, points: 1, why: `Open ${oldest} days (usual ${typical}) or posted before.` };
  }
  return { key: "history", label, points: 0, why: "First posting of this role and still within the usual time." };
}

function departure(job: JobInput, c: CompanyFacts | null, now: Date): SignalResult {
  const label = "Similar role left";
  if (!c || c.departures === null) return { key: "departure", label, points: null, why: "Departures not fetched." };
  const similar = c.departures.filter((d) => similarRole(d.title, job.title) && daysAgo(d.endedAt, now) <= 365);
  const firm = similar.filter((d) => !d.maybePromotion);
  const recent = firm.find((d) => daysAgo(d.endedAt, now) <= 180);
  if (recent) return { key: "departure", label, points: 2, why: `A "${recent.title}" left ${daysAgo(recent.endedAt, now)} days ago.` };
  if (firm.length) return { key: "departure", label, points: 1, why: `A similar role left ${daysAgo(firm[0].endedAt, now)} days ago.` };
  if (similar.length) return { key: "departure", label, points: 1, why: "A similar role ended, but it may be a promotion inside the company." };
  return { key: "departure", label, points: 0, why: "No similar role left in the last 12 months." };
}

function churn(c: CompanyFacts | null, now: Date): SignalResult {
  const label = "Team churn";
  if (!c || c.departures === null) return { key: "churn", label, points: null, why: "Departures not fetched." };
  const last12 = c.departures.filter((d) => daysAgo(d.endedAt, now) <= 365 && !d.maybePromotion);
  const leaders = last12.filter((d) => d.leader ?? isLeader(d.title));
  if (leaders.length || last12.length >= 5) {
    return { key: "churn", label, points: 2, why: `${last12.length} people left in 12 months${leaders.length ? `, including ${leaders.length} in leadership` : ""}.` };
  }
  if (last12.length >= 2) return { key: "churn", label, points: 1, why: `${last12.length} people left in 12 months.` };
  return { key: "churn", label, points: 0, why: `${last12.length} people left in 12 months.` };
}

function insider(points: Points | null | undefined, note: string | undefined): SignalResult {
  const label = "Your own knowledge";
  if (points === null || points === undefined) {
    return { key: "insider", label, points: null, why: "No notes added. Counted separately and unverified." };
  }
  return { key: "insider", label, points, why: note ? `You said: "${note.slice(0, 140)}" (unverified)` : "Entered by you (unverified)." };
}

function score(signals: SignalResult[], keys: string[], w: Weights): { score: number | null; known: number } {
  let num = 0, den = 0, known = 0;
  for (const s of signals) {
    if (!keys.includes(s.key) || s.points === null) continue;
    const weight = w[s.key];
    num += weight * s.points;
    den += weight * 2;
    known++;
  }
  if (known < 2) return { score: null, known };
  return { score: Math.max(1, Math.min(5, 1 + Math.round((4 * num) / den))), known };
}

export function computeUrgency(
  job: JobInput,
  company: CompanyFacts | null,
  now: Date,
  opts: { insiderPoints?: Points | null; insiderNote?: string; weights?: Weights } = {},
): UrgencyResult {
  const w = opts.weights ?? DEFAULT_WEIGHTS;
  const signals = [
    stated(job, company, now),
    history(job, company, now),
    departure(job, company, now),
    churn(company, now),
    insider(opts.insiderPoints, opts.insiderNote),
  ];
  const data = score(signals, [...SIGNAL_KEYS], w);
  const withIns = score(signals, [...SIGNAL_KEYS, "insider"], w);
  const ambiguous = signals.some((s) => s.points !== null && /promotion/.test(s.why));
  // Never 5: the data is a month-level snapshot and cannot be verified live.
  const confidence = Math.max(1, Math.min(4, 1 + data.known) - (ambiguous ? 1 : 0));
  const explanation =
    data.score === null
      ? "Not scored: fewer than two data signals are known. Run the full company check."
      : `${data.score}/5 from ${data.known} data signals. A 1 means weak evidence, not proof the role is calm.`;
  return {
    signals,
    dataScore: data.score,
    withInsiderScore: withIns.score,
    knownDataSignals: data.known,
    confidence,
    explanation,
  };
}

/** Normalised 0-1 urgency used as an input to the response-likelihood model. */
export function urgencyShare(u: UrgencyResult): number {
  const known = u.signals.filter((s) => s.key !== "insider" && s.points !== null);
  if (!known.length) return 0.3; // neutral prior when nothing is known
  return known.reduce((a, s) => a + (s.points as number), 0) / (known.length * 2);
}
