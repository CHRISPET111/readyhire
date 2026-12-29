"use client";
import { useRef, useState } from "react";
import { useLocal } from "@/lib/storage";
import type { GermanLevel, TrackedJob } from "@/modules/shared/types";

interface Msg { role: "user" | "assistant"; content: string }

const EXAMPLES = [
  "Find English-speaking companies in Germany.",
  "Compare these three companies.",
  "Why might Northwind Robotics be hiring a Solution Architect?",
  "Who should I contact at Lumen Analytics for a Solution Architect role?",
  "Show my outstanding applications.",
];

export default function Copilot() {
  const [cv] = useLocal("cv", "");
  const [german] = useLocal<GermanLevel>("german", "B1");
  const [jobs] = useLocal<TrackedJob[]>("jobs", []);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [allowLive, setAllowLive] = useState(false);
  const [engine, setEngine] = useState("");
  const end = useRef<HTMLDivElement>(null);

  async function send(q: string) {
    if (!q.trim() || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs(next);
    setText("");
    setBusy(true);
    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: next, cv, germanLevel: german, allowLive,
          jobs: jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, stage: j.stage, fit: j.fit, urgency: j.urgency, appliedOn: j.appliedOn, note: j.note })),
        }),
      });
      const data = await res.json();
      setEngine(data.engine ?? "");
      setMsgs([...next, { role: "assistant", content: res.ok ? data.reply : data.error ?? "Something went wrong." }]);
    } catch {
      setMsgs([...next, { role: "assistant", content: "I could not reach the server." }]);
    } finally {
      setBusy(false);
      setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }

  return (
    <>
      <h1>ReadyHire copilot</h1>
      <p className="muted">Ask in plain language. The copilot answers only from the company, hiring and application tools, and says "unknown" when the data has no answer.</p>
      <section className="card">
        <div className="chips">
          {EXAMPLES.map((e) => <button key={e} className="chip" onClick={() => send(e)}>{e}</button>)}
        </div>
        <div className="chat" aria-live="polite">
          {msgs.length === 0 && <p className="muted">Pick an example or type a question.</p>}
          {msgs.map((m, i) => <div key={i} className={`msg ${m.role === "user" ? "user" : "bot"}`}>{m.content}</div>)}
          {busy && <div className="msg bot muted">Thinking...</div>}
          <div ref={end} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="row" style={{ marginTop: 10 }}>
          <input aria-label="Your question" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about a company, a job or your applications" style={{ flex: 5 }} />
          <button className="btn primary" disabled={busy} style={{ flex: 1 }}>Send</button>
        </form>
        <label style={{ fontWeight: 400, display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={allowLive} onChange={(e) => setAllowLive(e.target.checked)} style={{ width: "auto" }} />
          Allow live data (spends Crustdata credits, only in live mode)
        </label>
        {engine && <p className="small muted">Answered by: {engine === "claude" ? "Claude with tools" : "built-in rules (add ANTHROPIC_API_KEY for the full copilot)"}</p>}
      </section>
    </>
  );
}
