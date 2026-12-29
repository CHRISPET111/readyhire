import type { CvMatch, GermanLevel, LanguageCheck, Requirement } from "../shared/types.ts";

// A transparent, offline CV-to-ad matcher on the rubric: required skills 35, projects 30,
// experience 20, preferred 15. It is deliberately simple and explainable. When a Claude key is
// configured the server can replace it with a model-written match using the same output shape.

const STOP = new Set(
  "the and for with you our your are will have has from that this their they into using use used work working team teams role roles years year experience strong good excellent ability able knowledge skills skill plus more such including within across must should can able als und der die das mit für von sie wir ihre unser sehr gute kenntnisse erfahrung jahre jahren bei oder auch eine einer einem einen".split(" "),
);

const stem = (t: string) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t);

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9äöüß+#.\s/-]/g, " ")
    .split(/[\s/]+/)
    .map((t) => t.replace(/^[.\-]+|[.\-]+$/g, ""))
    .filter((t) => t.length >= 3 && !STOP.has(t))
    .map(stem);
}

const NICE = /(nice to have|nice-to-have|preferred|bonus|a plus|is a plus|are a plus|plus\)|von vorteil|wünschenswert|optional)/i;
const MUST = /(requirements?|what you bring|your profile|qualifications?|you have|must|required|essential|anforderungen|das bringst du mit|dein profil|ihr profil|das bringen sie mit)/i;
const DUTY = /(what you'?ll do|responsibilities|your role|your tasks|the role|aufgaben|das erwartet dich|ihre aufgaben|deine aufgaben)/i;

export function parseRequirements(ad: string): { must: string[]; nice: string[] } {
  const must: string[] = [];
  const nice: string[] = [];
  let mode: "must" | "nice" | "duty" | "none" = "none";
  for (const raw of ad.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[-•*–·▪●]\s+/.test(line);
    const text = line.replace(/^[-•*–·▪●]\s+/, "").trim();
    if (!bullet && text.length < 70) {
      if (NICE.test(text)) { mode = "nice"; continue; }
      if (DUTY.test(text)) { mode = "duty"; continue; }
      if (MUST.test(text)) { mode = "must"; continue; }
    }
    if (!bullet && mode === "none") continue;
    if (text.length < 8 || text.length > 240) continue;
    if (mode === "duty") continue;
    if (NICE.test(text) && mode !== "nice") nice.push(text);
    else if (mode === "nice") nice.push(text);
    else if (mode === "must" || bullet) must.push(text);
  }
  return { must: must.slice(0, 10), nice: nice.slice(0, 6) };
}

function sentences(cv: string): string[] {
  return cv
    .split(/\r?\n|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 6);
}

function coverage(req: string, cvSentences: string[], cvTokens: Set<string>): { ratio: number; evidence: string } {
  const rt = [...new Set(tokens(req))];
  if (!rt.length) return { ratio: 0, evidence: "" };
  const hit = rt.filter((t) => cvTokens.has(t));
  let best = { score: 0, s: "" };
  for (const s of cvSentences) {
    const st = new Set(tokens(s));
    const n = rt.filter((t) => st.has(t)).length;
    if (n > best.score) best = { score: n, s };
  }
  return { ratio: hit.length / rt.length, evidence: best.score ? best.s.slice(0, 160) : "" };
}

function grade(ratio: number): Requirement["status"] {
  return ratio >= 0.6 ? "met" : ratio >= 0.3 ? "partial" : "missing";
}

/** Total years covered by date ranges like "2019 - 2022" or "2021 - present". Overlaps counted once. */
export function cvYears(cv: string, now: Date): number | null {
  const ranges: [number, number][] = [];
  const re = /\b((?:19|20)\d{2})\s*[-–—to]+\s*((?:19|20)\d{2}|present|heute|now|current)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cv))) {
    const a = +m[1];
    const b = /^\d/.test(m[2]) ? +m[2] : now.getFullYear() + now.getMonth() / 12;
    if (b >= a && b - a < 40) ranges.push([a, b]);
  }
  if (!ranges.length) {
    const explicit = [...cv.matchAll(/(\d{1,2})\+?\s*(?:years|jahre)/gi)].map((x) => +x[1]);
    return explicit.length ? Math.max(...explicit) : null;
  }
  ranges.sort((x, y) => x[0] - y[0]);
  let total = 0, [s, e] = ranges[0];
  for (const [a, b] of ranges.slice(1)) {
    if (a <= e) e = Math.max(e, b);
    else { total += e - s; s = a; e = b; }
  }
  total += e - s;
  return Math.round(total * 10) / 10;
}

export function yearsAsked(ad: string): { text: string; min: number | null } {
  const m = ad.match(/(\d{1,2})\s*(?:\+|-\s*\d{1,2})?\s*(?:years|jahre)/i) ?? ad.match(/(?:mindestens|min\.?)\s*(\d{1,2})\s*jahre/i);
  if (!m) return { text: "not stated", min: null };
  return { text: m[0].trim(), min: +m[1] };
}

const LEVEL_RANK: Record<GermanLevel, number> = { None: 0, A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };

