"use client";
import { useState } from "react";
import type { AnalysisResult, Requirement, Stage } from "@/modules/shared/types";
import { STAGES } from "@/modules/shared/types";
import { countByMonth } from "@/modules/shared/time";
import { buildInterviewPrep } from "@/modules/documents/interviewPrep";
import { downloadPrepPdf } from "@/lib/pdf";
import { Meter, MonthBars, Pips, last12 } from "./viz";

const TABS = [
  { id: "why", label: "Why they're hiring" },
  { id: "company", label: "Company" },
  { id: "fit", label: "Your fit" },
  { id: "contacts", label: "Who to contact" },
  { id: "prep", label: "Interview prep" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const STATUS_STYLE: Record<Requirement["status"], string> = { met: "ok", partial: "warn", missing: "bad" };
const STATUS_LABEL: Record<Requirement["status"], string> = { met: "Met", partial: "Partly", missing: "Missing" };

const VERDICT: Record<string, [string, string]> = {
  english_enough: ["English is enough", "ok"],
  meets: ["Your German meets the ad", "ok"],
  learning: ["German is a plus, not required", "ok"],
  too_high: ["Needs more German than you have", "bad"],
  unclear: ["German requirement unclear", "warn"],
};

export default function ResultView({
  r,
  onSave,
  saved,
}: {
  r: AnalysisResult;
  onSave: (stage: Stage) => void;
  saved: boolean;
}) {
  const [tab, setTab] = useState<Tab>("why");
  const [stage, setStage] = useState<Stage>("Saved");
  const u = r.urgency;
  const score = u.dataScore;
  const now = new Date(r.createdAt);
  const verdict = r.cv ? VERDICT[r.cv.language.verdict] : null;

  return (
    <section className="card" aria-live="polite">
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ flex: 3 }}>
          <h2>
            {r.job.title} at {r.job.company}
          </h2>
          <p className="muted small">
            {r.companyMatch ? `Matched to ${r.companyMatch.name}` : "No company data"} · {r.mode === "demo" ? "synthetic demo data" : "Crustdata"} ·{" "}
            {r.creditsUsed ? `about ${r.creditsUsed} credits` : "no credits used"}
          </p>
        </div>
        <div style={{ flex: 2, display: "flex", gap: 6, justifyContent: "flex-end" }}>
          <select aria-label="Board stage" value={stage} onChange={(e) => setStage(e.target.value as Stage)} style={{ width: "auto" }}>
            {STAGES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button className="btn primary" onClick={() => onSave(stage)} disabled={saved}>
            {saved ? "Saved to board" : "Save to board"}
          </button>
        </div>
      </div>

      {r.warnings.map((w) => (
        <div key={w} className="banner warn">
          {w}
        </div>
      ))}

      <div className="stats">
        <div className="stat urgent" data-level={score === null ? "none" : score >= 4 ? "high" : score === 3 ? "mid" : "low"}>
          <div className="lab">Hiring urgency</div>
          <div className="big">{score === null ? "Not scored" : `${score} / 5`}</div>
          <Pips n={score} />
          <div className="small muted">{score === null ? "Run the full check to score it." : `Confidence ${u.confidence} / 5`}</div>
        </div>
        <div className="stat">
          <div className="lab">Why they may be hiring</div>
          <div style={{ fontWeight: 600, marginTop: 4 }}>{r.reasons.reasons[0]?.strength !== null && (r.reasons.reasons[0]?.strength ?? 0) >= 40 ? r.reasons.reasons[0].label : "No clear reason yet"}</div>
          <div className="small muted">See the first tab</div>
        </div>
        <div className="stat">
          <div className="lab">CV fit</div>
          <div className="big">{r.cv ? `${r.cv.score}%` : "n/a"}</div>
          {r.cv && <Meter value={r.cv.score} />}
          {verdict && <div className={`small ${verdict[1]}`}>{verdict[0]}</div>}
        </div>
        <div className="stat">
          <div className="lab">Chance of a reply</div>
          <div className="big">{Math.round(r.responseLikelihood * 100)}%</div>
          <Meter value={r.responseLikelihood * 100} />
          <div className="small muted">Not the same as urgency</div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "why" && <Why r={r} />}
      {tab === "company" && <Company r={r} now={now} />}
      {tab === "fit" && <Fit r={r} />}
      {tab === "contacts" && <Contacts r={r} />}
      {tab === "prep" && <Prep r={r} />}
    </section>
  );
}

