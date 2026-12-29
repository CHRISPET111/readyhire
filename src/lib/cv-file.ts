// Reads a CV from a .txt/.md/.pdf file in the browser. PDF text comes from pdf.js, which the
// page loads from a CDN (see the script tags in layout.tsx and the preview's index.html).

export async function readCvFile(file: File): Promise<string> {
  if (!/\.pdf$/i.test(file.name)) return file.text();
  const lib = (window as any).pdfjsLib;
  if (!lib) throw new Error("The PDF reader did not load. Paste your CV text instead.");
  const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const content = await (await pdf.getPage(i)).getTextContent();
    text += content.items.map((x: any) => x.str).join(" ") + "\n";
  }
  if (!text.trim()) throw new Error("No text found in this PDF (maybe a scan). Paste your CV text instead.");
  return text;
}
