import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const SOURCE_PATH = path.resolve(process.cwd(), "scripts/raw/thai_amphoes_source.json");
const OUTPUT_PATH = path.resolve(process.cwd(), "src/data/thaiGeo.ts");
const TAMBON_SOURCE_PATH = path.resolve(process.cwd(), "scripts/raw/thai_tambons_source.json");
const TAMBON_OUTPUT_PATH = path.resolve(process.cwd(), "src/data/thaiTambons.ts");
const MAX_TAMBON_GZIPPED_BYTES = 150 * 1024;

const FORBIDDEN_ENTITY_REGEX = /บริษัท|บจก\.?|บมจ\.?|หจก\.?|คดี|ศาล(?![าี])|Co\.,?\s*Ltd|PCL/i;
const FORBIDDEN_PRIVATE_PARK_REGEX = /อมตะ|นวนคร|โรจนะ|เหมราช|ปิ่นทอง|WHA|Amata|Rojana/i;

const THAILAND_BBOX = {
  minLat: 5.5,
  maxLat: 20.6,
  minLng: 97.2,
  maxLng: 105.8,
};

const MAX_GZIPPED_BYTES = 50 * 1024;
const MAX_ALIAS_PARENT_DISTANCE_KM = 35;

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Curated 100%-public geographic corridors, subdistricts, and wildfire risk zones.
 * Strictly zero private company names or private industrial park operator brands.
 */
