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
    titleTh: "วิธีรับมือควันสารเคมี 3 ขั้น (ระวังสูงสุด)",
    cautionNoteTh: "ควันจากสารเคมีมีก๊าซพิษ ทำร้ายปอดและดวงตาได้ แม้มองไม่เห็นไฟก็อย่าประมาท",
    stepsTh: [
      "1) ปิดประตู หน้าต่าง และปิดแอร์ที่ดึงอากาศจากข้างนอกทันที เอาผ้าชุบน้ำอุดช่องใต้ประตูที่ลมเข้า (อย่าเอาผ้าชุบน้ำปิดจมูกแล้วเดินฝ่าควัน)",
      "2) หน้ากาก N95 และผ้าชุบน้ำกันก๊าซพิษไม่ได้ อย่าออกนอกบ้าน และอย่าเข้าไปดูที่เกิดเหตุ",
      "3) ถ้าเริ่มแสบตา แสบคอ เวียนหัว หรือหายใจไม่สะดวก ให้รีบออกจากพื้นที่ โดยไปด้านข้างหรือสวนทางกับทิศที่ควันลอยไป แล้วโทร 1784",
    ],
    maskGuidanceTh: "หน้ากาก N95 กันได้แค่ฝุ่น PM2.5 กันไอหรือก๊าซพิษจากสารเคมีไม่ได้",
  },
  wildfire_open_burn: {
    fireType: "wildfire_open_burn",
    shortLabelTh: "ไฟป่า / เผาในที่โล่ง",
    titleTh: "วิธีรับมือควันไฟป่าและการเผา 3 ขั้น",
    cautionNoteTh: "ควันไฟป่ามีฝุ่น PM2.5 มาก และอาจมีลูกไฟปลิวมากับลม",
    stepsTh: [
      "1) อยู่ในห้องที่ปิดประตูหน้าต่างสนิท เปิดเครื่องฟอกอากาศ (แผ่นกรอง HEPA) หรือเปิดแอร์แบบหมุนเวียนอากาศในห้อง",
      "2) ถ้าต้องออกนอกบ้าน ใส่หน้ากาก N95 ให้แนบหน้า (หน้ากากผ้าและหน้ากากอนามัยธรรมดากันฝุ่นควันไม่ได้)",
      "3) เก็บของที่ติดไฟง่ายรอบบ้าน เช็กทิศลมทุกชั่วโมง และพร้อมออกจากบ้านทันทีถ้าไฟหรือลูกไฟเข้าใกล้ชุมชน",
    ],
    maskGuidanceTh: "หน้ากาก N95 ที่ใส่แนบหน้าช่วยกันฝุ่น PM2.5 จากไฟป่าและการเผาได้",
  },
  ambiguous_precautionary: {
    fireType: "ambiguous_precautionary",
    shortLabelTh: "ยังไม่รู้ว่าอะไรไหม้ (ระวังสูงสุด)",
    titleTh: "วิธีรับมือเบื้องต้น 3 ขั้น (ระหว่างยังไม่รู้ว่าอะไรไหม้)",
    cautionNoteTh: "ยังไม่รู้ว่ามีสารเคมีปนไหม จึงให้ระวังแบบสูงสุดไว้ก่อน ถ้ารู้แน่ว่าเป็นไฟป่า กดเปลี่ยนเป็น 'ไฟป่า' ได้",
    stepsTh: [
      "1) ปิดประตู หน้าต่าง และปิดพัดลมดูดอากาศหรือแอร์ที่ดึงอากาศจากข้างนอกทันที",
      "2) อย่าออกนอกบ้าน และอย่าใส่หน้ากากผ้าหรือ N95 ออกไปดูควัน เพราะอาจมีก๊าซจากพลาสติกหรือสารเคมีปนอยู่",
      "3) ติดตามประกาศจาก 1784 หรือ 199 ถ้าได้กลิ่นฉุน แสบตา หรือหายใจลำบาก ให้รีบออกจากพื้นที่ไปด้านข้างหรือสวนทางกับทิศที่ควันลอยไป",
    ],
    maskGuidanceTh: "จนกว่าจะรู้ว่าเป็นควันอะไร ให้คิดไว้ก่อนว่า N95 และผ้าชุบน้ำกันก๊าซพิษไม่ได้",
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
    labelTh: "มีวันเวลาชัดเจน",
    detailTh: "ข้อความบอกวันหรือเวลาไว้ ดูให้แน่ว่าเป็นวันนี้ก่อนส่งต่อ",
  },
  NO_TIMESTAMP: {
    code: "NO_TIMESTAMP",
    severity: "warn",
    labelTh: "ไม่บอกวันเวลา",
    detailTh: "ข้อความไม่มีวันที่หรือเวลา ระวังเป็นข่าวหรือคลิปเก่าที่ถูกส่งวนมาใหม่",
  },
  CHAIN_SHARE_LANGUAGE: {
    code: "CHAIN_SHARE_LANGUAGE",
    severity: "warn",
    labelTh: "มีคำเร่งให้ส่งต่อ",
    detailTh: "มีคำอย่าง 'แชร์ต่อ' หรือ 'ส่งต่อด่วน' เช็กกับประกาศของ ปภ. ก่อนส่งต่อ",
  },
  HAS_OFFICIAL_SOURCE: {
    code: "HAS_OFFICIAL_SOURCE",
    severity: "info",
    labelTh: "อ้างถึงหน่วยงานรัฐหรือสายด่วน",
    detailTh: "ข้อความพูดถึง ปภ., 1784, 199, กรมควบคุมมลพิษ หรือ GISTDA ควรเข้าไปดูประกาศจริงอีกที",
  },
  NO_OFFICIAL_SOURCE: {
    code: "NO_OFFICIAL_SOURCE",
    severity: "warn",
    labelTh: "ไม่ได้อ้างถึงหน่วยงานรัฐ",
    detailTh: "ข้อความไม่ได้บอกว่ามาจากหน่วยงานรัฐหรือสายด่วนไหน",
  },
  URL_ONLY_INPUT: {
    code: "URL_ONLY_INPUT",
    severity: "warn",
    labelTh: "มีแค่ลิงก์ข่าว",
    detailTh: "ระบบไม่เปิดลิงก์ให้ เลือกที่เกิดเหตุและประเภทไฟไหม้ด้านล่างเอง หรือคัดลอกข้อความข่าวมาวางแทน",
  },
  DANGEROUS_ADVICE_SIGNAL: {
    code: "DANGEROUS_ADVICE_SIGNAL",
    severity: "danger",
    labelTh: "มีคำแนะนำที่อาจอันตราย",
    detailTh: "ข้อความแนะนำ 'ผ้าชุบน้ำ' หรือ 'N95' แต่ถ้าเป็นควันสารเคมีหรือยังไม่รู้ว่าควันอะไร ผ้าชุบน้ำและ N95 กันก๊าซพิษไม่ได้",
  },
  AMBIGUOUS_LOCATION: {
    code: "AMBIGUOUS_LOCATION",
    severity: "warn",
    labelTh: "ชื่อสถานที่ยังไม่ชัด",
    detailTh: "เช่น 'อ.เมือง' แต่ไม่บอกจังหวัด แตะเลือกอำเภอและจังหวัดที่ถูกต้องด้านล่าง",
  },
  MULTI_LOCATION_MENTION: {
    code: "MULTI_LOCATION_MENTION",
    severity: "warn",
    labelTh: "มีหลายชื่อสถานที่",
    detailTh: "ข้อความพูดถึงหลายที่ แตะเลือกที่ที่เกิดไฟไหม้จริง 1 แห่ง",
  },
};

