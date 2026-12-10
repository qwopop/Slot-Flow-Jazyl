import { parse } from "node-html-parser";
import { safeFetch } from "../safe-fetch";

export async function extractFromPdf(buf: Buffer): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  try {
    const { text } = await extractText(pdf, { mergePages: true });
    return Array.isArray(text) ? text.join("\n") : text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function extractFromDocx(buf: Buffer): Promise<string> {
  const mammoth = await import("mammoth");
  const r = await mammoth.extractRawText({ buffer: buf });
  return r.value;
}

export function htmlToText(html: string): { title: string; text: string } {
  const root = parse(html);
  root.querySelectorAll("script,style,noscript,svg,nav,footer,header,iframe,form").forEach((n) => n.remove());
  const title = root.querySelector("title")?.text.trim() || "";
  const blocks = root.querySelectorAll("h1,h2,h3,h4,p,li,td,th,dt,dd,blockquote,pre");
  let text = blocks.length ? blocks.map((b) => b.text.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n") : root.text;
  text = text.replace(/\n{3,}/g, "\n\n").trim();
  return { title, text };
}

export async function extractFromUrl(url: string): Promise<{ title: string; text: string }> {
  const res = await safeFetch(url, { headers: { "User-Agent": "SlotFlowBot/1.0 (+knowledge-base indexer)", Accept: "text/html,application/pdf,text/plain" } });
  if (res.status >= 400) throw new Error(`fetch_failed_${res.status}`);
  const type = res.headers.get("content-type") || "";
  if (type.includes("pdf")) return { title: url, text: await extractFromPdf(res.body) };
  if (type.includes("text/plain")) return { title: url, text: res.body.toString("utf8") };
  return htmlToText(res.body.toString("utf8"));
}

export async function extractFromFile(name: string, mime: string, buf: Buffer): Promise<string> {
  const lower = name.toLowerCase();
  if (mime.includes("pdf") || lower.endsWith(".pdf")) return extractFromPdf(buf);
  if (mime.includes("officedocument.wordprocessingml") || lower.endsWith(".docx")) return extractFromDocx(buf);
  if (mime.startsWith("text/") || /\.(txt|md|csv|json)$/.test(lower)) return buf.toString("utf8");
  if (mime.includes("html") || lower.endsWith(".html") || lower.endsWith(".htm")) return htmlToText(buf.toString("utf8")).text;
  throw new Error("unsupported_file_type");
}