const PUBLIC_RISK_ZONE_ALIASES = [
  // Samut Prakan & Eastern Bangkok corridor
  ["alias:kingkaew", "กิ่งแก้ว", "1103", 13.6660, 100.7280],
  ["alias:ratchathewa", "ราชาเทวะ", "1103", 13.6790, 100.7280],
  ["alias:bang_chalong", "บางโฉลง", "1103", 13.6110, 100.7530],
  ["alias:bang_pu", "บางปู", "1101", 13.5260, 100.6550],
  ["alias:phraek_sa", "แพรกษา", "1101", 13.5530, 100.6430],
  ["alias:samrong", "สำโรง", "1101", 13.6480, 100.5970],
  ["alias:thepharak", "เทพารักษ์", "1101", 13.6310, 100.6250],
  ["alias:phra_pradaeng", "สุขสวัสดิ์-พระประแดง", "1104", 13.6580, 100.5330],
  ["alias:bang_bo_zone", "คลองด่าน", "1102", 13.5040, 100.8120],
  ["alias:bang_phli_noi", "บางพลีน้อย", "1102", 13.5750, 100.8930],
  ["alias:romklao", "ร่มเกล้า", "1011", 13.7580, 100.7470],
  ["alias:chalong_krung", "ฉลองกรุง", "1011", 13.7530, 100.7930],

  // Metro, Western & Northern Bangkok industrial corridors
  ["alias:mahachai", "มหาชัย", "7401", 13.5470, 100.2740],
  ["alias:om_noi", "อ้อมน้อย", "7402", 13.7040, 100.3210],
  ["alias:om_yai", "อ้อมใหญ่", "7306", 13.7060, 100.2780],
  ["alias:sethakit", "เศรษฐกิจ-กระทุ่มแบน", "7402", 13.6510, 100.2680],
  ["alias:bang_kradi", "บางกระดี", "1301", 13.9720, 100.5450],
  ["alias:rangsit", "รังสิต", "1303", 13.9890, 100.6180],
  ["alias:lam_luk_ka_zone", "คลองหลวง-รังสิต", "1302", 14.0620, 100.6420],
  ["alias:bang_pa_in_zone", "คลองจิก-บางปะอิน", "1406", 14.2280, 100.5960],
  ["alias:wang_noi_zone", "พยอม-วังน้อย", "1411", 14.2250, 100.7150],
  ["alias:kaeng_khoi_zone", "ทับกวาง-แก่งคอย", "1902", 14.6140, 101.0770],
  ["alias:hin_kong", "หินกอง", "1903", 14.4320, 100.8920],

  // Eastern Seaboard (Rayong / Chonburi / Chachoengsao / Prachinburi)
  ["alias:map_ta_phut", "มาบตาพุด", "2101", 12.7070, 101.1480],
  ["alias:huai_pong", "ห้วยโป่ง", "2101", 12.7120, 101.0950],
  ["alias:ban_khai_zone", "หนองบัว-บ้านค่าย", "2105", 12.8260, 101.2980],
  ["alias:pluak_daeng_zone", "ตาสิทธิ์-ปลวกแดง", "2106", 13.0250, 101.2130],
  ["alias:map_yang_phon", "มาบยางพร", "2106", 13.0050, 101.1420],
  ["alias:nikhom_phatthana_zone", "พนานิคม", "2108", 12.8740, 101.1240],
  ["alias:ban_chang_zone", "สำนักท้อน-บ้านฉาง", "2102", 12.7420, 101.0440],
  ["alias:laem_chabang", "แหลมฉบัง", "2007", 13.0810, 100.9160],
  ["alias:bo_win", "บ่อวิน", "2007", 13.0480, 101.0840],
  ["alias:don_hua_lo", "ดอนหัวฬ่อ", "2001", 13.4180, 101.0220],
  ["alias:panthong_zone", "พานทอง-บ้านเก่า", "2005", 13.4570, 101.0530],
  ["alias:bang_pakong_zone", "ท่าสะอ้าน-บางปะกง", "2404", 13.5410, 100.9850],
  ["alias:plaeng_yao_zone", "หัวสำโรง-แปลงยาว", "2409", 13.5970, 101.2960],
  ["alias:si_maha_phot_zone", "ท่าตูม-ศรีมหาโพธิ", "2508", 13.9180, 101.5520],
  ["alias:kabin_buri_zone", "หนองกี่-กบินทร์บุรี", "2502", 13.9890, 101.7240],

  // Wildfire, Mountain & Open-Burn Zones (North / Northeast / West / South)
  ["alias:doi_suthep", "ดอยสุเทพ", "5001", 18.8050, 98.9210],
  ["alias:mae_rim_zone", "แม่สา-แม่ริม", "5007", 18.9130, 98.9430],
  ["alias:chiang_dao_zone", "เชียงดาว", "5004", 19.3660, 98.9640],
  ["alias:fang_zone", "ฝาง", "5009", 19.9180, 99.2140],
  ["alias:mae_taeng_zone", "แม่แตง", "5006", 19.1220, 98.9430],
  ["alias:hang_dong_zone", "หางดง", "5015", 18.6860, 98.9180],
  ["alias:mae_sai_zone", "แม่สาย", "5709", 20.4330, 99.8820],
  ["alias:mae_chan_zone", "แม่จัน", "5707", 20.1470, 99.8530],
  ["alias:doi_tung", "ดอยตุง", "5715", 20.3260, 99.8320],
  ["alias:pai_zone", "ปาย", "5803", 19.3590, 98.4400],
  ["alias:mae_sariang_zone", "แม่สะเรียง", "5804", 18.1580, 97.9340],
  ["alias:mae_sot_zone", "แม่สอด", "6306", 16.7120, 98.5710],
  ["alias:chae_hom_zone", "แจ้ห่ม", "5206", 18.7080, 99.5610],
  ["alias:phu_kradueng", "ภูกระดึง", "4210", 16.8740, 101.8820],
  ["alias:nam_nao", "น้ำหนาว", "6709", 16.7430, 101.5730],
  ["alias:khao_yai_pak_chong", "เขาใหญ่-ปากช่อง", "3021", 14.5250, 101.3910],
  ["alias:thap_lan", "ทับลาน-นาดี", "2503", 14.1860, 101.9080],
  ["alias:kaeng_krachan", "แก่งกระจาน", "7608", 12.9050, 99.6310],
  ["alias:hat_yai_sadao", "คลองแงะ-สะเดา", "9010", 6.7260, 100.4150],
];

