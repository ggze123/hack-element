import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Thai } from "next/font/google";
import { MotionProvider } from "@/components/MotionProvider";
import { PressFeedback } from "@/components/PressFeedback";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const plexSansThai = IBM_Plex_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-plex-thai",
});

const SITE_TITLE = "ทันไฟ (thunfire) — เช็กไฟไหม้และควันรอบบ้าน";
const SITE_DESCRIPTION =
  "ดูว่าลมจะพัดควันไฟมาทางบ้านคุณไหม ดูสัญญาณไฟไหม้ทั่วไทยจากดาวเทียม อ่านข่าวไฟไหม้และฝุ่น PM2.5 พร้อมวิธีรับมือ 3 ขั้น ไม่ต้องสมัคร";

export const metadata: Metadata = {
  // Share previews need absolute image URLs; the production domain is the one people share.
  metadataBase: new URL("https://thunfire.vercel.app"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "th_TH",
    siteName: "ทันไฟ",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F6EFE6",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={plexSansThai.variable} suppressHydrationWarning>
      <body className="min-h-screen bg-ground font-sans text-base text-ink antialiased">
        <ThemeProvider>
          <MotionProvider>
            <div className="min-h-screen">{children}</div>
            <PressFeedback />
            {/* Offset clears the header so a toast never covers the place or theme buttons at the top of the page. */}
            <Toaster position="top-center" offset={{ top: 80 }} mobileOffset={{ top: 76 }} />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
