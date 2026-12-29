"use client";
import { useEffect, useState } from "react";
import ResultView from "@/components/ResultView";
import { useLocal } from "@/lib/storage";
import { readCvFile } from "@/lib/cv-file";
import type { AnalysisResult, GermanLevel, Points, Stage, TrackedJob } from "@/modules/shared/types";
import { newResponseModel } from "@/modules/recruitment-analytics";
import type { ResponseModel } from "@/modules/recruitment-analytics";

interface Status {
  mode: "demo" | "live";
  claude: boolean;
  credits: { profile: number; full: number };
  samples: { company: string; title: string; text: string }[];
}

export default function Home() {
  const [cv, setCv] = useLocal("cv", "");
  const [german, setGerman] = useLocal<GermanLevel>("german", "B1");
  const [jobs, setJobs] = useLocal<TrackedJob[]>("jobs", []);
  const [model] = useLocal<ResponseModel>("responseModel", newResponseModel());

  const [status, setStatus] = useState<Status | null>(null);
  const [ad, setAd] = useState("");
  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [depth, setDepth] = useState<"full" | "profile">("full");
  const [note, setNote] = useState("");
  const [insider, setInsider] = useState<Points | -1>(-1);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => setError("Could not reach the server."));
  }, []);

  const credits = status ? status.credits[depth] : 0;
  const live = status?.mode === "live";

  async function run() {
    setError("");
    if (ad.trim().length < 30) return setError("Paste the full job ad first.");
    if (live && !armed) return setArmed(true);
    setArmed(false);
    setBusy(true);
    setSaved(false);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          adText: ad, cv, germanLevel: german, company: company || undefined, title: title || undefined, depth,
          insiderNote: note || undefined, insiderPoints: insider === -1 ? null : insider, responseModel: model,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "The check failed.");
      setResult(data);
      setTimeout(() => document.getElementById("result")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setBusy(false);
    }
  }

  function save(stage: Stage) {
    if (!result) return;
    const today = new Date().toISOString().slice(0, 10);
    const job: TrackedJob = {
      id: result.id, stage, title: result.job.title, company: result.job.company,
      fit: result.cv?.score ?? null, urgency: result.urgency.dataScore, savedAt: today,
      appliedOn: stage === "Applied" ? today : undefined, stageOn: today, analysis: result,
    };
    setJobs((p) => [job, ...p.filter((j) => j.id !== job.id)]);
    setSaved(true);
  }

  function reset() {
    setAd(""); setCompany(""); setTitle(""); setNote(""); setInsider(-1); setResult(null); setError(""); setArmed(false); setSaved(false);
  }

  return (
    <>
      <h1>Know the company before you apply</h1>
      <p className="muted">Paste a job ad. ReadyHire checks the company, explains why it may be hiring, scores your fit and tells you who to contact.</p>

      <div className="layout">
        <div>
          <section className="card">
            <h2>1. Your CV</h2>
            <p className="small muted">{cv.trim() ? `Loaded (${cv.trim().length} characters). Saved in this browser only.` : "Paste your CV once. It stays in this browser and is sent only when you run a check."}</p>
            <details open={!cv.trim()}>
              <summary>{cv.trim() ? "Edit CV" : "Add CV"}</summary>
              <label htmlFor="cvfile">Upload a PDF, .txt or .md file</label>
              <input id="cvfile" type="file" accept=".pdf,.txt,.md" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setError(""); try { setCv(await readCvFile(f)); } catch (err) { setError(err instanceof Error ? err.message : "Could not read that file."); } }} />
              <label htmlFor="cv">or paste the text</label>
              <textarea id="cv" value={cv} onChange={(e) => setCv(e.target.value)} placeholder="Paste your CV text here" />
            </details>
            <label htmlFor="de">Your German level</label>
            <select id="de" value={german} onChange={(e) => setGerman(e.target.value as GermanLevel)}>
              {["None", "A1", "A2", "B1", "B2", "C1", "C2"].map((l) => <option key={l}>{l}</option>)}
            </select>
          </section>

          <section className="card">
            <h2>2. The job</h2>
            {status && status.samples.length > 0 && (
              <>
                <p className="small muted">Try a demo job:</p>
                <div className="chips">
                  {status.samples.map((s) => (
                    <button key={s.company} className="chip" onClick={() => { setAd(s.text); setCompany(""); setTitle(""); }}>{s.company.split(" ")[0]}</button>
                  ))}
                </div>
              </>
            )}
            <label htmlFor="ad">Paste the job ad</label>
            <textarea id="ad" value={ad} onChange={(e) => setAd(e.target.value)} style={{ minHeight: 200 }} placeholder="Paste the whole ad. The company and job title are read from it." />
            <div className="row">
              <div>
                <label htmlFor="co">Company (optional)</label>
                <input id="co" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Read from the ad" />
              </div>
              <div>
                <label htmlFor="jt">Job title (optional)</label>
                <input id="jt" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Read from the ad" />
              </div>
            </div>

            <label htmlFor="depth">What to check</label>
            <select id="depth" value={depth} onChange={(e) => { setDepth(e.target.value as "full" | "profile"); setArmed(false); }}>
              <option value="full">Full background check: profile, hires, leavers, postings, contacts</option>
              <option value="profile">Company profile only: headcount, funding, reviews</option>
            </select>

            <details>
              <summary>Add what you know yourself (optional)</summary>
              <label htmlFor="ins">Your notes</label>
              <textarea id="ins" value={note} onChange={(e) => setNote(e.target.value)} style={{ minHeight: 70 }} placeholder="For example: I know two roles are open and people are leaving" />
              <label htmlFor="ip">How urgent does it look from what you know?</label>
              <select id="ip" value={insider} onChange={(e) => setInsider(+e.target.value as Points | -1)}>
                <option value={-1}>No opinion</option>
                <option value={0}>Not urgent</option>
                <option value={1}>Somewhat urgent</option>
                <option value={2}>Very urgent</option>
              </select>
              <p className="small muted">Counted separately and marked unverified. It never changes the data-only score.</p>
            </details>

            {armed && (
              <div className="banner warn">
                This lookup uses about <strong>{credits} Crustdata credits</strong>. Press the button again to confirm.
              </div>
            )}
            <button className="btn primary hero" onClick={run} disabled={busy}>
              {busy ? "Checking..." : armed ? `Confirm and spend about ${credits} credits` : "Run company check"}
            </button>
            {live && !armed && <p className="small muted">Live mode: about {credits} credits for this check.</p>}
            {error && <div className="banner bad" role="alert">{error}</div>}
            {result && <button className="btn small" style={{ marginTop: 10 }} onClick={reset}>New job (keeps your CV)</button>}
          </section>
        </div>

        <div id="result">
          {result ? (
            <ResultView r={result} onSave={save} saved={saved} />
          ) : (
            <section className="card empty">
              <h2>Your result appears here</h2>
              <p className="muted">Pick a demo job on the left and press Run company check. You get:</p>
              <div className="tiles">
                <div className="tile"><b>1–5</b><span>Hiring urgency, with the evidence behind it</span></div>
                <div className="tile"><b>Why</b><span>Ranked reasons the company may be hiring</span></div>
                <div className="tile"><b>Who</b><span>Real people to contact, with draft notes</span></div>
                <div className="tile"><b>PDF</b><span>Interview prep you can download</span></div>
              </div>
              <p className="muted small">Also: headcount, funding, hires, leavers, company language and your CV fit.</p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
