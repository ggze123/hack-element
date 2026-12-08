import type { FireType } from "@/data/playbooks";

export interface FireTypeGuideRow {
  readonly id: string;
  readonly linkedFireType: FireType;
  readonly nameTh: string;
  readonly causeTh: string;
  readonly smokeRiskTh: string;
  readonly firstActionTh: string;
}

export const FIRE_GUIDE_INTRO = {
  titleTh: "ทำไมควันไฟจึงอันตราย",
  leadTh:
    "ไฟไหม้ไม่ได้อันตรายแค่ตรงที่เกิดเหตุ ควันและก๊าซพิษลอยไปตามลมได้ไกลหลายกิโลเมตร คนที่อยู่ห่างออกไปก็อาจหายใจลำบากหรือเจอฝุ่น PM2.5 ได้เหมือนกัน",
  smokeTruthTh:
    "ควรรู้: คนที่เสียชีวิตหรือบาดเจ็บจากไฟไหม้ ส่วนมากเป็นเพราะสูดควันพิษเข้าไป ไม่ใช่เพราะโดนไฟ และหน้ากาก N95 หรือผ้าชุบน้ำกันก๊าซพิษจากสารเคมีไม่ได้",
} as const;

export const FIRE_TYPE_COMPARISON: readonly FireTypeGuideRow[] = [
  {
    id: "building",
    linkedFireType: "ambiguous_precautionary",
    nameTh: "ไฟไหม้อาคาร / บ้านเรือน",
    causeTh: "ไฟฟ้าช็อต แก๊สหุงต้มรั่ว หรือเครื่องใช้ที่มีความร้อน",
    smokeRiskTh: "ควันดำหนาและก๊าซพิษจากเฟอร์นิเจอร์และพลาสติกที่ไหม้",
    firstActionTh: "ตัดไฟ ปิดแก๊ส ก้มตัวต่ำหนีควัน ห้ามใช้ลิฟต์ แล้วโทร 199",
  },
  {
    id: "industrial",
    linkedFireType: "chemical_industrial",
    nameTh: "ไฟไหม้โรงงาน / โกดังสารเคมี",
    causeTh: "สารเคมีที่ติดไฟง่าย ถังแก๊ส หรือขยะจากโรงงาน",
    smokeRiskTh: "ก๊าซพิษและไอสารเคมี (หน้ากาก N95 และผ้าชุบน้ำกันไม่ได้)",
    firstActionTh: "ปิดบ้านและปิดแอร์ที่ดึงอากาศข้างนอกทันที ถ้าต้องหนี ให้ไปด้านข้างหรือสวนทางกับทิศที่ควันลอยไป",
  },
  {
    id: "wildfire",
    linkedFireType: "wildfire_open_burn",
    nameTh: "ไฟป่า / เผาในที่โล่ง / ฝุ่น PM2.5",
    causeTh: "การเผาหญ้าหรือเศษพืช และไฟป่าช่วงหน้าแล้ง",
    smokeRiskTh: "ฝุ่น PM2.5 สูงมาก และลูกไฟปลิวไปตามลม",
    firstActionTh: "อยู่ในห้องที่ปิดสนิท เปิดเครื่องฟอกอากาศ และใส่ N95 เมื่อออกนอกบ้าน",
  },
];

export const PREPAREDNESS_CHECKLIST: readonly string[] = [
  "เลือกบ้านของคุณในเว็บนี้ไว้ก่อน จะได้เห็นทันทีว่าลมพัดควันไปทางไหน และมีไฟไหม้ใกล้บ้านไหม (ไม่ต้องสมัคร)",
  "มีหน้ากาก N95 ติดบ้านไว้สำหรับฝุ่นและควันไฟป่า แต่ถ้าเป็นควันสารเคมี ให้ปิดบ้านให้สนิท หรือหนีไปด้านข้างของทางควัน",
  "บันทึกเบอร์ฉุกเฉินไว้ในมือถือ: แจ้งไฟไหม้ 199 · ภัยพิบัติ ปภ. 1784 · เจ็บป่วยฉุกเฉิน 1669",
];