export function Why({ r }: { r: AnalysisResult }) {
  const u = r.urgency;
  const known = r.reasons.reasons.filter((x) => x.strength !== null);
  const unknown = r.reasons.reasons.filter((x) => x.strength === null);
  return (
    <div>
      <div className="banner">
        <strong>{r.reasons.headline}</strong>
        <div className="small muted">{r.reasons.disclaimer}</div>
      </div>

      <h3>Ranked reasons</h3>
      {known.map((x) => (
        <div className="reason" key={x.id}>
          <div className="top">
            <span>{x.label}</span>
            <span>
              {x.strength}/100 <span className="tag">{x.confidence} confidence</span>
            </span>
          </div>
          <Meter value={x.strength} />
          <ul className="small" style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {x.evidence.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      ))}
      {unknown.length > 0 && (
        <>
          <h3>Can't tell from the data</h3>
          {unknown.map((x) => (
            <div className="reason" key={x.id}>
              <div className="top">
                <span>{x.label}</span>
                <span className="tag">unknown</span>
              </div>
              <p className="small muted">{x.evidence[0]}</p>
            </div>
          ))}
        </>
      )}

      {r.reasons.risks.length > 0 && <h3>Risks</h3>}
      {r.reasons.risks.map((x) => (
        <div key={x.id} className={`banner ${x.level === "high" ? "bad" : "warn"}`}>
          <strong>
            {x.label} ({x.level})
          </strong>
          <div className="small">{x.evidence.join(" ")}</div>
        </div>
      ))}

      <h3>Time to fill</h3>
      <p>
        Usual time to fill: <strong>{r.fill.typicalDays} days</strong> <span className="muted small">(based on {r.fill.basis})</span>
      </p>
      {r.fill.openDays !== null ? (
        <>
          <p>
            Open for <strong>{r.fill.openDays} days</strong>.{" "}
            {r.fill.overdue ? <span className="warn">Overdue: longer than usual, so it may be hard to fill or still urgent.</span> : `About ${r.fill.expectedRemainingDays} days left at the usual pace.`}
          </p>
          <Meter value={Math.min(100, (r.fill.openDays / Math.max(1, r.fill.typicalDays)) * 100)} />
        </>
      ) : (
        <p className="muted small">No live posting of this role was found.</p>
      )}
      {r.fill.possiblyFilled && <div className="banner warn">{r.fill.possiblyFilledWhy}</div>}

      <h3>How the urgency score is built</h3>
      <table>
        <tbody>
          {u.signals.map((s) => (
            <tr key={s.key}>
              <td style={{ width: 150 }}>{s.label}</td>
              <td style={{ width: 110 }}>{s.points === null ? <span className="muted">unknown</span> : <Pips n={s.points} max={2} />}</td>
              <td className="small">{s.why}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">{u.explanation} Unknown signals are left out, never counted as zero. Your own knowledge is counted separately{u.withInsiderScore !== null && u.withInsiderScore !== u.dataScore ? `: with it the score is ${u.withInsiderScore}/5` : ""}.</p>
    </div>
  );
}

export function Company({ r, now }: { r: AnalysisResult; now: Date }) {
  const c = r.company;
  if (!c) return <p className="muted">No company data. Check the company name and run the check again.</p>;
  const dep = c.departures ? last12(countByMonth(c.departures.map((d) => d.endedAt)), now) : null;
  const hire = c.hires ? last12(countByMonth(c.hires.map((h) => h.startedAt)), now) : null;
  const f = c.funding;
  return (
    <div>
      <div className="stats">
        <div className="stat">
          <div className="lab">Headcount</div>
          <div className="big">{c.headcount ?? "?"}</div>
          <div className="small muted">{c.headcountChange6mPct !== undefined ? `${c.headcountChange6mPct > 0 ? "+" : ""}${c.headcountChange6mPct}% in 6 months` : "trend unknown"}</div>
        </div>
        <div className="stat">
          <div className="lab">Funding</div>
          <div className="big" style={{ fontSize: 20 }}>{f?.round ?? "Unknown"}</div>
          <div className="small muted">
            {f?.amount ? `${f.currency ?? ""} ${(f.amount / 1e6).toFixed(1)}M` : ""} {f?.date ? `on ${f.date}` : ""}
          </div>
        </div>
        <div className="stat">
          <div className="lab">Working language</div>
          <div className="big" style={{ fontSize: 20 }}>{c.language?.level ?? "unclear"}</div>
          <div className="small muted">{c.language?.evidence ?? "No evidence found."}</div>
        </div>
        <div className="stat">
          <div className="lab">Employee reviews</div>
          <div className="big">{c.reviews ? c.reviews.rating.toFixed(1) : "?"}</div>
          <div className="small muted">{c.reviews ? `${c.reviews.count} reviews${c.reviews.count < 20 ? " (small sample)" : ""}` : "none"}</div>
        </div>
      </div>
      {c.depth === "profile" && <div className="banner warn">Profile-only check. Run the full check to see hires, leavers and postings.</div>}
      <div className="charts">
        {hire && <MonthBars data={hire} color="var(--ok)" title="Hires (start dates)" />}
        {dep && <MonthBars data={dep} color="var(--bad)" title="Departures (end dates)" />}
      </div>
      {c.postings && (
        <>
          <h3 style={{ marginTop: 14 }}>Job postings found</h3>
          <table>
            <tbody>
              {c.postings.map((p, i) => (
                <tr key={i}>
                  <td>{p.title}</td>
                  <td className="small">{p.postedAt}</td>
                  <td className="small">{p.live === false ? "closed" : "live"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {c.notes.map((n) => (
        <p key={n} className="small muted">
          {n}
        </p>
      ))}
    </div>
  );
}

export function Fit({ r }: { r: AnalysisResult }) {
  const cv = r.cv;
  if (!cv) return <p className="muted">Add your CV on the left and run the check again to see your fit.</p>;
  const parts: [string, number, number][] = [
    ["Required skills", cv.parts.skills, 35],
    ["Projects", cv.parts.projects, 30],
    ["Experience", cv.parts.experience, 20],
    ["Preferred", cv.parts.preferred, 15],
  ];
  const list = (title: string, xs: Requirement[]) => (
    <>
      <h3>{title}</h3>
      {xs.length === 0 && <p className="muted small">None found in the ad.</p>}
      <ul style={{ paddingLeft: 18 }}>
        {xs.map((x) => (
          <li key={x.req}>
            <strong className={STATUS_STYLE[x.status]}>{STATUS_LABEL[x.status]}:</strong> {x.req}
            {x.evidence && <div className="small muted">Your CV: {x.evidence}</div>}
          </li>
        ))}
      </ul>
    </>
  );
  return (
    <div>
      {parts.map(([n, v, w]) => (
        <div key={n} style={{ margin: "8px 0" }}>
          <div className="row small" style={{ justifyContent: "space-between" }}>
            <span>{n} (weight {w})</span>
            <span style={{ textAlign: "right" }}>{v}%</span>
          </div>
          <Meter value={v} />
        </div>
      ))}
      <p className="small muted">
        Experience asked: {cv.yearsAsked}. Your CV shows {cv.cvYears ?? "unknown"} years. This is a transparent keyword match, a first filter and not a verdict.
      </p>
      {list("Must have", cv.mustHave)}
      {list("Nice to have", cv.niceToHave)}
      <h3>German</h3>
      <p>
        Ad asks for: <strong>{cv.language.requirement}</strong>. {cv.language.quote && <span className="muted small">"{cv.language.quote}"</span>}
      </p>
    </div>
  );
}

export function Contacts({ r }: { r: AnalysisResult }) {
  if (!r.contacts.length)
    return <p className="muted">No contacts yet. Contacts come from the full check, and only real people from the data provider are ever shown.</p>;
  return (
    <div>
      <p className="small muted">Real people from the data provider, ranked by role. Check each profile before you write. No emails or phone numbers are collected.</p>
      {r.contacts.map((c) => (
        <div className="reason" key={c.name + c.title}>
          <div className="top">
            <span>
              {c.name}, <span className="muted">{c.title}</span>
            </span>
            <span className="tag">{c.role}</span>
          </div>
          <p className="small muted">{c.why}</p>
          {c.profileUrl && (
            <a href={c.profileUrl} target="_blank" rel="noopener noreferrer" className="small">
              Open profile
            </a>
          )}
          <label className="small" htmlFor={`n-${c.name}`}>Draft note (edit before sending)</label>
          <textarea id={`n-${c.name}`} defaultValue={c.note} style={{ minHeight: 80 }} />
          <button className="btn small" onClick={() => navigator.clipboard?.writeText(c.note)}>
            Copy
          </button>
        </div>
      ))}
    </div>
  );
}

export function Prep({ r }: { r: AnalysisResult }) {
  const sections = buildInterviewPrep(r);
  return (
    <div>
      <p className="small muted">Built from your CV and the company data. Use it as a starting point and check every fact.</p>
      <button className="btn primary" onClick={() => downloadPrepPdf(sections, `${r.job.company} ${r.job.title} interview prep`)}>
        Download interview prep PDF
      </button>
      {sections.slice(1).map((s) => (
        <div key={s.heading}>
          <h3 style={{ marginTop: 14 }}>{s.heading}</h3>
          <ul style={{ paddingLeft: 18 }}>
            {s.lines.map((l, i) => (
              <li key={i} className="small">
                {l}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
