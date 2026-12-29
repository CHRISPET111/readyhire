import type { CompanyFacts, Depth, Departure, Hire, Person, Posting } from "../shared/types.ts";
import { daysAgo, isoDate } from "../shared/time.ts";
import { isLeader } from "../recruitment-analytics/title.ts";
import type { CompanyMatch, CompanyProvider } from "./provider.ts";

// Live provider: Crustdata REST API, version 2025-11-01.
// Base URL https://api.crustdata.com, headers `Authorization: Bearer <key>` and `x-api-version`.
//
// VERIFY BEFORE RELYING ON IT: the request bodies below follow the tool schemas observed in the
// Crustdata MCP server (identify by names, enrich by crustdata_company_ids and field groups,
// job and person search with {filters, sorts, fields, limit}). Response mappers are defensive
// (they try several field paths) but should be checked against a real response from your account.
// Crustdata's docs sit behind a login, so they could not be read when this was written.

const BASE = "https://api.crustdata.com";
const VERSION = "2025-11-01";

// Credit costs observed on the Crustdata MCP rate card (check crustdata_credit_costs for yours).
const COST = { identify: 0.2, enrich: 2, jobPerRow: 0.03, personPerRow: 0.13 };
const LIMITS = { jobs: 30, current: 60, past: 40, contacts: 25 };

export class CrustdataError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function pick(o: Json, paths: string[]): Json {
  for (const p of paths) {
    let cur = o;
    for (const k of p.split(".")) cur = cur == null ? undefined : cur[k];
    if (cur !== undefined && cur !== null) return cur;
  }
  return undefined;
}

export class CrustdataProvider implements CompanyProvider {
  mode = "live" as const;
  private key: string;
  private fetchImpl: typeof fetch;
  spent = 0;

  constructor(apiKey: string, fetchImpl: typeof fetch = fetch) {
    if (!apiKey) throw new Error("CRUSTDATA_API_KEY is missing");
    this.key = apiKey;
    this.fetchImpl = fetchImpl;
  }

  creditsEstimate(depth: Depth): number {
    const base = COST.identify + COST.enrich;
    if (depth === "profile") return Math.ceil(base);
    return Math.ceil(base + COST.jobPerRow * LIMITS.jobs + COST.personPerRow * (LIMITS.current + LIMITS.past + LIMITS.contacts));
  }

  sampleCompanies(): string[] {
    return [];
  }

  private async call(path: string, body: Json): Promise<Json> {
    const res = await this.fetchImpl(`${BASE}${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.key}`,
        "content-type": "application/json",
        "x-api-version": VERSION,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = (await res.text().catch(() => "")).slice(0, 300);
      const hint =
        res.status === 401 ? "Invalid API key." :
        res.status === 402 ? "Out of Crustdata credits." :
        res.status === 403 ? "Your Crustdata plan does not include this endpoint." :
        res.status === 429 ? "Rate limited. Try again in a minute." : "Crustdata error.";
      throw new CrustdataError(res.status, `${hint} (${res.status}) ${text}`);
    }
    return res.json();
  }

  async findCompany(name: string): Promise<CompanyMatch | null> {
    const r = await this.call("/company/identify", { names: [name] });
    this.spent += COST.identify;
    const first = Array.isArray(r) ? r[0] : r;
    const m = first?.matches?.[0];
    if (!m) return null;
    const cd = m.company_data ?? m;
    const id = pick(cd, ["crustdata_company_id", "basic_info.crustdata_company_id"]);
    if (id === undefined) return null;
    return {
      id: String(id),
      name: pick(cd, ["basic_info.name", "name"]) ?? name,
      domain: pick(cd, ["basic_info.primary_domain", "domain"]),
      confidence: Number(m.confidence_score ?? 0),
    };
  }

  async getFacts(id: string, depth: Depth, now: Date): Promise<CompanyFacts> {
    const idNum = Number(id);
    const enrich = await this.call("/company/enrich", {
      crustdata_company_ids: [idNum],
      fields: ["basic_info", "headcount", "funding", "employee_reviews"],
    });
    this.spent += COST.enrich;
    const first = Array.isArray(enrich) ? enrich[0] : enrich;
    const cd: Json = first?.matches?.[0]?.company_data ?? first ?? {};

    const facts: CompanyFacts = {
      id,
      name: pick(cd, ["basic_info.name"]) ?? "Unknown",
      domain: pick(cd, ["basic_info.primary_domain"]),
      source: "crustdata",
      fetchedAt: now.toISOString(),
      depth,
      headcount: pick(cd, ["headcount.total"]),
      headcountChange6mPct: pick(cd, ["headcount.growth_percent.six_months"]),
      headcountChange12mPct: pick(cd, ["headcount.growth_percent.yoy", "headcount.growth_percent.twelve_months"]),
      funding: this.mapFunding(cd.funding),
      reviews: this.mapReviews(cd.employee_reviews),
      language: undefined,
      postings: null,
      departures: null,
      hires: null,
      notes: ["Data from Crustdata. Dates are month precision; departures may include promotions."],
    };
    if (depth === "profile") return facts;

    const [jobs, current, past] = await Promise.all([
      this.call("/job/search", {
        filters: { field: "company.basic_info.crustdata_company_id", type: "=", value: idNum },
        sorts: [{ field: "metadata.date_added", order: "desc" }],
        limit: LIMITS.jobs,
      }),
      this.call("/person/search", {
        filters: { field: "experience.employment_details.current.company_id", type: "=", value: idNum },
        fields: [
          "experience.employment_details.current.title",
          "experience.employment_details.current.start_date",
          "social_handles.professional_network_identifier.profile_url",
        ],
        limit: LIMITS.current,
        format: "json",
      }),
      this.call("/person/search", {
        filters: { field: "experience.employment_details.past.company_id", type: "=", value: idNum },
        fields: [
          "experience.employment_details.past.title",
          "experience.employment_details.past.name",
          "experience.employment_details.past.end_date",
          "social_handles.professional_network_identifier.profile_url",
        ],
        limit: LIMITS.past,
        format: "json",
      }),
    ]);
    this.spent += COST.jobPerRow * LIMITS.jobs + COST.personPerRow * (LIMITS.current + LIMITS.past);

    facts.postings = this.mapJobs(jobs);
    const currentRows = this.rows(current);
    const pastRows = this.rows(past);
    facts.hires = this.mapHires(currentRows, now);
    facts.departures = this.mapDepartures(pastRows, currentRows, facts.name, now);
    return facts;
  }

