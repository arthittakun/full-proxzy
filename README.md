# 🚀 CodexPool Proxy (codex-pool-proxy)

[![Node.js Version](https://img.shields.io/badge/node-%3E%3D20.0.0-blue.svg)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](#)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-Supported-cyan)](https://www.docker.com/)

**CodexPool Proxy** คือแผงควบคุมพร็อกซีและแดชบอร์ดระดับพรีเมียมสำหรับการจัดการ **ChatGPT Account Pools** ในเครื่อง (Local) ช่วยให้คุณสลับหมุนเวียนบัญชีใช้งานได้อย่างลื่นไหล ติดตามสถิติการใช้งาน Rate-Limit ของเซิร์ฟเวอร์ต้นทางแบบเรียลไทม์ และเปิดช่องทาง API เอนด์พอยต์ที่เข้ากันได้กับรูปแบบ OpenAI สำหรับโปรแกรมพัฒนาบอทและ Codex CLI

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

## 🛠️ วิธีการติดตั้งและการเริ่มใช้งาน (Quick Start Guide)

### 1. รันโหมดนักพัฒนา (Development Mode)

```bash
# 1. ติดตั้ง Dependencies
npm install

# 2. ค้นหาไฟล์บัญชีการยืนยันตัวตน (auth.json) ในเครื่องของคุณ
npm run find-auth

# 3. รันระบบเซิร์ฟเวอร์
npm run dev
```

### 2. รันผ่าน Docker Compose (Production Setup)

```bash
# 1. คัดลอกสภาพแวดล้อมตั้งต้น
cp .env.example .env

# *ทำการกรอกคีย์ CLIENT_KEYS (สำหรับแดชบอร์ด) และ API_KEYS (สำหรับนักพัฒนา) ในไฟล์ .env ก่อนเริ่มทำงาน*

# 2. คอมไพล์และเริ่มระบบตู้คอนเทนเนอร์
docker compose up -d --build
```

เปิดแดชบอร์ดหลักของคุณผ่านเบราว์เซอร์:
👉 **[http://localhost:3456](http://localhost:3456)**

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
