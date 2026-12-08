export interface SampleLineMessage {
  readonly id: string;
  readonly labelTh: string;
  readonly badgeTh: string;
  readonly isSyntheticSample: true;
  readonly text: string;
}

/**
 * Clearly tagged synthetic sample LINE messages (zero company names / zero PII)
 * for first-time trial and judge demonstrations.
 */
export const SAMPLE_MESSAGES: readonly SampleLineMessage[] = [
  {
    id: "sample_chem_rumor",
    labelTh: "ลองเคส 1: ข่าวลือไฟไหม้สารเคมี + คำแนะนำผิด",
    badgeTh: "ข้อความตัวอย่างสำหรับทดลอง",
    isSyntheticSample: true,
    text: "ด่วน!! แชร์ต่อด่วน ไฟไหม้โกดังสารเคมีแถวบางพลี ควันดำเต็มฟ้า รีบเอาผ้าชุบน้ำปิดจมูกแล้วขับรถหนี!!",
  },
  {
    id: "sample_ambiguous_link",
    labelTh: "ลองเคส 2: ข้อความกำกวม อ.เมือง + ลิงก์ข่าว",
    badgeTh: "ข้อความตัวอย่างสำหรับทดลอง",
    isSyntheticSample: true,
    text: "ไฟไหม้ใหญ่แถว อ.เมือง ควันเยอะมาก ดูข่าว https://fb.watch/example",
  },
  {
    id: "sample_wildfire_clear",
    labelTh: "ลองเคส 3: ไฟป่าแม่ริม มีวันเวลา + ปภ.",
    badgeTh: "ข้อความตัวอย่างสำหรับทดลอง",
    isSyntheticSample: true,
    text: "6 ธ.ค. 14:20 น. เกิดไฟป่าและเผาโล่งบริเวณ อ.แม่ริม จ.เชียงใหม่ ควันหนามาก ปภ. กำลังเข้าพื้นที่",
  },
];
