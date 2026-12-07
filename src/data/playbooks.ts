export type FireType =
  | "chemical_industrial"
  | "wildfire_open_burn"
  | "ambiguous_precautionary";

export type MessageSignalCode =
  | "NO_TIMESTAMP"
  | "HAS_TIMESTAMP"
  | "CHAIN_SHARE_LANGUAGE"
  | "NO_OFFICIAL_SOURCE"
  | "HAS_OFFICIAL_SOURCE"
  | "URL_ONLY_INPUT"
  | "DANGEROUS_ADVICE_SIGNAL"
  | "AMBIGUOUS_LOCATION"
  | "MULTI_LOCATION_MENTION";

export interface SafetyPlaybook {
  readonly fireType: FireType;
  readonly shortLabelTh: string;
  readonly titleTh: string;
  readonly cautionNoteTh: string;
  readonly stepsTh: readonly [string, string, string];
  readonly maskGuidanceTh: string;
}

export const PLAYBOOKS: Readonly<Record<FireType, SafetyPlaybook>> = {
  chemical_industrial: {
    fireType: "chemical_industrial",
    shortLabelTh: "ไฟไหม้โรงงาน / สารเคมี",
    titleTh: "วิธีรับมือควันสารเคมี 1-2-3 (ยึดระดับระวังสูงสุด)",
    cautionNoteTh: "ก๊าซพิษจากไฟไหม้สารเคมีอันตรายต่อทางเดินหายใจและดวงตา — ห้ามประมาทแม้ไม่เห็นเปลวไฟ",
    stepsTh: [
      "1) ปิดประตู หน้าต่าง และปิดแอร์ระบบดึงลมภายนอกทันที ใช้ผ้าชุบน้ำอุดเฉพาะช่องใต้ประตูที่ลมรั่ว (ห้ามใช้ผ้าชุบน้ำปิดจมูกแล้วเดินลุยควัน)",
      "2) หน้ากาก N95 และผ้าชุบน้ำกันก๊าซพิษสารเคมีไม่ได้ ห้ามวางใจเดินออกนอกบ้านหรือเข้าไปดูเหตุการณ์",
      "3) หากเริ่มแสบตา แสบคอ เวียนหัว หรือหายใจติดขัด รีบอพยพออกแนวขวางลมหรือเหนือลมทันที และโทร ปภ. 1784",
    ],
    maskGuidanceTh: "หน้ากาก N95 กันได้เฉพาะฝุ่น PM2.5 แต่กันไอระเหยและก๊าซพิษเคมีไม่ได้",
  },
  wildfire_open_burn: {
    fireType: "wildfire_open_burn",
    shortLabelTh: "ไฟป่า / เผาในที่โล่ง",
    titleTh: "วิธีรับมือควันไฟป่าและเผาโล่ง 1-2-3",
    cautionNoteTh: "ควันไฟป่ามีฝุ่นละเอียด PM2.5 สูงและอาจมีสะเก็ดไฟปลิวตามลม",
    stepsTh: [
      "1) อยู่ในห้องที่ปิดประตูหน้าต่างมิดชิด เปิดเครื่องฟอกอากาศแผ่นกรอง HEPA (หรือแอร์ระบบหมุนเวียนภายใน) เพื่อลดฝุ่น PM2.5",
      "2) หากจำเป็นต้องออกนอกบ้าน สวมหน้ากาก N95 ที่แนบสนิทกับใบหน้า (หน้ากากผ้าและหน้ากากอนามัยกันฝุ่นควันละเอียดไม่ได้)",
      "3) เก็บวัสดุติดไฟรอบบ้าน เฝ้าระวังทิศลมทุกชั่วโมง และเตรียมอพยพทันทีหากไฟหรือสะเก็ดไฟเข้าใกล้ชุมชน",
    ],
    maskGuidanceTh: "หน้ากาก N95 ที่แนบสนิทช่วยลดฝุ่น PM2.5 จากไฟป่าและเผาโล่งได้",
  },
  ambiguous_precautionary: {
    fireType: "ambiguous_precautionary",
    shortLabelTh: "ยังไม่ทราบชนิด (ระวังขั้นสูงสุด)",
    titleTh: "วิธีรับมือเบื้องต้น 1-2-3 (ระหว่างรอข้อมูลชนิดไฟชัดเจน)",
    cautionNoteTh: "ยังไม่ยืนยันว่ามีสารเคมีร่วมด้วยหรือไม่ จึงยึดแนวทางป้องกันสูงสุดไว้ก่อน — กดสลับเป็น 'ไฟป่า' ได้หากยืนยันแล้ว",
    stepsTh: [
      "1) ปิดประตู หน้าต่าง และปิดพัดลมระบายอากาศหรือแอร์ที่ดึงอากาศจากภายนอกทันที",
      "2) หลีกเลี่ยงการออกนอกบ้านและอย่าพึ่งหน้ากากผ้าหรือ N95 เพื่อออกไปสำรวจควัน เพราะอาจมีก๊าซจากพลาสติกหรือสารเคมีปนอยู่",
      "3) ติดตามประกาศ ปภ. 1784 / 199 หากได้กลิ่นฉุน แสบตา หรือหายใจลำบาก ให้รีบออกห่างในแนวขวางลมหรือเหนือลมทันที",
    ],
    maskGuidanceTh: "จนกว่าจะยืนยันชนิดควัน ให้ถือว่า N95 และผ้าชุบน้ำอาจกันก๊าซพิษไม่ได้",
  },
};

