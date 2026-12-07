import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import { MotionProvider } from "@/components/MotionProvider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-noto-sans-thai",
});

export const metadata: Metadata = {
  title: "ทันไฟ (ThanFai · ไทฟัน) — คู่มืออัคคีภัย ข่าวประจำวัน และเช็กทิศทางลม",
  description:
    "คู่มือเข้าใจอัคคีภัยและวิธีรับมือ 1-2-3 พร้อมรวมข่าวอัคคีภัยและฝุ่น PM2.5 ตั้งแต่อดีตถึงปัจจุบัน วิดเจ็ตเช็กทิศทางลม จุดความร้อน NASA FIRMS และตรวจข่าวส่งต่อจาก LINE",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1C2026",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={notoSansThai.variable}>
      <body className="min-h-screen bg-ground font-sans text-base text-ink antialiased">
        <MotionProvider>
          <div className="min-h-screen">{children}</div>
          <Toaster position="bottom-center" />
        </MotionProvider>
      </body>
    </html>
  );
}
