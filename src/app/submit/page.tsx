import type { Metadata } from "next";
import { CommunitySubmitClient } from "@/components/CommunitySubmitClient";

export const metadata: Metadata = {
  title: "ส่งข่าวจากกลุ่มอาสา · ทันไฟ",
  description: "หน้าสำหรับแอดมินกลุ่มอาสาที่ร่วมงานกับทันไฟ ใช้ส่งข่าวไฟไหม้ขึ้นหน้าข่าวสาร",
  robots: { index: false, follow: false },
};

export default function SubmitPage() {
  return <CommunitySubmitClient />;
}