  async getContacts(id: string): Promise<Person[]> {
    const titles = ["Talent", "Recruit", "HR", "Human Resources", "People", "Head of", "Chief", "Director", "VP", "Vice President", "Founder", "CEO", "Customer", "Growth", "Engineering", "Solution"];
    const r = await this.call("/person/search", {
      filters: {
        op: "and",
        conditions: [
          { field: "experience.employment_details.current.company_id", type: "=", value: Number(id) },
          { op: "or", conditions: titles.map((t) => ({ field: "experience.employment_details.current.title", type: "[.]", value: t })) },
        ],
      },
      fields: ["basic_profile.name", "experience.employment_details.current.title", "social_handles.professional_network_identifier.profile_url"],
      limit: LIMITS.contacts,
      format: "json",
    });
    this.spent += COST.personPerRow * LIMITS.contacts;
    return this.rows(r)
      .map((row): Person | null => {
        const name = pick(row, ["basic_profile.name", "name"]);
        const cur = pick(row, ["experience.employment_details.current"]);
        const title = Array.isArray(cur) ? cur[0]?.title : cur?.title;
        if (!name || !title) return null;
        return { name, title, profileUrl: pick(row, ["social_handles.professional_network_identifier.profile_url"]) };
      })
      .filter((p): p is Person => p !== null);
  }

  // ---- mappers (defensive) ----

  private rows(r: Json): Json[] {
    if (Array.isArray(r)) return r;
    return pick(r, ["profiles", "results", "data", "people"]) ?? [];
  }

  private mapFunding(f: Json): CompanyFacts["funding"] {
    if (!f) return undefined;
    const usd = pick(f, ["last_round_amount_usd"]);
    return {
      round: pick(f, ["last_round_type"]),
      amount: usd,
      currency: usd !== undefined ? "USD" : undefined,
      date: pick(f, ["last_fundraise_date"])?.slice?.(0, 10),
      total: pick(f, ["total_investment_usd"]),
    };
  }

  private mapReviews(r: Json): CompanyFacts["reviews"] {
    if (!r) return undefined;
    const rating = pick(r, ["overall_rating", "average_rating", "rating"]);
    const count = pick(r, ["review_count", "count", "total_reviews"]);
    return rating !== undefined ? { rating: Number(rating), count: Number(count ?? 0) } : undefined;
  }

  private mapJobs(r: Json): Posting[] {
    const rows: Json[] = Array.isArray(r) ? r : pick(r, ["job_listings", "jobs", "results", "data"]) ?? [];
    return rows
      .map((j): Posting | null => {
        const title = pick(j, ["job_details.title", "title"]);
        const date = pick(j, ["metadata.date_added", "date_added", "job_details.date_posted"]);
        if (!title || !date) return null;
        const active = pick(j, ["metadata.is_active", "is_active"]);
        return { title, postedAt: String(date).slice(0, 10), url: pick(j, ["job_details.url", "url"]), live: active === false ? false : true };
      })
      .filter((p): p is Posting => p !== null);
  }

  private currentOf(row: Json): Json {
    const cur = pick(row, ["experience.employment_details.current"]);
    return Array.isArray(cur) ? cur[0] : cur;
  }

  private mapHires(rows: Json[], now: Date): Hire[] {
    const out: Hire[] = [];
    for (const row of rows) {
      const c = this.currentOf(row);
      const start = c?.start_date;
      if (c?.title && start && daysAgo(start, now) <= 366) out.push({ title: c.title, startedAt: String(start).slice(0, 10) });
    }
    return out;
  }

  private mapDepartures(pastRows: Json[], currentRows: Json[], company: string, now: Date): Departure[] {
    const stillHere = new Set(currentRows.map((r) => pick(r, ["social_handles.professional_network_identifier.profile_url"])).filter(Boolean));
    const out: Departure[] = [];
    for (const row of pastRows) {
      const pastRaw = pick(row, ["experience.employment_details.past"]);
      const entries: Json[] = Array.isArray(pastRaw) ? pastRaw : pastRaw ? [pastRaw] : [];
      const url = pick(row, ["social_handles.professional_network_identifier.profile_url"]);
      for (const e of entries) {
        // The dataset lists every past job. Keep only entries at THIS company.
        if (!e?.name || !e.end_date || !e.title) continue;
        if (!String(e.name).toLowerCase().includes(company.toLowerCase().split(" ")[0])) continue;
        if (daysAgo(e.end_date, now) > 366) continue;
        out.push({
          title: e.title,
          endedAt: String(e.end_date).slice(0, 10),
          leader: isLeader(e.title),
          maybePromotion: url ? stillHere.has(url) : undefined,
        });
      }
    }
    return out;
  }
}

export { isoDate };