export interface SignalDescription {
  readonly code: MessageSignalCode;
  readonly severity: "info" | "warn" | "danger";
  readonly labelTh: string;
  readonly detailTh: string;
}

export const SIGNAL_MESSAGES: Readonly<Record<MessageSignalCode, SignalDescription>> = {
  HAS_TIMESTAMP: {
    code: "HAS_TIMESTAMP",
    severity: "info",
    labelTh: "ระบุวันหรือเวลาชัดเจน",
    detailTh: "ข้อความมีวันที่หรือเวลาแบบตัวเลข แต่ควรตรวจซ้ำว่าตรงกับวันปัจจุบันก่อนแชร์ต่อ",
  },
  NO_TIMESTAMP: {
    code: "NO_TIMESTAMP",
    severity: "warn",
    labelTh: "ไม่มีวันเวลาชัดเจน",
    detailTh: "ไม่พบวันที่หรือเวลาเป็นตัวเลข — ระวังข้อความหรือคลิปเก่าถูกนำมาวนแชร์ซ้ำ",
  },
  CHAIN_SHARE_LANGUAGE: {
    code: "CHAIN_SHARE_LANGUAGE",
    severity: "warn",
    labelTh: "พบถ้อยคำเร่งให้แชร์ต่อ",
    detailTh: "มีคำลักษณะลูกโซ่ เช่น 'แชร์ต่อ' หรือ 'ส่งต่อด่วน' ควรเทียบกับประกาศ ปภ. ก่อนส่งต่อ",
  },
  HAS_OFFICIAL_SOURCE: {
    code: "HAS_OFFICIAL_SOURCE",
    severity: "info",
    labelTh: "มีการอ้างถึงหน่วยงานรัฐ/สายด่วน",
    detailTh: "ข้อความกล่าวถึงหน่วยงาน เช่น ปภ., 1784, 199, กรมควบคุมมลพิษ หรือ GISTDA (ควรเช็กประกาศจริงซ้ำ)",
  },
  NO_OFFICIAL_SOURCE: {
    code: "NO_OFFICIAL_SOURCE",
    severity: "warn",
    labelTh: "ไม่พบการอ้างอิงแหล่งข้อมูลรัฐ",
    detailTh: "ยังไม่พบชื่อหน่วยงานรัฐหรือสายด่วนยืนยันในข้อความ",
  },
  URL_ONLY_INPUT: {
    code: "URL_ONLY_INPUT",
    severity: "warn",
    labelTh: "พบเฉพาะลิงก์ข่าว (ไม่ดึงข้อมูลจากเว็บภายนอก)",
    detailTh: "เพื่อความปลอดภัยและความเร็ว กรุณาเลือกพื้นที่และประเภทไฟด้านล่างเองใน 2 แตะ หรือก๊อปข้อความข่าวมาวาง",
  },
  DANGEROUS_ADVICE_SIGNAL: {
    code: "DANGEROUS_ADVICE_SIGNAL",
    severity: "danger",
    labelTh: "เตือนคำแนะนำเสี่ยงอันตรายในข้อความ",
    detailTh: "ข้อความมีการพูดถึง 'ผ้าชุบน้ำ' หรือ 'N95' — สำหรับควันสารเคมีหรือควันไม่ทราบชนิด ผ้าชุบน้ำและ N95 กันก๊าซพิษไม่ได้",
  },
  AMBIGUOUS_LOCATION: {
    code: "AMBIGUOUS_LOCATION",
    severity: "warn",
    labelTh: "ชื่อพื้นที่ยังกำกวม",
    detailTh: "เช่น 'อ.เมือง' ที่ไม่ได้ระบุจังหวัด — กรุณากดเลือกอำเภอและจังหวัดที่ถูกต้องใน 1 แตะ",
  },
  MULTI_LOCATION_MENTION: {
    code: "MULTI_LOCATION_MENTION",
    severity: "warn",
    labelTh: "พบชื่อพื้นที่มากกว่า 1 แห่ง",
    detailTh: "ข้อความพูดถึงหลายพื้นที่ — กรุณาแตะเลือกจุดที่เกิดเหตุไฟไหม้จริง 1 แห่ง",
  },
};

