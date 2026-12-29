// Pull the company name and job title out of a pasted ad, so the user only pastes one thing.
// Heuristics first (free, instant). The server can refine with Claude when a key is set.

const ROLE_WORDS =
  /\b(architect|engineer|developer|manager|analyst|consultant|scientist|designer|specialist|lead|director|owner|administrator|recruiter|officer|advisor|berater|entwickler|ingenieur)\b/i;

export interface Extracted {
  title: string;
  company: string;
}

export function extractCompanyAndTitle(ad: string): Extracted {
  const lines = ad.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let title = "";
  for (const l of lines.slice(0, 8)) {
    if (l.length <= 120 && ROLE_WORDS.test(l) && !/^(at|join|wir|we)\b/i.test(l)) {
      title = l.replace(/^(job title|position|stelle|title)\s*[:\-]\s*/i, "");
      break;
    }
  }

  let company = "";
  const NAME = "([A-Z][\\w&.\\-]*(?:\\s+[A-Z][\\w&.\\-]*){0,3})";
  const legal = new RegExp("\\b(" + NAME.slice(1, -1) + "\\s+(?:GmbH|AG|SE|Inc\\.?|Ltd\\.?|UG))\\b");
  const intro = [
    new RegExp("\\b(?:[Aa]t|[Jj]oin|[Ww]elcome to)\\s+" + NAME),
    new RegExp("\\b[Bb]ei\\s+(?:der\\s+|dem\\s+)?" + NAME),
  ];
  const head = lines.slice(0, 12).join("\n");
  const bad = (c: string) => /^[A-C][12]$/.test(c) || ROLE_WORDS.test(c) && c.split(" ").length === 1;
  const fromLegal = head.match(legal) ?? ad.match(legal);
  if (fromLegal) company = fromLegal[1];
  else {
    for (const p of intro) {
      const m = head.match(p);
      if (m && !bad(m[1])) { company = m[1]; break; }
    }
  }
  company = company.replace(/[.,;:]+$/, "").trim();
  // "Join Lumen Analytics, a fast-growing ..." keeps only the name part
  company = company.replace(/\s+(a|an|the|where|and|we|is|are)$/i, "").trim();
  return { title, company };
}
