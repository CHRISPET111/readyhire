import { test } from "node:test";
import assert from "node:assert/strict";
import { DemoProvider, SAMPLE_ADS } from "../src/modules/company-intelligence/demo.ts";
import { computeUrgency, explainHiring, fillPrediction, similarRole, sameRole, newResponseModel, predictResponse, learnOutcome } from "../src/modules/recruitment-analytics/index.ts";
import type { JobInput } from "../src/modules/shared/types.ts";

const now = new Date("2026-12-13T12:00:00Z");
const demo = new DemoProvider();

async function run(company: string, adIdx: number, depth: "full" | "profile" = "full") {
  const m = await demo.findCompany(company);
  assert.ok(m, "company found");
  const facts = await demo.getFacts(m.id, depth, now);
  const ad = SAMPLE_ADS[adIdx];
  const job: JobInput = { title: ad.title, company: m.name, adText: ad.text };
  return { facts, job };
}

test("title similarity ignores seniority", () => {
  assert.ok(similarRole("Solution Architect (m/f/d)", "Principal Solution Architect"));
  assert.ok(sameRole("Solutions Architect", "Solution Architect (m/w/d)"));
  assert.ok(!similarRole("Customer Success Manager", "Solution Architect"));
});

test("Northwind: replacement + stated urgency gives a high score", async () => {
  const { facts, job } = await run("Northwind", 0);
  const u = computeUrgency(job, facts, now);
  assert.ok((u.dataScore ?? 0) >= 4, `expected >=4, got ${u.dataScore}`);
  const r = explainHiring(job, facts, now);
  assert.equal(r.reasons[0].id, "replacement");
  assert.match(r.headline, /replacing someone who left/i);
});

test("Lumen: growth is the top reason and urgency is low-to-medium", async () => {
  const { facts, job } = await run("Lumen", 1);
  const u = computeUrgency(job, facts, now);
  assert.ok((u.dataScore ?? 9) <= 3, `expected <=3, got ${u.dataScore}`);
  const r = explainHiring(job, facts, now);
  assert.equal(r.reasons[0].id, "growth");
});

test("Atlas: overdue posting, churn and a budget risk", async () => {
  const { facts, job } = await run("Atlas", 2);
  const r = explainHiring(job, facts, now);
  assert.ok(r.risks.some((x) => x.id === "budget" && x.level === "high"));
  const f = fillPrediction(job, facts, now);
  assert.ok(f.overdue);
  const u = computeUrgency(job, facts, now);
  assert.ok((u.dataScore ?? 0) >= 4);
});

test("profile-only mode: unknown signals are null, not zero, and score is not invented", async () => {
  const { facts, job } = await run("Northwind", 0, "profile");
  const u = computeUrgency(job, facts, now);
  const dep = u.signals.find((s) => s.key === "departure");
  assert.equal(dep?.points, null);
  // only "stated" is known -> fewer than two known signals -> not scored
  assert.equal(u.dataScore, null);
  const r = explainHiring(job, facts, now);
  assert.ok(r.reasons.find((x) => x.id === "replacement")?.strength === null);
});

test("insider notes are counted separately", async () => {
  const { facts, job } = await run("Lumen", 1);
  const base = computeUrgency(job, facts, now);
  const withIns = computeUrgency(job, facts, now, { insiderPoints: 2, insiderNote: "two roles open" });
  assert.equal(base.dataScore, computeUrgency(job, facts, now, { insiderPoints: 2 }).dataScore);
  assert.ok((withIns.withInsiderScore ?? 0) >= (base.dataScore ?? 0));
});

test("response model learns from outcomes but stays near its prior", () => {
  let m = newResponseModel();
  const f = { urgencyShare: 0.9, postingAgeDays: 10, fit: 80, hasContact: true };
  const p0 = predictResponse(m, f);
  for (let i = 0; i < 5; i++) m = learnOutcome(m, f, true);
  const p1 = predictResponse(m, f);
  assert.ok(p1 > p0);
  assert.equal(m.n, 5);
  for (let i = 0; i < 40; i++) m = learnOutcome(m, f, false);
  assert.ok(predictResponse(m, f) < p0);
});
