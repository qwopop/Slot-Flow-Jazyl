import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { isLocale, locales } from "@/i18n/config";
import { getDict } from "@/i18n";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "SlotFlow";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export default async function OgImage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const t = getDict(isLocale(lang) ? lang : "en");
  // Bundled font with Cyrillic/Kazakh glyphs, so the image renders without any network access.
  const [regular, bold] = await Promise.all([
    readFile(join(process.cwd(), "assets/fonts/DejaVuSans.ttf")),
    readFile(join(process.cwd(), "assets/fonts/DejaVuSans-Bold.ttf")),
  ]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#f6f7f9", color: "#0f172a", fontFamily: "DejaVu Sans" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 72, height: 72, borderRadius: 18, background: "#0e7c66", display: "flex", alignItems: "center", justifyContent: "center", }}>
            <svg width="40" height="40" viewBox="0 0 24 24" fill="white"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /></svg>
          </div>
          <div style={{ fontSize: 48, fontWeight: 700 }}>SlotFlow</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", flexWrap: "wrap", fontSize: 60, fontWeight: 700, lineHeight: 1.15, maxWidth: 1050 }}>
            <span>{t.hero.title.replace(/\*\*/g, "")}&nbsp;</span>
            <span style={{ color: "#0e7c66" }}>{t.hero.titleAccent}</span>
          </div>
          <div style={{ fontSize: 28, color: "#475569", maxWidth: 1000 }}>{t.meta.description}</div>
        </div>
        <div style={{ display: "flex", gap: 16, fontSize: 26, color: "#0e7c66", fontWeight: 700 }}>
          <span>Telegram</span><span>·</span><span>EN</span><span>KK</span><span>RU</span>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "DejaVu Sans", data: regular, weight: 400 }, { name: "DejaVu Sans", data: bold, weight: 700 }] },
  );
}
