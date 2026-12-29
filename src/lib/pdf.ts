import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { PrepSection } from "@/modules/documents/interviewPrep";

// pdf-lib's standard fonts cover Latin-1 only, so map common typographic characters first.
const ascii = (s: string) =>
  s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, "?");

const W = 595, H = 842, M = 52; // A4 in points, margin

export async function buildPrepPdf(sections: PrepSection[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([W, H]);
  let y = H - M;

  const wrap = (text: string, font: typeof reg, size: number, width: number): string[] => {
    const out: string[] = [];
    for (const para of ascii(text).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const test = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(test, size) > width && line) {
          out.push(line);
          line = word;
        } else line = test;
      }
      out.push(line);
    }
    return out;
  };

  const write = (text: string, size: number, isBold = false, indent = 0) => {
    const font = isBold ? bold : reg;
    for (const line of wrap(text, font, size, W - 2 * M - indent)) {
      if (y < M + size) {
        page = doc.addPage([W, H]);
        y = H - M;
      }
      page.drawText(line, { x: M + indent, y, size, font, color: rgb(0.09, 0.13, 0.23) });
      y -= size + 4;
    }
  };

  sections.forEach((s, i) => {
    if (i > 0) y -= 8;
    write(s.heading, i === 0 ? 17 : 13, true);
    s.lines.forEach((l) => write(i === 0 ? l : `- ${l}`, 10, false, i === 0 ? 0 : 6));
  });
  return doc.save();
}

/** Saves a file. Inside a Claude artifact the "downloads" capability is used, elsewhere a normal download. */
export async function saveFile(blob: Blob, filename: string) {
  try {
    const dl = await (window as any).claude?.use?.("downloads");
    if (dl) {
      await dl.save({ filename, data: blob });
      return;
    }
  } catch {
    // fall through to the normal browser download
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function downloadPrepPdf(sections: PrepSection[], filename: string) {
  const bytes = await buildPrepPdf(sections);
  const safe = filename.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "interview prep";
  const name = safe.toLowerCase().endsWith(".pdf") ? safe : `${safe}.pdf`;
  await saveFile(new Blob([bytes as BlobPart], { type: "application/pdf" }), name);
}
