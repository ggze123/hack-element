# Project Handoff: ทันไฟ (`thunfire`)

> เอกสารส่งต่องานฉบับละเอียด สำหรับ AI agent / ทีมที่จะทำต่อ (เช่น Antigravity)
> อัปเดตล่าสุด: **9 ธ.ค. 2026** · commit ล่าสุดบน `main`: `9d2720c` (push ขึ้น `origin/main` แล้ว, working tree สะอาด)
> กำหนดส่ง Hackathon: **พฤ. 10 ธ.ค. 2026 เวลา 18:00 น. (ICT)**

อ่านเรียงตามนี้: §1 ภาพรวม → §2 กฎเหล็ก (ห้ามละเมิด) → §3 ฟีเจอร์ปัจจุบัน → §4 สถาปัตยกรรม/ไฟล์ → §5 ประวัติงานทั้งหมด → §6 สถานะที่ตรวจแล้ว → §7 งานค้าง/จุดที่ควรระวัง

---

## 1. ภาพรวมโปรเจกต์

**ทันไฟ (`thunfire`, คำผวน "ไทฟัน")** — เว็บแอปมือถือ ไม่ต้องล็อกอิน ช่วยผู้ปกครองและผู้อยู่อาศัยไทยเช็กภายใน 60 วินาทีว่า **ควันไฟไหม้ (โรงงาน/ไฟป่า/เผาโล่ง) กำลังลอยมาทางบ้านหรือไม่** พร้อมดูข่าวไฟไหม้/ฝุ่น PM2.5 คัดกรองข้อความข่าวลือจาก LINE และคู่มือรับมือ 1-2-3 — ผลงาน Elemental Hackathon (ธาตุไฟ)

ผู้ใช้หลัก: คนอายุ 18–60 เปิดจากมือถือและ LINE In-App WebView ทั้งกลางแดดและกลางคืน → ภาษาไทยต้อง **เรียบง่าย ไม่ใช้ศัพท์เทคนิค**

### Tech stack (ของจริงตาม `package.json`)
| ส่วน | ใช้อะไร |
| --- | --- |
| Framework | Next.js `^15.2.0` (App Router, TypeScript), React 19 |
| Styling | Tailwind CSS v4 (`@tailwindcss/postcss`), shadcn/ui + Radix (`radix-ui`), Vaul (drawer), `tw-animate-css` |
| Theme | `next-themes` — **ค่าเริ่มต้นเป็นโหมดสว่าง** (`defaultTheme="light"`), มีโหมดมืด |
| ฟอนต์ | **IBM Plex Sans Thai** (`next/font/google`, ตัวแปร `--font-plex-thai`) — *ไม่ใช่ Noto Sans Thai แล้ว แม้ `PRODUCT.md`/`DESIGN.md` บางส่วนยังเขียนแบบเดิม* |
| Animation | `motion` (Framer Motion v12+ API), View Transitions API |
| Icons | Lucide React (ห้ามใช้ emoji เป็นไอคอน) |
| แผนที่ | Leaflet `^1.9.4` โหลดแบบ client-only/lazy, tile จาก CARTO (ไม่ใช้ `tile.openstreetmap.org`) |
| Toast | Sonner |
| Storage ฝั่ง server | `@vercel/blob` (private store) |
| Scheduled job | `@vercel/schedules` + `vercel.json` |
| AI | Google Gemini (Interactions API) — ใช้ **เฉพาะฝั่ง server เพื่อสรุปข่าว RSS** เท่านั้น |
| Test | Vitest 3 + jsdom |
| Deploy | Vercel (`metadataBase` = `https://thunfire.vercel.app`) |
| Repo | `https://github.com/ggze123/hack-element` (branch หลัก `main`) |

### คำสั่ง
```bash
npm install
cp .env.example .env.local
npm run dev          # dev server :3000 (มี .claude/launch.json ชื่อ thunfire-dev)
npm test             # vitest run
npx tsc --noEmit     # type check
npm run lint
npm run build
npm run build:geo    # สร้าง src/data/thaiGeo.ts + thaiTambons.ts ใหม่จาก scripts/raw/
```

---

## 2. กฎเหล็ก (Hard Constraints — ห้ามละเมิด ไม่งั้นโดนตัดสิทธิ์)

