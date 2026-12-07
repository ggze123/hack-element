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
  titleTh: "อัคคีภัยคืออะไร",
  leadTh:
    "อัคคีภัยคือเหตุเพลิงไหม้ที่ลุกลามเกินควบคุมจนเป็นอันตรายต่อชีวิต ทรัพย์สิน และคุณภาพอากาศ นอกจากความร้อนและเปลวไฟแล้ว “ควันไฟและก๊าซพิษ” มักเดินทางตามลมไปได้ไกลหลายกิโลเมตร ทำให้ประชาชนที่อยู่นอกจุดเกิดเหตุได้รับผลกระทบทางเดินหายใจและฝุ่น PM2.5 ได้เช่นเดียวกัน",
  smokeTruthTh:
    "ข้อเท็จจริงสำคัญ: ผู้เสียชีวิตและบาดเจ็บจากเหตุเพลิงไหม้จำนวนมากเกิดจากการสูดดมควันพิษ ก๊าซคาร์บอนมอนอกไซด์ หรือไอระเหยเคมีก่อนเห็นเปลวไฟ หน้ากาก N95 และผ้าชุบน้ำกันก๊าซพิษจากสารเคมีไม่ได้",
} as const;

export const FIRE_TYPE_COMPARISON: readonly FireTypeGuideRow[] = [
  {
    id: "building",
    linkedFireType: "ambiguous_precautionary",
    nameTh: "ไฟไหม้อาคาร / บ้านเรือน",
    causeTh: "ไฟฟ้าลัดวงจร ก๊าซหุงต้มรั่วไหล หรืออุปกรณ์ทำความร้อน",
    smokeRiskTh: "ควันหนาแน่นและก๊าซคาร์บอนมอนอกไซด์จากเฟอร์นิเจอร์และพลาสติก",
    firstActionTh: "ตัดไฟ/ปิดวาล์วแก๊ส ก้มต่ำหนีควัน ห้ามใช้ลิฟต์ และโทร 199",
  },
  {
    id: "industrial",
    linkedFireType: "chemical_industrial",
    nameTh: "ไฟไหม้โรงงาน / โกดังสารเคมี",
    causeTh: "สารไวไฟ ตัวทำละลาย ถังเก็บก๊าซ หรือกากอุตสาหกรรม",
    smokeRiskTh: "ก๊าซพิษและไอระเหยเคมี (หน้ากาก N95 และผ้าชุบน้ำกันไม่ได้)",
    firstActionTh: "ปิดบ้านและแอร์ดึงลมภายนอกทันที อพยพออกแนวขวางลม/เหนือลม",
  },
  {
    id: "wildfire",
    linkedFireType: "wildfire_open_burn",
    nameTh: "ไฟป่า / เผาในที่โล่ง / ฝุ่น PM2.5",
    causeTh: "เผาเศษวัชพืช ไฟป่าหน้าแล้ง หรือจุดความร้อนสะสมข้ามพื้นที่",
    smokeRiskTh: "ฝุ่นละเอียด PM2.5 พุ่งสูงและสะเก็ดไฟปลิวตามแนวลม",
    firstActionTh: "อยู่ในห้องปิดมิดชิด เปิดเครื่องฟอก HEPA และสวม N95 เมื่อออกนอกบ้าน",
  },
];

export const PREPAREDNESS_CHECKLIST: readonly string[] = [
  "ตั้งค่าพื้นที่บ้านในเว็บไว้ล่วงหน้า เพื่อดูทิศทางลมและจุดความร้อนรอบพื้นที่ได้ทันทีโดยไม่ต้องสมัครสมาชิก",
  "เตรียมหน้ากาก N95 สำหรับฝุ่น PM2.5 ไฟป่า และจำไว้เสมอว่ากรณีควันสารเคมีต้องใช้วิธีปิดอาคารหรืออพยพแนวขวางลม",
  "บันทึกเบอร์สายด่วนหลักติดเครื่อง: แจ้งเหตุเพลิงไหม้ 199 · ศูนย์ภัยพิบัติ ปภ. 1784 · เจ็บป่วยฉุกเฉิน 1669",
];
