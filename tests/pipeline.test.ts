import { test } from "node:test";
import assert from "node:assert/strict";
import { DemoProvider, SAMPLE_ADS } from "../src/modules/company-intelligence/demo.ts";
import { analyze } from "../src/modules/analysis/analyze.ts";
import { extractCompanyAndTitle } from "../src/modules/cv-matching/extract.ts";
import { parseRequirements, checkLanguage, cvYears, matchCv } from "../src/modules/cv-matching/match.ts";
import { rankContacts } from "../src/modules/contact-discovery/rank.ts";
import { classifyEmail, suggestBoardUpdates } from "../src/modules/gmail/classify.ts";
import { buildInterviewPrep } from "../src/modules/documents/interviewPrep.ts";

const now = new Date("2026-12-13T12:00:00Z");
const CV = `Solution Architect, 2021 - present
- Built REST API integrations between SaaS products and customer ERP systems in Python
- Led customer onboarding workshops and data mapping projects
Consultant, 2018 - 2021
- Delivered technical consulting and implementation projects
Skills: Python, SQL, REST, SAP basics. German B1, English C1.`;

test("extracts company and title from the ad", () => {
  assert.deepEqual(extractCompanyAndTitle(SAMPLE_ADS[0].text), { title: "Solution Architect (m/f/d)", company: "Northwind Robotics" });
  assert.equal(extractCompanyAndTitle(SAMPLE_ADS[1].text).company, "Lumen Analytics");
});

test("requirements split into must and nice", () => {
  const r = parseRequirements(SAMPLE_ADS[0].text);
  assert.ok(r.must.some((x) => /Python/.test(x)));
  assert.ok(r.nice.some((x) => /SAP/.test(x)));
  assert.ok(!r.must.some((x) => /Design and implement/.test(x)), "duties are not requirements");
});

test("language check handles english, German C1 and plus", () => {
  assert.equal(checkLanguage(SAMPLE_ADS[1].text, "B1").verdict, "english_enough");
  const c1 = checkLanguage(SAMPLE_ADS[2].text, "B1");
  assert.equal(c1.requirement, "C1");
  assert.equal(c1.verdict, "too_high");
  assert.equal(checkLanguage(SAMPLE_ADS[2].text, "C1").verdict, "meets");
  assert.equal(checkLanguage("We use English. German B1 is a plus.", "A2").verdict, "learning");
});

test("cv years merge overlapping ranges", () => {
  assert.equal(cvYears("Job A 2019 - 2022\nJob B 2021 - 2023", now), 4);
});

test("cv match scores a relevant CV well and shows gaps", () => {
  const m = matchCv(SAMPLE_ADS[0].text, CV, "B1", now);
  assert.ok(m.score >= 50, `score ${m.score}`);
  assert.ok(m.mustHave.length >= 3);
  assert.ok(m.mustHave.find((x) => /Python/.test(x.req))?.status !== "missing");
  const bad = matchCv(SAMPLE_ADS[2].text, CV, "B1", now);
  assert.ok(bad.score < m.score);
});

test("full pipeline on Northwind: reasons, contacts, prep, response likelihood", async () => {
  const demo = new DemoProvider();
  const r = await analyze({ adText: SAMPLE_ADS[0].text, cv: CV, germanLevel: "B1", depth: "full" }, demo, now);
  assert.equal(r.job.company, "Northwind Robotics");
  assert.equal(r.companyMatch?.name, "Northwind Robotics GmbH");
  assert.ok((r.urgency.dataScore ?? 0) >= 4);
  assert.equal(r.reasons.reasons[0].id, "replacement");
  assert.ok(r.contacts.some((c) => c.role === "recruiter"));
  assert.ok(r.contacts.every((c) => !c.profileUrl || c.profileUrl.startsWith("https://")));
  assert.ok(r.responseLikelihood > 0 && r.responseLikelihood < 1);
  const prep = buildInterviewPrep(r);
  assert.ok(prep.some((s) => s.heading === "Likely questions and what to say"));
});

test("unknown company in demo gives a warning, not a crash or invented data", async () => {
  const demo = new DemoProvider();
  const r = await analyze({ adText: "Developer\nAt Totally Unknown Corp we build things.", depth: "full" }, demo, now);
  assert.equal(r.company, null);
  assert.ok(r.warnings.some((w) => /not in the demo data/.test(w)));
  assert.equal(r.urgency.dataScore, null);
  assert.equal(r.contacts.length, 0);
});

test("profile mode does not fetch hires, leavers or contacts", async () => {
  const demo = new DemoProvider();
  const r = await analyze({ adText: SAMPLE_ADS[1].text, depth: "profile" }, demo, now);
  assert.equal(r.company?.departures, null);
  assert.equal(r.contacts.length, 0);
});

test("contacts never invent people", () => {
  assert.deepEqual(rankContacts([], { title: "Solution Architect", company: "X", adText: "" }, null), []);
});

test("email classifier and board suggestions", () => {
  assert.equal(classifyEmail({ id: "1", from: "jobs@northwind.example", subject: "Thank you for your application", snippet: "" }).kind, "application_confirmation");
  assert.equal(classifyEmail({ id: "2", from: "x", subject: "Invitation: interview", snippet: "" }).kind, "interview_invite");
  assert.equal(classifyEmail({ id: "3", from: "x", subject: "Your application", snippet: "Unfortunately we will not be moving forward" }).kind, "rejection");
  assert.equal(classifyEmail({ id: "4", from: "x", subject: "Ihre Bewerbung ist eingegangen", snippet: "" }).kind, "application_confirmation");
  const s = suggestBoardUpdates(
    [{ id: "e1", from: "HR <hr@lumen-analytics.example>", subject: "Interview invitation from Lumen Analytics", snippet: "" }],
    [{ id: "j1", company: "Lumen Analytics AG", stage: "Applied" }],
  );
  assert.equal(s.length, 1);
  assert.equal(s[0].suggestedStage, "Interview");
});

test("moving a job to Applied stamps the applied date once", async () => {
  const { moveStage } = await import("../src/modules/application-tracking/index.ts");
  const job: any = { id: "1", stage: "Saved", title: "t", company: "c", fit: null, urgency: null, savedAt: "2026-12-01" };
  const a = moveStage(job, "Applied", "2026-12-13");
  assert.equal(a.appliedOn, "2026-12-13");
  assert.equal(moveStage(a, "Interview", "2026-12-20").appliedOn, "2026-12-13");
});

test("years and language requirements are judged by numbers and wording, not keywords", () => {
  const m = matchCv("Requirements\n- 3+ years of experience in consulting\n- English C1 or native\n- 10+ years in robotics", "Consultant 2019 - 2024\nI speak English fluently.", "B1", now);
  assert.equal(m.mustHave.find((x) => /3\+ years/.test(x.req))?.status, "met");
  assert.equal(m.mustHave.find((x) => /English/.test(x.req))?.status, "partial");
  assert.equal(m.mustHave.find((x) => /10\+ years/.test(x.req))?.status, "missing");
});

test("a head of growth is suggested as hiring manager for a solution architect", () => {
  const out = rankContacts(
    [
      { name: "Pat Example", title: "Head of Growth" },
      { name: "Sam Sample", title: "Principal Solution Architect" },
      { name: "Lee Demo", title: "Co-Founder & CEO" },
    ],
    { title: "Solution Architect", company: "Example GmbH" },
    null,
  );
  assert.ok(out.some((c) => c.name === "Pat Example" && c.role === "hiring manager"));
});
