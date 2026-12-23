# With L — L BNK48 Fan Website (`with-l.vercel.app`)

เว็บไซต์แฟนคลับสำหรับ **แอล - สิริกร นิลกษาปน์ (L BNK48)** รุ่นที่ 4 ทีม NV พร้อมมินิเกมพิกเซล **Wataridori Dash**

## โครงสร้างโปรเจกต์

- `index.html`, `style.css`, `script.js` — หน้าหลัก (Profile, GE6 / Wataridori, Highlights, Discography, Socials + iAM48 Live Widget, Gallery, Sisasterteam)
- `watadoridash.html`, `game.css`, `game.js` — มินิเกม Wataridori Dash และตารางอันดับ
- `404.html`, `site.webmanifest`, `robots.txt`, `sitemap.xml` — หน้า 404, Web Manifest และไฟล์ SEO
- `api/iam48.js` — Vercel Serverless Function ดึงข้อมูลโปรไฟล์และไลฟ์ย้อนหลังจาก iAM48
- `api/leaderboard.js` — Vercel Serverless Function สำหรับตารางอันดับเกม Wataridori Dash (รองรับ Upstash Redis และโหมดเก็บในเครื่องอัตโนมัติ)
- `vercel.json` — Redirects, rewrites และ security / cache headers

## การรันทดสอบในเครื่อง

```sh
npx vercel dev
```

### Environment Variables (ไม่บังคับ)

สำหรับเปิดใช้งานตารางอันดับออนไลน์บน `/watadoridash`:

- `UPSTASH_REDIS_REST_URL` (หรือ `KV_REST_API_URL`)
- `UPSTASH_REDIS_REST_TOKEN` (หรือ `KV_REST_API_TOKEN`)

หากไม่ได้ตั้งค่า ระบบจะสลับไปใช้ตารางอันดับแบบเก็บในเบราว์เซอร์ (`localStorage`) โดยอัตโนมัติ

## การตรวจสอบโค้ด

```sh
node --check script.js
node --check game.js
node --check api/iam48.js
node --check api/leaderboard.js
```