1. **ห้ามมีชื่อบริษัท/โรงงาน/นิคมเฉพาะ/บุคคล/คดีความ/ศาล** ทุกที่: UI, ข้อความแชร์, รูปแชร์, log, test fixtures, ข้อมูลข่าว
   - ตัวตรวจ: `FORBIDDEN_ENTITY_REGEX` ใน `src/lib/compliance/forbiddenGuard.ts` (บริษัท, บจก., บมจ., หจก., คดี, ศาล — ยกเว้นชื่อพื้นที่อย่าง ท่าศาลา/ไพศาลี, Co., Ltd, PCL)
   - ข่าว: `CORPORATE_BRAND_GUARD_REGEX` (`geminiNewsEnricher.ts`), `COURT_LEGAL_GUARD_REGEX` (`newsService.ts`), `CORPORATE_BRAND_REGEX` (`communityPost.ts`)
   - ตำบล 9 แห่งที่ชื่อชนตัวกรอง (เช่น ศาลเจ้าพ่อเสือ) **ถูกตัดออกจากข้อมูล** โดยตั้งใจ
2. **Zero-PII / Zero-Echo**
   - ตำแหน่งบ้านเก็บใน `localStorage` เท่านั้น (`fire_plume_home_v1`), ไม่ส่งเข้า server ของเรา; ตอนเรียก Open-Meteo จาก client ปัดพิกัดเหลือ 2 ตำแหน่งทศนิยม
   - ข้อความ LINE ที่ผู้ใช้วางเพื่อตรวจ **ไม่ถูกแสดงซ้ำ ไม่แชร์ ไม่ log** — แปลงเป็นรหัสอำเภอ + ประเภทไฟเท่านั้น
   - โพสต์จากกลุ่มพาร์ทเนอร์ (`/submit`, Facebook webhook) ต้องลบเบอร์โทร อีเมล LINE ID @mention บ้านเลขที่ ลิงก์อื่น ออกก่อนเก็บ
3. **ไม่ใช้ LLM กับข้อความของผู้ใช้** — ตัวสกัดข้อความ LINE (`extractIncident.ts`) เป็น deterministic allowlist ล้วน; Gemini ใช้แค่สรุปข่าวจาก Google News RSS ฝั่ง server
4. **ห้ามบอกว่า "ปลอดภัย"** — ไม่เจอจุดไฟจากดาวเทียมไม่ได้แปลว่าปลอดภัย (ดาวเทียมผ่านเป็นรอบ มองทะลุเมฆ/หลังคาไม่ได้), ลมอ่อน `< 5 km/h`, อยู่ใกล้มาก, หรือ API ล่ม → ต้องเตือนให้ระวัง
   - ถ้าฟีดดาวเทียมล้ม ระดับความเสี่ยงต้องเป็น "ยังบอกไม่ได้" ไม่ใช่ "ต่ำ" (`summarizeHomeRisk(..., { hotspotDataOk: false })`)
   - ห้ามเคลมตัวเลข "100%"
5. **ภาษา**: ใช้ "ไฟไหม้" ไม่ใช่ "ไฟ" เฉย ๆ (จะถูกอ่านเป็นไฟฟ้า), จุดจากดาวเทียมเรียก **"สัญญาณไฟไหม้"** (ไม่ใช่ "จุดความร้อน"), ห้ามศัพท์อย่าง ใต้ลม/เหนือลม/FRP/NASA FIRMS/พิกัด/รัศมี ในข้อความที่ผู้ใช้เห็น
6. **ห้ามแต่งผลทดสอบผู้ใช้จริงหรือคำพูดผู้ใช้** (ยังไม่ได้ทดสอบกับผู้ใช้จริง — ดู §7)
7. **Accessibility**: เริ่มที่ 360px, ตัวอักษรพื้นฐาน 16px, ปุ่มแตะ ≥ 44px, contrast ≥ 4.5:1, สีไม่ใช่สัญญาณเดียว, ทุก animation ต้องปิดได้ด้วย `prefers-reduced-motion`

---

## 3. ฟีเจอร์ที่มีอยู่ตอนนี้ (มุมมองผู้ใช้)

