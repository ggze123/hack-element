import type { FireType } from "@/data/playbooks";

export type NewsCategory = "fire" | "dust";
export type NewsEra = "live" | "archive";

export interface NewsItem {
  readonly id: string;
  readonly era: NewsEra;
  readonly category: NewsCategory;
  readonly fireType: FireType;
  readonly titleTh: string;
  readonly summaryTh: string;
  readonly detailParagraphsTh: readonly string[];
  readonly safetyLessonTh: string;
  readonly displayDateTh: string;
  readonly yearBe: number;
  readonly sortTimestampMs: number;
  readonly placeLabelTh: string;
  readonly geoCode: string | null;
  readonly sourceNameTh: string;
  readonly sourceUrl: string | null;
  readonly aiEnriched?: boolean;
  /** Posted by a partner volunteer group's admin, not taken from a news outlet. */
  readonly community?: boolean;
  /** Optional public HTTPS URLs of verified photos stored in Supabase Storage. */
  readonly imageUrls?: readonly string[];
}

export const NEWS_SEARCH_SUGGESTIONS: readonly string[] = [
  "บางพลี",
  "เชียงใหม่",
  "สารเคมี",
  "PM2.5",
  "2564",
];

/**
 * Curated, 100%-anonymized Thai fire and PM2.5 archive spanning past to present.
 * Strictly free of company names, corporate suffixes, individuals, and legal/court terms.
 */
