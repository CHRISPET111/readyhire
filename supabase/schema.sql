-- ReadyHire data model (Supabase / PostgreSQL). Phase 2: the MVP stores the board in the browser.
-- Run in the Supabase SQL editor. Row level security keeps every user's rows private.

create extension if not exists vector;        -- pgvector, for CV/ad retrieval in the copilot (optional)

create table if not exists profiles (
  user_id uuid primary key references auth.users on delete cascade,
  german_level text not null default 'None' check (german_level in ('None','A1','A2','B1','B2','C1','C2')),
  cv_text text,                                -- store only if the user opts in; delete on request (GDPR)
  response_model jsonb not null default '{"w":[-3.2,1.4,0.8,1.0,0.4],"n":0}',
  created_at timestamptz not null default now()
);

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  provider text not null,                      -- 'crustdata' | 'demo'
  provider_id text not null,
  name text not null,
  domain text,
  facts jsonb not null,                        -- CompanyFacts snapshot (counts and titles only)
  fetched_at timestamptz not null default now(),
  unique (provider, provider_id)
);

create table if not exists analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  company_id uuid references companies,
  job_title text not null,
  job_company text not null,
  urgency smallint check (urgency between 1 and 5),   -- null = not scored
  confidence smallint check (confidence between 1 and 5),
  fit smallint check (fit between 0 and 100),
  result jsonb not null,                              -- full AnalysisResult
  credits_used numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  analysis_id uuid references analyses on delete set null,
  title text not null,
  company text not null,
  stage text not null default 'Saved' check (stage in ('Saved','Applied','Interview','Offer','Rejected')),
  applied_on date,
  stage_on date,
  note text,
  outcome text check (outcome in ('replied','no_reply','closed')),
  created_at timestamptz not null default now()
);

create table if not exists usage_events (          -- API credit and usage controls
  id bigint generated always as identity primary key,
  user_id uuid references auth.users on delete set null,
  visitor text,                                    -- hashed IP for anonymous demo visitors
  kind text not null,                              -- 'live_check' | 'copilot'
  credits numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists usage_day on usage_events (kind, created_at);

alter table profiles enable row level security;
alter table analyses enable row level security;
alter table applications enable row level security;
alter table usage_events enable row level security;
alter table companies enable row level security;

create policy "own profile" on profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own analyses" on analyses for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own applications" on applications for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own usage" on usage_events for select using (auth.uid() = user_id);
-- companies has no policy: only the server (service role key) reads and writes it.
-- Crustdata's terms may limit showing its data to other users: check before exposing `companies` publicly.
