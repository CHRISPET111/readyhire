import type { CompanyFacts, Depth, Departure, Hire, Person, Posting } from "../shared/types.ts";
import { addDays, isoDate } from "../shared/time.ts";
import type { CompanyMatch, CompanyProvider } from "./provider.ts";

// Synthetic companies for the public demo. All names, people and numbers are invented.
// Dates are built relative to "now" so the demo never goes stale.

type Spec = {
  id: string;
  name: string;
  domain: string;
  headcount: number;
  h6: number;
  h12: number;
  funding: { round: string; amount: number; currency: string; monthsAgo: number; total: number };
  reviews: { rating: number; count: number };
  language: CompanyFacts["language"];
  postings: { title: string; daysAgo: number; live: boolean }[];
  departures: { title: string; daysAgo: number; promo?: boolean }[];
  hires: { title: string; daysAgo: number }[];
  contacts: Person[];
};

const SPECS: Spec[] = [
  {
    id: "demo-northwind",
    name: "Northwind Robotics GmbH",
    domain: "northwind-robotics.example",
    headcount: 48, h6: -4, h12: 6,
    funding: { round: "Series A", amount: 9_000_000, currency: "EUR", monthsAgo: 14, total: 11_500_000 },
    reviews: { rating: 3.9, count: 41 },
    language: { level: "mixed", evidence: "Past ads asked for German and English; the careers page is bilingual." },
    postings: [
      { title: "Solution Architect (m/f/d)", daysAgo: 9, live: true },
      { title: "Solution Architect (m/f/d)", daysAgo: 150, live: false },
      { title: "Customer Success Manager", daysAgo: 30, live: true },
    ],
    departures: [
      { title: "Solution Architect", daysAgo: 70 },
      { title: "Head of Customer Success", daysAgo: 120 },
      { title: "Software Engineer", daysAgo: 200 },
      { title: "Account Executive", daysAgo: 260 },
      { title: "Talent Acquisition Partner", daysAgo: 310 },
    ],
    hires: [
      { title: "Software Engineer", daysAgo: 60 },
      { title: "Customer Success Manager", daysAgo: 100 },
      { title: "Solution Architect", daysAgo: 330 },
    ],
    contacts: [
      { name: "Jordan Demo", title: "Talent Acquisition Partner", profileUrl: "https://example.com/in/jordan-demo" },
      { name: "Sam Sample", title: "Head of Solutions", profileUrl: "https://example.com/in/sam-sample" },
      { name: "Riley Example", title: "Co-Founder & CEO", profileUrl: "https://example.com/in/riley-example" },
    ],
  },
  {
    id: "demo-lumen",
    name: "Lumen Analytics AG",
    domain: "lumen-analytics.example",
    headcount: 210, h6: 18, h12: 41,
    funding: { round: "Series B", amount: 40_000_000, currency: "USD", monthsAgo: 5, total: 63_000_000 },
    reviews: { rating: 4.2, count: 188 },
    language: { level: "english", evidence: "All ads and the careers page are in English; teams are international." },
    postings: [
      { title: "Solution Architect", daysAgo: 12, live: true },
      { title: "Data Engineer", daysAgo: 20, live: true },
      { title: "Account Executive", daysAgo: 8, live: true },
      { title: "Product Manager", daysAgo: 25, live: true },
      { title: "Customer Success Manager", daysAgo: 5, live: true },
    ],
    departures: [
      { title: "Data Engineer", daysAgo: 150 },
      { title: "Marketing Manager", daysAgo: 300 },
    ],
    hires: [
      { title: "Data Engineer", daysAgo: 20 },
      { title: "Account Executive", daysAgo: 45 },
      { title: "Product Manager", daysAgo: 70 },
      { title: "Customer Success Manager", daysAgo: 95 },
      { title: "Solution Architect", daysAgo: 140 },
    ],
    contacts: [
      { name: "Casey Placeholder", title: "Senior Recruiter", profileUrl: "https://example.com/in/casey-placeholder" },
      { name: "Alex Fictional", title: "Director of Solution Engineering", profileUrl: "https://example.com/in/alex-fictional" },
      { name: "Taylor Mock", title: "Chief Revenue Officer", profileUrl: "https://example.com/in/taylor-mock" },
    ],
  },
  {
    id: "demo-atlas",
    name: "Atlas Freight Tech GmbH",
    domain: "atlas-freight.example",
    headcount: 85, h6: -12, h12: -15,
    funding: { round: "Seed", amount: 3_000_000, currency: "EUR", monthsAgo: 31, total: 3_000_000 },
    reviews: { rating: 3.1, count: 27 },
    language: { level: "german", evidence: "All ads are in German and ask for fluent German." },
    postings: [
      { title: "Solution Architect (m/w/d)", daysAgo: 160, live: true },
      { title: "Solution Architect (m/w/d)", daysAgo: 400, live: false },
    ],
    departures: [
      { title: "Chief Technology Officer", daysAgo: 40 },
      { title: "Solution Architect", daysAgo: 190 },
      { title: "Software Engineer", daysAgo: 100 },
      { title: "Software Engineer", daysAgo: 130 },
      { title: "Sales Manager", daysAgo: 220 },
      { title: "HR Manager", daysAgo: 250 },
      { title: "Product Owner", daysAgo: 330 },
    ],
    hires: [{ title: "Software Engineer", daysAgo: 220 }],
    contacts: [
      { name: "Morgan Test", title: "Head of People", profileUrl: "https://example.com/in/morgan-test" },
      { name: "Jamie Fixture", title: "VP Engineering", profileUrl: "https://example.com/in/jamie-fixture" },
    ],
  },
];

