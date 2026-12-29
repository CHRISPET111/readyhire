import { test } from "node:test";
import assert from "node:assert/strict";
import { CrustdataProvider, CrustdataError } from "../src/modules/company-intelligence/crustdata.ts";

// These tests use a fake fetch with the response shapes this adapter ASSUMES.
// They prove the mapping logic and the error handling, not that Crustdata matches the assumptions.

const now = new Date("2026-12-13T12:00:00Z");

function fakeFetch(routes: Record<string, unknown>, calls: { path: string; body: any; headers: any }[] = []): typeof fetch {
  return (async (url: string, init: any) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: JSON.parse(init.body), headers: init.headers });
    const r = routes[path];
    if (r instanceof Error) throw r;
    if (typeof r === "number") return new Response("nope", { status: r });
    return new Response(JSON.stringify(r), { status: 200 });
  }) as unknown as typeof fetch;
}

test("maps identify, enrich, jobs, hires and departures; marks promotions", async () => {
  const calls: any[] = [];
  const f = fakeFetch(
    {
      "/company/identify": [{ matches: [{ confidence_score: 0.97, company_data: { crustdata_company_id: 1000001, basic_info: { name: "Example Robotics GmbH", primary_domain: "example-robotics.example" } } }] }],
      "/company/enrich": [{ matches: [{ company_data: {
        basic_info: { name: "Example Robotics GmbH", primary_domain: "example-robotics.example" },
        headcount: { total: 35, growth_percent: { six_months: -8 } },
        funding: { last_fundraise_date: "2024-10-15T00:00:00Z", last_round_type: "series_a", last_round_amount_usd: 6800000, total_investment_usd: 8700000 },
        employee_reviews: { overall_rating: 4.3, review_count: 6 },
      } }] }],
      "/job/search": { job_listings: [
        { job_details: { title: "Solution Architect", url: "https://example.com/j/1" }, metadata: { date_added: "2026-08-27" } },
        { job_details: { title: "Solution Architect" }, metadata: { date_added: "2025-10-29", is_active: false } },
      ] },
    } as any,
    calls,
  );
  // person search is called twice (current, past) with different filters: route by body
  const base = f;
  const wrapped = (async (url: string, init: any) => {
    const body = JSON.parse(init.body);
    if (new URL(url).pathname === "/person/search") {
      const s = JSON.stringify(body.filters);
      if (s.includes("current.company_id") && !s.includes('"or"')) {
        return new Response(JSON.stringify([
          { social_handles: { professional_network_identifier: { profile_url: "https://www.linkedin.com/in/a" } }, experience: { employment_details: { current: [{ title: "Principal Solution Architect", start_date: "2026-12-01" }] } } },
          { social_handles: { professional_network_identifier: { profile_url: "https://www.linkedin.com/in/b" } }, experience: { employment_details: { current: [{ title: "Software Engineer", start_date: "2024-01-01" }] } } },
        ]), { status: 200 });
      }
      if (s.includes("past.company_id")) {
        return new Response(JSON.stringify([
          { social_handles: { professional_network_identifier: { profile_url: "https://www.linkedin.com/in/a" } }, experience: { employment_details: { past: [{ name: "Example Robotics GmbH", title: "Solutions Architect", end_date: "2026-12-01" }, { name: "Other Co", title: "Dev", end_date: "2026-11-01" }] } } },
          { social_handles: { professional_network_identifier: { profile_url: "https://www.linkedin.com/in/c" } }, experience: { employment_details: { past: [{ name: "Example Robotics GmbH", title: "Head of Software Engineering", end_date: "2026-08-15" }] } } },
        ]), { status: 200 });
      }
    }
    return base(url, init);
  }) as unknown as typeof fetch;

  const p = new CrustdataProvider("test-key", wrapped);
  const m = await p.findCompany("Example Robotics");
  assert.equal(m?.id, "1000001");
  assert.equal(m?.confidence, 0.97);
  const facts = await p.getFacts(m!.id, "full", now);
  assert.equal(facts.headcount, 35);
  assert.equal(facts.headcountChange6mPct, -8);
  assert.equal(facts.funding?.round, "series_a");
  assert.equal(facts.funding?.currency, "USD");
  assert.equal(facts.reviews?.count, 6);
  assert.equal(facts.postings?.length, 2);
  assert.equal(facts.postings?.[1].live, false);
  assert.equal(facts.hires?.length, 1); // only starts within the last 12 months count
  // "Other Co" is excluded; the Solutions Architect is flagged as a possible promotion (still employed); the leader is not
  assert.equal(facts.departures?.length, 2);
  const sa = facts.departures!.find((d) => /Solutions Architect/.test(d.title));
  assert.equal(sa?.maybePromotion, true);
  const head = facts.departures!.find((d) => /Head of/.test(d.title));
  assert.equal(head?.leader, true);
  assert.equal(head?.maybePromotion, false);
  // headers
  assert.equal(calls[0].headers["x-api-version"], "2025-11-01");
  assert.equal(calls[0].headers.authorization, "Bearer test-key");
});

test("maps HTTP errors to readable messages without leaking the key", async () => {
  const p = new CrustdataProvider("secret-key-123", fakeFetch({ "/company/identify": 402 }));
  await assert.rejects(
    () => p.findCompany("X"),
    (e: unknown) => e instanceof CrustdataError && e.status === 402 && /credits/i.test(e.message) && !e.message.includes("secret-key-123"),
  );
  const p2 = new CrustdataProvider("k", fakeFetch({ "/company/identify": 401 }));
  await assert.rejects(() => p2.findCompany("X"), /Invalid API key/);
});

test("credit estimate is higher for full than profile", () => {
  const p = new CrustdataProvider("k");
  assert.ok(p.creditsEstimate("full") > p.creditsEstimate("profile"));
  assert.ok(p.creditsEstimate("profile") <= 3);
});