### 3.1 หน้าหลัก `/` — 4 แท็บล่าง (floating bottom nav)
| แท็บ | id | เนื้อหา |
| --- | --- | --- |
| **บ้านฉัน** | `home` | การ์ดความเสี่ยง (Risk Hero) มาตรวัด 4 ขั้น: ต่ำ / เฝ้าระวัง / ระวังมาก / สูง (+ "ยังบอกไม่ได้"), แถวตัวเลข (ลม, PM2.5, จำนวนสัญญาณไฟไหม้ใกล้บ้าน), กราฟ PM2.5 24 ชม., แผนที่กรวยควัน, คู่มือรับมือ 1-2-3, ปุ่มแชร์ |
| **แผนที่** | `map` | แผนที่สัญญาณไฟไหม้ทั่วไทยอย่างเดียว (เอา list รายอำเภอออกแล้ว) + legend: จุดแดงทึบ = ใหม่, วงแหวนส้มกลวง = เก่ากว่า, ระบุว่าคือ "ความร้อนที่ดาวเทียมจับได้ ไม่ใช่ไฟที่ยืนยันแล้ว" |
| **ข่าว** | `news` | หัวข้อ "ข่าวสาร" — ข่าว live (AI สรุป) + ข่าวคัดสรร + โพสต์จากกลุ่มพาร์ทเนอร์ แบ่งหน้า **ละ 7 รายการ** ด้วย pager แถบเดียว (ก่อนหน้า · หน้า X จาก Y · ถัดไป) |
| **คู่มือ** | `guide` | คู่มือเข้าใจอัคคีภัยแยกประเภทไฟ |

ส่วนประกอบอื่นในหน้าหลัก:
- **Header**: โลโก้ ท (BrandMark), pill ชื่อสถานที่ (กดเปลี่ยนบ้าน), ปุ่มสลับธีม
- **เลือกบ้าน** (`HomePickerModal`): ค้นหา **อำเภอ 928 + ตำบล/แขวง 7,352** + โซนที่ตั้งชื่อ, ไฮไลต์คำที่ตรง, สถานที่ล่าสุด (5 รายการ, `thunfire_recent_places_v1`), ใช้ GPS ได้
- **เครื่องมือ** (`ToolsMenu` + `ToolOverlaySheet`): ดูทิศลม, สัญญาณไฟไหม้, ตรวจข้อความ LINE, เบอร์ฉุกเฉิน 199 / 1784 / 1669 (Drawer บนมือถือ, Dialog บนจอใหญ่)
- **ตรวจข้อความ LINE** (`PasteVerifyPanel`): วางข้อความ → ดึงอำเภอ/ประเภทไฟ/สัญญาณข่าวลือ, มีข้อความตัวอย่างที่ติดป้ายว่าสังเคราะห์, ทางเลือก 2 แตะ (พื้นที่ + ประเภทไฟ)
- **แชร์สถานะ** (`ShareStatusDialog`): สร้าง **การ์ด PNG บนเครื่อง** (เลือกซ่อนชื่ออำเภอได้), บันทึกรูป, แชร์ข้อความเข้า LINE (`line.me/R/msg/text/`), deep link `?t=c|w|a&l=<code>&ts=<unix>`
- **Banner สถานะข้อมูล** (`DataFreshnessBanner`): ออฟไลน์ / ข้อมูลเก่า / โหลดไม่ได้ + skeleton ตอนโหลด
- **Motion**: ปุ่มยุบตอนกด+เด้งกลับ, ปุ่มหลักมี ripple, highlight แท็บเลื่อนตาม, ข่าว fade-up ทีละอัน, สลับธีมแบบวงกลมกระจาย (View Transitions), ตัวเลขนับขึ้น, สลับแท็บแบบ blur-fade — **ปิดทั้งหมดเมื่อ reduced-motion**
- **OG image** (`opengraph-image.tsx`): การ์ดใหญ่เวลาแชร์ลิงก์ใน LINE/Messenger/X

