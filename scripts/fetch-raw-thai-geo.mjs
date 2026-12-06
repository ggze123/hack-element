import fs from "node:fs";
import path from "node:path";

const OPENGIS_DISTRICTS_URL =
  "https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/master/districts.geojson";
const KONGVUT_PROVINCE_URL =
  "https://raw.githubusercontent.com/kongvut/thai-province-data/refs/heads/master/api/latest/province.json";
const KONGVUT_DISTRICT_URL =
  "https://raw.githubusercontent.com/kongvut/thai-province-data/refs/heads/master/api/latest/district.json";
const KONGVUT_SUBDISTRICT_URL =
  "https://raw.githubusercontent.com/kongvut/thai-province-data/refs/heads/master/api/latest/sub_district.json";

const OUTPUT_PATH = path.resolve(process.cwd(), "scripts/raw/thai_amphoes_source.json");

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  return res.json();
}

async function main() {
  const [opengis, provincesRaw, districtsRaw, subDistrictsRaw] = await Promise.all([
    fetchJson(OPENGIS_DISTRICTS_URL),
    fetchJson(KONGVUT_PROVINCE_URL),
    fetchJson(KONGVUT_DISTRICT_URL),
    fetchJson(KONGVUT_SUBDISTRICT_URL),
  ]);

  const provinceMap = new Map();
  for (const p of provincesRaw) {
    if (p.deleted_at) continue;
    provinceMap.set(Number(p.id), p.name.th.trim());
  }

  const districtMap = new Map();
  for (const d of districtsRaw) {
    if (d.deleted_at) continue;
    districtMap.set(String(d.id), {
      code: String(d.id),
      nameTh: d.name.th.trim(),
      prefixTh: d.prefix?.th?.trim() || (Number(d.province_id) === 1 ? "เขต" : "อำเภอ"),
      provinceId: Number(d.province_id),
    });
  }

  const zipSetByDistrict = new Map();
  for (const s of subDistrictsRaw) {
    if (s.deleted_at || !s.zip_code) continue;
    const key = String(s.district_id);
    if (!zipSetByDistrict.has(key)) zipSetByDistrict.set(key, new Set());
    const zipStr = String(s.zip_code).padStart(5, "0");
    if (/^\d{5}$/.test(zipStr) && zipStr !== "00000") {
      zipSetByDistrict.get(key).add(zipStr);
    }
  }

  const amphoes = [];
  const seenCodes = new Set();

  for (const feature of opengis.features) {
    const props = feature.properties;
    let code = String(props.amp_code).trim();
    // Canonical mapping: OpenGISData-Thailand encodes Wiang Kao (Khon Kaen) as 4026 while kongvut uses 4029.
    if (code === "4026") {
      code = "4029";
    }
    if (seenCodes.has(code)) {
      throw new Error(`Duplicate district code detected: ${code}`);
    }
    seenCodes.add(code);

    const kongvutDist = districtMap.get(code);
    if (!kongvutDist) {
      throw new Error(`Missing district metadata in kongvut for code: ${code}`);
    }

    const provinceNameTh = provinceMap.get(kongvutDist.provinceId);
    if (!provinceNameTh) {
      throw new Error(`Missing province metadata for provinceId: ${kongvutDist.provinceId}`);
    }

    const provinceCode = String(props.pro_code).padStart(2, "0");
    const zips = new Set(zipSetByDistrict.get(code) ?? []);
    if (Array.isArray(props.postcode)) {
      for (const z of props.postcode) {
        const s = String(z).trim();
        if (/^\d{5}$/.test(s) && s !== "00000") zips.add(s);
      }
    }

    const lat = round4(Number(props.lat));
    const lng = round4(Number(props.lon));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 5.5 || lat > 20.6 || lng < 97.2 || lng > 105.8) {
      throw new Error(`Out-of-bounds coordinates for ${code}: ${lat}, ${lng}`);
    }

    if (zips.size === 0) {
      throw new Error(`No postal codes found for ${code} (${kongvutDist.nameTh})`);
    }

    amphoes.push({
      code,
      nameTh: kongvutDist.nameTh,
      prefixTh: kongvutDist.prefixTh,
      provinceCode,
      provinceTh: provinceNameTh,
      zips: Array.from(zips).sort(),
      lat,
      lng,
    });
  }

  amphoes.sort((a, b) => Number(a.code) - Number(b.code));

  const provincesByCode = new Map();
  for (const a of amphoes) {
    provincesByCode.set(a.provinceCode, a.provinceTh);
  }
  const provinces = Array.from(provincesByCode.entries())
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([code, nameTh]) => ({ code, nameTh }));

  const bkkCount = amphoes.filter((a) => Number(a.code) >= 1001 && Number(a.code) <= 1050 && a.prefixTh === "เขต").length;
  if (provinces.length !== 77 || amphoes.length !== 928 || bkkCount !== 50) {
    throw new Error(
      `Dataset assertion failed: provinces=${provinces.length}, amphoes=${amphoes.length}, bkkCount=${bkkCount}`
    );
  }

  const output = {
    sourceNote: "Joined from OpenGISData-Thailand (WGS84 centroids) + kongvut/thai-province-data (official Thai names & postal codes)",
    generatedAtIso: new Date().toISOString(),
    stats: {
      provinceCount: provinces.length,
      amphoeCount: amphoes.length,
      bangkokKhetCount: bkkCount,
    },
    provinces,
    amphoes,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2) + "\n", "utf8");
  console.log("Wrote", OUTPUT_PATH, output.stats);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
