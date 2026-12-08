// Fetches every Thai subdistrict (ตำบล / แขวง) with a coordinate and writes
// scripts/raw/thai_tambons_source.json for scripts/build-thai-geo.mjs.
//
// Names and postal codes: kongvut/thai-province-data (MIT).
// Coordinates, in order of preference:
//   1. OpenGISData-Thailand subdistrict centroid (CC BY 4.0), computed from the boundary polygon
//   2. kongvut's own lat/long for the subdistrict
// A subdistrict whose coordinate is missing from both, or lies implausibly far from its
// district's centroid, is left out rather than placed somewhere wrong.
import fs from "node:fs";
import path from "node:path";

const OPENGIS_SUBDISTRICTS_URL =
  "https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/master/subdistricts.geojson";
const KONGVUT_SUBDISTRICT_URL =
  "https://raw.githubusercontent.com/kongvut/thai-province-data/refs/heads/master/api/latest/sub_district.json";

const AMPHOE_SOURCE_PATH = path.resolve(process.cwd(), "scripts/raw/thai_amphoes_source.json");
const OUTPUT_PATH = path.resolve(process.cwd(), "scripts/raw/thai_tambons_source.json");

/** The widest Thai districts reach roughly this far from their centroid. */
const MAX_PARENT_DISTANCE_KM = 70;

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isInThailand(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 5.5 && lat <= 20.6 && lng >= 97.2 && lng <= 105.8;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  return res.json();
}

async function main() {
  if (!fs.existsSync(AMPHOE_SOURCE_PATH)) {
    throw new Error(`Run scripts/fetch-raw-thai-geo.mjs first: missing ${AMPHOE_SOURCE_PATH}`);
  }
  const amphoeSource = JSON.parse(fs.readFileSync(AMPHOE_SOURCE_PATH, "utf8"));
  const amphoeByCode = new Map(amphoeSource.amphoes.map((a) => [a.code, a]));

  const [opengis, subDistrictsRaw] = await Promise.all([
    fetchJson(OPENGIS_SUBDISTRICTS_URL),
    fetchJson(KONGVUT_SUBDISTRICT_URL),
  ]);

  const opengisByCode = new Map();
  for (const feature of opengis.features) {
    const props = feature.properties;
    let code = String(props.tam_code).trim();
    // Same canonical fix as the districts: OpenGISData encodes Wiang Kao (Khon Kaen) as 4026, kongvut as 4029.
    if (code.startsWith("4026")) code = `4029${code.slice(4)}`;
    opengisByCode.set(code, props);
  }

  const tambons = [];
  const skipped = { deleted: 0, unknownAmphoe: 0, noCoordinate: 0 };
  const coordSourceCounts = { opengis: 0, kongvut: 0 };

  for (const s of subDistrictsRaw) {
    if (s.deleted_at) {
      skipped.deleted += 1;
      continue;
    }
    const code = String(s.id);
    const amphoeCode = String(s.district_id);
    if (!/^\d{6}$/.test(code) || !code.startsWith(amphoeCode)) {
      throw new Error(`Subdistrict ${code} does not start with its district code ${amphoeCode}`);
    }
    const parent = amphoeByCode.get(amphoeCode);
    if (!parent) {
      skipped.unknownAmphoe += 1;
      continue;
    }

    const isPlausible = (lat, lng) =>
      isInThailand(lat, lng) && haversineKm(lat, lng, parent.lat, parent.lng) <= MAX_PARENT_DISTANCE_KM;

    let lat = NaN;
    let lng = NaN;
    let coordSource = null;
    const og = opengisByCode.get(code);
    if (og && isPlausible(Number(og.lat), Number(og.lon))) {
      lat = Number(og.lat);
      lng = Number(og.lon);
      coordSource = "opengis";
    } else if (s.lat != null && s.long != null && isPlausible(Number(s.lat), Number(s.long))) {
      lat = Number(s.lat);
      lng = Number(s.long);
      coordSource = "kongvut";
    }
    if (!coordSource) {
      skipped.noCoordinate += 1;
      continue;
    }
    coordSourceCounts[coordSource] += 1;

    const zipStr = s.zip_code ? String(s.zip_code).padStart(5, "0") : "";
    const zip = /^\d{5}$/.test(zipStr) && zipStr !== "00000" ? zipStr : parent.zips[0];

    tambons.push({
      code,
      nameTh: s.name.th.trim(),
      amphoeCode,
      zip,
      lat: round4(lat),
      lng: round4(lng),
      coordSource,
    });
  }

  tambons.sort((a, b) => Number(a.code) - Number(b.code));

  const output = {
    sourceNote:
      "Names & postal codes: kongvut/thai-province-data (MIT). Coordinates: OpenGISData-Thailand subdistrict centroids (CC BY 4.0), falling back to kongvut lat/long.",
    generatedAtIso: new Date().toISOString(),
    stats: { tambonCount: tambons.length, coordSourceCounts, skipped },
    tambons,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  // One subdistrict per line keeps the file diffable without pretty-printing every field.
  const body = output.tambons.map((t) => `    ${JSON.stringify(t)}`).join(",\n");
  const header = JSON.stringify({ ...output, tambons: undefined }, null, 2).replace(/\n}$/, "");
  fs.writeFileSync(OUTPUT_PATH, `${header},\n  "tambons": [\n${body}\n  ]\n}\n`, "utf8");
  console.log("Wrote", OUTPUT_PATH, output.stats);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
