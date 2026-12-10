export interface SampleMessage {
  readonly id: string;
  readonly labelTh: string;
  readonly badgeTh: string;
  readonly isSyntheticSample: true;
  readonly text: string;
}

export type SampleLineMessage = SampleMessage;

/**
 * Clearly tagged synthetic sample social/chat messages (zero company names / zero PII)
 * for first-time trial and judge demonstrations.
 */
export const SAMPLE_MESSAGES: readonly SampleMessage[] = [
  {
    id: "sample_chem_rumor",
    labelTh: "ลองเคส 1 (LINE/แชต): ข่าวลือสารเคมี + คำแนะนำผิด",
    badgeTh: "ข้อความตัวอย่างสำหรับทดลอง",
    isSyntheticSample: true,
    text: "ด่วน!! แชร์ต่อด่วน ไฟไหม้โกดังสารเคมีแถวบางพลี ควันดำเต็มฟ้า รีบเอาผ้าชุบน้ำปิดจมูกแล้วขับรถหนี!!",
  },
  {
    id: "sample_ambiguous_link",
    labelTh: "ลองเคส 2 (Facebook/TikTok): โพสต์กำกวม + ลิงก์",
    badgeTh: "ข้อความตัวอย่างสำหรับทดลอง",
    isSyntheticSample: true,
    text: "ใครอยู่แถวนี้ระวัง ไฟไหม้ใหญ่แถว อ.เมือง ควันเยอะมาก ดูคลิป vt.tiktok.com/example #ไฟไหม้",
  },
  {
    id: "sample_wildfire_clear",
    labelTh: "ลองเคส 3 (X/เว็บข่าว): ไฟป่าแม่ริม มีเวลา + ปภ.",
    badgeTh: "ข้อความตัวอย่างสำหรับทดลอง",
    isSyntheticSample: true,
    text: "6 ธ.ค. 14:20 น. @js100radio เกิดไฟป่าและเผาโล่งบริเวณ #แม่ริม จ.เชียงใหม่ ควันหนามาก ปภ. กำลังเข้าพื้นที่",
  },
];