export const FIRMS_BLIND_SPOT_NOTICE =
  "ดาวเทียม NASA FIRMS ผ่านไทยเป็นรอบ (ดีเลย์ราว 1–3 ชม.) และมองไม่ทะลุหลังคาโรงงานหรือเมฆหนา การไม่พบจุดความร้อนไม่ได้แปลว่าไม่มีเหตุหรือปลอดภัย";

export interface EmergencyContact {
  readonly number: string;
  readonly labelTh: string;
  readonly roleTh: string;
}

export const EMERGENCY_CONTACTS: readonly EmergencyContact[] = [
  { number: "199", labelTh: "ดับเพลิง 199", roleTh: "แจ้งเหตุไฟไหม้-กู้ภัย" },
  { number: "1784", labelTh: "ปภ. 1784", roleTh: "ศูนย์ภัยพิบัติและอพยพ" },
  { number: "1669", labelTh: "ฉุกเฉิน 1669", roleTh: "แสบตา หายใจติดขัด" },
];

export interface OfficialChannel {
  readonly id: string;
  readonly nameTh: string;
  readonly descriptionTh: string;
  readonly url: string;
}

export const OFFICIAL_CHANNELS: readonly OfficialChannel[] = [
  {
    id: "ddpm_1784",
    nameTh: "กรมป้องกันและบรรเทาสาธารณภัย (ปภ. 1784)",
    descriptionTh: "หน้าข่าวสารสาธารณภัย ประกาศแจ้งเตือน และศูนย์อพยพ ปภ. โดยตรง",
    url: "https://dpmreporter.disaster.go.th/portal/disaster-news",
  },
  {
    id: "pcd_air4thai",
    nameTh: "กรมควบคุมมลพิษ / Air4Thai",
    descriptionTh: "ค่าตรวจวัดคุณภาพอากาศจากสถานีตรวจวัดในไทย",
    url: "https://air4thai.pcd.go.th/",
  },
  {
    id: "gistda_fire",
    nameTh: "GISTDA ระบบติดตามไฟป่าและจุดความร้อน",
    descriptionTh: "แผนที่จุดความร้อนจากดาวเทียมระดับประเทศ",
    url: "https://fire.gistda.or.th/",
  },
];
