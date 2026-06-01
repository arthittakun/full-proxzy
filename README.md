# 🚀 CodexPool Proxy (codex-pool-proxy)

[![Node.js Version](https://img.shields.io/badge/node-%3E%3D20.0.0-blue.svg)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](#)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-Supported-cyan)](https://www.docker.com/)

**CodexPool Proxy** คือแผงควบคุมพร็อกซีและแดชบอร์ดระดับพรีเมียมสำหรับการจัดการ **ChatGPT Account Pools** ในเครื่อง (Local) ช่วยให้คุณสลับหมุนเวียนบัญชีใช้งานได้อย่างลื่นไหล ติดตามสถิติการใช้งาน Rate-Limit ของเซิร์ฟเวอร์ต้นทางแบบเรียลไทม์ และเปิดช่องทาง API เอนด์พอยต์ที่เข้ากันได้กับรูปแบบ OpenAI สำหรับโปรแกรมพัฒนาบอทและ Codex CLI

---

## 📸 ภาพตัวอย่างแผงควบคุมและเอกสาร (Interface Showcase)

<p align="center">
  <strong>🖥️ แดชบอร์ดควบคุมบัญชี (Account Pool Dashboard)</strong>
  <br/>
  <img src="docs/images/dashboard.png" alt="Full Proxzy Dashboard" width="900" style="border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.4); margin: 15px 0;" />
</p>

<p align="center">
  <strong>⚙️ การตั้งค่าพฤติกรรมพรีเซตพอนิกซี (Proxy Settings & Account Upload)</strong>
  <br/>
  <img src="docs/images/settings.png" alt="Full Proxzy Settings" width="900" style="border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.4); margin: 15px 0;" />
</p>

<p align="center">
  <strong>📖 คู่มือการเชื่อมต่อและเอนด์พอยต์ใช้งาน (API Documentation & Curl Recipes)</strong>
  <br/>
  <img src="docs/images/docs.png" alt="Full Proxzy Docs" width="900" style="border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.4); margin: 15px 0;" />
</p>

---

## 🌟 ฟีเจอร์เด่น (Key Features)

-   🔄 **Automated Session Rotation:** สลับสับเปลี่ยนบัญชี ChatGPT ให้อัตโนมัติ ป้องกันปัญหา Rate-Limit เต็มขีดจำกัด
-   📊 **Interactive Glassmorphic Dashboard:** หน้าแสดงผลแดชบอร์ดสุดหรูสไตล์กระจกโปร่งแสง (Glassmorphic) สวยงาม สบายตา
-   🚀 **Dual Cycling Modes:**
    -   *Balanced Mode (แบบกระจายโหลด):* คัดเลือกบัญชีที่มีประวัติอัตราการใช้งานเฉลี่ยต่ำที่สุดมาประมวลผลก่อน
    -   *Sequential Mode (แบบตามลำดับ):* ใช้งานบัญชีปัจจุบันไปเรื่อย ๆ จนกระทั่งเต็มพิกัดโควตา จากนั้นค่อยขยับไปบัญชีถัดไป
-   ⚙️ **Local Proxy Settings:** สามารถเปิด/ปิดโหมดตอบกลับเร็ว (Fast Mode) ชี้พารามิเตอร์ต้นทางไปที่ `service_tier: "priority"` ได้แบบทันที
-   🔒 **Secure Web Upload:** อัปโหลดไฟล์ ChatGPT Auth JSON เข้าสู่ระบบได้ผ่านหน้าเว็บโดยตรง พร้อมระบบสแกนตรวจสอบสิทธิ์ของไฟล์ และจัดเลขลำดับให้แบบอัตโนมัติ (`auth1.json`, `auth2.json`, ...)
-   🔍 **Cross-Platform Finder:** มีตัวสแกนหาพาธไฟล์ยืนยันตัวตนในเครื่องอัตโนมัติด้วยคำสั่ง `npm run find-auth` (รองรับ Windows, macOS, Linux)

---

## 📥 วิธีการดาวน์โหลดและเริ่มใช้งานทันที (Installation & Complete Run Guide)

ทำตามขั้นตอนด้านล่างนี้เพื่อทำการโคลนโปรเจกต์และเปิดใช้งานเซิร์ฟเวอร์แบบครบวงจรในเครื่องใหม่ของคุณ:

### 1. โคลนและเตรียมไฟล์โปรเจกต์ (Clone & Setup)
เปิดโปรแกรม Terminal หรือ PowerShell ขึ้นมา แล้วคัดลอกคำสั่งด้านล่างนี้ไปวางเพื่อรันทีละขั้นตอน:

```bash
# 1. โคลนโปรเจกต์จาก GitHub Repository
git clone https://github.com/arthittakun/full-proxzy.git

# 2. เข้าสู่โฟลเดอร์โปรเจกต์
cd full-proxzy

# 3. ติดตั้งไลบรารีและแพ็กเกจควบคุมการทำงาน
npm install

# 4. สร้างไฟล์กำหนดสภาพแวดล้อม (.env) จากต้นแบบ
cp .env.example .env
```

> [!IMPORTANT]
> หลังจากสร้างไฟล์ `.env` เรียบร้อยแล้ว กรุณาเปิดไฟล์ด้วยโปรแกรมแก้ไขข้อความ (เช่น VS Code, Notepad) และทำการกรอกรหัสในช่อง:
> - `CLIENT_KEYS` (กำหนดรหัสสำหรับล็อกอินเข้าหน้าแดชบอร์ด เช่น `mysecretkey`)
> - `API_KEYS` (กำหนดรหัสสำหรับการส่งคำขอใช้งาน API ภายนอก)

---

### 2. ตรวจค้นหาตำแหน่งไฟล์บัญชีของคุณ (Locate auth.json)
ระบบ Codex ท้องถิ่นจะเก็บไฟล์ยืนยันสิทธิ์ไว้ที่ไดเรกทอรีส่วนตัว คุณสามารถค้นหาตำแหน่งไฟล์จริงเพื่ออัปโหลดหรือคัดลอกมาใช้ในโฟลเดอร์ `auth/` ได้โดยพิมพ์รันคำสั่ง:

```bash
npm run find-auth
```
*สคริปต์จะวิเคราะห์ระบบปฏิบัติการและตรวจสอบความถูกต้องของไฟล์ พร้อมแสดงตำแหน่งแบบ Absolute Path ให้คุณทันที!*

---

### 3. คำสั่งการเลือกใช้งานตัวเซิร์ฟเวอร์ (Run Server Options)

คุณสามารถเลือกรันเซิร์ฟเวอร์ได้ 2 รูปแบบตามวัตถุประสงค์การใช้งานครับ:

#### ⚡ รูปแบบ A: เปิดสำหรับโหมดพัฒนาในเครื่อง (Development Mode)
เหมาะสำหรับการใช้งานทั่วไปในเครื่อง รันได้ทันทีโดยไม่ต้องลงโปรแกรมอื่นเพิ่มเติม:
```bash
npm run dev
```
*ระบบจะเปิดทำงานเซิร์ฟเวอร์ที่พอร์ต `3456` และจะคอยรีสตาร์ทตัวเองอัตโนมัติหากตรวจพบการอัปเดตไฟล์คอนฟิก*

#### 🐳 รูปแบบ B: รันเป็นบริการเบื้องหลังอย่างเสถียร (Docker Compose - แนะนำสำหรับใช้จริง)
เหมาะสำหรับรันยาว ๆ แบบไม่มีสะดุด และทำงานในรูปแบบตู้คอนเทนเนอร์เบื้องหลัง:
```bash
# สั่งประกอบและเริ่มใช้งานบริการตู้คอนเทนเนอร์ในเบื้องหลัง
docker compose up -d --build
```

**คำสั่งควบคุมเมื่อรันผ่าน Docker:**
```bash
# ดูประวัติการบันทึกและสถานะการสลับสับเปลี่ยนเซสชัน
docker compose logs -f

# สั่งหยุดบริการคอนเทนเนอร์
docker compose down
```

---

### 4. การเข้าใช้งานแผงควบคุมหน้าเว็บ (Web Dashboard Access)

เปิดเบราว์เซอร์ของคุณแล้วเข้าสู่พาธ:
👉 **[http://localhost:3456](http://localhost:3456)**

*เมื่อหน้าเว็บถามหารหัสผ่าน ให้กรอกรหัสที่คุณตั้งไว้ในช่อง `CLIENT_KEYS` ในไฟล์ `.env` ได้ทันที จากนั้นไปที่แท็บ **"การตั้งค่า"** เพื่ออัปโหลดไฟล์ `auth.json` ที่คุณสแกนพาธได้จากขั้นตอนที่ 2 ได้เลยครับ!*

---

## 🔍 ตัวช่วยค้นหาตำแหน่งไฟล์บัญชี (`find-auth`)

หากคุณไม่แน่ใจว่าไฟล์รหัสบัญชี `auth.json` ของระบบ Codex ซ่อนอยู่ที่ไหน ให้ใช้คำสั่งอัจฉริยะที่ลงทะเบียนไว้ในโปรเจกต์นี้:

```bash
npm run find-auth
```

สคริปต์จะระบุระบบปฏิบัติการและตรวจสอบพาธเหล่านี้ให้อัตโนมัติ:
-   **macOS / Linux:** `~/.codex/auth.json`
-   **Windows:** `%USERPROFILE%\.codex\auth.json` (หรือ `C:\Users\<Username>\.codex\auth.json`)

---

## 📁 โครงสร้างโปรเจกต์ (Project Directory)

```text
src/
  app.ts                 สเปกและองค์ประกอบหลักแอปพลิเคชัน Express
  server.ts              จุดเริ่มต้นกระบวนการเซิร์ฟเวอร์หลัก (Server Entrypoint)
  config/                การตั้งค่า Environment และค่าโมเดลเริ่มต้น
  middleware/            ระบบจัดการความปลอดภัย (Auth Middleware) และดักจับความผิดพลาด
  routes/                เส้นทางการสื่อสาร API เอนด์พอยต์
  services/              การประมวลผล Account Pool, อัปเดตโทเค็น, WS Proxy, บันทึกการใช้งาน
  types/                 อินเตอร์เฟสอ้างอิงข้อมูล (TypeScript Types)
```

---

## 🏷️ คีย์เวิร์ดสำหรับการค้นหา (SEO Optimization Tags)

`Codex` `Codex Proxy` `ChatGPT Proxy` `ChatGPT Account Pool` `OpenAI Local Proxy` `Rate Limit Tracker` `Local API Gateway` `แดชบอร์ดสลับบัญชี` `พร็อกซีจัดการเซสชัน` `codex-pool-proxy` `CodexPool`

---

## 📄 ใบอนุญาตสัญญาใช้งาน (License)

โปรเจกต์นี้ทำงานภายใต้สัญญาอนุญาตใช้งานแบบ [MIT License](LICENSE) 