### 3.2 หน้าอื่น
| Route | ทำอะไร |
| --- | --- |
| `/demo` | รันแอปจริงด้วยข้อมูลจำลอง 6 สถานการณ์: `smoke_toward_home`, `near_calm`, `smoke_away`, `far_only`, `many_fires`, `outage` — **ไม่แตะบ้านที่บันทึกไว้** และสิ่งที่แชร์จากเดโมจะติดป้าย "จำลอง" (เหมาะกับการอัดคลิปส่งงาน) |
| `/dev` | Sandbox จำลองจุดไฟ/ลม/สถานะ API สำหรับ dev — ปิดด้วย `DISABLE_DEV_SANDBOX=true` |
| `/submit` | แอดมินกลุ่มพาร์ทเนอร์ ("กลุ่มอาสาเฝ้าระวังไฟ") วางโพสต์ + ลิงก์ Facebook (ไม่บังคับ) พร้อมรหัส `COMMUNITY_SUBMIT_CODE` → ลบข้อมูลส่วนตัว, ปฏิเสธถ้ามีชื่อบริษัท/คดี, ตรวจหาอำเภอ, เก็บใน Blob, แสดงในแท็บข่าวพร้อมเครดิตกลุ่ม; ลบโพสต์ได้ |

### 3.3 API routes
| Route | รายละเอียด |
| --- | --- |
| `GET /api/firms` | proxy NASA FIRMS VIIRS (NOAA20/NOAA21/SNPP) bbox ไทย `97.3,5.6,105.7,20.5`, **ดึงช่วง 2 วัน** แล้วกรองเหลือ 24 ชม. (กันช่วงเช้าไทยที่วันที่ UTC ใหม่ยังไม่มีข้อมูล), cache `s-maxage=600, swr=1800` เฉพาะตอนสำเร็จ |
| `GET /api/news` | เสิร์ฟ snapshot จาก Blob ทันที (`aiMode`: `gemini` ≤ 2 ชม., `gemini_cached` ≤ 24 ชม.) ถ้าไม่มี snapshot ใช้ได้ → ดึงสด RSS + Gemini, ถ้า Gemini ล้ม → ใช้สรุป AI เดิมของข่าวเดียวกัน หรือ `rss_only` |
| `POST /api/news/refresh` | **private scheduled function** (Vercel Schedules ทุก 30 นาที, `vercel.json`) — ดึง RSS → ส่ง Gemini ทีละ batch 8 ข่าว, retry สูงสุด 3 ครั้ง ห่าง 20 วินาที, งบเวลา 200 วินาที, เขียน `news/latest.json` เฉพาะเมื่อสำเร็จ (ไม่ทับ snapshot ดีอันเก่าถ้าล้ม) |
| `GET/POST/DELETE /api/community` | อ่าน/โพสต์/ลบโพสต์กลุ่มพาร์ทเนอร์ (เทียบรหัสแบบ constant-time; ไม่ตั้งรหัส = ปิด) เก็บที่ `community/posts.json` สูงสุด 60 รายการ / 30 วัน |
| `GET/POST /api/facebook/webhook` | รับ webhook จาก Facebook **Page** (ไม่ใช่ Group — Meta ปิด Groups API ปี 2024): ตรวจลายเซ็น App Secret, รับเฉพาะโพสต์ของเพจใน `FACEBOOK_PAGE_IDS`, ผ่านตัวกรองเดียวกับ `/submit`, แก้ไข = แทนที่, ซ่อน/ลบ = เอาลง; body ≤ 256 KB. วิธีตั้งค่า: `docs/facebook-page-webhook.md` |
| `GET /api/health` | บอกว่า key ไหนตั้งแล้ว (`no-store`) |

---

## 4. สถาปัตยกรรมและไฟล์สำคัญ

