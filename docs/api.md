# เอกสารอ้างอิง API เซิร์ฟเวอร์ (`server/`)

เมื่อกำหนดค่า `APP_ACCESS_CODE` ทุกเส้นทางใต้ `/api/*` (ยกเว้น `/api/health`) ต้องส่ง header `X-Access-Code: <รหัส>` ไม่เช่นนั้นจะได้ `401 {"detail":"กรุณาใส่รหัสเข้าใช้งาน"}`

## ระบบและไฟล์แม่แบบ

| Method | Path | คำอธิบาย | ผลลัพธ์ |
|---|---|---|---|
| `GET` | `/api/health` | ตรวจสถานะเซิร์ฟเวอร์ (ไม่ต้องใช้รหัส) | `200 {"status":"ok","version":"2.0.0"}` |
| `GET` | `/api/template` | ดาวน์โหลดไฟล์แม่แบบ Excel | `200` ไฟล์ `template.xlsx` |

## อัปโหลด จัดตาราง และผลลัพธ์

| Method | Path | คำอธิบาย | ผลลัพธ์ |
|---|---|---|---|
| `POST` | `/api/upload` | อัปโหลด `.zip` หรือ `.xlsx` (ฟิลด์ `file`, สูงสุด `MAX_UPLOAD_MB` ค่าเริ่มต้น 5 MB) | `200 {job_id, validation:{ok,errors,warnings}, summary}` |
| `POST` | `/api/solve/:id` | เริ่มจัดตารางเบื้องหลัง (body `{time_limit_sec?}` จำกัดช่วง `10`–`300` วินาที) | `202 {"status":"queued"}` · `400` ข้อมูลมี error · `409` กำลังจัดตารางอยู่ |
| `GET` | `/api/result/:id` | ดูผลหรือความคืบหน้า (`result.json` → `progress.json` → `not_started`) | `200` ผลตาราง หรือ `{status:"not_started", stages:[], validation, summary}` |
| `GET` | `/api/export/:id.pdf` | ส่งออกตารางสอน PDF (`?view=group\|teacher\|room\|all&id=...`) | `200 application/pdf` · `409` ยังไม่มีผลจัดตาราง |

## จัดการข้อมูลตาราง (หน้า "ข้อมูล")

รายชื่อตารางที่รองรับ (9 ตาราง): `courses`, `course_rooms`, `rooms`, `student_groups`, `study_plans`, `teachers`, `teacher_courses`, `teacher_locks`, `settings`

| Method | Path | คำอธิบาย | ผลลัพธ์ |
|---|---|---|---|
| `GET` | `/api/data/schema` | โครงสร้างคอลัมน์ คีย์ การอ้างอิง และกฎของทั้ง 9 ตาราง (cache ในหน่วยความจำ) | `200` JSON schema จาก `engine.cli schema` |
| `POST` | `/api/jobs` | สร้างงานใหม่ด้วยตารางว่างทั้ง 9 ตาราง (`[]`) | `201 {"job_id":"<uuid>"}` |
| `GET` | `/api/data/:id` | อ่านข้อมูลทุกตารางและผลตรวจปัจจุบันของงาน | `200 {tables, validation:{ok,errors,warnings}, summary, has_result}` |
| `PUT` | `/api/data/:id/:table` | แทนที่แถวทั้งหมดของตาราง (`{rows:[{...}]}` ค่าทุกช่องเป็นข้อความ, สูงสุด `2 MB` และ `5,000` แถว) → เขียน `tables.json` แบบ atomic → ลบผลจัดตาราง/PDF เดิม → ตรวจข้อมูลใหม่ (ทำทีละคำขอต่องาน) | `200 {tables, validation:{ok,errors,warnings}, summary}` |
| `GET` | `/api/data/:id/export.xlsx` | ส่งออกข้อมูลปัจจุบันจาก `tables.json` เป็นไฟล์ Excel | `200` ไฟล์ `timetable-data.xlsx` |

### รหัสผิดพลาดมาตรฐาน
- `400` ชื่อตารางไม่ถูกต้อง, `rows` ไม่ใช่อาร์เรย์ของออบเจกต์ข้อความ, จำนวนแถวเกิน `5,000`, หรือ JSON ไม่ถูกต้อง
- `401` ไม่มีหรือรหัส `X-Access-Code` ไม่ตรง
- `404` ไม่พบงาน (`{"detail":"ไม่พบงานนี้ กรุณาอัปโหลดใหม่"}`)
- `409` งานกำลังจัดตารางอยู่ (`{"detail":"กำลังจัดตารางอยู่ กรุณารอสักครู่"}`)
- `413` ขนาด body เกิน `2 MB` หรือไฟล์อัปโหลดเกิน `MAX_UPLOAD_MB`