function checkInThailand(label, lat, lng) {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < THAILAND_BBOX.minLat ||
    lat > THAILAND_BBOX.maxLat ||
    lng < THAILAND_BBOX.minLng ||
    lng > THAILAND_BBOX.maxLng
  ) {
    throw new Error(`Coordinates outside Thailand bbox for ${label}: ${lat}, ${lng}`);
  }
}

function checkCompliance(label) {
  if (FORBIDDEN_ENTITY_REGEX.test(label) || FORBIDDEN_PRIVATE_PARK_REGEX.test(label)) {
    throw new Error(`Forbidden entity detected in geo label: ${label}`);
  }
}

function main() {
  if (!fs.existsSync(SOURCE_PATH)) {
    throw new Error(`Missing raw geo source file: ${SOURCE_PATH}`);
  }

  const raw = JSON.parse(fs.readFileSync(SOURCE_PATH, "utf8"));
  const provinceIndexByCode = new Map();
  const provinces = raw.provinces.map((p, idx) => {
    checkCompliance(p.nameTh);
    provinceIndexByCode.set(p.code, idx);
    return [p.code, p.nameTh];
  });

  const amphoeByCode = new Map();
  const amphoes = raw.amphoes.map((a) => {
    checkCompliance(a.nameTh);
    checkInThailand(`${a.code} ${a.nameTh}`, a.lat, a.lng);
    const provIdx = provinceIndexByCode.get(a.provinceCode);
    if (provIdx === undefined) {
      throw new Error(`Missing province index for ${a.provinceCode}`);
    }
    amphoeByCode.set(a.code, a);
    const isKhet = a.prefixTh === "เขต" ? 1 : 0;
    return [a.code, a.nameTh, provIdx, isKhet, a.zips.join("|"), a.lat, a.lng];
  });

  const seenAliasCodes = new Set();
  const aliases = PUBLIC_RISK_ZONE_ALIASES.map(([code, nameTh, amphoeCode, lat, lng]) => {
    if (seenAliasCodes.has(code)) {
      throw new Error(`Duplicate alias code: ${code}`);
    }
    seenAliasCodes.add(code);
    const parent = amphoeByCode.get(amphoeCode);
    if (!parent) {
      throw new Error(`Alias ${code} references unknown amphoeCode: ${amphoeCode}`);
    }
    const parentDistKm = haversineKm(lat, lng, parent.lat, parent.lng);
    if (parentDistKm > MAX_ALIAS_PARENT_DISTANCE_KM) {
      throw new Error(
        `Alias ${code} (${nameTh}) is ${parentDistKm.toFixed(1)} km away from assigned amphoe ${amphoeCode} (${parent.nameTh})`
      );
    }
    checkCompliance(nameTh);
    checkInThailand(`${code} ${nameTh}`, lat, lng);
    return [code, nameTh, amphoeCode, lat, lng];
  });

  if (provinces.length !== 77 || amphoes.length !== 928) {
    throw new Error(`Invalid counts: provinces=${provinces.length}, amphoes=${amphoes.length}`);
  }

  const content = [
    "// AUTO-GENERATED by scripts/build-thai-geo.mjs — DO NOT EDIT BY HAND.",
    "// Sources: OpenGISData-Thailand (928 district centroids) + kongvut/thai-province-data (official Thai names & postal codes).",
    'import type { ThaiGeoBundle } from "@/lib/geo/types";',
    "",
    "export const THAI_GEO_DATA: ThaiGeoBundle = {",
    `  provinces: ${JSON.stringify(provinces)},`,
    `  amphoes: ${JSON.stringify(amphoes)},`,
    `  aliases: ${JSON.stringify(aliases)},`,
    "};",
    "",
  ].join("\n");

  const gzipBytes = zlib.gzipSync(Buffer.from(content, "utf8")).byteLength;
  const rawBytes = Buffer.byteLength(content, "utf8");
  if (gzipBytes > MAX_GZIPPED_BYTES) {
    throw new Error(`Generated thaiGeo.ts gzip size (${gzipBytes} B) exceeds limit (${MAX_GZIPPED_BYTES} B)`);
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, content, "utf8");

  console.log(
    `Built src/data/thaiGeo.ts: provinces=${provinces.length}, amphoes=${amphoes.length}, aliases=${aliases.length}, rawBytes=${rawBytes}, gzipBytes=${gzipBytes} (${(gzipBytes / 1024).toFixed(1)} KB)`
  );

  buildTambons(amphoeByCode);
}

