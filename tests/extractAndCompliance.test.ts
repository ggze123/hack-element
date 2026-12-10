import { describe, expect, it } from "vitest";
import { EMERGENCY_CONTACTS, OFFICIAL_CHANNELS, PLAYBOOKS, SIGNAL_MESSAGES } from "@/data/playbooks";
import { SAMPLE_MESSAGES } from "@/data/sampleMessages";
import { THAI_GEO_DATA } from "@/data/thaiGeo";
import { assertNoForbiddenEntities, hasForbiddenEntity } from "@/lib/compliance/forbiddenGuard";
import { extractIncidentFromText } from "@/lib/extractor/extractIncident";
import {
  findNearestPlace,
  getGeoIndex,
  normalizeThaiAdminPrefix,
  resolveByCode,
  searchPlaces,
} from "@/lib/geo";

describe("compliance guard (FORBIDDEN_ENTITY_REGEX)", () => {
  it("catches forbidden company, legal, and court tokens repeatedly without stateful /g bug", () => {
    const forbiddenSamples = [
      "บริษัท เอบีซี จำกัด",
      "บจก. ทดสอบ",
      "บมจ. พลังงาน",
      "หจก. โรงงาน",
      "คดีไฟไหม้โรงงาน",
      "ฟ้องศาลปกครอง",
      "ศาลอาญากรุงเทพ",
      "Example Co., Ltd.",
      "Sample PCL",
    ];

    for (const sample of forbiddenSamples) {
      expect(hasForbiddenEntity(sample)).toBe(true);
      expect(hasForbiddenEntity(sample)).toBe(true);
      expect(() => assertNoForbiddenEntities(sample)).toThrow();
    }
  });

  it("catches obfuscated/dotted corporate forms and avoids false positives on PCL URLs or safe Thai words", () => {
    expect(hasForbiddenEntity("บ.จ.ก. ตัวอย่าง")).toBe(true);
    expect(hasForbiddenEntity("ห้างหุ้นส่วนจำกัด ตัวอย่าง")).toBe(true);
    expect(hasForbiddenEntity("Example Co Ltd")).toBe(true);
    expect(hasForbiddenEntity("Example Limited")).toBe(true);
    expect(hasForbiddenEntity("บริ\u200Bษัท ตัวอย่าง")).toBe(true);

    expect(hasForbiddenEntity("https://thunfire-pcl123.vercel.app")).toBe(false);
    expect(hasForbiddenEntity("ความเสียหายมหาศาล")).toBe(false);
    expect(hasForbiddenEntity("ไฟไหม้ศาลพระภูมิและศาลหลักเมือง")).toBe(false);
  });

  it("allows legitimate official Thai amphoes containing ศาลา / ศาลี", () => {
    expect(hasForbiddenEntity("อ.ท่าศาลา จ.นครศรีธรรมราช")).toBe(false);
    expect(hasForbiddenEntity("อ.ไพศาลี จ.นครสวรรค์")).toBe(false);
    expect(hasForbiddenEntity("อ.บางพลี จ.สมุทรปราการ")).toBe(false);
    expect(() => assertNoForbiddenEntities("อ.ท่าศาลา จ.นครศรีธรรมราช")).not.toThrow();
    expect(() => assertNoForbiddenEntities("อ.ไพศาลี จ.นครสวรรค์")).not.toThrow();
  });
});