```
src/
  app/
    layout.tsx            ฟอนต์ Plex Thai, ThemeProvider, MotionProvider, PressFeedback, Toaster, metadata/OG
    page.tsx              <AppShellClient/> ใน Suspense
    demo/ dev/ submit/    หน้าเสริม (ดู §3.2)
    opengraph-image.tsx   รูป OG
    api/                  firms, news, news/refresh, community, facebook/webhook, health
  components/
    AppShellClient.tsx    ศูนย์กลาง state ทั้งหมด: บ้าน, ลม/PM2.5, FIRMS, ข่าว, deep link, แท็บ, demo mode
    BottomNav, TabTransition, HomeStatusPanel, HomeRiskHero, Pm25TrendChart,
    DataFreshnessBanner, ShareStatusDialog, ThemeProvider/ThemeToggle, PressFeedback,
    BrandMark, DemoShellClient, CommunitySubmitClient, HomePickerModal,
    SituationFeedPanel + LazyHotspotMap + HotspotMapCanvas (แท็บแผนที่),
    LazyPlumeMap + PlumeMapCanvas (กรวยควัน), VerdictAndCompass, PlaybookAndShare,
    DailyNewsPanel + NewsDetailSheet, FireGuidePanel, ToolsMenu + ToolOverlaySheet,
    PasteVerifyPanel, DevSandboxClient
    ui/                   shadcn/ui + Magic UI primitives
  lib/
    plume/plumeEngine.ts  สูตรกรวยควัน (ดูค่าคงที่ด้านล่าง)
    plume/riskLevel.ts    แปลงสถานะ → มาตรวัด 4 ขั้น, แถบ PM2.5 ไทย (≤25 ดี, ≤37.5 ปานกลาง, ≤75, >75)
    plume/hotspotMapUtils.ts
    extractor/extractIncident.ts   สกัดข้อความ LINE แบบ allowlist
    geo/index.ts, types.ts, useTambons.ts   ดัชนีอำเภอ/ตำบล, โหลดตำบลแบบ lazy
    news/newsFilter.ts, newsPaging.ts
    feed/situationFeed.ts
    share/lineShare.ts (deep link + ข้อความ LINE), share/statusCard.ts (วาดการ์ด PNG)
    storage/homeStore.ts, recentPlaces.ts
    time/thaiTime.ts       เวลาแบบที่คนพูด: "บ่าย 3 เมื่อวาน", "ตี 3", "ตอนนี้"
    clients/              firmsClient, newsClient, openMeteo (ลม 10m + PM2.5, cache 10 นาที)
    server/               firmsService, newsService, geminiNewsEnricher, newsSnapshotStore, communityStore
    community/            communityPost (scrub + build item), facebookWebhook (verify/parse)
    demo/                 demoScenarios, DemoModeContext
    dev/simPresets.ts
    compliance/forbiddenGuard.ts
  data/  thaiGeo.ts (77 จังหวัด/928 อำเภอ), thaiTambons.ts (7,352 ตำบล, โหลดเมื่อเปิดค้นหา),
         keywords, playbooks, fireGuide, fireNewsArchive, sampleMessages
scripts/ fetch-raw-thai-geo.mjs, fetch-raw-thai-tambons.mjs, build-thai-geo.mjs, raw/*.json
tests/   14 ไฟล์ (ดู §6)
docs/    designs/ (แนวคิด + สเปกเทคนิค), facebook-page-webhook.md
design/  logo/ (PNG 512/1024), redesign-directions.html
```

### 4.1 Plume engine (`PLUME_CONFIG`)
- ทิศควัน = `(windFrom + 180) % 360`, ระยะ Haversine
- ลมสงบ: `< 5 km/h`
- วงใกล้ไฟ (ถือว่าเสี่ยงไม่ว่าลมทางไหน): alias 3 km / **tambon 4 km** / amphoe 8 km
- ครึ่งมุมกรวย: alias 35° / **tambon 40°** / amphoe 45°
- ระยะสูงสุด: สารเคมี/ไม่ชัด 15 km, ไฟป่า/เผาโล่ง 25 km
- จับคู่ FIRMS กับเหตุ: 10 km, รัศมีเฝ้าบ้าน: 25 km
- สถานะ: `DOWNWIND_HIGH_RISK`(4) · `CALM_OR_NEAR_RADIAL_CAUTION`(3) · `UPWIND_MONITOR`(2) · `OUT_OF_RANGE_MONITOR` / `NO_NEARBY_HOTSPOT_DETECTED`(1) · `UNLOCATED_INCIDENT_WIND` / `DATA_UNAVAILABLE`(ยังบอกไม่ได้)

### 4.2 Gemini news pipeline
- Endpoint: `https://generativelanguage.googleapis.com/v1/interactions` (API revision `2026-05-20`)
- **ลำดับโมเดลปัจจุบัน: `gemini-3.5-flash-lite` ก่อน แล้ว `gemini-4-hydrogen`** (hydrogen free tier แค่ 20 req/วัน หมดเร็ว) — override ได้ด้วย `GEMINI_MODEL`
- เจอ 429 → พักโมเดลนั้น 30 นาที, timeout 12 วินาที/ครั้ง (refresh job ใช้ 25 วินาที), สูงสุด 8 ข่าว/call
- เก็บเฉพาะข่าวที่ AI สรุปแล้ว **และผ่าน compliance** ลง snapshot
- Log เป็น JSON บรรทัดเดียว (`route`, `gemini_model`, `gemini_status`, `error_code`...)

