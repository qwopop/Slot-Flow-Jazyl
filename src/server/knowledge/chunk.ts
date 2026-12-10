/** Split text into overlapping chunks along paragraph / sentence boundaries. */
export function chunkText(text: string, maxChars = 1200, overlap = 150): string[] {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\n\s*\n/);
  const units: string[] = [];
  for (const p of paragraphs) {
    if (p.length <= maxChars) units.push(p.trim());
    else units.push(...p.split(/(?<=[.!?…])\s+/).flatMap((s) => (s.length <= maxChars ? [s] : s.match(new RegExp(`.{1,${maxChars}}`, "gs")) || [])));
  }
  const chunks: string[] = [];
  let cur = "";
  for (const u of units) {
    if (!u) continue;
    if ((cur + "\n" + u).length > maxChars && cur) {
      chunks.push(cur.trim());
      cur = cur.slice(Math.max(0, cur.length - overlap)) + "\n" + u;
    } else {
      cur = cur ? cur + "\n" + u : u;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}