describe("static Thai geo integrity & lookup", () => {
  it("loads exactly 77 provinces, 928 amphoes (incl. 50 Bangkok Khets), >=45 aliases, and passes Thailand BBox + compliance audit", () => {
    const geo = getGeoIndex();
    expect(THAI_GEO_DATA.provinces.length).toBe(77);
    expect(THAI_GEO_DATA.amphoes.length).toBe(928);
    expect(geo.amphoes.length).toBe(928);
    expect(geo.aliases.length).toBeGreaterThanOrEqual(45);

    const bkkKhets = geo.amphoes.filter(
      (a) => Number(a.amphoeCode) >= 1001 && Number(a.amphoeCode) <= 1050 && a.prefixTh === "เขต"
    );
    expect(bkkKhets.length).toBe(50);

    for (const place of geo.places) {
      expect(place.lat).toBeGreaterThanOrEqual(5.5);
      expect(place.lat).toBeLessThanOrEqual(20.6);
      expect(place.lng).toBeGreaterThanOrEqual(97.2);
      expect(place.lng).toBeLessThanOrEqual(105.8);
      expect(place.zip).toMatch(/^\d{5}$/);
      assertNoForbiddenEntities(place.nameTh);
      assertNoForbiddenEntities(place.provinceTh);
      assertNoForbiddenEntities(place.fullLabelTh);
    }
  });

  it("audits all static playbooks, signal messages, sample messages, contacts, and channels for forbidden entities", () => {
    for (const playbook of Object.values(PLAYBOOKS)) {
      assertNoForbiddenEntities(playbook.shortLabelTh);
      assertNoForbiddenEntities(playbook.titleTh);
      assertNoForbiddenEntities(playbook.cautionNoteTh);
      assertNoForbiddenEntities(playbook.maskGuidanceTh);
      playbook.stepsTh.forEach((step) => assertNoForbiddenEntities(step));
    }
    for (const sig of Object.values(SIGNAL_MESSAGES)) {
      assertNoForbiddenEntities(sig.labelTh);
      assertNoForbiddenEntities(sig.detailTh);
    }
    for (const sample of SAMPLE_MESSAGES) {
      expect(sample.isSyntheticSample).toBe(true);
      assertNoForbiddenEntities(sample.labelTh);
      assertNoForbiddenEntities(sample.badgeTh);
      assertNoForbiddenEntities(sample.text);
    }
    for (const contact of EMERGENCY_CONTACTS) {
      assertNoForbiddenEntities(contact.labelTh);
      assertNoForbiddenEntities(contact.roleTh);
    }
    for (const ch of OFFICIAL_CHANNELS) {
      assertNoForbiddenEntities(ch.nameTh);
      assertNoForbiddenEntities(ch.descriptionTh);
    }
  });

  it("normalizes Thai prefixes, searches amphoes/khets/aliases/zip codes, and resolves nearest place within 50 km", () => {
    expect(normalizeThaiAdminPrefix("อ.บางพลี จ.สมุทรปราการ")).toBe("บางพลี สมุทรปราการ");
    expect(normalizeThaiAdminPrefix("เขตบางนา กรุงเทพมหานคร")).toBe("บางนา กรุงเทพมหานคร");

    const bangPhli = searchPlaces("บางพลี");
    expect(bangPhli.some((p) => p.amphoeCode === "1103" && p.provinceTh === "สมุทรปราการ")).toBe(true);

    const khetBangNa = searchPlaces("เขตบางนา");
    expect(khetBangNa[0]?.amphoeCode).toBe("1047");
    expect(khetBangNa[0]?.prefixTh).toBe("เขต");

    const kingKaew = searchPlaces("กิ่งแก้ว");
    expect(kingKaew[0]?.level).toBe("alias");
    expect(kingKaew[0]?.amphoeCode).toBe("1103");

    const byZip = searchPlaces("10540");
    expect(byZip.some((p) => p.amphoeCode === "1103")).toBe(true);

    expect(resolveByCode("1103")?.nameTh).toBe("บางพลี");
    expect(resolveByCode("unknown-9999")).toBeNull();

    const nearestBkk = findNearestPlace(13.625, 100.727);
    expect(nearestBkk?.amphoeCode).toBe("1103");

    // Outside Thailand (> 50 km away, e.g., Singapore) returns null
    expect(findNearestPlace(1.3521, 103.8198)).toBeNull();
  });

  it("finds Ayutthaya capital (1401) for 'เมืองอยุธยา'/'อยุธยา' and resolves coastal GPS via public alias parent", () => {
    const geo = getGeoIndex();
    const muangAyutthaya = searchPlaces("เมืองอยุธยา", 8, geo);
    expect(muangAyutthaya[0]?.amphoeCode).toBe("1401");

    const ayutthayaList = searchPlaces("อยุธยา", 8, geo);
    expect(ayutthayaList.some((p) => p.amphoeCode === "1401")).toBe(true);

    // Coastal Laem Chabang GPS must resolve to mainland Sriracha (2007), not Koh Si Chang island (2008)
    const laemNearest = findNearestPlace(13.081, 100.916, 50, geo);
    expect(laemNearest?.amphoeCode).toBe("2007");

    // Actual coordinate on Koh Si Chang still resolves to 2008
    const kohSiChang = findNearestPlace(13.1514, 100.8089, 50, geo);
    expect(kohSiChang?.amphoeCode).toBe("2008");
  });
});