### 4.3 Environment variables (`.env.example`)
| ตัวแปร | ฝั่ง | หมายเหตุ |
| --- | --- | --- |
| `FIRMS_MAP_KEY` | server | ห้ามใส่ `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_CARTO_API_KEY` | client | ตั้ง HTTP Referer restriction |
| `GEMINI_API_KEY` | server | ไม่ใส่ = `rss_only` |
| `GEMINI_MODEL` | server | optional |
| `DISABLE_DEV_SANDBOX` | server | `"true"` ปิด `/dev` |
| `COMMUNITY_SUBMIT_CODE` | server | ว่าง = `/submit` ปิด |
| `FACEBOOK_APP_SECRET`, `FACEBOOK_VERIFY_TOKEN`, `FACEBOOK_PAGE_IDS` | server | ครบ 3 ตัวถึงเปิด webhook |
| `FACEBOOK_PAGE_ACCESS_TOKEN`, `FACEBOOK_GRAPH_VERSION` | server | optional (ดึงข้อความโพสต์รูป/วิดีโอ, default `v24.0`) |
| `BLOB_READ_WRITE_TOKEN` | server | **ไม่อยู่ใน `.env.example`** แต่ `@vercel/blob` ต้องใช้ — Vercel ใส่ให้อัตโนมัติเมื่อเชื่อม Blob store กับโปรเจกต์ |

### 4.4 localStorage keys
- `fire_plume_home_v1` — บ้าน (รองรับรหัสตำบล: ถ้าตำบลยังโหลดไม่เสร็จ จะยังกู้คืนบ้านได้หลัง reload)
- `thunfire_recent_places_v1` — สถานที่ล่าสุด 5 อัน
- ทุกจุดมี fallback เมื่อ LINE WebView บล็อก storage

---

## 5. ประวัติงานทั้งหมด (เก่า → ใหม่)

### 5.1 รอบแรก (5–7 ธ.ค.) — โครงหลัก
| Commit | สิ่งที่ทำ |
| --- | --- |
| `890942d` | เอกสารแนวคิดโปรเจกต์ภาษาไทย |
| `2912898` | สร้างแอป: กรวยควันจากลม, ฟีด FIRMS, ตรวจข้อความ LINE, ข้อมูลอำเภอ 928, tests ชุดแรก |
| `efb9f6a` | Redesign เป็น "Pocket Emergency Compendium": แท็บข่าว/คู่มือ, ToolsMenu, หน้า `/dev`, archive ข่าว |
| `197b619` | แก้บั๊ก drawer/เข็มทิศ/แผนที่บนมือถือ + แผนที่ FIRMS แบบโต้ตอบ |
| `04694a8` | เปลี่ยนชื่ออังกฤษเป็น `thunfire` |
| `6512216` | Gemini สรุปข่าว + ลิงก์ archive ที่ตรวจแล้ว |
| `9d53930`, `eafbc6c` | ย้ายไป Interactions API, ระบบ failover โมเดลเมื่อ 503 |

### 5.2 รอบล่าสุด (8 ธ.ค.) — สิ่งที่เพิ่มเข้ามาใหม่ทั้งหมด
**ความเสถียรของข้อมูล**
- `51e75e2` FIRMS ดึง 2 วัน → แก้ปัญหาช่วง 07:00–13:00 น. ไทยไม่มีจุดเลย
- `8788474` Gemini ทนโควตา/503: flash-lite ก่อน, พักโมเดล 30 นาทีหลัง 429, ใช้สรุปเดิมได้ 24 ชม. (`gemini_cached`), retry หลัง 2 นาที
- `56d7d2a` **ข่าว AI รีเฟรชทุก 30 นาทีลง Vercel Blob** (`/api/news/refresh`, `vercel.json`) — `/api/news` เสิร์ฟ snapshot ทันที
- `04e6f76` สรุปครบทุกข่าวใน snapshot (batch ละ 8, งบ 200 วินาที, ไม่เก็บข้อความ fallback)