export const CURATED_FIRE_NEWS: readonly NewsItem[] = [
  {
    id: "archive-2569-north-haze",
    era: "archive",
    category: "dust",
    fireType: "wildfire_open_burn",
    titleTh: "สรุปสถานการณ์ไฟป่าและฝุ่น PM2.5 ภาคเหนือตอนบน ช่วงฤดูหนาว–แล้ง",
    summaryTh:
      "ติดตามจุดความร้อนสะสมในพื้นที่ป่าและแนวเขาภาคเหนือ พร้อมแนวทางจัดทำห้องปลอดฝุ่นและเฝ้าระวังทิศลมในระดับอำเภอ",
    detailParagraphsTh: [
      "ช่วงปลายปีถึงฤดูร้อนของทุกปี พื้นที่ภาคเหนือตอนบนมักพบการสะสมตัวของฝุ่นละอองขนาดเล็ก PM2.5 ร่วมกับจุดความร้อนในเขตป่าและพื้นที่การเกษตร",
      "เมื่อความกดอากาศกดทับและลมอ่อน กลุ่มควันมีแนวโน้มลอยขังในแอ่งหุบเขา ทำให้ค่าฝุ่นในเขตเมืองสูงขึ้นต่อเนื่องแม้จุดไฟไหม้จะอยู่ห่างออกไปหลายสิบกิโลเมตร",
    ],
    safetyLessonTh:
      "ติดตามสัญญาณไฟไหม้จากดาวเทียมและทิศลมทุกวัน เปิดเครื่องฟอกอากาศ HEPA ภายในห้องปิดมิดชิด และสวมหน้ากาก N95 ที่แนบสนิทเมื่อจำเป็นต้องออกนอกอาคาร",
    displayDateTh: "ธ.ค. 2569",
    yearBe: 2569,
    sortTimestampMs: Date.UTC(2026, 11, 1),
    placeLabelTh: "อ.แม่ริม จ.เชียงใหม่",
    geoCode: "5007",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/571630",
  },
  {
    id: "archive-2569-bkk-pm25",
    era: "archive",
    category: "dust",
    fireType: "wildfire_open_burn",
    titleTh: "เฝ้าระวังภาวะลมนิ่งและฝุ่น PM2.5 สะสมในเขตกรุงเทพมหานครและปริมณฑล",
    summaryTh:
      "สภาพอากาศปิดและอัตราการระบายอากาศต่ำทำให้ฝุ่น PM2.5 สะสมตัวตามแนวพื้นที่เมืองและเขตรอบนอก แนะนำตรวจเช็กค่าฝุ่นพื้นหลังก่อนทำกิจกรรมกลางแจ้ง",
    detailParagraphsTh: [
      "ในช่วงเปลี่ยนผ่านฤดูกาล ลมผิวพื้นมักอ่อนกำลังลงต่ำกว่า 5 กิโลเมตรต่อชั่วโมง ส่งผลให้ฝุ่นและควันจากการเผาในที่โล่งรอบปริมณฑลและภาคการจราจรสะสมตัวได้เร็ว",
      "กลุ่มเด็กเล็ก ผู้สูงอายุ และผู้มีโรคทางเดินหายใจควรลดกิจกรรมกลางแจ้งในช่วงเช้าตรู่และช่วงค่ำที่ชั้นอากาศปิด",
    ],
    safetyLessonTh:
      "เมื่อลมนิ่งควรปิดประตูหน้าต่างในฝั่งที่รับฝุ่นจากภายนอก ใช้ระบบหมุนเวียนอากาศภายในอาคาร และตรวจสอบข้อมูลสถานีตรวจวัด Air4Thai ควบคู่กัน",
    displayDateTh: "พ.ย. 2569",
    yearBe: 2569,
    sortTimestampMs: Date.UTC(2026, 10, 15),
    placeLabelTh: "เขตลาดกระบัง กรุงเทพมหานคร",
    geoCode: "1011",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/573704",
  },
  {
    id: "archive-2568-chiangrai-smoke",
    era: "archive",
    category: "dust",
    fireType: "wildfire_open_burn",
    titleTh: "หมอกควันข้ามแดนและไฟป่าภาคเหนือตอนบน พ.ศ. 2568 ดันค่า PM2.5 พุ่งสูง",
    summaryTh:
      "เหตุไฟป่าและหมอกควันข้ามแดนในภาคเหนือตอนบนทำให้หลายอำเภอต้องเปิดศูนย์พักพิงและห้องปลอดฝุ่นสำหรับกลุ่มเปราะบาง",
    detailParagraphsTh: [
      "ในช่วงเดือนมีนาคมถึงเมษายน พ.ศ. 2568 จุดความร้อนในอนุภูมิภาคลุ่มน้ำโขงร่วมกับลมตะวันตกเฉียงใต้พัดพากลุ่มควันเข้าสู่พื้นที่ภาคเหนือตอนบนอย่างต่อเนื่อง",
      "หน่วยงานท้องถิ่นเร่งจัดตั้งห้องปลอดฝุ่นในโรงพยาบาลและโรงเรียน พร้อมประชาสัมพันธ์การใช้หน้ากาก N95 ที่ถูกวิธีแทนหน้ากากผ้า",
    ],
    safetyLessonTh:
      "หน้ากากผ้าและหน้ากากอนามัยทั่วไปไม่สามารถกรองฝุ่น PM2.5 ได้ดีเท่า N95 และควรหลีกเลี่ยงการเผาในที่โล่งทุกชนิดในช่วงวิกฤตหมอกควัน",
    displayDateTh: "มี.ค. 2568",
    yearBe: 2568,
    sortTimestampMs: Date.UTC(2025, 2, 20),
    placeLabelTh: "อ.เมืองเชียงราย จ.เชียงราย",
    geoCode: "5701",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/504135",
  },
  {
    id: "archive-2567-rayong-chem",
    era: "archive",
    category: "fire",
    fireType: "chemical_industrial",
    titleTh: "บทเรียนเหตุเพลิงไหม้โกดังเก็บกากสารเคมี อ.บ้านค่าย จ.ระยอง พ.ศ. 2567",
    summaryTh:
      "เหตุเพลิงไหม้พื้นที่เก็บสารเคมีและกากอุตสาหกรรมในจังหวัดระยอง เกิดกลุ่มควันและกลิ่นสารเคมีลอยตามทิศลมกระทบชุมชนโดยรอบ",
    detailParagraphsTh: [
      "เหตุการณ์ในเดือนเมษายน พ.ศ. 2567 แสดงให้เห็นว่าสารเคมีบางชนิดสามารถปะทุซ้ำได้แม้เปลวไฟภายนอกจะสงบลง และส่งกลิ่นไอระเหยเคมีไปไกลหลายกิโลเมตรตามแนวลม",
      "ชาวบ้านในทิศที่ลมพัดควันไปได้รับผลกระทบทั้งอาการแสบตา แสบคอ และเวียนศีรษะ จึงต้องอพยพไปด้านข้างของทิศที่ควันลอยไป เพื่อไปยังศูนย์พักพิงชั่วคราว",
    ],
    safetyLessonTh:
      "เมื่อเกิดเหตุไฟไหม้สารเคมี ห้ามวางใจแม้ไม่เห็นเปลวไฟ และอย่าใช้ผ้าชุบน้ำหรือ N95 เดินลุยควัน หากเริ่มแสบตาหรือหายใจติดขัด ให้รีบออกไปด้านข้างของทิศที่ควันลอยไปทันที",
    displayDateTh: "เม.ย. 2567",
    yearBe: 2567,
    sortTimestampMs: Date.UTC(2024, 3, 22),
    placeLabelTh: "อ.บ้านค่าย จ.ระยอง",
    geoCode: "alias:ban_khai_zone",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/339909",
  },
  {
    id: "archive-2567-ayutthaya-chem",
    era: "archive",
    category: "fire",
    fireType: "chemical_industrial",
    titleTh: "เหตุเพลิงไหม้โกดังเก็บสารเคมี อ.ภาชี จ.พระนครศรีอยุธยา พ.ศ. 2567",
    summaryTh:
      "เหตุเพลิงไหม้โกดังเก็บสารเคมีเก่าทำให้ต้องประกาศเขตเฝ้าระวังมลพิษทางอากาศและเฝ้าติดตามทิศทางลมเข้าสู่ชุมชนใกล้เคียง",
    detailParagraphsTh: [
      "ในช่วงต้นปี พ.ศ. 2567 เกิดเหตุเพลิงไหม้โกดังเก็บสารเคมีจำนวนมากในพื้นที่จังหวัดพระนครศรีอยุธยา ส่งผลให้เกิดกลุ่มควันสีดำและกลิ่นฉุนกระจายตามทิศลม",
      "เจ้าหน้าที่ดับเพลิงต้องใช้โฟมเคมีและน้ำฉีดสกัดอย่างระมัดระวังเพื่อไม่ให้เกิดปฏิกิริยาซ้ำซ้อนและป้องกันน้ำเสียไหลลงแหล่งน้ำ",
    ],
    safetyLessonTh:
      "ผู้พักอาศัยใกล้เขตโกดังเก็บสารเคมีควรปิดช่องระบายอากาศทันทีเมื่อได้กลิ่นผิดปกติ และติดตามประกาศจาก ปภ. 1784 อย่างใกล้ชิด",
    displayDateTh: "พ.ค. 2567",
    yearBe: 2567,
    sortTimestampMs: Date.UTC(2024, 4, 1),
    placeLabelTh: "อ.ภาชี จ.พระนครศรีอยุธยา",
    geoCode: "1409",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/339598",
  },
  {
    id: "archive-2566-north-pm25",
    era: "archive",
    category: "dust",
    fireType: "wildfire_open_burn",
    titleTh: "วิกฤตฝุ่น PM2.5 ภาคเหนือ พ.ศ. 2566 และจุดเปลี่ยนการทำห้องปลอดฝุ่น",
    summaryTh:
      "สถิติค่าฝุ่น PM2.5 สูงเกินเกณฑ์มาตรฐานหลายสัปดาห์ในจังหวัดเชียงใหม่ ทำให้เกิดมาตรฐานห้องปลอดฝุ่นและการตรวจทิศทางลมในระดับครัวเรือน",
    detailParagraphsTh: [
      "ช่วงต้นปี พ.ศ. 2566 พื้นที่ภาคเหนือเผชิญค่าฝุ่น PM2.5 สูงต่อเนื่องจากการเผาไหม้ในที่โล่งและสภาพอากาศแห้งแล้ง",
      "เหตุการณ์นี้ผลักดันให้ครัวเรือนและสถานศึกษาหันมาใช้เครื่องฟอกอากาศแผ่นกรอง HEPA การปิดช่องรั่วประตูหน้าต่าง และการเช็กข้อมูลดาวเทียมแบบเรียลไทม์",
    ],
    safetyLessonTh:
      "ในวันที่ฝุ่นวิกฤต การจัดทำห้องปลอดฝุ่น 1 ห้องในบ้านสำหรับเด็กและผู้สูงอายุช่วยลดปริมาณฝุ่นที่สูดดมได้มากกว่าการเปิดพัดลมระบายอากาศจากภายนอก",
    displayDateTh: "มี.ค. 2566",
    yearBe: 2566,
    sortTimestampMs: Date.UTC(2023, 2, 28),
    placeLabelTh: "อ.เมืองเชียงใหม่ จ.เชียงใหม่",
    geoCode: "5001",
    sourceNameTh: "Thai PBS Policy Watch",
    sourceUrl: "https://policywatch.thaipbs.or.th/article/environment-179",
  },
  {
    id: "archive-2566-praeksa-waste",
    era: "archive",
    category: "fire",
    fireType: "chemical_industrial",
    titleTh: "เหตุเพลิงไหม้บ่อขยะและพื้นที่กักเก็บวัสดุ อ.เมืองสมุทรปราการ พ.ศ. 2566",
    summaryTh:
      "กลุ่มควันจากการเผาไหม้พลาสติกและขยะสะสมลอยตามลมเข้าสู่ย่านที่พักอาศัย ต้องเฝ้าระวังก๊าซระคายเคืองและฝุ่นควันต่อเนื่องหลายวัน",
    detailParagraphsTh: [
      "เหตุเพลิงไหม้ในพื้นที่บ่อขยะมักใช้เวลาควบคุมหลายวันเนื่องจากเชื้อเพลิงทับถมกันลึกด้านล่าง ทำให้เกิดควันพิษจากการเผาไหม้ที่ไม่สมบูรณ์",
      "ทิศทางลมเปลี่ยนตามช่วงเวลา เช้า-เย็น กลุ่มควันจึงอาจพัดเปลี่ยนทิศเข้าหาชุมชนที่ไม่ได้อยู่ติดจุดเกิดเหตุได้",
    ],
    safetyLessonTh:
      "แม้เหตุการณ์จะอยู่อีกฝั่งของถนนหรืออีกตำบล แต่การเช็กทิศทางลมทุกชั่วโมงช่วยให้รู้ทันก่อนควันลอยเปลี่ยนทิศเข้าบ้าน",
    displayDateTh: "พ.ค. 2566",
    yearBe: 2566,
    sortTimestampMs: Date.UTC(2023, 4, 14),
    placeLabelTh: "อ.เมืองสมุทรปราการ จ.สมุทรปราการ",
    geoCode: "1101",
    sourceNameTh: "กรมป้องกันและบรรเทาสาธารณภัย (DPM Reporter)",
    sourceUrl: "https://dpmreporter.disaster.go.th/portal/disaster-news/4701",
  },
  {
    id: "archive-2564-kingkaew",
    era: "archive",
    category: "fire",
    fireType: "chemical_industrial",
    titleTh: "บทเรียนเหตุระเบิดและเพลิงไหม้สารเคมีซอยกิ่งแก้ว อ.บางพลี พ.ศ. 2564",
    summaryTh:
      "เหตุเพลิงไหม้ถังเก็บสารเคมีสไตรีนโมโนเมอร์ในเขต อ.บางพลี จ.สมุทรปราการ ต้องประกาศอพยพประชาชนรัศมี 5 กม. และเฝ้าระวังควันพิษข้ามพรมแดนจังหวัด",
    detailParagraphsTh: [
      "เช้ามืดวันที่ 5 กรกฎาคม พ.ศ. 2564 เกิดเหตุระเบิดและเพลิงไหม้รุนแรงบริเวณถังเก็บสารเคมีในเขตตำบลราชาเทวะ อำเภอบางพลี จังหวัดสมุทรปราการ",
      "แรงระเบิดสร้างความเสียหายแก่บ้านเรือนโดยรอบ และกลุ่มควันดำจากสารสไตรีนลอยตามทิศลมเข้าสู่เขตลาดกระบังและพื้นที่ใกล้เคียง ทำให้ต้องอพยพประชาชนในรัศมี 5 กิโลเมตร",
      "เหตุการณ์นี้เป็นจุดเปลี่ยนสำคัญของการแจ้งเตือนประชาชนให้อพยพไปด้านข้างหรือสวนทางกับทิศที่ควันลอยไป และการสื่อสารว่าหน้ากาก N95 และผ้าชุบน้ำไม่สามารถกันก๊าซพิษเคมีได้",
    ],
    safetyLessonTh:
      "หากพบข่าวหรือคลิปเหตุการณ์นี้ถูกนำมาวนแชร์ใหม่ในกลุ่ม LINE ให้ตรวจสอบวันที่เสมอ และจำหลักการสำคัญ: ควันสารเคมีต้องอพยพไปด้านข้างหรือสวนทางกับทิศที่ควันลอยไป อย่าพึ่งผ้าชุบน้ำ",
    displayDateTh: "ก.ค. 2564",
    yearBe: 2564,
    sortTimestampMs: Date.UTC(2021, 6, 5),
    placeLabelTh: "กิ่งแก้ว อ.บางพลี จ.สมุทรปราการ",
    geoCode: "alias:kingkaew",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/305776",
  },
  {
    id: "archive-2557-praeksa",
    era: "archive",
    category: "fire",
    fireType: "chemical_industrial",
    titleTh: "บทเรียนเหตุไฟไหม้บ่อขยะแพรกษา จ.สมุทรปราการ พ.ศ. 2557",
    summaryTh:
      "เหตุเพลิงไหม้บ่อขยะขนาดใหญ่กว่า 100 ไร่ ก่อให้เกิดหมอกควันพิษปกคลุมพื้นที่ชุมชนต่อเนื่องนานหลายวัน และประกาศเขตภัยพิบัติฉุกเฉิน",
    detailParagraphsTh: [
      "ในเดือนมีนาคม พ.ศ. 2557 เกิดเพลิงไหม้บ่อขยะขนาดใหญ่ในตำบลแพรกษา อำเภอเมืองสมุทรปราการ ส่งผลให้ควันพิษที่มีทั้งก๊าซคาร์บอนมอนอกไซด์และซัลเฟอร์ไดออกไซด์ลอยปกคลุมโรงเรียนและหมู่บ้านโดยรอบ",
      "ประชาชนจำนวนมากต้องอพยพไปอาศัยในศูนย์พักพิงชั่วคราว และกลายเป็นกรณีศึกษาเรื่องผลกระทบของควันเผาไหม้พลาสติกต่อสุขภาพระยะยาว",
    ],
    safetyLessonTh:
      "ควันจากการเผาไหม้ขยะและพลาสติกมีสารพิษปะปนสูง ห้ามสูดดมโดยตรงและควรพาเด็กเล็กและผู้สูงอายุออกจากทิศที่ลมพัดควันไปทันที",
    displayDateTh: "มี.ค. 2557",
    yearBe: 2557,
    sortTimestampMs: Date.UTC(2014, 2, 16),
    placeLabelTh: "แพรกษา อ.เมืองสมุทรปราการ จ.สมุทรปราการ",
    geoCode: "alias:phraek_sa",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/260903",
  },
  {
    id: "archive-2555-maptaphut",
    era: "archive",
    category: "fire",
    fireType: "chemical_industrial",
    titleTh: "บทเรียนเหตุระเบิดและเพลิงไหม้พื้นที่อุตสาหกรรมมาบตาพุด จ.ระยอง พ.ศ. 2555",
    summaryTh:
      "เหตุเพลิงไหม้และไอระเหยสารปิโตรเคมีในเขตนิคมอุตสาหกรรมมาบตาพุด ยกระดับระบบตรวจวัดก๊าซรั่วไหลและแผนอพยพชุมชนโดยรอบ",
    detailParagraphsTh: [
      "วันที่ 5 พฤษภาคม พ.ศ. 2555 เกิดเหตุเพลิงไหม้และระเบิดในหน่วยผลิตสารปิโตรเคมีเขตมาบตาพุด จังหวัดระยอง ส่งผลให้เกิดกลุ่มควันและไอระเหยสารเคมี",
      "เหตุการณ์นี้ผลักดันให้มีการพัฒนาระบบแจ้งเตือนภัยล่วงหน้า การซ้อมแผนอพยพชุมชน และการติดตั้งจุดตรวจวัดคุณภาพอากาศรอบพื้นที่อุตสาหกรรม",
    ],
    safetyLessonTh:
      "ชุมชนรอบเขตอุตสาหกรรมควรรู้เส้นทางอพยพที่ตั้งฉากกับทิศลมประจำถิ่น และติดตามประกาศแจ้งเตือนจากหน่วยงานรัฐโดยตรง",
    displayDateTh: "พ.ค. 2555",
    yearBe: 2555,
    sortTimestampMs: Date.UTC(2012, 4, 5),
    placeLabelTh: "มาบตาพุด อ.เมืองระยอง จ.ระยอง",
    geoCode: "alias:map_ta_phut",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/83190",
  },
  {
    id: "archive-2552-highrise-club",
    era: "archive",
    category: "fire",
    fireType: "ambiguous_precautionary",
    titleTh: "บทเรียนอัคคีภัยสถานบันเทิงและอาคารปิดทึบกรุงเทพมหานคร พ.ศ. 2552",
    summaryTh:
      "โศกนาฏกรรมคืนส่งท้ายปีเก่าที่สะท้อนความสำคัญของทางหนีไฟ ป้ายไฟฉุกเฉิน วัสดุตกแต่งไม่ลามไฟ และการควบคุมจำนวนคนในอาคารปิด",
    detailParagraphsTh: [
      "คืนวันที่ 1 มกราคม พ.ศ. 2552 เกิดเพลิงไหม้อย่างรวดเร็วภายในอาคารสถานบันเทิงที่มีประตูเข้า-ออกจำกัดและวัสดุซับเสียงติดไฟง่าย",
      "เหตุการณ์นี้นำไปสู่การบังคับใช้กฎหมายควบคุมอาคารอย่างเข้มงวดขึ้น ทั้งเรื่องทางออกฉุกเฉิน ระบบสปริงเกลอร์ และห้ามใช้วัสดุที่เกิดควันพิษรุนแรงเมื่อถูกเผาไหม้",
    ],
    safetyLessonTh:
      "ทุกครั้งที่เข้าใช้อาคารสาธารณะหรือสถานที่ปิด ให้สังเกตป้ายทางออกฉุกเฉินอย่างน้อย 2 ทิศทางไว้เสมอ และก้มต่ำหนีควันเมื่อเกิดเหตุ",
    displayDateTh: "ม.ค. 2552",
    yearBe: 2552,
    sortTimestampMs: Date.UTC(2009, 0, 1),
    placeLabelTh: "เขตวัฒนา กรุงเทพมหานคร",
    geoCode: "1039",
    sourceNameTh: "Thai PBS News",
    sourceUrl: "https://www.thaipbs.or.th/news/content/318173",
  },
  {
    id: "archive-2536-nakhonpathom",
    era: "archive",
    category: "fire",
    fireType: "ambiguous_precautionary",
    titleTh: "เหตุเพลิงไหม้โรงงานครั้งประวัติศาสตร์ จ.นครปฐม พ.ศ. 2536 (จุดกำเนิดวันความปลอดภัยฯ)",
    summaryTh:
      "อัคคีภัยครั้งร้ายแรงที่สุดครั้งหนึ่งของประเทศไทยในเขต อ.สามพราน ที่นำไปสู่การปฏิรูปกฎหมายความปลอดภัยในการทำงานและทางหนีไฟ",
    detailParagraphsTh: [
      "วันที่ 10 พฤษภาคม พ.ศ. 2536 เกิดเพลิงไหม้อาคารโรงงานขนาดใหญ่ในอำเภอสามพราน จังหวัดนครปฐม ขณะที่มีวัสดุไวไฟสะสมและทางหนีไฟถูกล็อกปิดกั้น",
      "โศกนาฏกรรมครั้งนี้ส่งผลให้ประเทศไทยกำหนดวันที่ 10 พฤษภาคมของทุกปีเป็น 'วันความปลอดภัยในการทำงานแห่งชาติ' เพื่อย้ำเตือนมาตรฐานทางหนีไฟและการซ้อมอพยพอย่างสม่ำเสมอ",
    ],
    safetyLessonTh:
      "ทางหนีไฟต้องไม่ถูกล็อกหรือวางสิ่งของกีดขวางเด็ดขาด และทุกสถานประกอบการต้องมีระบบสัญญาณเตือนภัยและแผนซ้อมอพยพที่ชัดเจน",
    displayDateTh: "พ.ค. 2536",
    yearBe: 2536,
    sortTimestampMs: Date.UTC(1993, 4, 10),
    placeLabelTh: "อ.สามพราน จ.นครปฐม",
    geoCode: "7306",
    sourceNameTh: "สำนักงานกองทุนสนับสนุนการสร้างเสริมสุขภาพ (สสส.)",
    sourceUrl: "https://happy8workplace.thaihealth.or.th/articles/154",
  },
];