export class DemoProvider implements CompanyProvider {
  mode = "demo" as const;

  creditsEstimate(_depth: Depth): number {
    return 0;
  }

  sampleCompanies(): string[] {
    return SPECS.map((s) => s.name);
  }

  async findCompany(name: string): Promise<CompanyMatch | null> {
    const q = name.toLowerCase().replace(/\b(gmbh|ag|se|inc|ltd)\b/g, "").trim();
    if (!q) return null;
    const hit = SPECS.find((s) => s.name.toLowerCase().includes(q) || q.includes(s.name.toLowerCase().split(" ")[0]));
    return hit ? { id: hit.id, name: hit.name, domain: hit.domain, confidence: 0.95 } : null;
  }

  async getFacts(id: string, depth: Depth, now: Date): Promise<CompanyFacts> {
    const s = SPECS.find((x) => x.id === id);
    if (!s) throw new Error(`Unknown demo company ${id}`);
    const date = (n: number) => isoDate(addDays(now, -n));
    const full = depth === "full";
    const postings: Posting[] = s.postings.map((p) => ({ title: p.title, postedAt: date(p.daysAgo), live: p.live }));
    const departures: Departure[] = s.departures.map((d) => ({ title: d.title, endedAt: date(d.daysAgo), maybePromotion: d.promo }));
    const hires: Hire[] = s.hires.map((h) => ({ title: h.title, startedAt: date(h.daysAgo) }));
    const fundingDate = new Date(now);
    fundingDate.setMonth(fundingDate.getMonth() - s.funding.monthsAgo);
    return {
      id: s.id,
      name: s.name,
      domain: s.domain,
      source: "demo",
      fetchedAt: now.toISOString(),
      depth,
      headcount: s.headcount,
      headcountChange6mPct: s.h6,
      headcountChange12mPct: s.h12,
      funding: { round: s.funding.round, amount: s.funding.amount, currency: s.funding.currency, date: isoDate(fundingDate), total: s.funding.total },
      reviews: s.reviews,
      language: s.language,
      postings: full ? postings : null,
      departures: full ? departures : null,
      hires: full ? hires : null,
      notes: ["Synthetic demo data. Not a real company."],
    };
  }

  async getContacts(id: string): Promise<Person[]> {
    return SPECS.find((x) => x.id === id)?.contacts ?? [];
  }
}

/** A ready-made ad per demo company, so a visitor can try the product in one click. */
export const SAMPLE_ADS: { company: string; title: string; text: string }[] = [
  {
    company: "Northwind Robotics GmbH",
    title: "Solution Architect (m/f/d)",
    text: `Solution Architect (m/f/d)
At Northwind Robotics we build warehouse robots and we are growing our customer team. We start the role as soon as possible.

What you'll do
- Design and implement integrations between our robots and customer ERP systems
- Run technical workshops and onboarding for new customers

Requirements
- 3+ years of experience in implementation, integration or technical consulting
- Strong Python and REST API skills
- Experience with data mapping and SaaS products
- English C1 or native

Nice to have
- SAP experience
- German at B1 level is a plus`,
  },
  {
    company: "Lumen Analytics AG",
    title: "Solution Architect",
    text: `Solution Architect
Join Lumen Analytics, a fast-growing analytics company. We just closed our Series B and are expanding our solutions team.

Your profile
- 2+ years in solution engineering or technical consulting
- Python, SQL and API integration
- Excellent English; German is not required

Preferred
- Experience with cloud data platforms
- Presales experience`,
  },
  {
    company: "Atlas Freight Tech GmbH",
    title: "Solution Architect (m/w/d)",
    text: `Solution Architect (m/w/d)
Die Atlas Freight Tech GmbH sucht dringend Verstärkung für das Team.

Das bringst du mit
- Mindestens 4 Jahre Erfahrung in der Softwareentwicklung oder Beratung
- Sehr gute Kenntnisse in Java und SQL
- Verhandlungssicheres Deutsch (C1) und gutes Englisch

Von Vorteil
- Erfahrung in der Logistikbranche`,
  },
];