/**
 * Subdistricts ship as their own module, loaded only when someone opens a place search,
 * so the 7,000+ rows never weigh down the first page load.
 */
function buildTambons(amphoeByCode) {
  if (!fs.existsSync(TAMBON_SOURCE_PATH)) {
    throw new Error(`Missing raw tambon source file: ${TAMBON_SOURCE_PATH} (run scripts/fetch-raw-thai-tambons.mjs)`);
  }
  const raw = JSON.parse(fs.readFileSync(TAMBON_SOURCE_PATH, "utf8"));
  const seen = new Set();
  const excluded = [];
  const tambons = [];

  for (const t of raw.tambons) {
    if (seen.has(t.code)) throw new Error(`Duplicate tambon code: ${t.code}`);
    seen.add(t.code);
    if (!/^\d{6}$/.test(t.code) || t.code.slice(0, 4) !== t.amphoeCode || !amphoeByCode.has(t.amphoeCode)) {
      throw new Error(`Tambon ${t.code} has no matching amphoe ${t.amphoeCode}`);
    }
    checkInThailand(`${t.code} ${t.nameTh}`, t.lat, t.lng);
    if (!/^\d{5}$/.test(t.zip)) throw new Error(`Tambon ${t.code} has invalid zip ${t.zip}`);
    // The app refuses to share any text that trips the compliance gate (e.g. ศาลเจ้า…),
    // so a subdistrict with such a name could be picked but never shared: leave it out.
    if (FORBIDDEN_ENTITY_REGEX.test(t.nameTh) || FORBIDDEN_PRIVATE_PARK_REGEX.test(t.nameTh)) {
      excluded.push(`${t.code} ${t.nameTh}`);
      continue;
    }
    // amphoeCode is the first four digits of the code, so it is not stored again.
    tambons.push([t.code, t.nameTh, t.lat, t.lng, t.zip]);
  }

  if (tambons.length < 7000) {
    throw new Error(`Too few tambons: ${tambons.length}`);
  }

  const content = [
    "// AUTO-GENERATED by scripts/build-thai-geo.mjs — DO NOT EDIT BY HAND.",
    "// Sources: kongvut/thai-province-data (names & postal codes, MIT) + OpenGISData-Thailand (subdistrict centroids, CC BY 4.0).",
    "// Tuple: [code, nameTh, lat, lng, zip]; the amphoe code is the first four digits of the code.",
    'import type { ThaiTambonRow } from "@/lib/geo/types";',
    "",
    `export const THAI_TAMBON_ROWS: readonly ThaiTambonRow[] = ${JSON.stringify(tambons)};`,
    "",
  ].join("\n");

  const gzipBytes = zlib.gzipSync(Buffer.from(content, "utf8")).byteLength;
  if (gzipBytes > MAX_TAMBON_GZIPPED_BYTES) {
    throw new Error(`Generated thaiTambons.ts gzip size (${gzipBytes} B) exceeds limit (${MAX_TAMBON_GZIPPED_BYTES} B)`);
  }
  fs.writeFileSync(TAMBON_OUTPUT_PATH, content, "utf8");
  console.log(
    `Built src/data/thaiTambons.ts: tambons=${tambons.length}, excluded=${excluded.length} [${excluded.join(", ")}], gzipBytes=${gzipBytes} (${(gzipBytes / 1024).toFixed(1)} KB)`
  );
}

main();
