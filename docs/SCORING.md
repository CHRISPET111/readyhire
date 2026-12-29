# Scoring methodology

All scores are **explainable heuristics**, not trained models, except the reply-likelihood estimate, which adapts to your own outcomes. Every number can be traced to named evidence in the result screen.

## 1. Hiring urgency (1 to 5)

Four data signals, each scored **0, 1 or 2**, or **unknown**:

| Signal | 2 points | 1 point | 0 points |
|---|---|---|---|
| Stated urgency | Urgency words in the ad ("immediately", "ab sofort", "dringend") or 2+ live postings of the same role | 4+ open postings company-wide | none |
| Posting history | Same role posted 2+ times in 12 months, or open longer than the usual time to fill | Open more than 60% of the usual time, or posted before | first posting, within normal time |
| Similar role left | A similar role left in the last 180 days | Left 181 to 365 days ago, or may be a promotion | none in 12 months |
| Team churn | Any leader left, or 5+ people left in 12 months | 2 to 4 left | 0 or 1 left |

`score = 1 + round(4 * sum(weight * points) / sum(weight * 2))` over the **known** signals only. With fewer than two known signals the result is **Not scored**: unknown is never treated as zero.

Your own knowledge ("I know two roles are open") is a fifth signal. It is shown separately as "with your notes" and never changes the data-only score.

**Confidence (1 to 5)** = `min(4, 1 + known signals)`, minus 1 when a signal depends on a possible promotion. It is capped at 4 because the data is a month-level snapshot that cannot be verified live.

Similar roles are matched on the job title with seniority words removed, so "Principal Solution Architect" matches "Solution Architect". A past role that ended while the same person still works at the company is flagged as a **possible promotion**, not a departure.

## 2. Why the company may be hiring

Each reason gets a strength from 0 to 100 and a confidence. Reasons that cannot be judged from the data are listed as "can't tell", never as zero.

| Reason | Built from |
|---|---|
| Replacing someone who left | Similar-role departures (85 if within 6 months, 55 within a year, 30 if maybe a promotion) |
| Rebuilding after churn | Departures in 12 months (5+ = 45, 2 to 4 = 25) plus 20 per leader who left |
| Growing or newly funded | Headcount up 10%+ (40), funding within 12 months (30), 3+ open postings (20), 3+ recent hires (20) |
| Role is hard to fill | Posted 2+ times in 12 months (70) or overdue (60) |
| Workload or expansion mentioned | Growth words (25) and delivery-load words (15) in the ad, plus your notes (35) |

**Risks** are kept apart from reasons: budget risk (last funding 24+ months ago, high if headcount also fell 5%+) and "role may already be filled" (someone with exactly the same title started after the newest posting).

These are inferences from public data. The UI says so.

## 3. Time to fill (prediction)

- Typical days = median of past posting-to-hire gaps for this role at this company (hire = a similar title starting within 240 days after a posting).
- With no history, a default benchmark of 75 days is used and labelled as a benchmark. It is a hand-set number, not a statistic. Change `DEFAULT_FILL_DAYS` to your market.
- Overdue = open longer than typical. Remaining = typical minus open days.

## 4. Chance of a reply (adaptive)

A small logistic model, separate from urgency: `p = sigmoid(w . [1, urgency share, posting freshness, CV fit, has contact])`.

- Starts from hand-set priors (bias -3.2, so a typical application is around 1 in 6).
- Each "Replied" or "No reply" on the board runs one gradient step with an L2 pull back toward the prior, so a few outcomes cannot swing it.
- The board shows how many outcomes it has learned from. Treat it as a rough guide until about 20.
- It never changes the urgency score. Needing someone and answering you are different things.

## 5. CV fit (0 to 100)

Rubric: required skills 35, projects 30, experience 20, preferred 15.

- Skills: share of must-have lines covered by words in your CV (met 1, partly 0.5, missing 0).
- Projects: share of the ad's key terms found in CV lines describing delivered work.
- Experience: your years (merged date ranges) divided by the years the ad asks for, capped at 100.
- Preferred: same as skills for nice-to-have lines.

This is a transparent keyword matcher, a first filter. It misses synonyms. With a Claude key you can swap in a model-written match that returns the same `CvMatch` shape.

## 6. Known limits

- Dates are month precision. Departures can include promotions or contract ends.
- Crustdata coverage varies by company and country. Small German companies may have thin data.
- Review ratings with fewer than 20 reviews are shown as a small sample and not used in any score.
- The ad language and German-level checks are regular expressions. Check the quoted wording.