export function checkLanguage(ad: string, mine: GermanLevel): LanguageCheck {
  const de = (ad.match(/\b(und|der|die|das|wir|sie|mit|für|ihre|deine|bei)\b/gi) ?? []).length;
  const en = (ad.match(/\b(and|the|we|you|with|for|your|our|will)\b/gi) ?? []).length;
  const adLanguage: LanguageCheck["adLanguage"] = de + en < 5 ? "unknown" : de > en ? "german" : "english";

  const lvl = ad.match(/\b(?:german|deutsch)\b[^.\n]{0,40}\b(A1|A2|B1|B2|C1|C2)\b|\b(A1|A2|B1|B2|C1|C2)\b[^.\n]{0,25}\b(?:german|deutsch)/i);
  const fluent = ad.match(/(?:fluent|native|business|verhandlungssicher\w*|fließend\w*|muttersprachlich\w*)[^.\n]{0,25}(?:german|deutsch)|(?:german|deutsch)\w*[^.\n]{0,25}(?:fluent|native|verhandlungssicher\w*|fließend\w*)/i);
  const good = ad.match(/(?:gute|good|sehr gute)\s+(?:german|deutschkenntnisse)|deutschkenntnisse/i);
  const plus = ad.match(/(?:german|deutsch)[^.\n]{0,40}(?:plus|advantage|nice|von vorteil|wünschenswert)|(?:plus|advantage|von vorteil)[^.\n]{0,30}(?:german|deutsch)/i);

  let requirement = "not stated";
  let quote = "";
  const overlap = lvl && plus && (lvl.index ?? 0) < (plus.index ?? 0) + plus[0].length && (plus.index ?? 0) < (lvl.index ?? 0) + lvl[0].length;
  if (plus && (!lvl || overlap)) { requirement = "plus"; quote = plus[0]; }
  else if (lvl) { requirement = (lvl[1] ?? lvl[2]).toUpperCase(); quote = lvl[0]; }
  else if (fluent) { requirement = "C1"; quote = fluent[0]; }
  else if (good) { requirement = "B2"; quote = good[0]; }
  else if (adLanguage === "german") { requirement = "unclear (ad is in German)"; }

  let verdict: LanguageCheck["verdict"];
  if (requirement === "not stated") verdict = adLanguage === "english" ? "english_enough" : "unclear";
  else if (requirement === "plus") verdict = "learning";
  else if (requirement.startsWith("unclear")) verdict = "unclear";
  else verdict = LEVEL_RANK[mine] >= (LEVEL_RANK[requirement as GermanLevel] ?? 5) ? "meets" : "too_high";
  return { requirement, verdict, quote: quote.trim(), adLanguage };
}

export function matchCv(ad: string, cv: string, mine: GermanLevel, now: Date): CvMatch {
  const { must, nice } = parseRequirements(ad);
  const cvS = sentences(cv);
  const cvT = new Set(tokens(cv));

  const myYears = cvYears(cv, now);
  const score = (list: string[]): Requirement[] =>
    list.map((req) => {
      // Years of experience: compare numbers, not words.
      const ym = req.match(/(\d{1,2})\s*\+?\s*(?:years|jahre)/i);
      if (ym && myYears !== null) {
        const need = +ym[1];
        const status: Requirement["status"] = myYears >= need ? "met" : myYears >= need * 0.6 ? "partial" : "missing";
        return { req, status, evidence: `about ${myYears} years in total` };
      }
      // Spoken languages: the CV rarely repeats the ad's wording, so look for the language itself.
      const lang = req.match(/\b(english|german|deutsch|englisch)\b/i);
      if (lang && /\b(c1|c2|b2|native|fluent|muttersprach|verhandlungssicher|fließend)\b/i.test(req)) {
        const word = lang[1].toLowerCase().startsWith("e") ? /english|englisch/i : /german|deutsch/i;
        const hit = cvS.find((x) => word.test(x));
        return hit ? { req, status: "partial", evidence: hit.slice(0, 160) } : { req, status: "missing", evidence: "not stated, add your level if you have it" };
      }
      const c = coverage(req, cvS, cvT);
      return { req, status: grade(c.ratio), evidence: c.evidence };
    });
  const mustHave = score(must);
  const niceToHave = score(nice);

  const pct = (xs: Requirement[]) =>
    xs.length ? Math.round((xs.reduce((a, r) => a + (r.status === "met" ? 1 : r.status === "partial" ? 0.5 : 0), 0) / xs.length) * 100) : 50;

  // Projects: how many of the ad's key terms show up in CV lines that describe delivered work.
  const workLines = cvS.filter((s) => /\b(built|led|implemented|delivered|launched|designed|integrated|migrated|developed|managed|created|rolled out|entwickelt|umgesetzt|eingeführt)\b/i.test(s));
  const workT = new Set(tokens(workLines.join(" ")));
  const keyTerms = [...new Set(tokens([...must, ...nice].join(" ")))];
  const projects = keyTerms.length ? Math.round((keyTerms.filter((t) => workT.has(t)).length / keyTerms.length) * 100) : 50;

  const asked = yearsAsked(ad);
  const years = cvYears(cv, now);
  const experience = asked.min === null || years === null ? 60 : Math.min(100, Math.round((years / asked.min) * 100));

  const parts = { skills: pct(mustHave), projects, experience, preferred: pct(niceToHave) };
  const total = Math.round(parts.skills * 0.35 + parts.projects * 0.3 + parts.experience * 0.2 + parts.preferred * 0.15);

  return {
    score: total,
    parts,
    mustHave,
    niceToHave,
    matches: mustHave.filter((r) => r.status === "met").slice(0, 5).map((r) => `${r.req}: ${r.evidence}`),
    gaps: [...mustHave, ...niceToHave].filter((r) => r.status === "missing").slice(0, 5).map((r) => `Not shown in your CV: ${r.req}`),
    yearsAsked: asked.text,
    cvYears: years,
    language: checkLanguage(ad, mine),
  };
}
