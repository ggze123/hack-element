import { ImageResponse } from "next/og";

// Large preview card shown when the site link is shared in LINE, Messenger, Facebook, X, etc.
export const alt = "ทันไฟ — เช็กไฟไหม้และควันรอบบ้าน";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TITLE = "ทันไฟ";
const TAGLINE = "ควันไฟจะมาถึงบ้านคุณไหม?";
const POINTS = ["ทิศลมพัดควัน", "จุดความร้อนจากดาวเทียม", "ข่าวไฟไหม้และ PM2.5"];
const SITE = "thunfire.vercel.app";

// Same shapes as src/components/BrandMark.tsx, drawn larger.
const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B4BCC6"/><stop offset=".55" stop-color="#8B949F" stop-opacity=".85"/><stop offset="1" stop-color="#8B949F" stop-opacity=".15"/></linearGradient></defs>
<rect width="64" height="64" rx="16" fill="#262B33"/>
<path d="M35.5 22C38.5 16.5 46 17 46 25c0 5-2 8-.5 12.5S47.5 43.5 46 47" fill="none" stroke="url(#s)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="50.5" cy="40" r="1.8" fill="#8B949F" fill-opacity=".45"/><circle cx="52.5" cy="33.5" r="1.3" fill="#8B949F" fill-opacity=".3"/>
<path d="M21 26v21l14.5-25" fill="none" stroke="#F3EEE9" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M21 8.5c4.5 5 6.5 8.5 6.5 12a6.5 6.5 0 0 1-13 0c0-4 3-7.5 6.5-12Z" fill="#F08A5D"/>
<circle cx="21" cy="21" r="2.2" fill="#262B33"/>
</svg>`;
const MARK_SRC = `data:image/svg+xml;base64,${Buffer.from(MARK_SVG).toString("base64")}`;

// Fetch only the glyphs we draw, as TTF (Satori cannot read woff2).
async function loadFont(weight: 500 | 700, text: string): Promise<ArrayBuffer> {
  const cssUrl = `https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@${weight}&text=${encodeURIComponent(text)}`;
  const css = await (await fetch(cssUrl)).text();
  const match = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/);
  if (!match) throw new Error(`IBM Plex Sans Thai ${weight} not found for share image`);
  return (await fetch(match[1])).arrayBuffer();
}

export default async function OpenGraphImage() {
  const [bold, medium] = await Promise.all([
    loadFont(700, TITLE + TAGLINE),
    loadFont(500, POINTS.join("") + SITE + "·"),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          padding: "0 80px",
          backgroundColor: "#1C2026",
          backgroundImage:
            "radial-gradient(circle at 88% 78%, rgba(240,138,93,0.38) 0%, rgba(169,66,42,0.16) 32%, rgba(28,32,38,0) 62%)",
          fontFamily: "Plex",
          color: "#F3EEE9",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ fontSize: 132, fontWeight: 700, lineHeight: 1.1, letterSpacing: -2 }}>{TITLE}</div>
          <div style={{ fontSize: 54, fontWeight: 700, lineHeight: 1.3, marginTop: 8 }}>{TAGLINE}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 40, maxWidth: 640 }}>
            {POINTS.map((p) => (
              <div
                key={p}
                style={{
                  display: "flex",
                  fontSize: 28,
                  fontWeight: 500,
                  padding: "10px 22px",
                  borderRadius: 999,
                  border: "2px solid rgba(240,138,93,0.55)",
                  color: "#F5C2AF",
                }}
              >
                {p}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 28, fontWeight: 500, color: "#9AA3AE", marginTop: 44 }}>{SITE}</div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders plain img only */}
        <img src={MARK_SRC} width={340} height={340} alt="" />
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Plex", data: bold, weight: 700, style: "normal" },
        { name: "Plex", data: medium, weight: 500, style: "normal" },
      ],
    },
  );
}