describe("deterministic LINE text extractor (Zero-Echo & Zero-LLM)", () => {
  const geo = getGeoIndex();

  it("strips raw company names and returns only allowlist fields", () => {
    const raw =
      "ด่วน!! แชร์ต่อ ไฟไหม้โกดังสารเคมี บริษัท ABC จำกัด คดีศาล แถวบางพลี ควันดำเต็มฟ้า รีบเอาผ้าชุบน้ำปิดจมูก https://fb.watch/xyz";
    const result = extractIncidentFromText(raw, geo);

    expect(result.fireType).toBe("chemical_industrial");
    expect(result.matchedPlace?.amphoeCode).toBe("1103");
    expect(result.strippedUrlCount).toBe(1);
    expect(result.needsManualLocation).toBe(false);
    expect(result.signalCodes).toContain("NO_TIMESTAMP");
    expect(result.signalCodes).toContain("CHAIN_SHARE_LANGUAGE");
    expect(result.signalCodes).toContain("NO_OFFICIAL_SOURCE");
    expect(result.signalCodes).toContain("DANGEROUS_ADVICE_SIGNAL");

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("บริษัท");
    expect(serialized).not.toContain("ABC");
    expect(serialized).not.toContain("fb.watch");
    assertNoForbiddenEntities(serialized);
  });

  it("does NOT false-match bare 'เมือง', triggers disambiguation on 'อ.เมือง' without province, and resolves with province", () => {
    const bareMuang = extractIncidentFromText("ควันหนามากในเมือง มองไม่เห็นทาง", geo);
    expect(bareMuang.matchedPlace).toBeNull();
    expect(bareMuang.needsManualLocation).toBe(true);

    const noProvMuang = extractIncidentFromText("ไฟไหม้ใหญ่แถว อ.เมือง ควันเยอะมาก https://fb.watch/example", geo);
    expect(noProvMuang.needsDisambiguation).toBe(true);
    expect(noProvMuang.signalCodes).toContain("AMBIGUOUS_LOCATION");
    expect(noProvMuang.candidatePlaces.length).toBeGreaterThan(1);

    const withProvMuang = extractIncidentFromText("ไฟไหม้ อ.เมือง จ.เชียงใหม่ ควันเยอะมาก", geo);
    expect(withProvMuang.needsDisambiguation).toBe(false);
    expect(withProvMuang.matchedPlace?.amphoeCode).toBe("5001");
    expect(withProvMuang.matchedPlace?.provinceTh).toBe("เชียงใหม่");
  });

  it("flags multi-location mentions and lets same-amphoe alias + amphoe collapse cleanly", () => {
    const multi = extractIncidentFromText("ไฟไหม้บางพลี ควันลอยถึงลาดกระบัง", geo);
    expect(multi.needsDisambiguation).toBe(true);
    expect(multi.signalCodes).toContain("MULTI_LOCATION_MENTION");
    expect(multi.candidatePlaces.map((c) => c.amphoeCode)).toEqual(
      expect.arrayContaining(["1103", "1011"])
    );

    const sameAmphoeAlias = extractIncidentFromText("ไฟไหม้กิ่งแก้ว บางพลี ควันดำมาก", geo);
    expect(sameAmphoeAlias.needsDisambiguation).toBe(false);
    expect(sameAmphoeAlias.matchedPlace?.level).toBe("alias");
    expect(sameAmphoeAlias.matchedPlace?.amphoeCode).toBe("1103");
  });

  it("maps all 6 previously mismatched industrial/wildfire aliases to their true parent amphoeCode", () => {
    expect(resolveByCode("alias:laem_chabang", geo)?.amphoeCode).toBe("2007");
    expect(resolveByCode("alias:bo_win", geo)?.amphoeCode).toBe("2007");
    expect(resolveByCode("alias:panthong_zone", geo)?.amphoeCode).toBe("2005");
    expect(resolveByCode("alias:si_maha_phot_zone", geo)?.amphoeCode).toBe("2508");
    expect(resolveByCode("alias:hin_kong", geo)?.amphoeCode).toBe("1903");
    expect(resolveByCode("alias:doi_tung", geo)?.amphoeCode).toBe("5715");

    const laemSriracha = extractIncidentFromText("ไฟไหม้โรงงานแหลมฉบัง อ.ศรีราชา", geo);
    expect(laemSriracha.needsDisambiguation).toBe(false);
    expect(laemSriracha.matchedPlace?.code).toBe("alias:laem_chabang");
    expect(laemSriracha.matchedPlace?.amphoeCode).toBe("2007");
  });

  it("detects URL-only input without fetching external network", () => {
    const urlOnly = extractIncidentFromText("https://fb.watch/abc123", geo);
    expect(urlOnly.signalCodes).toContain("URL_ONLY_INPUT");
    expect(urlOnly.needsManualLocation).toBe(true);
    expect(urlOnly.strippedUrlCount).toBe(1);
    expect(urlOnly.matchedPlace).toBeNull();
  });

  it("handles multi-platform social posts (bare short URLs, hashtags, @mentions, AM/PM timestamps, and social share cues)", () => {
    const tiktokUrlOnly = extractIncidentFromText("vt.tiktok.com/ZSabc123/", geo);
    expect(tiktokUrlOnly.signalCodes).toContain("URL_ONLY_INPUT");
    expect(tiktokUrlOnly.strippedUrlCount).toBe(1);

    const xPost = extractIncidentFromText(
      "2:30 PM @user_report ไฟไหม้โกดังสารเคมี #บางพลี ปภ. เข้าพื้นที่แล้ว ฝากแชร์ต่อด่วน x.com/user/status/123",
      geo
    );
    expect(xPost.fireType).toBe("chemical_industrial");
    expect(xPost.matchedPlace?.amphoeCode).toBe("1103");
    expect(xPost.strippedUrlCount).toBe(1);
    expect(xPost.signalCodes).toContain("HAS_TIMESTAMP");
    expect(xPost.signalCodes).toContain("HAS_OFFICIAL_SOURCE");
    expect(xPost.signalCodes).toContain("CHAIN_SHARE_LANGUAGE");
  });

  it("gives priority to chemical_industrial when both chemical and wildfire keywords appear", () => {
    const mixed = extractIncidentFromText("ไฟป่าลามติดโกดังสารเคมีแถว อ.แม่ริม จ.เชียงใหม่", geo);
    expect(mixed.fireType).toBe("chemical_industrial");
  });

  it("enforces strict HAS_TIMESTAMP (rejects vague words, accepts calendar dates/times)", () => {
    const vague = extractIncidentFromText("วันนี้เมื่อกี้ไฟไหม้ด่วนที่ อ.แม่ริม จ.เชียงใหม่", geo);
    expect(vague.signalCodes).toContain("NO_TIMESTAMP");
    expect(vague.signalCodes).not.toContain("HAS_TIMESTAMP");

    const dated = extractIncidentFromText(
      "6 ธ.ค. 14:20 น. เกิดไฟป่าและเผาโล่งบริเวณ อ.แม่ริม จ.เชียงใหม่ ปภ. กำลังเข้าพื้นที่",
      geo
    );
    expect(dated.fireType).toBe("wildfire_open_burn");
    expect(dated.signalCodes).toContain("HAS_TIMESTAMP");
    expect(dated.signalCodes).toContain("HAS_OFFICIAL_SOURCE");
    expect(dated.matchedPlace?.amphoeCode).toBe("5007");
  });

  it("flags DANGEROUS_ADVICE_SIGNAL for N95/ผ้าชุบน้ำ in chemical/ambiguous context but allows N95 in pure wildfire context", () => {
    const chemN95 = extractIncidentFromText("ไฟไหม้โรงงานสารเคมีแถวบางปู ใส่หน้ากาก N95 เดินออกไปดูได้เลย", geo);
    expect(chemN95.signalCodes).toContain("DANGEROUS_ADVICE_SIGNAL");

    const wildfireN95 = extractIncidentFromText("6 ธ.ค. 10:00 น. ไฟป่า อ.แม่ริม จ.เชียงใหม่ แนะนำใส่หน้ากาก N95", geo);
    expect(wildfireN95.fireType).toBe("wildfire_open_burn");
    expect(wildfireN95.signalCodes).not.toContain("DANGEROUS_ADVICE_SIGNAL");
  });

  it("ignores bare <=3-char Thai words like คง/สอง/พาน/ลอง unless prefixed or province-qualified", () => {
    const commonWords = extractIncidentFromText(
      "ยังคงมีควันดำสองชั่วโมงแถวสะพานลองดูพลเมืองดีแจ้งเหตุ",
      geo
    );
    expect(commonWords.matchedPlace).toBeNull();
    expect(commonWords.needsManualLocation).toBe(true);

    const explicitShort = extractIncidentFromText("ไฟป่า อ.สอง จ.แพร่ ควันหนามาก", geo);
    expect(explicitShort.needsDisambiguation).toBe(false);
    expect(explicitShort.matchedPlace?.amphoeCode).toBe("5406");

    const provinceShort = extractIncidentFromText("ไฟป่าปาย แม่ฮ่องสอน ควันเยอะ", geo);
    expect(provinceShort.needsDisambiguation).toBe(false);
    expect(provinceShort.matchedPlace?.amphoeCode).toBe("5803");
  });

  it("disambiguates duplicate amphoe names (จอมทอง across BKK/Chiang Mai, เฉลิมพระเกียรติ across 5 provinces) and no-space อ.เมือง", () => {
    const dupChomThong = extractIncidentFromText("ไฟไหม้แถว จอมทอง ควันดำมาก", geo);
    expect(dupChomThong.needsDisambiguation).toBe(true);
    expect(dupChomThong.signalCodes).toContain("AMBIGUOUS_LOCATION");
    expect(dupChomThong.candidatePlaces.map((c) => c.amphoeCode)).toEqual(
      expect.arrayContaining(["1035", "5002"])
    );

    const chiangMaiChomThong = extractIncidentFromText("ไฟไหม้ จอมทอง จ.เชียงใหม่", geo);
    expect(chiangMaiChomThong.needsDisambiguation).toBe(false);
    expect(chiangMaiChomThong.matchedPlace?.amphoeCode).toBe("5002");

    const bkkKhetChomThong = extractIncidentFromText("ไฟไหม้ เขตจอมทอง ควันดำ", geo);
    expect(bkkKhetChomThong.needsDisambiguation).toBe(false);
    expect(bkkKhetChomThong.matchedPlace?.amphoeCode).toBe("1035");

    const dupChaloem = extractIncidentFromText("ไฟป่า เฉลิมพระเกียรติ ควันเยอะ", geo);
    expect(dupChaloem.needsDisambiguation).toBe(true);
    expect(dupChaloem.candidatePlaces.length).toBeGreaterThanOrEqual(2);

    const noSpaceMuang = extractIncidentFromText("ไฟไหม้อ.เมืองควันดำมาก", geo);
    expect(noSpaceMuang.needsDisambiguation).toBe(true);
    expect(noSpaceMuang.signalCodes).toContain("AMBIGUOUS_LOCATION");
  });

  it("prevents province substring hijacking (อุทัยธานี/หนองบัวลำภู/พระนครศรีอยุธยา) and preserves cross-province plume mentions", () => {
    const uthaiThaniOnly = extractIncidentFromText("ไฟป่าที่ จ.อุทัยธานี ควันหนามาก", geo);
    expect(uthaiThaniOnly.matchedPlace).toBeNull();
    expect(uthaiThaniOnly.needsManualLocation).toBe(true);

    const nongBuaLamPhuOnly = extractIncidentFromText("ไฟป่าที่ จ.หนองบัวลำภู ควันเยอะ", geo);
    expect(nongBuaLamPhuOnly.matchedPlace).toBeNull();
    expect(nongBuaLamPhuOnly.needsManualLocation).toBe(true);

    const bangPaInAyutthaya = extractIncidentFromText(
      "6 ธ.ค. 14:00 น. ไฟไหม้โรงงาน อ.บางปะอิน จ.พระนครศรีอยุธยา",
      geo
    );
    expect(bangPaInAyutthaya.needsDisambiguation).toBe(false);
    expect(bangPaInAyutthaya.matchedPlace?.amphoeCode).toBe("1406");

    const muangAyutthaya1 = extractIncidentFromText("ไฟไหม้ อ.พระนครศรีอยุธยา จ.พระนครศรีอยุธยา", geo);
    expect(muangAyutthaya1.needsDisambiguation).toBe(false);
    expect(muangAyutthaya1.matchedPlace?.amphoeCode).toBe("1401");

    const muangAyutthaya2 = extractIncidentFromText("ไฟไหม้ อ.เมือง จ.พระนครศรีอยุธยา", geo);
    expect(muangAyutthaya2.needsDisambiguation).toBe(false);
    expect(muangAyutthaya2.matchedPlace?.amphoeCode).toBe("1401");

    const crossProvince = extractIncidentFromText(
      "ไฟไหม้โรงงานแถวกิ่งแก้ว ควันดำลอยถึงเขตลาดกระบัง กทม",
      geo
    );
    expect(crossProvince.needsDisambiguation).toBe(true);
    expect(crossProvince.signalCodes).toContain("MULTI_LOCATION_MENTION");
    expect(crossProvince.candidatePlaces.map((c) => c.code)).toEqual(
      expect.arrayContaining(["alias:kingkaew", "1011"])
    );
  });

  it("handles อ.เมือง with multiple provinces or Bangkok, avoids 5-digit quantity/common-word collisions, and rejects phone/house false signals", () => {
    const muangSamutPlusBkk = extractIncidentFromText(
      "ไฟไหม้โรงงาน อ.เมือง จ.สมุทรปราการ ควันลอยเข้า กทม",
      geo
    );
    expect(muangSamutPlusBkk.needsDisambiguation).toBe(false);
    expect(muangSamutPlusBkk.matchedPlace?.amphoeCode).toBe("1101");

    const muangBkk = extractIncidentFromText("ไฟไหม้ อ.เมือง กรุงเทพฯ", geo);
    expect(muangBkk.needsDisambiguation).toBe(true);
    expect(muangBkk.signalCodes).toContain("AMBIGUOUS_LOCATION");
    expect(muangBkk.matchedPlace).toBeNull();

    const twoMuangProvinces = extractIncidentFromText(
      "ไฟไหม้ อ.เมือง จ.สมุทรปราการ และ อ.เมือง จ.ชลบุรี",
      geo
    );
    expect(twoMuangProvinces.needsDisambiguation).toBe(true);
    expect(twoMuangProvinces.candidatePlaces.map((c) => c.amphoeCode)).toEqual(
      expect.arrayContaining(["1101", "2001"])
    );

    const baht20000 = extractIncidentFromText("ไฟไหม้โกดังเสียหาย 20000 บาท ควันดำมาก", geo);
    expect(baht20000.matchedPlace).toBeNull();
    expect(baht20000.needsManualLocation).toBe(true);

    const rai50000 = extractIncidentFromText("ไฟป่าเผาพื้นที่ 50000 ไร่ ควันเต็มฟ้า", geo);
    expect(rai50000.matchedPlace).toBeNull();
    expect(rai50000.needsManualLocation).toBe(true);

    const sangkhomWord = extractIncidentFromText("สื่อสังคมออนไลน์แชร์ข่าวไฟไหม้โกดัง ควันดำเต็มฟ้า", geo);
    expect(sangkhomWord.matchedPlace).toBeNull();
    expect(sangkhomWord.needsManualLocation).toBe(true);

    const satuekWord = extractIncidentFromText("ไฟไหม้เคสตึกแถว ควันดำมาก", geo);
    expect(satuekWord.matchedPlace).toBeNull();
    expect(satuekWord.needsManualLocation).toBe(true);

    const explicitSangkhom = extractIncidentFromText("ไฟไหม้ อ.สังคม จ.หนองคาย", geo);
    expect(explicitSangkhom.matchedPlace?.amphoeCode).toBe("4308");

    const phoneAndHouse = extractIncidentFromText(
      "ไฟไหม้บ้านเลขที่ 12/34 ซอย 5 ถนนสายหลัก โทร 081-199-0000",
      geo
    );
    expect(phoneAndHouse.signalCodes).toContain("NO_TIMESTAMP");
    expect(phoneAndHouse.signalCodes).toContain("NO_OFFICIAL_SOURCE");
    expect(phoneAndHouse.signalCodes).not.toContain("HAS_TIMESTAMP");
    expect(phoneAndHouse.signalCodes).not.toContain("HAS_OFFICIAL_SOURCE");

    const phoneOnly = extractIncidentFromText("ไฟไหม้ โทร 081-234-5678", geo);
    expect(phoneOnly.signalCodes).toContain("NO_TIMESTAMP");
    expect(phoneOnly.signalCodes).toContain("NO_OFFICIAL_SOURCE");

    // 10540 is shared by Bang Phli (1103) and Bang Sao Thong (1106) -> disambiguation includes 1103
    const zipBare = extractIncidentFromText("ไฟไหม้ 10540", geo);
    expect(zipBare.needsDisambiguation).toBe(true);
    expect(zipBare.candidatePlaces.map((c) => c.amphoeCode)).toEqual(
      expect.arrayContaining(["1103", "1106"])
    );
    const zipExplicit = extractIncidentFromText("ไฟไหม้ รหัสไปรษณีย์ 10520", geo);
    expect(zipExplicit.matchedPlace?.amphoeCode).toBe("1011");
  });

  it("preserves all 6 districts containing ตาก/เชียงใหม่ and ignores common-word province hints เลย/แพร่", () => {
    const districtsContainingProvinceName: Array<[string, string]> = [
      ["ไฟไหม้ อ.ตากใบ จ.นราธิวาส", "9602"],
      ["ไฟไหม้ป่า อ.บ้านตาก จ.ตาก", "6302"],
      ["ไฟไหม้ อ.ตากฟ้า จ.นครสวรรค์", "6012"],
      ["ไฟไหม้ อ.โพธิ์ตาก จ.หนองคาย", "4317"],
      ["ไฟไหม้ อ.คำตากล้า จ.สกลนคร", "4709"],
      ["ไฟไหม้ อ.ศรีเชียงใหม่ จ.หนองคาย", "4307"],
    ];
    for (const [msg, expectedCode] of districtsContainingProvinceName) {
      const extracted = extractIncidentFromText(msg, geo);
      expect(extracted.matchedPlace?.amphoeCode).toBe(expectedCode);
    }

    const loeiWord = extractIncidentFromText("ไฟไหม้โกดัง อ.เมือง ควันดำมากเลย", geo);
    expect(loeiWord.needsDisambiguation).toBe(true);
    expect(loeiWord.signalCodes).toContain("AMBIGUOUS_LOCATION");
    expect(loeiWord.matchedPlace).toBeNull();

    const phraeWord = extractIncidentFromText("ไฟไหม้โรงงาน อ.เมือง ควันสารเคมีแพร่กระจายไปทั่ว", geo);
    expect(phraeWord.needsDisambiguation).toBe(true);
    expect(phraeWord.signalCodes).toContain("AMBIGUOUS_LOCATION");
    expect(phraeWord.matchedPlace).toBeNull();

    const explicitLoei = extractIncidentFromText("ไฟไหม้ อ.เมือง จ.เลย ควันดำมาก", geo);
    expect(explicitLoei.needsDisambiguation).toBe(false);
    expect(explicitLoei.matchedPlace?.amphoeCode).toBe("4201");
  });
});
