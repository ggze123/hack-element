# Project Handoff Summary: ทันไฟ (`thunfire`)

> เอกสารสรุปโปรเจกต์ โครงสร้างโค้ด สถาปัตยกรรม และสถานะปัจจุบัน สำหรับส่งต่อให้ AI/ทีมงานทำต่อได้ทันที

---

## 1. ภาพรวมโปรเจกต์ (Project Overview)

* **ชื่อโปรเจกต์:** **ทันไฟ (`thunfire` · ไทฟัน)** — เว็บแอปมือถือแบบไม่ต้องล็อกอิน (Zero-login) สำหรับผู้ปกครองและผู้อยู่อาศัยใกล้โซนโรงงาน/นิคมอุตสาหกรรม หรือพื้นที่เสี่ยงไฟป่า/เผาโล่ง (Elemental Hackathon — ธาตุไฟ, กำหนดส่งงาน 10 ธ.ค. 2026 เวลา 18:00 น. ICT)
* **Tech Stack:**
  * **Framework:** Next.js 15 (`^15.2.0`, App Router, TypeScript), React 19 (`^19.0.0`)
  * **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/postcss`), shadcn/ui + Radix UI, Vaul (`drawer`), Lucide React, Motion (`^15.0.1`), Sonner, `Noto Sans Thai` (`next/font/google`)
  * **Map:** Leaflet (`^1.9.4`) โหลดแบบ lazy/client-only (`ssr: false`) ใช้ CARTO Basemaps (ไม่ใช้ `tile.openstreetmap.org`)
  * **Testing:** Vitest (`^3.0.0`) + `jsdom`
  * **Deploy Target:** Vercel

---

## 2. กฎเหล็กและข้อจำกัดสำคัญ (Hard Constraints — ห้ามละเมิด)

1. **Zero Company / Legal Entity Gate (กฎคัดออกทันที):**
   * ห้ามแสดงชื่อบริษัท โรงงาน นิคมเฉพาะเจาะจง บุคคล หรือคดีความ/ศาล ใน UI, ข้อความแชร์, Log หรือ Test Fixtures
   * บังคับตรวจด้วย `FORBIDDEN_ENTITY_REGEX` ใน [`src/lib/compliance/forbiddenGuard.ts`](src/lib/compliance/forbiddenGuard.ts) (`บริษัท`, `บจก.`, `บมจ.`, `หจก.`, `คดี`, `ศาล` ยกเว้นคำอำเภอ/ตำบลอย่าง ท่าศาลา/ไพศาลี, `Co., Ltd`, `PCL`) และ `CORPORATE_BRAND_GUARD_REGEX` ใน [`src/lib/server/geminiNewsEnricher.ts`](src/lib/server/geminiNewsEnricher.ts)
2. **Zero-PII & Zero-Echo:**
   * พิกัดบ้านเก็บใน `localStorage` เท่านั้น (key: `fire_plume_home_v1`) ไม่ส่งขึ้นเซิร์ฟเวอร์ตัวเอง และเมื่อเรียก Open-Meteo จากฝั่ง client จะปัดทศนิยมเหลือ 2 ตำแหน่ง (`coordCacheKey`)
   * ข้อความข่าว LINE ที่ผู้ใช้วางในช่องตรวจข่าว **ไม่ถูกนำไปแสดงซ้ำ (Zero-Echo)** ไม่ถูกแชร์ และไม่ถูก Log — ระบบแปลงเป็นรหัสอำเภอ/จังหวัดและข้อความมาตรฐานเท่านั้น
3. **Deterministic LINE Extractor (ไม่ใช้ LLM กับข้อความผู้ใช้):**
   * [`src/lib/extractor/extractIncident.ts`](src/lib/extractor/extractIncident.ts) ใช้ closed-vocabulary allowlist (928 อำเภอ + ชื่อจังหวัด/รหัสไปรษณีย์ + ชุดคำสำคัญ) 100% เพื่อความเร็วและกันข้อมูลหลุด
   * *หมายเหตุ:* Gemini API ถูกใช้เฉพาะฝั่ง server ใน `/api/news` (`geminiNewsEnricher.ts`) เพื่อสรุปและลบชื่อบริษัท/แบรนด์ออกจากข่าว Google News RSS เท่านั้น (และมี fallback เป็น `rss_only` อัตโนมัติ)
4. **Honest Safety Semantics:**
   * ห้ามแสดงว่า "ปลอดภัย 100%" เมื่อไม่พบจุดความร้อนจากดาวเทียม (ดาวเทียมบินเป็นรอบและมองไม่ทะลุหลังคา/เมฆ), เมื่อลมอ่อน (`< 5 km/h`), เมื่ออยู่ระยะใกล้/อำเภอเดียวกัน, หรือเมื่อ API ขัดข้อง

---

## 3. โครงสร้างไฟล์และโค้ด (Codebase Structure)

### 3.1 App Router & API Routes (`src/app/`)
* [`src/app/layout.tsx`](src/app/layout.tsx) — Root layout, โหลดฟอนต์ `Noto Sans Thai`, `MotionProvider`, และ `Toaster`
* [`src/app/page.tsx`](src/app/page.tsx) — หน้าหลัก Wrap `<AppShellClient />` ใน `<Suspense>` พร้อม `InitialShellSkeleton`
* [`src/app/dev/page.tsx`](src/app/dev/page.tsx) — หน้า Dev Simulation Sandbox (`/dev`) สามารถปิดใน production ได้ด้วย `DISABLE_DEV_SANDBOX=true`
* [`src/app/api/firms/route.ts`](src/app/api/firms/route.ts) — Proxy ดึงจุดความร้อน NASA FIRMS VIIRS ครอบคลุมประเทศไทย (`97.3,5.6,105.7,20.5`), Cache `s-maxage=600, stale-while-revalidate=1800` เฉพาะเมื่อ `firmsOk === true` (ถ้า error ส่ง `no-store`)
* [`src/app/api/news/route.ts`](src/app/api/news/route.ts) — ดึงข่าวไฟไหม้และ PM2.5 จาก Google News RSS + Enrich/Anonymize ด้วย Gemini API (cache `s-maxage=900` เมื่อใช้ Gemini สำเร็จ หรือ `s-maxage=30` เมื่อ fallback เป็น `rss_only`)
* [`src/app/api/health/route.ts`](src/app/api/health/route.ts) — ตรวจความพร้อม config (`firmsKeyConfigured`, `cartoKeyConfigured`, `geminiKeyConfigured`) แบบ `no-store`

### 3.2 UI Components (`src/components/`)
* **Core Shell & Navigation:**
  * `AppShellClient.tsx` — Shell หลักของแอป จัดการ state บ้าน, จุดเกิดเหตุ, ลม/PM2.5, FIRMS hotspots, ข่าว, Deep Link (`?t=&l=&ts=`), และแท็บหลัก 2 แท็บ (`guide`: คู่มืออัคคีภัย, `news`: ข่าวประจำวัน)
  * `ToolsMenu.tsx` — เมนูเครื่องมือ (Dropdown): เปิด `wind`, `firms`, `line_verify`, ตั้งตำแหน่งบ้าน, และปุ่มโทรฉุกเฉิน (`199`, `1784`, `1669`)
  * `ToolOverlaySheet.tsx` — แผง Overlay (ใช้ `Drawer` บนมือถือ `< 640px` และ `Dialog` บนจอใหญ่) สำหรับสลับใช้งานเครื่องมือ `wind`, `firms`, `line_verify`
  * `HomePickerModal.tsx` — เลือก/ค้นหาอำเภอ-จังหวัด หรือใช้ GPS (`navigator.geolocation`) เพื่อตั้งตำแหน่งบ้าน
* **Main Tabs & News:**
  * `FireGuidePanel.tsx` — คู่มือเข้าใจอัคคีภัยและวิธีรับมือ 1-2-3 แยกประเภทไฟ
  * `DailyNewsPanel.tsx` — รวมข่าวไฟไหม้และฝุ่น PM2.5 (ผสม Live RSS/Gemini + Curated Archive)
  * `NewsDetailSheet.tsx` — หน้าต่างอ่านรายละเอียดข่าวและกดเชื่อมต่อไปเช็กทิศลมของอำเภอนั้น
* **Plume, Map, FIRMS & LINE Verify:**
  * `VerdictAndCompass.tsx` — ป้ายสรุปสถานะความเสี่ยง (เหนือลม / ใต้ลม / ลมอ่อนควันขัง) + เข็มทิศ SVG ชี้ทิศควัน
  * `LazyPlumeMap.tsx` & `PlumeMapCanvas.tsx` — แผนที่ Leaflet แสดงตำแหน่งบ้าน, จุดเกิดเหตุ, และกรวยควัน (Wind Plume Cone)
  * `SituationFeedPanel.tsx` — รายการจุดความร้อน NASA FIRMS จัดกลุ่มระดับอำเภอแบบไม่ระบุชื่อ
  * `LazyHotspotMap.tsx` & `HotspotMapCanvas.tsx` — แผนที่ Interactive แสดงจุดความร้อน FIRMS ทั่วไทย
  * `PasteVerifyPanel.tsx` — ช่องวางข้อความข่าวจาก LINE + ปุ่มลองข้อความตัวอย่าง (`isSyntheticSample`) + ปุ่มเลือกอำเภอ/ประเภทไฟแบบ 2 แตะ
  * `PlaybookAndShare.tsx` — คู่มือเอาตัวรอด 1-2-3 (พร้อมปุ่มสลับประเภทไฟ 1 แตะ) + ปุ่มแชร์เข้า LINE (`line.me/R/msg/text/`)
* **Dev & UI Primitives:**
  * `DevSandboxClient.tsx` — UI สำหรับจำลองจุดไฟ ทิศลม ความเร็วลม และสถานะ API ที่ `/dev`
  * `MotionProvider.tsx` — Wrapper สำหรับ `motion`
  * `src/components/ui/*` — คอมโพเนนต์ shadcn/ui และ Magic UI primitives

### 3.3 Core Libraries (`src/lib/`)
* `plume/plumeEngine.ts` — สูตรคำนวณกรวยควัน: กลับด้านทิศลม `(windFrom + 180) % 360`, ระยะ Haversine, มุมกรวย (`35°` alias / `45°` amphoe), เงื่อนไขลมอ่อน `< 5 km/h`, ระยะใกล้ `< 3 km` (alias) / `< 8 km` (amphoe), รัศมีสูงสุด `15 km` (สารเคมี) / `25 km` (ไฟป่า), และการเทียบจุดความร้อน FIRMS (`evaluateAsymmetricFirms`, `evaluateHomeAmbient`, `evaluatePlumeExposure`)
* `plume/hotspotMapUtils.ts` — Helper จัดกลุ่มและคำนวณข้อมูลแผนที่จุดความร้อน
* `extractor/extractIncident.ts` — ดึงชื่ออำเภอ/จังหวัด/รหัสไปรษณีย์, ประเภทไฟ (`chemical_industrial`, `wildfire_open_burn`, `ambiguous_precautionary`), และสัญญาณข่าวลือจากข้อความ LINE
* `geo/index.ts` & `geo/types.ts` — ตัวค้นหาและ resolve พิกัดจากฐานข้อมูลภูมิศาสตร์ไทย (`thaiGeo.ts`)
* `feed/situationFeed.ts` — รวมและจัดกลุ่ม FIRMS hotspots เป็นรายการระดับอำเภอ
* `news/newsFilter.ts` — รวม, กรองหมวดหมู่/ปี, และเรียงลำดับข่าว Live + Curated
* `compliance/forbiddenGuard.ts` — ตัวตรวจคำต้องห้าม (`FORBIDDEN_ENTITY_REGEX`)
* `share/lineShare.ts` — สร้าง/อ่าน Deep Link (`?t=c|w|a&l=<code>&ts=<unix>`) และสร้างข้อความแชร์ LINE ที่ผ่าน Compliance Gate
* `storage/homeStore.ts` — อ่าน/เขียน/ล้างตำแหน่งบ้านใน `localStorage` (`fire_plume_home_v1`) พร้อม fallback เมื่อ LINE WebView บล็อก storage
* `clients/firmsClient.ts`, `clients/newsClient.ts`, `clients/openMeteo.ts` — Client-side fetchers + in-memory cache 10 นาทีสำหรับ Open-Meteo (ลม 10m + PM2.5)
* `server/firmsService.ts` — เรียก NASA FIRMS CSV API (`VIIRS_NOAA20_NRT`, `VIIRS_NOAA21_NRT`, `VIIRS_SNPP_NRT`) และแปลงเป็น `FirmsHotspot[]`
* `server/newsService.ts` — ดึง Google News RSS (fire & dust), กรอง off-topic/untrusted/legal, เรียก `geminiNewsEnricher`, และแคชผลลัพธ์
* `server/geminiNewsEnricher.ts` — เรียก Google Gemini Interactions API (`https://generativelanguage.googleapis.com/v1/interactions`) เพื่อสรุปและ anonymize ข่าว ใช้ model หลัก `gemini-4-hydrogen` และ failover อัตโนมัติไป `gemini-3.5-flash-lite` เมื่อเจอ HTTP 503 (หรือ model error)
* `dev/simPresets.ts` — Preset จำลองสถานการณ์สำหรับหน้า `/dev`

### 3.4 Data, Scripts & Tests
* `src/data/` — `thaiGeo.ts` (ข้อมูล 77 จังหวัด 928 อำเภอ), `keywords.ts`, `playbooks.ts`, `sampleMessages.ts`, `fireGuide.ts`, `fireNewsArchive.ts`
* `scripts/fetch-raw-thai-geo.mjs`, `scripts/raw/thai_amphoes_source.json` — สคริปต์เตรียมข้อมูลภูมิศาสตร์ไทย (`npm run build:geo` ใน `package.json`)
* `tests/` — 6 ไฟล์ทดสอบ (รวม 63 tests):
  * `plumeEngine.test.ts` (9 tests)
  * `devSimPresets.test.ts` (8 tests)
  * `extractAndCompliance.test.ts` (18 tests)
  * `firmsAndClients.test.ts` (9 tests)
  * `newsAndGuide.test.ts` (11 tests)
  * `homeAndShare.test.ts` (8 tests)

### 3.5 เอกสารออกแบบที่มีอยู่แล้วใน Repo
* [`README.md`](README.md) — วิธีรันโปรเจกต์และแผนผังโฟลเดอร์
* [`docs/designs/fire_plume_risk_check.md`](docs/designs/fire_plume_risk_check.md) — สรุปแนวคิดโปรเจกต์ภาษาไทยและขอบเขต V1
* [`PRODUCT.md`](PRODUCT.md) — Product brief, principles, accessibility & constraints
* [`DESIGN.md`](DESIGN.md) — Design system & visual guidelines
* [`docs/designs/fire_plume_risk_check_design.md`](docs/designs/fire_plume_risk_check_design.md) — Technical architecture specification

---

## 4. Environment Variables & Commands

ดูตัวอย่างใน [`.env.example`](.env.example):
* `FIRMS_MAP_KEY` — Server-only NASA FIRMS API key (ห้ามใส่ `NEXT_PUBLIC_`)
* `NEXT_PUBLIC_CARTO_API_KEY` — Client-side CARTO Basemaps key (ควรตั้ง HTTP Referer restriction)
* `GEMINI_API_KEY` — Server-only Google Gemini API key สำหรับ `/api/news` (optional — ถ้าไม่ใส่จะ fallback เป็น `rss_only`)
* `GEMINI_MODEL` — Optional override (default: `gemini-4-hydrogen`)
* `DISABLE_DEV_SANDBOX` — ตั้งเป็น `"true"` เพื่อปิดหน้า `/dev` ใน production

คำสั่งหลัก:
* `npm run dev` — รัน dev server
* `npm run build` / `npm start` — Build และรัน production
* `npm test` — รัน Vitest (`vitest run`)
* `npm run lint` — รัน Next.js ESLint
* `npx tsc --noEmit` — ตรวจ TypeScript types

---

## 5. สถานะล่าสุด (Verified State)

* **Recent Git Commits:**
  * `eafbc6c` fix: default Gemini enricher to gemini-4-hydrogen with 503 failover
  * `9d53930` fix: migrate Gemini news enricher to Interactions API with gemini-3.5-flash-lite
  * `6512216` feat: add Gemini AI news summarization and verified direct archive URLs
  * `04694a8` chore: rename English brand name to thunfire
  * `197b619` fix: resolve mobile drawer/compass/map bugs and add interactive FIRMS hotspot map
  * `efb9f6a` feat: redesign ThanFai as Indexed Pocket Emergency Compendium with daily news archive and tools menu
  * `2912898` feat: implement ThanFai Ember Glass web app with wind plume, FIRMS feed, and LINE screening
* **Verification ล่าสุด (ณ วันที่ 8 ธ.ค. 2026):**
  * `npm test`: **6/6 test files ผ่านทั้งหมด (63/63 tests)**
  * `npx tsc --noEmit`: **ผ่าน (0 errors)**

---

## 6. งานที่ยังเหลือ / สิ่งที่ควรทำต่อ (Next Steps for Claude)

1. **ตรวจ Production Build & Lint:** รัน `npm run lint` และ `npm run build` เพื่อเช็กว่าไม่มี warning/error ก่อน deploy
2. **Deploy & Config บน Vercel:** ตรวจสอบ env vars (`FIRMS_MAP_KEY`, `NEXT_PUBLIC_CARTO_API_KEY`, `GEMINI_API_KEY`, `DISABLE_DEV_SANDBOX`) และทดสอบ `/api/health`, `/api/firms`, `/api/news` บน URL จริง
3. **Real-User Testing (30% ของคะแนน Hackathon):** นำเว็บจริงไปทดสอบกับผู้ใช้ภายนอกทีมอย่างน้อย 3–5 คน (8–9 ธ.ค. 2026) แบบไม่บอกวิธีใช้ จับเวลา 60 วินาที แล้วนำจุดติดขัดมาปรับแก้
4. **เตรียมอัดคลิปส่งงาน 3 นาที:** ให้ทันกำหนดส่ง **พฤ. 10 ธ.ค. 2026 เวลา 18:00 น.** (รวมถึงสรุปแผนพัฒนาต่อ 4 สัปดาห์ตามที่ระบุใน `README.md`)
