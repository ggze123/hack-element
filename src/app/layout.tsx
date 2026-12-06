import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import { MotionProvider } from "@/components/MotionProvider";
import { LightRays } from "@/components/ui/light-rays";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-noto-sans-thai",
});

export const metadata: Metadata = {
  title: "ทันไฟ (ThanFai · ไทฟัน) — ศูนย์เช็กทิศควันและคัดกรองข่าวไฟไหม้",
  description:
    "เว็บเช็กทิศลมและกรวยควันไฟไหม้ใกล้บ้านแบบไม่ต้องสมัครสมาชิก พร้อมติดตามจุดความร้อนดาวเทียม NASA ระดับอำเภอ และคัดกรองข่าวลือจาก LINE ภายใน 60 วินาที",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0A0E14",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={`${notoSansThai.variable} dark`}>
      <body className="min-h-screen font-sans text-base text-ink antialiased selection:bg-orange-500/40 selection:text-white">
        {/* Fixed Ember Glass Wildfire Backdrop */}
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
        >
          <div
            className="absolute inset-0 bg-cover bg-center scale-[1.04] blur-[2px] saturate-[1.08]"
            style={{ backgroundImage: "url('/images/wildfire-bg.jpg')" }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(10,14,20,0.58) 0%, rgba(10,14,20,0.82) 45%, rgba(10,14,20,0.94) 100%)",
            }}
          />
          <div
            className="absolute inset-0 animate-ember-breathe"
            style={{
              background:
                "radial-gradient(circle at 18% 82%, rgba(249,115,22,0.16), transparent 55%)",
            }}
          />
          <LightRays
            count={5}
            color="rgba(251, 146, 60, 0.22)"
            blur={40}
            speed={18}
            length="72vh"
            className="opacity-80"
          />
        </div>

        <MotionProvider>
          <div className="relative z-10 min-h-screen">{children}</div>
          <Toaster position="bottom-center" />
        </MotionProvider>
      </body>
    </html>
  );
}