**Redesign หน้าบ้าน** — `da02b0e`
- Layout แบบ home-first: Risk Hero มาตรวัด 4 ขั้น, แถวตัวเลข, bottom nav ลอย, header สว่างพร้อม place pill + theme toggle
- พาเลต **terracotta** เป็น CSS tokens ทั้ง light/dark, tile แผนที่โหมดมืด, ฟอนต์ IBM Plex Sans Thai
- แชร์สถานะเป็นการ์ด PNG (ซ่อนชื่ออำเภอได้) + บันทึก + LINE
- กราฟ PM2.5 24 ชม. จาก Open-Meteo
- ค้นหาอำเภอ: ไฮไลต์, สถานที่ล่าสุด, จัดอันดับอำเภอก่อนโซนย่อย
- Skeleton + banner ออฟไลน์/ข้อมูลเก่า/ล้ม; Hero ไม่ยอมแสดง "ต่ำ" ถ้าดาวเทียมล้ม

**ภาษาไทยให้คนทั่วไปอ่านง่าย**
- `ad30ba7` เขียนข้อความทั้งแอปใหม่ (อายุ 18–60): ตัดศัพท์เทคนิค, "ห้ามถือว่าปลอดภัย" → "อย่าเพิ่งวางใจ", ตัด "100%"
- `34e5943` "ไฟ" → "ไฟไหม้", ฟิลเตอร์ "ไฟใหม่" → "เพิ่งพบ"
- `5254150` หัวข้อข่าว → "ข่าวสาร"
- `94429e9` เรียกจุดดาวเทียมว่า "สัญญาณไฟไหม้" + legend บนแผนที่
- `8570e83` ข้อความหน้าแรก/ข้อความ GPS นอกไทย ชวนเลือก "ตำบล" ด้วย

**UI/UX**
- `3f7ae1b` แท็บแผนที่เหลือแค่แผนที่
- `e12fae3`, `892d513` ข่าวแบ่งหน้า 7 รายการ, pager แถบเดียว, เอาการ์ด PM2.5/จุดไฟออกจากแท็บข่าว
- `ce2fd48` Motion ทั้งแอป (ปุ่ม, nav, ข่าว, ธีม, risk card, ตัวเลข) — เคารพ reduced-motion
- `1bbd152` แก้ footer การ์ดแชร์ไม่ให้ทับกัน
- `b710cd3` Blur-fade ระหว่างแท็บ
- `013653f` เปิดมาเป็นโหมดสว่างเสมอ
- `ae1c4d4` กราฟ PM2.5 บอกเวลาแบบภาษาพูด, label ไม่ขยายตามความกว้างการ์ด
- `5b106aa` โลโก้ใหม่: อักษร ท หัวเป็นเปลวไฟ + ควันจาง (อันเก่าเหมือน Tinder)
- `7a78645` OG image สำหรับแชร์ลิงก์

