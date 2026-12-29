import type { AnalysisResult } from "../shared/types.ts";

export interface PrepSection {
  heading: string;
  lines: string[];
}

/** Builds the interview-prep content. Rendered on screen and into the PDF by the UI layer. */
export function buildInterviewPrep(r: AnalysisResult): PrepSection[] {
  const cv = r.cv;
  const sections: PrepSection[] = [];
  const title = `${r.job.title} at ${r.job.company}`;
  sections.push({
    heading: `Interview prep: ${title}`,
    lines: [`Prepared ${r.createdAt.slice(0, 10)}. CV fit ${cv?.score ?? "n/a"}%. Built from your CV and public data; check every fact before you quote it.`],
  });

  if (cv) {
    sections.push({
      heading: "Must have",
      lines: cv.mustHave.map((x) => `${x.status.toUpperCase()}: ${x.req}${x.evidence ? ` (your CV: ${x.evidence})` : ""}`),
    });
    sections.push({
      heading: "Nice to have",
      lines: cv.niceToHave.map((x) => `${x.status.toUpperCase()}: ${x.req}`),
    });
    sections.push({
      heading: "Likely questions and what to say",
      lines: [
        ...cv.mustHave.slice(0, 5).map((x) =>
          x.status === "missing"
            ? `Q: "${x.req}". If this is a gap, say so, then name the closest thing you have done and how fast you learn.`
            : `Q: "Tell me about your experience with: ${x.req}". Use this from your CV: ${x.evidence || "add a concrete example with numbers"}`,
        ),
        `Q: "Why this company?" See the company snapshot below.`,
        `Q: "Why are you leaving or looking?" Prepare a short, positive answer.`,
      ],
    });
    sections.push({ heading: "Gaps to prepare for", lines: cv.gaps.length ? cv.gaps : ["No clear gaps found."] });
  }

  const c = r.company;
  sections.push({
    heading: "Company snapshot",
    lines: [
      `Why they may be hiring: ${r.reasons.headline}`,
      `Urgency: ${r.urgency.dataScore ?? "not scored"}/5 (confidence ${r.urgency.confidence}/5)`,
      c?.headcount !== undefined ? `Headcount: ${c.headcount}${c.headcountChange6mPct !== undefined ? ` (${c.headcountChange6mPct}% in 6 months)` : ""}` : "Headcount: unknown",
      c?.funding?.date ? `Funding: ${c.funding.round ?? "round"} ${c.funding.amount ? `${c.funding.currency ?? ""} ${(c.funding.amount / 1e6).toFixed(1)}M` : ""} on ${c.funding.date}` : "Funding: unknown",
      c?.language ? `Working language: ${c.language.level}. ${c.language.evidence}` : "Working language: unknown",
      ...r.reasons.risks.map((x) => `Risk: ${x.label}. ${x.evidence.join(" ")}`),
    ],
  });

  sections.push({
    heading: "People to know",
    lines: r.contacts.length ? r.contacts.map((x) => `${x.role}: ${x.name}, ${x.title}`) : ["No contacts found."],
  });

  sections.push({
    heading: "Questions to ask them",
    lines: [
      "What does success look like in the first 90 days?",
      "Why is this role open, and who did it before?",
      r.reasons.reasons[0]?.id === "replacement" ? "How is the team organised after the recent departure?" : "How is the team split between projects and new work?",
      r.reasons.risks.some((x) => x.id === "budget") ? "How is this role funded over the next 12 months?" : "What are the next steps and the timeline?",
    ],
  });
  return sections;
}
