#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import os from 'os';

console.log('\x1b[36m%s\x1b[0m', '==================================================');
console.log('\x1b[36m%s\x1b[0m', '   Full Proxzy · ตัวช่วยค้นหาตำแหน่งไฟล์บัญชี Codex   ');
console.log('\x1b[36m%s\x1b[0m', '==================================================\n');

// 1. ตรวจสอบระบบปฏิบัติการ
const platform = os.platform();
const homedir = os.homedir();
let defaultPath = '';
let osName = '';

if (platform === 'win32') {
  osName = 'Windows';
  defaultPath = path.join(homedir, '.codex', 'auth.json');
} else if (platform === 'darwin') {
  osName = 'macOS';
  defaultPath = path.join(homedir, '.codex', 'auth.json');
} else {
  osName = 'Linux';
  defaultPath = path.join(homedir, '.codex', 'auth.json');
}

console.log(`ระบบปฏิบัติการของคุณคือ: \x1b[33m${osName}\x1b[0m`);
console.log(`ตำแหน่งไฟล์อ้างอิงเริ่มต้น: \x1b[32m${defaultPath}\x1b[0m\n`);

// 2. ตรวจสอบว่ามีไฟล์อยู่จริงหรือไม่
if (fs.existsSync(defaultPath)) {
  console.log('\x1b[32m✔ พบไฟล์ยืนยันตัวตนสำเร็จ!\x1b[0m');
  console.log('--------------------------------------------------');
  console.log(`ตำแหน่งไฟล์แบบเต็ม (Absolute Path):`);
  console.log(`👉 \x1b[1;37m${defaultPath}\x1b[0m`);
  console.log('--------------------------------------------------');
  console.log('\x1b[35mคำแนะนำในการอัปโหลดผ่านเว็บ:\x1b[0m');
  console.log(`1. เปิดหน้าตั้งค่าแดชบอร์ด http://localhost:3456/settings`);
  console.log(`2. คลิกที่ปุ่ม "เลือกไฟล์ JSON"`);
  if (platform === 'win32') {
    console.log(`3. ในช่องค้นหาไฟล์ ให้วางพาธนี้ลงไป:`);
    console.log(`   \x1b[33m${defaultPath}\x1b[0m`);
  } else {
    console.log(`3. เลือกไฟล์ auth.json จากโฟลเดอร์ .codex ในบัญชีผู้ใช้ของคุณ`);
  }
} else {
  console.log('\x1b[31m✖ ไม่พบไฟล์ยืนยันตัวตนที่ตำแหน่งปกติ\x1b[0m');
  console.log(`ตรวจสอบโฟลเดอร์: ${path.dirname(defaultPath)} (ไม่พบไฟล์ auth.json)\n`);
  
  console.log('\x1b[33mแนวทางแก้ไข:\x1b[0m');
  if (platform === 'win32') {
    console.log(`1. ตรวจสอบให้แน่ใจว่าคุณเคยรันคำสั่ง \x1b[36mcodex login\x1b[0m หรือใช้งาน Codex ในเครื่องนี้แล้ว`);
    console.log(`2. บน Windows ไฟล์จะถูกซ่อนอยู่ในโฟลเดอร์ผู้ใช้:`);
    console.log(`   โฟลเดอร์ผู้ใช้: \x1b[37mC:\\Users\\<ชื่อผู้ใช้ของคุณ>\\.codex\\\x1b[0m`);
    console.log(`   (หากไม่พบโฟลเดอร์ ให้พิมพ์ \x1b[36m%USERPROFILE%\\.codex\x1b[0m ใน Explorer หรือช่องค้นหาไฟล์)`);
  } else {
    console.log(`1. ตรวจสอบให้แน่ใจว่าคุณเคยรันคำสั่ง \x1b[36mcodex login\x1b[0m แล้ว`);
    console.log(`2. โฟลเดอร์ \x1b[37m.codex\x1b[0m เป็นโฟลเดอร์ซ่อน (Hidden Folder) บน macOS/Linux`);
    console.log(`   - บน macOS: กดปุ่ม \x1b[36mCmd + Shift + . (จุด)\x1b[0m ใน Finder เพื่อแสดงโฟลเดอร์ซ่อน`);
    console.log(`   - หรือรันคำสั่งนี้ใน Terminal เพื่อตรวจสอบ: \x1b[36mls -la ~/.codex/\x1b[0m`);
  }
}

console.log('\n==================================================');