**ฟีเจอร์ใหม่**
- `b7a2dba` หน้า **`/demo`** 6 สถานการณ์จำลอง
- `5d3d633` หน้า **`/submit`** ให้แอดมินกลุ่มพาร์ทเนอร์โพสต์ข่าว
- `4f87aa0` **Facebook Page webhook** ส่งโพสต์เพจเข้าแท็บข่าว
- `af29585` (PR #1) **ค้นหาตำบล/แขวง 7,352 แห่ง** — ชื่อ+รหัสไปรษณีย์จาก `kongvut/thai-province-data` (MIT), จุดกลางจาก OpenGISData-Thailand (CC BY 4.0); ตัดออก 75 (ไม่มีพิกัด) + 9 (ชนตัวกรอง); โหลดแยกเฉพาะตอนเปิดค้นหา (หน้าแรกไม่ช้าลง); plume มีระดับความแม่น `tambon`; deep link ชี้ตำบลได้

**จัดระเบียบ** — `9d2720c`
- README ใหม่ (คำสั่ง + แผนผังโฟลเดอร์ + ลิงก์เอกสาร), เพิ่ม `design/`, `.claude/launch.json`, ignore `notes/` และ `.superpowers/`

Branch `copy/plain-thai`, `copy/tambon-wording`, `redesign/home-first` **merge เข้า main หมดแล้ว** (ลบทิ้งได้)

---

## 6. สถานะที่ตรวจแล้ว (9 ธ.ค. 2026 บน `9d2720c`)

- `npm test` → **14/14 ไฟล์, 131/131 tests ผ่าน**
  - `plumeEngine`, `devSimPresets`, `extractAndCompliance`, `firmsAndClients`, `newsAndGuide` (12), `homeAndShare` (8), `redesign` (17), `newsPaging`, `newsSnapshot`, `thaiTime`, `demoScenarios`, `communityPost` (6), `facebookWebhook`, `tambonSearch` (13)
- `npx tsc --noEmit` → ผ่าน 0 error
- **ยังไม่ได้รันในรอบนี้**: `npm run lint`, `npm run build`, และยังไม่ได้ตรวจบน URL production จริง

---

## 7. งานค้าง / สิ่งที่ควรทำต่อ / จุดที่ต้องระวัง

### ต้องทำก่อนส่ง (10 ธ.ค. 18:00)
1. **`npm run lint` + `npm run build`** ให้ผ่านก่อน deploy
2. **ตรวจ Vercel**: ตั้ง env ครบ (§4.3), **เชื่อม Blob store** (ไม่งั้น snapshot ข่าว/โพสต์ชุมชนไม่ทำงาน), เช็กว่า schedule `refresh-news` รันจริง (ดู log `/api/news/refresh`), ตั้ง `DISABLE_DEV_SANDBOX=true`, ยิง `/api/health`, `/api/firms`, `/api/news` บน URL จริง
3. **ทดสอบกับผู้ใช้จริง** ≥ 3–5 คนนอกทีม แบบไม่บอกวิธีใช้ จับเวลา 60 วินาที (คิดเป็น ~30% ของคะแนน) — **ห้ามแต่งผล**
4. **อัดคลิป 3 นาที** — ใช้ `/demo` ได้ (ติดป้ายจำลองอยู่แล้ว) + แผนพัฒนาต่อ 4 สัปดาห์

### เอกสารที่ล้าสมัย (ควรแก้ถ้ามีเวลา)
- `PRODUCT.md` / `DESIGN.md` ยังเขียนฟอนต์ `Noto Sans Thai`, โทน navy/"Civil-Defense Field Sheet" และสี primary `#C2410C` — ของจริงตอนนี้คือ **IBM Plex Sans Thai + พาเลต terracotta** ใน `src/app/globals.css`
- `PRODUCT.md` ยังเขียน "No LLM in V1" — ถูกสำหรับข้อความผู้ใช้ แต่ข่าว RSS ใช้ Gemini แล้ว
- `.env.example` ไม่มี `BLOB_READ_WRITE_TOKEN` (เพิ่มคอมเมนต์ได้)

### จุดที่ควรระวังเวลาแก้โค้ด
- `AppShellClient.tsx` ใหญ่และถือ state เกือบทั้งหมด (รวม demo mode ผ่าน `DemoModeContext`) — แก้ทีละจุดแล้วรัน test
- ทุกข้อความที่ผู้ใช้เห็นใหม่ต้องผ่านกฎ §2 (ไม่มีชื่อบริษัท, ภาษาเรียบง่าย, ไม่บอกว่าปลอดภัย); `tests/redesign.test.ts` และ `extractAndCompliance.test.ts` จับบางกรณีได้
- ข้อมูลตำบลโหลดแบบ async — โค้ดที่ resolve รหัสตำบลต้องรองรับกรณียังโหลดไม่เสร็จ (ดู `homeStore.ts`, `useTambons.ts`, `subscribeTambons`)
- Facebook ใช้ได้เฉพาะ **Page** ไม่ใช่ Group
- Gemini free tier จำกัดมาก — อย่าเพิ่มการเรียกจากฝั่ง request ผู้ใช้; ให้ทำผ่าน scheduled refresh
- แผนที่ Leaflet ต้อง client-only (`ssr: false`) เสมอ
- ไฟล์ `notes/` ถูก ignore (draft/รีวิวภายใน) — ไม่ต้อง commit

### เอกสารอ้างอิงใน repo
- `README.md` — วิธีรัน + แผนผัง
- `PRODUCT.md` — product brief/หลักการ (บางส่วนล้าสมัย ดูด้านบน)
- `DESIGN.md` — design system (บางส่วนล้าสมัย)
- `docs/designs/fire_plume_risk_check.md` — แนวคิดภาษาคนทั่วไป
- `docs/designs/fire_plume_risk_check_design.md` — สเปกสถาปัตยกรรมเทคนิค
- `docs/facebook-page-webhook.md` — ตั้งค่า webhook
- `design/redesign-directions.html` — ทิศทาง redesign ที่พิจารณา
