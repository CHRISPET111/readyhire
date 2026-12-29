# ReadyHire: Talent Intelligence

Know the company before you apply. Paste a job ad and ReadyHire checks the company, explains **why it may be hiring**, scores **hiring urgency (1 to 5)** with evidence, matches your CV, finds **real people to contact**, builds an **interview prep PDF** and tracks applications on a **board**.

Status: **MVP, runs in demo mode with no keys.** Live Crustdata, Claude and Gmail need your credentials (see below).

## Demo

[Watch the 66 second walkthrough](docs/media/ReadyHire-how-it-works.mp4): requirements, setup after download, credentials and a sample check (captions only).

![Result screen](docs/media/result-screen.png)

## Run it in 3 minutes

Needs Node 22.6 or newer.

```bash
npm install
cp .env.example .env.local      # demo mode works with the file as is
npm run dev                     # http://localhost:3000
npm test                        # 26 unit tests, no network needed
```

Open the site, click a demo job (Northwind, Lumen or Atlas), add any CV text, press **Run company check**.

## What works now, and what does not

| Feature | State |
|---|---|
| Company check, hiring-reason ranking, urgency 1 to 5, fill-time prediction, CV match, contacts, interview prep, board, email classifier, copilot tool layer | Built. Logic covered by unit tests (`npm test`). |
| PDF download, PDF CV upload | Interview-prep PDF uses pdf-lib, tested in a browser. PDF CV upload uses pdf.js from a CDN and is untested. |
| Web UI (Next.js pages) | Written and render-checked on the server with the three demo companies. **Not yet run in a real browser or with `next build`**, because packages could not be installed where it was written. Expect small fixes on first run. |
| Crustdata live adapter | Written against the MCP tool schemas and tested with a **mocked** API. Request and response shapes are assumptions: verify against a real response first (see "Going live"). |
| Claude copilot, Claude ad parsing | Written, never run against the real API. Works without a key through a rule-based fallback. |
| Gmail | The classifier works on pasted emails. Real Gmail OAuth (read-only) is phase 2. |
| Supabase | Schema included (the client library is added in phase 2). The MVP keeps the board and CV in the browser (localStorage). Wiring auth and storage is phase 2. |

## Credentials: what I need from you, and when

| Credential | Needed for | Where to get it |
|---|---|---|
| none | Demo mode, everything above | n/a |
| `CRUSTDATA_API_KEY` | Real company data | Crustdata dashboard, API keys. Set `READYHIRE_MODE=live`. |
| `ANTHROPIC_API_KEY` | Copilot and better ad parsing | Claude Console, API keys, with prepaid credits. Set a monthly limit there. |
| Supabase URL and keys | Phase 2: accounts and saved data | supabase.com, new project |
| Google OAuth client | Phase 2: Gmail | Google Cloud Console, scope `gmail.readonly` only |

Keys live only in `.env.local` on the server (and in Vercel project settings). They are never sent to the browser. Never paste a key into a chat, an issue or the front-end code.

## Going live (Crustdata)

1. Put your key in `.env.local` and set `READYHIRE_MODE=live`.
2. Run one check on a company you know (for example the one you tested before). Compare headcount, funding and postings with what Crustdata's dashboard shows.
3. If a number is missing, open `src/modules/company-intelligence/crustdata.ts`: the mappers (`mapJobs`, `mapHires`, `mapDepartures`) try several field paths and are the only code you may need to adjust. The adapter tests in `tests/crustdata.test.ts` show the assumed shapes.
4. A full check costs about 20 credits, a profile check about 3. The UI asks you to confirm before spending. Per-visitor daily caps are in `.env.example`.

Crustdata's terms may restrict showing its data to other people. For your own job search that is fine. Before launching a public site with live data, check their terms or ask them in writing. The public demo should stay on synthetic data (`READYHIRE_MODE=demo`).

## Project map (modular monolith)

```
src/modules/                 one folder per future service, no framework imports
  company-intelligence/      provider interface, demo provider, Crustdata adapter
  recruitment-analytics/     urgency, hiring reasons, fill-time and reply prediction
  cv-matching/               ad parsing, requirement matching, German check
  contact-discovery/         ranks real people, drafts notes, never invents
  documents/                 interview prep content (PDF rendered in the UI layer)
  application-tracking/      board stages (types in shared/)
  gmail/                     email classifier and board suggestions
  copilot/                   tool definitions, executor, rule-based fallback
  analysis/                  orchestrator that calls the modules in order
src/lib/                     server helpers: limits, Claude client
src/app/                     Next.js pages and API routes (thin: validate, call a module)
supabase/schema.sql          data model with row level security
docs/                        ARCHITECTURE.md, SCORING.md
tests/                       node:test unit tests
```

Rule that keeps it extractable: modules import only each other and `shared/`, never `next` or `react`. See `docs/ARCHITECTURE.md` for the microservices path.

## Privacy

- The CV is stored only in your browser. It is sent to the server when you run a check and is not saved there.
- Departures and hires are stored and shown as **counts by role and month**, never as named individuals. Names appear only in "who to contact", taken from the data provider, with a profile link, no emails or phones.
- Add a privacy notice and a delete-my-data button before a public launch (GDPR).
