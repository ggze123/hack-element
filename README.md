# ทันไฟ (`thunfire`)

เว็บแอปมือถือแบบไม่ต้องล็อกอิน ช่วยผู้ปกครองและผู้อยู่อาศัยเช็กว่าควันไฟไหม้ (โรงงาน/ไฟป่า/เผาโล่ง) ลอยมาทางบ้านหรือไม่ และคัดกรองข่าวลือจาก LINE — ผลงาน Elemental Hackathon (ธาตุไฟ)

## เริ่มใช้งาน

```bash
npm install
cp .env.example .env.local   # ใส่ FIRMS_MAP_KEY, NEXT_PUBLIC_CARTO_API_KEY, GEMINI_API_KEY (ถ้ามี)
npm run dev
```

| คำสั่ง | ทำอะไร |
| --- | --- |
| `npm run dev` | รัน dev server |
| `npm run build` / `npm start` | build และรัน production |
| `npm test` | รัน Vitest |
| `npm run lint` | รัน ESLint |
| `npm run build:geo` | สร้างข้อมูลภูมิศาสตร์ไทยใหม่จาก `scripts/raw/` |

## โครงสร้างโปรเจกต์

```
src/
  app/          หน้าเว็บ (App Router) และ API routes (/api/firms, /api/news, ...)
  components/   UI ของแอป (ui/ = shadcn/ui primitives)
  lib/          ตรรกะหลัก: plume, extractor, geo, news, share, server, ...
  data/         ข้อมูลอำเภอ/ตำบล คีย์เวิร์ด คู่มือ ข่าวคัดสรร
tests/          Vitest
scripts/        สคริปต์เตรียมข้อมูลภูมิศาสตร์ (raw/ = ไฟล์ต้นทาง)
public/         ไฟล์ static
docs/           เอกสารประกอบ (designs/ = แนวคิดและสเปกเทคนิค)
design/         งานออกแบบ: โลโก้ (logo/) และแบบร่าง redesign
```

## เอกสาร

- [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) — สรุปสถาปัตยกรรม โค้ด และสถานะล่าสุด สำหรับส่งต่องาน
- [PRODUCT.md](PRODUCT.md) — product brief และหลักการ
- [DESIGN.md](DESIGN.md) — design system
- [docs/designs/fire_plume_risk_check.md](docs/designs/fire_plume_risk_check.md) — แนวคิดโปรเจกต์ฉบับภาษาคนทั่วไป
- [docs/designs/fire_plume_risk_check_design.md](docs/designs/fire_plume_risk_check_design.md) — สเปกสถาปัตยกรรมเทคนิค
- [docs/facebook-page-webhook.md](docs/facebook-page-webhook.md) — ตั้งค่า Facebook Page webhook
