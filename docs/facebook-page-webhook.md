# เชื่อมเพจ Facebook ให้โพสต์ขึ้นหน้าข่าวสารเอง

โพสต์ใหม่ของเพจจะถูกส่งมาที่ `/api/facebook/webhook` แล้วผ่านตัวกรองเดียวกับหน้า `/submit`
(ลบเบอร์โทร ไลน์ อีเมล บ้านเลขที่ และไม่รับโพสต์ที่มีชื่อบริษัทหรือคดีความ) จากนั้นจึงขึ้นหน้าข่าวสาร

> **ใช้กับ "กลุ่ม" ไม่ได้** Meta ปิดการอ่านโพสต์กลุ่ม (Groups API) ไปตั้งแต่เมษายน 2024
> ต้องเป็น **เพจ** ที่แอดมินยอมเชื่อมกับแอปของเราเท่านั้น

## สิ่งที่ระบบทำ

| เหตุการณ์บนเพจ | ผลบนเว็บ |
| --- | --- |
| เพจโพสต์ใหม่ (ข้อความ / รูป / วิดีโอ / แชร์) | ขึ้นหน้าข่าวสาร ให้เครดิตกลุ่ม พร้อมลิงก์ไปโพสต์ |
| แก้ไขโพสต์ | แทนที่ข่าวเดิม ถ้าแก้แล้วมีชื่อบริษัท จะเอาข่าวเดิมลงด้วย |
| ลบหรือซ่อนโพสต์ | เอาข่าวลง |
| คอมเมนต์ / โพสต์ของคนอื่นบนเพจ / โพสต์ตั้งเวลา | ไม่ขึ้น |
| โพสต์เก่ากว่า 30 วัน | ไม่ขึ้น |

ข่าวจากเพจลบได้จากหน้า `/submit` เหมือนข่าวที่แอดมินส่งเอง (id ขึ้นต้นด้วย `community-fb-`)

## ขั้นตอนตั้งค่า

1. **สร้าง Meta App** ที่ <https://developers.facebook.com/apps> แบบ Business
   แล้วจด **App Secret** (App settings → Basic)
2. **ตั้งค่าบน Vercel** (Project → Settings → Environment Variables)
   - `FACEBOOK_APP_SECRET` = App Secret จากข้อ 1
   - `FACEBOOK_VERIFY_TOKEN` = ตั้งคำสุ่มยาว ๆ เองได้เลย (ใช้ในข้อ 3)
   - `FACEBOOK_PAGE_IDS` = เลข id ของเพจ (ดูได้ที่หน้า About ของเพจ หรือ Page transparency)
   - `FACEBOOK_PAGE_ACCESS_TOKEN` = (ไม่บังคับ แต่แนะนำ) ใช้ดึงข้อความของโพสต์รูป/วิดีโอที่ Meta ไม่ส่งข้อความมาด้วย

   แล้ว deploy ใหม่
3. **ใส่ webhook ในแอป**: Add product → Webhooks → เลือก **Page** → Subscribe to this object
   - Callback URL: `https://<โดเมนเว็บ>/api/facebook/webhook`
   - Verify token: ค่าเดียวกับ `FACEBOOK_VERIFY_TOKEN`
   - กด Verify and save แล้วเปิด field **feed**
4. **ให้แอดมินเพจเชื่อมเพจ**: แอดมินเพจต้องให้สิทธิ์แอป (`pages_show_list`, `pages_read_engagement`,
   `pages_manage_metadata`) ผ่าน Graph API Explorer หรือหน้า login ของแอป จะได้ Page access token
   จากนั้นสั่งให้เพจส่งเหตุการณ์มาที่แอป:

   ```
   POST https://graph.facebook.com/v24.0/<PAGE_ID>/subscribed_apps?subscribed_fields=feed&access_token=<PAGE_ACCESS_TOKEN>
   ```

5. **เปิดแอปเป็น Live**: ตอนแอปยังเป็นโหมด Development Meta จะส่งเฉพาะโพสต์ของคนที่มี role ในแอป
   ถ้าจะใช้จริงต้องผ่าน App Review ของสิทธิ์ `pages_read_engagement` และ `pages_manage_metadata` ก่อน

## ทดสอบ

- โพสต์ทดสอบบนเพจ แล้วรอ 1–2 นาที ข่าวควรขึ้นในหน้าข่าวสาร
- ดู log ที่ Vercel → Functions → `/api/facebook/webhook`: response จะบอก `outcomes`
  เช่น `saved`, `rejected` (มีชื่อบริษัทหรือข้อความสั้นไป), `skipped` (ไม่มีข้อความ), `removed`
- ใน App Dashboard → Webhooks มีปุ่ม Test ส่งตัวอย่าง `feed` ได้ แต่ id เพจตัวอย่างไม่ตรงกับ
  `FACEBOOK_PAGE_IDS` ระบบจึงจะข้าม (ตอบ 200 ด้วย `outcomes: []`) ซึ่งถือว่าปกติ
