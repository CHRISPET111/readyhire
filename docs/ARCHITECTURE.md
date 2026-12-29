# Architecture

## Phase 1: modular monolith (this repo)

One Next.js deployment. The web pages and API routes are a thin shell. All logic lives in `src/modules/*`, one folder per future service.

```
Browser (React)  --->  Next.js API routes  --->  analysis/analyze.ts (orchestrator)
 CV + board in           validate, rate-limit        |
 localStorage            call a module               +--> company-intelligence  --> Demo | Crustdata
                                                     +--> recruitment-analytics (urgency, reasons, prediction)
                                                     +--> cv-matching
                                                     +--> contact-discovery
copilot route ---> lib/llm.ts (Claude tool loop) --> copilot/tools.ts --> the same modules
```

Design rules:

1. **Modules import only each other and `shared/`.** No `next`, no `react`, no `process.env` inside modules. Environment access sits in `src/lib`.
2. **Providers behind an interface.** `CompanyProvider` hides Crustdata. Adding LinkedIn-licensed data, Dealroom or another vendor means one new class.
3. **Pure functions with a clock parameter.** Every analytic takes `now`, so tests are deterministic.
4. **Unknown is a value.** Missing data is `null`, flows through to the UI as "unknown" and never becomes zero.
5. **The copilot has no knowledge of its own.** Every claim comes from a tool result, and tools wrap the same modules the UI uses.
6. **Spending is explicit.** Live tools check `allowLive` and a credit budget. The UI confirms credits before a live check.

## Phase 2: microservices

Extract in this order, because each step is independently valuable and reversible:

| Order | Service | Why first | Contract |
|---|---|---|---|
| 1 | Company intelligence | It holds the only secret (Crustdata key) and the only cost. Caching here saves credits. | `POST /companies/resolve`, `GET /companies/{id}/facts?depth=` |
| 2 | AI orchestration | Claude key, tool loop, usage metering | `POST /copilot/messages` |
| 3 | Hiring analytics | Pure compute, scales horizontally | `POST /analytics/urgency`, `/reasons`, `/fill` |
| 4 | CV matching and documents | Heavy parsing (PDF), independent release cycle | `POST /cv/match`, `/documents/prep` |
| 5 | Contact discovery | Separate data-protection review | `POST /contacts/rank` |
| 6 | Application tracking | Owns user data in Postgres; talks to Gmail | REST + events |
| 7 | API gateway | Auth, rate limits, routing | n/a |

How to extract one: copy `src/modules/<name>` into a new service, wrap its exported functions in HTTP handlers (FastAPI or Fastify), replace the in-process import in `analyze.ts` with a client that implements the same TypeScript interface, and keep the existing unit tests as the contract tests.

Cross-cutting for phase 2: Docker per service, GitHub Actions (typecheck, test, build image), OpenTelemetry traces with a request id that flows gateway to services, a Redis or Upstash store for rate limits and a shared cache of `CompanyFacts` (key: provider + id + depth, TTL 24 h).

## Data and privacy boundaries

- Browser: CV text, board, response model (MVP). Supabase tables with row level security in phase 2 (`supabase/schema.sql`).
- Server: receives the CV for one request, does not store it.
- Facts about employees are aggregated to counts by role and month before they reach the UI. Names are returned only for contact suggestions.
- Public demo: `READYHIRE_MODE=demo`, synthetic companies only, per-visitor daily caps.

## Gmail (phase 2)

Google OAuth with the single scope `https://www.googleapis.com/auth/gmail.readonly`. Fetch message metadata and snippets, run `gmail/classify.ts`, return suggestions only. The user accepts or corrects each one. Store no email bodies. Google requires an OAuth verification review for public apps that use this scope.