export const FIRMS_BLIND_SPOT_NOTICE =
  "ดาวเทียมผ่านไทยเป็นช่วง ๆ ข้อมูลช้ากว่าจริงราว 1–3 ชม. และมองไม่ทะลุหลังคาหรือเมฆหนา ถ้าดาวเทียมไม่เจอไฟไหม้ ไม่ได้แปลว่าไม่มีไฟไหม้หรือปลอดภัย";

export interface EmergencyContact {
  readonly number: string;
  readonly labelTh: string;
  readonly roleTh: string;
}

export const EMERGENCY_CONTACTS: readonly EmergencyContact[] = [
  { number: "199", labelTh: "ดับเพลิง 199", roleTh: "แจ้งไฟไหม้ ขอความช่วยเหลือ" },
  { number: "1784", labelTh: "ปภ. 1784", roleTh: "ภัยพิบัติ และการอพยพ" },
  { number: "1669", labelTh: "ฉุกเฉิน 1669", roleTh: "เจ็บป่วย แสบตา หายใจไม่สะดวก" },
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
    descriptionTh: "ประกาศเตือนภัยและจุดอพยพ",
    url: "https://dpmreporter.disaster.go.th/portal/disaster-news",
  },
  {
    id: "pcd_air4thai",
    nameTh: "กรมควบคุมมลพิษ / Air4Thai",
    descriptionTh: "ค่าฝุ่นจากเครื่องวัดจริงทั่วไทย",
    url: "https://air4thai.pcd.go.th/",
  },
  {
    id: "gistda_fire",
    nameTh: "GISTDA ระบบติดตามไฟป่าและจุดความร้อน",
    descriptionTh: "แผนที่สัญญาณไฟไหม้จากดาวเทียมทั่วประเทศ",
    url: "https://fire.gistda.or.th/",
  },
];
