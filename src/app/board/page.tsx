"use client";
import { useState } from "react";
import { useLocal } from "@/lib/storage";
import { STAGES } from "@/modules/shared/types";
import type { Stage, TrackedJob } from "@/modules/shared/types";
import { newResponseModel, learnOutcome, urgencyShare } from "@/modules/recruitment-analytics";
import type { ResponseModel } from "@/modules/recruitment-analytics";
import type { Suggestion } from "@/modules/gmail/classify";

export default function Board() {
  const [jobs, setJobs] = useLocal<TrackedJob[]>("jobs", []);
  const [model, setModel] = useLocal<ResponseModel>("responseModel", newResponseModel());
  const [emails, setEmails] = useState("");
  const [sugg, setSugg] = useState<Suggestion[]>([]);
  const [msg, setMsg] = useState("");

  const today = () => new Date().toISOString().slice(0, 10);
  const update = (id: string, patch: Partial<TrackedJob>) => setJobs((p) => p.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  const move = (j: TrackedJob, stage: Stage) =>
    update(j.id, { stage, stageOn: today(), appliedOn: stage === "Applied" && !j.appliedOn ? today() : j.appliedOn });

  function outcome(j: TrackedJob, o: "replied" | "no_reply" | "closed") {
    update(j.id, { outcome: o });
    const a = j.analysis;
    if (a && o !== "closed") {
      setModel((m) =>
        learnOutcome(m, { urgencyShare: urgencyShare(a.urgency), postingAgeDays: a.fill.openDays, fit: a.cv?.score ?? 50, hasContact: a.contacts.length > 0 }, o === "replied"),
      );
    }
  }

  async function checkEmails() {
    setMsg("");
    // One email per line: "sender | subject | optional snippet"
    const list = emails.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
      const [from = "", subject = "", snippet = ""] = l.split("|").map((x) => x.trim());
      return { id: String(i), from, subject, snippet };
    });
    const res = await fetch("/api/gmail", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ emails: list, jobs: jobs.map((j) => ({ id: j.id, company: j.company, stage: j.stage })) }),
    });
    const data = await res.json();
    setSugg(data.suggestions ?? []);
    setMsg(data.suggestions?.length ? "" : "No board changes suggested.");
  }

  const nameOf = (id: string) => jobs.find((j) => j.id === id);

  return (
    <>
      <h1>Application board</h1>
      <p className="muted">Move each job through the stages. Everything is stored in this browser.</p>

      {jobs.length === 0 ? (
        <div className="card">
          <p>No jobs yet. Run a company check and press "Save to board".</p>
        </div>
      ) : (
        <div className="kb">
          {STAGES.map((s) => {
            const col = jobs.filter((j) => j.stage === s);
            return (
              <div className="kcol" key={s}>
                <h3>{s} ({col.length})</h3>
                {col.map((j) => (
                  <div className="kcard" key={j.id}>
                    <strong>{j.title}</strong>
                    <div className="small muted">{j.company}</div>
                    <div className="small">Fit {j.fit ?? "n/a"}%, urgency {j.urgency ?? "not scored"}{j.urgency ? "/5" : ""}</div>
                    {j.appliedOn && <div className="small muted">Applied {j.appliedOn}</div>}
                    <select aria-label="Stage" value={j.stage} onChange={(e) => move(j, e.target.value as Stage)}>
                      {STAGES.map((x) => <option key={x}>{x}</option>)}
                    </select>
                    <input aria-label="Next step or note" placeholder="Next step or note" value={j.note ?? ""} onChange={(e) => update(j.id, { note: e.target.value })} />
                    {(j.stage === "Applied" || j.stage === "Interview" || j.stage === "Rejected") && (
                      <div className="chips">
                        {j.outcome ? <span className="tag">{j.outcome.replace("_", " ")}</span> : (
                          <>
                            <button className="chip" onClick={() => outcome(j, "replied")}>Replied</button>
                            <button className="chip" onClick={() => outcome(j, "no_reply")}>No reply</button>
                          </>
                        )}
                      </div>
                    )}
                    <button className="btn small" onClick={() => setJobs((p) => p.filter((x) => x.id !== j.id))}>Remove</button>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Learning from your outcomes</h2>
        <p className="small muted">
          "Replied" and "No reply" adjust the chance-of-a-reply estimate. It starts from hand-set priors, not from trained data, and has learned from <strong>{model.n}</strong> outcome(s).{" "}
          {model.n < 20 ? "Treat it as a rough guide until you have about 20." : "It now reflects your own results."} It never changes the hiring urgency score.
        </p>
      </section>

      <section className="card">
        <h2>Suggest board updates from emails</h2>
        <p className="small muted">
          Paste one email per line as <code>sender | subject | first lines</code>. ReadyHire only suggests moves, you confirm each. Direct Gmail access (read-only) is planned for the next phase.
        </p>
        <label htmlFor="em">Emails</label>
        <textarea id="em" value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="HR <hr@company.com> | Interview invitation | We would like to invite you..." />
        <button className="btn" style={{ marginTop: 8 }} onClick={checkEmails}>Find suggestions</button>
        {msg && <p className="muted small">{msg}</p>}
        {sugg.map((s) => {
          const j = nameOf(s.jobId);
          return (
            <div className="reason" key={s.emailId}>
              <div className="top"><span>{j?.company}: {s.subject}</span><span className="tag">{s.kind.replace(/_/g, " ")}</span></div>
              <p className="small">Suggested stage: <strong>{s.suggestedStage}</strong> (confidence {Math.round(s.confidence * 100)}%)</p>
              <button className="btn small" onClick={() => { if (j) move(j, s.suggestedStage); setSugg((p) => p.filter((x) => x !== s)); }}>Accept</button>{" "}
              <button className="btn small" onClick={() => setSugg((p) => p.filter((x) => x !== s))}>Ignore</button>
            </div>
          );
        })}
      </section>
    </>
  );
}
