import { test } from "node:test";
import assert from "node:assert/strict";
import { DemoProvider } from "../src/modules/company-intelligence/demo.ts";
import { CrustdataProvider } from "../src/modules/company-intelligence/crustdata.ts";
import { executeTool } from "../src/modules/copilot/tools.ts";
import { ruleBasedCopilot } from "../src/modules/copilot/rules.ts";
import type { CopilotContext } from "../src/modules/copilot/tools.ts";

const now = new Date("2026-12-13T12:00:00Z");
const base = (over: Partial<CopilotContext> = {}): CopilotContext => ({
  provider: new DemoProvider(),
  jobs: [{ id: "1", title: "Solution Architect", company: "Lumen Analytics AG", stage: "Applied", fit: 72, urgency: 3 }],
  allowLive: false,
  creditsLeft: 0,
  now,
  ...over,
});

test("tools answer from demo data", async () => {
  const r: any = await executeTool("analyze_hiring_reasons", { company: "Northwind", job_title: "Solution Architect" }, base());
  assert.equal(r.reasons[0].id, "replacement");
  const c: any = await executeTool("find_contacts", { company: "Northwind", job_title: "Solution Architect" }, base());
  assert.ok(c.contacts.length >= 2);
  assert.ok(c.contacts.every((x: any) => !("note" in x)));
});

test("live tools refuse to spend credits without permission or beyond the budget", async () => {
  const live = new CrustdataProvider("k", (async () => { throw new Error("must not be called"); }) as any);
  const denied: any = await executeTool("get_company_profile", { company: "Example Robotics" }, base({ provider: live }));
  assert.equal(denied.error, "needs_confirmation");
  const over: any = await executeTool("find_contacts", { company: "Example Robotics", job_title: "SA" }, base({ provider: live, allowLive: true, creditsLeft: 1 }));
  assert.equal(over.error, "credit_limit");
});

test("fallback copilot lists applications and compares demo companies", async () => {
  assert.match(await ruleBasedCopilot("Show my outstanding applications", base()), /Solution Architect at Lumen/);
  assert.match(await ruleBasedCopilot("Find English-speaking companies in Germany", base()), /Lumen Analytics/);
  assert.match(await ruleBasedCopilot("compare these three companies", base()), /Northwind/);
  assert.match(await ruleBasedCopilot("what is the weather", base()), /Claude API key/);
});
