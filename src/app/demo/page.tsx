import type { Metadata } from "next";
import { Suspense } from "react";
import { DemoShellClient } from "@/components/DemoShellClient";

export const metadata: Metadata = {
  title: "ทดลองใช้ทันไฟ (ข้อมูลจำลอง)",
  description:
    "ลองใช้ทุกฟีเจอร์ของทันไฟกับสถานการณ์จำลอง เช่น ควันกำลังมาทางบ้าน หรือระบบดึงข้อมูลไม่ได้ ข้อมูลทั้งหมดในหน้านี้ไม่ใช่เหตุการณ์จริง",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-ground" aria-busy="true" />}>
      <DemoShellClient />
    </Suspense>
  );
}
