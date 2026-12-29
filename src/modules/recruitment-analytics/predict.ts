import type { CompanyFacts, FillPrediction, JobInput } from "../shared/types.ts";
import { daysBetween, daysAgo, median } from "../shared/time.ts";
import { similarRole, sameRole } from "./title.ts";

/** Used only when the company has no history of its own. A hand-set benchmark, not a statistic. */
export const DEFAULT_FILL_DAYS = 75;

/** Days between each past posting of this role and the next similar hire starting. */
export function historicalFillDays(job: JobInput, c: CompanyFacts | null): number[] {
  if (!c || !c.postings || !c.hires) return [];
  const out: number[] = [];
  for (const p of c.postings) {
    if (!similarRole(p.title, job.title)) continue;
    const later = c.hires
      .filter((h) => similarRole(h.title, job.title) && daysBetween(p.postedAt, h.startedAt) > 0)
      .map((h) => daysBetween(p.postedAt, h.startedAt))
      .filter((d) => d <= 240)
      .sort((a, b) => a - b);
    if (later.length) out.push(later[0]);
  }
  return out;
}

export function fillPrediction(job: JobInput, c: CompanyFacts | null, now: Date): FillPrediction {
  const hist = historicalFillDays(job, c);
  const med = median(hist);
  const typicalDays = med ?? DEFAULT_FILL_DAYS;
  const basis = med !== null ? `this company's own history (${hist.length} past fills)` : "a default benchmark (no company history)";

  const live = (c?.postings ?? []).filter((p) => p.live !== false && similarRole(p.title, job.title));
  const openDays = live.length ? Math.max(...live.map((p) => daysAgo(p.postedAt, now))) : null;
  const overdue = openDays !== null && openDays > typicalDays;
  const expectedRemainingDays = openDays === null ? null : Math.max(0, typicalDays - openDays);

  // Possibly filled: someone with exactly the same title started after the newest posting.
  let possiblyFilled = false;
  let possiblyFilledWhy = "";
  if (c?.hires && c.postings) {
    const newest = [...c.postings]
      .filter((p) => similarRole(p.title, job.title))
      .sort((a, b) => b.postedAt.localeCompare(a.postedAt))[0];
    if (newest) {
      const hire = c.hires.find((h) => sameRole(h.title, job.title) && daysBetween(newest.postedAt, h.startedAt) > 0);
      if (hire) {
        possiblyFilled = true;
        possiblyFilledWhy = `A "${hire.title}" started ${daysAgo(hire.startedAt, now)} days ago, after the newest posting.${newest.live !== false ? " The posting is still live, so it may be a second seat." : ""}`;
      }
    }
  }
  return { typicalDays, basis, openDays, overdue, expectedRemainingDays, possiblyFilled, possiblyFilledWhy };
}

// ---------- Response likelihood: a small online logistic model ----------
// Separate from hiring urgency. Urgency says how much the company needs someone. This says
// how likely YOU are to get a reply. Starts from hand-set priors and adapts to your outcomes.

export interface ResponseModel {
  w: number[]; // [bias, urgencyShare, freshness, fit, hasContact]
  n: number; // outcomes learned from
}

export const PRIOR_W = [-3.2, 1.4, 0.8, 1.0, 0.4]; // hand-set: a typical application gets a reply roughly 1 time in 6

export function newResponseModel(): ResponseModel {
  return { w: [...PRIOR_W], n: 0 };
}

export interface ResponseFeatures {
  urgencyShare: number; // 0-1
  postingAgeDays: number | null;
  fit: number; // 0-100
  hasContact: boolean;
}

export function features(f: ResponseFeatures): number[] {
  const freshness = f.postingAgeDays === null ? 0.5 : 1 - Math.min(f.postingAgeDays, 120) / 120;
  return [1, f.urgencyShare, freshness, f.fit / 100, f.hasContact ? 1 : 0];
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function predictResponse(m: ResponseModel, f: ResponseFeatures): number {
  const x = features(f);
  return sigmoid(x.reduce((a, xi, i) => a + xi * m.w[i], 0));
}

/** One SGD step with L2 pull toward the prior, so a few outcomes cannot swing the model wildly. */
export function learnOutcome(m: ResponseModel, f: ResponseFeatures, replied: boolean, lr = 0.15, l2 = 0.02): ResponseModel {
  const x = features(f);
  const p = predictResponse(m, f);
  const err = (replied ? 1 : 0) - p;
  const w = m.w.map((wi, i) => wi + lr * err * x[i] - l2 * (wi - PRIOR_W[i]));
  return { w, n: m.n + 1 };
}
