# UI/UX Design Specification (v2) — ระบบจัดตารางสอนอัตโนมัติ สำหรับวิทยาลัยอาชีวะ

**Owner:** KAREN (UX/UI Designer)  
**Target Implementer:** FRIDAY (Frontend Developer — Vue 3 + Tailwind CSS v4)  
**Spec Reference:** `docs/superpowers/specs/2026-12-09-vocational-timetable-design.md` (v2)  
**Plan Reference:** `docs/superpowers/plans/2026-12-09-vocational-timetable.md` (Tasks 8 & 9)  
**Companion Docs:** `design/dashboard.md` (Dashboard spec), `design/pdf-layout.md` (A4 Landscape PDF spec)  
**UI Language:** Thai (`th`) for every visible label, message, and state · **Code/CSS/API Fields:** English

---

## 1. Design Direction & Audience

- **Target users:** Thai vocational college academic registrars (ฝ่ายวิชาการ), department heads (หัวหน้าแผนกวิชา), and teachers at Vocational Certificate (ปวช.) colleges. Comfortable with Excel/CSV and printed PDFs; not software engineers.
- **Visual identity ("Precision Workshop Ledger"):** Keeps KAREN's approved royal-cobalt (`#1D4ED8`) and slate-ink (`#0F172A`) palette from v1, paired with crisp hairline borders, tabular numerals (`tabular-nums`), department-coded data colors, and zero decorative gradients so dense vocational schedules (workshop blocks up to 4 hours, 5 departments, 11+ groups) read like a calm, reliable academic ledger.
- **Plain Thai copy:** Use everyday vocational school language (`กลุ่มเรียน`, `ก้อนคาบ`, `โรงฝึกงาน`, `ล็อกครู`, `พักเที่ยง`, `กิจกรรมเสริมหลักสูตร`). Avoid raw developer jargon (`infeasible`, `payload`, `schema`, `HTTP 409`) in user-facing text. When naming the 3 solver stages, pair the short stage name with a plain Thai description so staff understand what the system is doing.
- **Offline & responsive quality floor:** Locally served `Sarabun` (`engine/fonts/Sarabun-Regular.ttf`, `Sarabun-Bold.ttf`) with Thai OS fallbacks; full usability from `1280px` desktop down to `375px` phone width; WCAG 2.1 AA contrast (`>= 4.5:1`); `>= 44px` touch targets; keyboard-visible focus rings.

---

## 2. Tailwind CSS v4 Design Tokens (`web/src/style.css`)

FRIDAY can copy this `@theme` block directly into `web/src/style.css` right after `@import "tailwindcss";`. Every token produces standard Tailwind v4 utilities (e.g., `bg-primary`, `text-text-primary`, `border-activity-border`, `bg-dept-aut`, `bg-heat-3`, `font-sans`).

```css
@import "tailwindcss";

@theme {
  /* Brand & Interactive */
  --color-primary: #1D4ED8;
  --color-primary-hover: #1E40AF;
  --color-primary-soft: #EFF6FF;
  --color-primary-border: #BFDBFE;

  /* Surfaces & Structural Borders */
  --color-bg-page: #F8FAFC;
  --color-bg-surface: #FFFFFF;
  --color-bg-subtle: #F1F5F9;
  --color-border: #E2E8F0;
  --color-border-strong: #CBD5E1;

  /* Ink / Typography */
  --color-text-primary: #0F172A;
  --color-text-secondary: #475569;
  --color-text-muted: #64748B;

  /* Semantic Status */
  --color-success: #15803D;
  --color-success-bg: #F0FDF4;
  --color-success-border: #BBF7D0;

  --color-warning: #B45309;
  --color-warning-bg: #FFFBEB;
  --color-warning-border: #FDE68A;

  --color-error: #B91C1C;
  --color-error-bg: #FEF2F2;
  --color-error-border: #FECACA;

  --color-info: #0369A1;
  --color-info-bg: #F0F9FF;
  --color-info-border: #BAE6FD;

  /* Timetable Grid & Special Cells */
  --color-lunch-bg: #EEF2F6;
  --color-lunch-border: #CBD5E1;
  --color-lunch-text: #475569;
  --color-empty-cell: #FAFBFD;

  --color-block-bg: #FFFFFF;
  --color-block-border: #CBD5E1;
  --color-block-hover: #F8FAFF;
  --color-block-accent: #1D4ED8;

  /* Wednesday 14:00-16:00 Activity Cell (distinct emerald/teal workshop band) */
  --color-activity-bg: #ECFDF5;
  --color-activity-border: #A7F3D0;
  --color-activity-accent: #059669;
  --color-activity-text: #065F46;
  --color-activity-badge-bg: #D1FAE5;

  /* Locked Teacher Indicator */
  --color-lock-bg: #FEF3C7;
  --color-lock-border: #FCD34D;
  --color-lock-text: #92400E;

  /* Thai Weekday Accent Stripes (4px left edge on Day column only) */
  --color-day-mon: #EAB308;
  --color-day-tue: #EC4899;
  --color-day-wed: #16A34A;
  --color-day-thu: #EA580C;
  --color-day-fri: #0284C7;

  /* Department Data-Viz Palette (Teacher Load Chart) */
  --color-dept-gen: #2563EB;   /* สามัญสัมพันธ์ */
  --color-dept-aut: #D97706;   /* ช่างยนต์ */
  --color-dept-ele: #0284C7;   /* ช่างไฟฟ้า */
  --color-dept-bas: #6D28D9;   /* เทคนิคพื้นฐาน */
  --color-dept-dbt: #0D9488;   /* เทคโนโลยีธุรกิจดิจิทัล */

  /* Room Utilization Tiers */
  --color-room-high: #B45309;  /* >= 75% (ใช้งานหนาแน่น) */
  --color-room-mid: #1D4ED8;   /* 40% - 74.9% (สมดุล) */
  --color-room-low: #64748B;   /* < 40% (ว่างมาก) */

  /* Group Daily Hours Heatmap (5-step sequential blue scale) */
  --color-heat-0: #F8FAFC;     /* 0 ชม. */
  --color-heat-1: #DBEAFE;     /* 1-3 ชม. */
  --color-heat-2: #93C5FD;     /* 4-5 ชม. */
  --color-heat-3: #3B82F6;     /* 6-7 ชม. (text #FFFFFF) */
  --color-heat-4: #1E3A8A;     /* 8 ชม. เต็มวัน (text #FFFFFF) */

  /* Typography */
  --font-sans: "Sarabun", "Noto Sans Thai", "Leelawadee UI", "Thonburi", Tahoma, system-ui, -apple-system, sans-serif;

  /* Radii & Elevation */
  --radius-card: 12px;
  --radius-ctrl: 8px;
  --radius-pill: 9999px;
  --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.05), 0 1px 1px rgba(15, 23, 42, 0.03);
}
```

### Typography Scale & Thai Safety
- **Thai diacritic safety:** Never set `line-height` below `1.35` on Thai text; keep vertical padding `>= 4px` on badges and buttons so tone marks (`่ ้ ๊ ๋`) and vowels (`ิ ี ึ ื ุ ู`) never clip.
- **Tabular figures:** Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) on all hour totals, percentages, elapsed seconds, room capacities, and period time ranges (`08:00–09:00`).

| Role | Size | Weight | Line Height | Usage |
|---|---|---|---|---|
| Page Title (`h1`) | `24px` (`1.5rem`) | `700` | `1.35` | View title (`แดชบอร์ดสรุปผล`, `ตารางสอนรายสัปดาห์`) |
| Section Heading (`h2`) | `18px` (`1.125rem`) | `700` | `1.4` | Card and chart titles |
| Subheading (`h3`) | `15px` (`0.9375rem`) | `600` | `1.45` | Sub-panels, stage names, modal headers |
| Body | `15px–16px` | `400` | `1.6` | Descriptions, issue messages, helper text |
| UI Control | `14px` (`0.875rem`) | `500–600` | `1.45` | Buttons, tabs, dropdowns, table headers |
| Block Course Title | `13.5px` | `600` | `1.35` | Course name inside timetable block |
| Block Meta / Code | `12px` | `400–500` | `1.35` | Course key, teacher/group/room line |
| Time / Caption | `11.5px–12px` | `400` | `1.4` | Period hours (`08:00–09:00`), chart axes, hints |

---

## 3. App Shell, Routes & Navigation (Vue Router)

The v2 app uses 3 clear routes (per plan Task 9) plus an auth dialog when `APP_ACCESS_CODE` is active.

| Route | Component | Top Nav Label | Availability |
|---|---|---|---|
| `/` | `UploadView.vue` | `อัปโหลดข้อมูล` | Always active |
| `/jobs/:id` | `TimetableView.vue` | `ตารางสอน` | Enabled once `job_id` exists (links to current job) |
| `/jobs/:id/dashboard` | `DashboardView.vue` | `แดชบอร์ด` | Enabled once `job_id` exists (or shows empty state if navigated directly) |

### 3.1 Top Navigation Bar (`height: 60px` desktop, stacked compact on `375px`)
- **Left:** Simple grid emblem (`#1D4ED8`) + Title **`ระบบจัดตารางสอนอาชีวะ`** (sub-label on desktop: `{college_name} ภาคเรียนที่ {semester}/{year}` when loaded).
- **Center / Primary Nav (`<nav aria-label="เมนูหลัก">`):** 3 clean route tabs (`อัปโหลดข้อมูล`, `ตารางสอน`, `แดชบอร์ด`). Active tab gets bottom border `2px solid var(--color-primary)` and `--color-primary` semibold text; inactive tabs use `--color-text-secondary`.
- **Right:** Subtle status pill when a solved job is active (`คาบชน 0` in green, clickable to Dashboard) or **`เริ่มงานใหม่`** secondary button on mobile/desktop to clear the current job cleanly.
- **Mobile (`375px`):** Brand row on top (`48px`), followed by a full-width 3-equal-column nav bar (`44px` height) directly beneath it so all 3 routes stay one tap away without a hamburger menu.

### 3.2 Access Code Dialog (`AccessCodeDialog.vue`)
Triggered automatically when any `/api/*` request returns `401`.
- **Title:** `กรุณากรอกรหัสเข้าใช้งาน`
- **Body:** `ระบบนี้ตั้งรหัสผ่านสำหรับเจ้าหน้าที่ฝ่ายวิชาการ กรุณากรอกรหัสเพื่อใช้งานต่อ`
- **Input:** Password field (`placeholder="ใส่รหัสเข้าใช้งาน"`, min-height `44px`), toggle visibility button (`แสดง` / `ซ่อน`).
- **Error inline (on wrong code):** `รหัสเข้าใช้งานไม่ถูกต้อง กรุณาลองอีกครั้ง`
- **Primary button:** `เข้าใช้งาน` (stores code in `sessionStorage` and retries the failed request once).

### 3.3 Session Recovery on Page Refresh (Review Focus 5)
- `localStorage` stores the latest `job_id`.
- If the user refreshes while a solve is running, the app reads `GET /api/result/:id`:
  - If `queued` or `running`: stays on the active `StageProgress` view with a calm info strip: `กำลังแสดงความคืบหน้าของงานที่จัดตารางค้างไว้`.
  - If `404` (expired/server restarted): redirects to `/` with amber banner: `ไม่พบงานจัดตารางเดิมแล้ว (ไฟล์อาจหมดอายุ) กรุณาอัปโหลดข้อมูลใหม่อีกครั้ง`.

---

## 4. Upload, Template & Teacher Locks (`UploadView.vue`)

### 4.1 Step A: Download Template & Prepare Data (`GET /api/template`)
- **Card Heading:** `1. เตรียมไฟล์ข้อมูลวิทยาลัย (.zip หรือ .xlsx)`
- **Explanation:** `ใช้ไฟล์ .zip ที่มีไฟล์ CSV 7 ตาราง (UTF-8) จากระบบของวิทยาลัย หรือดาวน์โหลดไฟล์แม่แบบ Excel (.xlsx) ที่มีหัวคอลัมน์ภาษาไทยและตัวอย่างครบทุกแผ่นงาน`
- **Action Button:** `ดาวน์โหลดไฟล์แม่แบบ (.xlsx)`
- **Collapsible Guide (`ดูโครงสร้างไฟล์ที่รองรับ (7 ตารางหลัก + 2 ตารางเสริม)`):**
  - **7 ตารางหลัก (จำเป็น):**
    1. `courses` — รายวิชา (คีย์รายวิชา, รายวิชา, หมวดวิชา, ทฤษฎี, ปฏิบัติ)
    2. `course_rooms` — ห้องที่แต่ละรายวิชาใช้เรียนได้
    3. `rooms` — รายชื่อห้องเรียน โรงฝึกงาน ลานกิจกรรม และความจุ (คน)
    4. `student_groups` — กลุ่มเรียน ปวช. จำนวนผู้เรียน แผนการเรียน และรหัสพื้นที่กิจกรรม
    5. `study_plans` — รายวิชาและชั่วโมงเรียน (ทฤษฎี + ปฏิบัติ) ของแต่ละแผนการเรียน
    6. `teachers` — รายชื่อครูผู้สอนและแผนกวิชา
    7. `teacher_courses` — รายวิชาและแผนการเรียนที่ครูแต่ละคนสอนได้
  - **2 ตารางเสริม (ไม่บังคับ):**
    - `teacher_locks` — **การล็อกครูผู้สอน** (ระบุครูที่ต้องการให้สอนกลุ่มเรียนและวิชานั้นโดยตรง)
    - `settings` — ตั้งค่าเพิ่มเติม (`key` = `college_name`, `value` = ชื่อวิทยาลัยบนหัวตารางและ PDF; ถ้าไม่ใส่ ระบบใช้คำว่า `วิทยาลัย`)

### 4.2 How Teacher Locks Appear in the Template & UI
This section defines both the template guidance shown in `UploadView.vue` and how locked teachers surface during validation and timetable preview (per spec §3.2).

#### In the `.xlsx` / `.zip` Template (`teacher_locks`)
- **Sheet / File Name:** `teacher_locks` (sheet in `.xlsx`) or `teacher_locks.csv` (optional file inside `.zip`).
- **Exact Thai Column Headers (Row 1):**

| รหัสกลุ่มเรียน | คีย์รายวิชา | รหัสครู |
|---|---|---|
| `692010101` | `20101-2011` | `AUT-01` |
| `682010401` | `20104-2005` | `ELE-01` |

- **In-app Helper Box (inside the Template Guide accordion):**
  - Title: **`วิธีล็อกครูผู้สอนในไฟล์แม่แบบ (แผ่นงาน teacher_locks)`**
  - Plain Thai rules shown as 3 short bullets:
    1. **ถ้าไม่กรอก (เว้นว่างไว้):** ระบบจะเลือกครูที่สอนวิชานั้นได้ให้อัตโนมัติ และเกลี่ยภาระสอนให้สมดุลในแต่ละแผนก
    2. **ถ้าต้องการระบุครูเอง:** เพิ่มแถวในแผ่นงาน `teacher_locks` โดยกรอก `รหัสกลุ่มเรียน`, `คีย์รายวิชา` และ `รหัสครู` ให้ตรงกับตารางหลัก
    3. **การตรวจสอบ:**
       - หากรหัสกลุ่มเรียน วิชา หรือครูไม่มีอยู่ในตารางหลัก หรือวิชานั้นไม่อยู่ในแผนของกลุ่ม → ระบบแจ้ง **ข้อผิดพลาด (สีแดง)** และยังไม่จัดตารางจนกว่าจะแก้
       - หากครูที่ล็อกไม่ได้อยู่ในรายชื่อผู้สอนวิชานั้นในแผนนั้น (`teacher_courses`) → ระบบแจ้ง **คำเตือน (สีเหลืองอำพัน)** แต่ยังคงล็อกครูคนนั้นตามที่ระบุไว้

#### How Teacher Locks Appear in the Web UI
- **Validation Summary Strip (after upload):** Shows a dedicated pill/stat:
  - When `summary.locks > 0`: Amber-tinted lock badge **`ล็อกครูเอง {summary.locks} รายการ`** (with padlock icon).
  - When `summary.locks === 0`: Neutral label **`เลือกครูอัตโนมัติทั้งหมด (0 ล็อก)`**.
- **Issues List (`IssueList.vue`):** Any error or warning from `teacher_locks` shows the location chip **`teacher_locks (การล็อกครู) · แถวที่ {row}`**.
- **Timetable Preview (`TimetableGrid.vue`):** On a teaching block whose teacher was explicitly locked (if exposed or matched against lock metadata), render a compact `11px` pill **`ล็อกครู`** (`bg-lock-bg border border-lock-border text-lock-text`, with a `12px` padlock icon) next to the teacher name in Group View or Room View so staff can verify their locks at a glance.

### 4.3 Step B: Upload Dropzone (`POST /api/upload`)
- **Card Heading:** `2. อัปโหลดไฟล์ข้อมูล`
- **Dropzone Prompt:** `ลากไฟล์ .zip หรือ .xlsx มาวางที่นี่` / button `เลือกไฟล์จากเครื่อง`
- **Format Caption:** `รองรับไฟล์ .zip (CSV UTF-8) หรือ .xlsx ขนาดไม่เกิน 5 MB`
- **Important Excel CSV Tip (Review Focus 1):** Subtle caption beneath dropzone: `หากส่งออก CSV จาก Excel กรุณาเลือก "CSV UTF-8 (Comma delimited)" เพื่อให้ภาษาไทยไม่เพี้ยน`
- **States:**
  - `empty`: Dashed border `--color-border-strong`, hover/drag-over switches to solid `--color-primary` and `--color-primary-soft`.
  - `loading`: Filename + size + spinner + `กำลังอัปโหลดและตรวจสอบข้อมูลทั้ง 7 ตาราง...`
  - `error` (client/400/413): Red inline alert showing exact backend Thai `detail` (e.g., `รองรับเฉพาะไฟล์ .zip หรือ .xlsx`, `ไฟล์ใหญ่เกิน 5 MB`) + button `เลือกไฟล์อื่น`.

### 4.4 Step C: Validation Summary & Issue List (`IssueList.vue`)
Rendered immediately below the uploaded file bar once `POST /api/upload` returns `{job_id, validation, summary}`.

- **Status Banner:**
  - `ok === true, warnings === 0`: Green banner — **`ข้อมูลถูกต้องครบถ้วน พร้อมจัดตารางสอน`**
  - `ok === true, warnings > 0`: Amber/green banner — **`ข้อมูลผ่านการตรวจสอบ แต่มีคำเตือน {M} รายการ — สามารถจัดตารางต่อได้ หรือแก้ไขก่อนแล้วอัปโหลดใหม่`**
  - `ok === false`: Red banner — **`พบข้อผิดพลาด {N} รายการ ยังไม่สามารถจัดตารางได้`** + subtext `กรุณาแก้ไขไฟล์ตามตารางและแถวที่ระบุด้านล่าง แล้วอัปโหลดใหม่อีกครั้ง`
- **Summary Strip (responsive 4 cols desktop / 2 cols mobile):**
  - `กลุ่มเรียน`: `{summary.groups} กลุ่ม`
  - `ครูผู้สอน`: `{summary.teachers} คน`
  - `ห้อง/โรงฝึก`: `{summary.rooms} ห้อง`
  - `รายวิชา`: `{summary.courses} วิชา`
  - `รายการสอน`: `{summary.sections} รายการ`
  - `ชั่วโมงเรียนรวม`: `{summary.total_hours} ชม./สัปดาห์`
  - `การล็อกครู`: `{summary.locks} รายการ` (or `อัตโนมัติทั้งหมด`)
- **Issues List (`IssueList.vue`):**
  - Grouped into **ข้อผิดพลาดที่ต้องแก้ไข ({N})** (red left accent bar `--color-error`) and **คำเตือนที่ควรตรวจสอบ ({M})** (amber left accent bar `--color-warning`).
  - Each item displays:
    - Table + Row chip: `{tableThaiName} ({issue.table})` + `แถวที่ {issue.row}` (if `row` present)
    - Plain Thai `issue.message` (explaining what is wrong and how to fix it).
  - Friendly Thai table label map for FRIDAY:
    - `courses` → `รายวิชา`
    - `course_rooms` → `ห้องที่ใช้ได้ต่อวิชา`
    - `rooms` → `ห้องเรียน/โรงฝึก`
    - `student_groups` → `กลุ่มเรียน`
    - `study_plans` → `แผนการเรียน`
    - `teachers` → `ครูผู้สอน`
    - `teacher_courses` → `วิชาที่ครูสอนได้`
    - `teacher_locks` → `การล็อกครู`
    - `settings` → `ตั้งค่าทั่วไป`
- **Solve Trigger Bar:**
  - Time limit selector (`เวลาประมวลผลสูงสุด`): `30 วินาที`, `60 วินาที (แนะนำ)`, `120 วินาที`
  - Primary CTA: **`เริ่มจัดตารางสอน`** — **disabled** when `!validation.ok` or while `status === "queued" || status === "running"` (label switches to `กำลังจัดตาราง...` to prevent duplicate `POST /api/solve/:id` calls / 409 conflicts).

---

## 5. 3-Stage Solver Progress (`StageProgress.vue`)

Displays the 3-stage solver pipeline (spec §12) both **live while solving** (on `UploadView.vue` / `/jobs/:id` while `status` is `queued` or `running`, polling `GET /api/result/:id` every 1 second) and as a **completed summary panel** on the Dashboard (`DashboardView.vue`).

### 5.1 Stage Definitions & Exact Thai Labels

| `stage` Key | Step Title (Thai) | Short Technical Tag | What It Does (1-line plain Thai) |
|---|---|---|---|
| `heuristic` | `1. จัดตารางร่างเริ่มต้น` | `Heuristic` | วางก้อนคาบที่จัดยากก่อน เช่น กิจกรรมและวิชาปฏิบัติยาว |
| `cpsat` | `2. จัดตารางตามกฎบังคับ` | `CP-SAT` | เลือกครู ห้อง และเวลาพร้อมกันให้ไม่มีคาบชน 100% |
| `ga` | `3. ปรับสมดุลตารางสอน` | `GA` | เกลี่ยภาระสอนครู กระจายวันเรียน และลดคาบว่างระหว่างวัน |

### 5.2 Visual Layout (Horizontal 3-Stage Conduit on Desktop, Vertical Timeline on 375px)
```
Desktop (>= 768px):
┌─────────────────────────┐     ┌─────────────────────────┐     ┌─────────────────────────┐
│ [✓] 1. จัดตารางร่างเริ่มต้น │ ──▶ │ [●] 2. จัดตารางตามกฎบังคับ │ ──▶ │ [○] 3. ปรับสมดุลตารางสอน  │
│ Heuristic               │     │ CP-SAT · กำลังคำนวณ...   │     │ GA · รอขั้นก่อนหน้า         │
│ เวลา 0.4 วิ · ผิดกฎ 2 ข้อ │     │ เวลา 14.2 วิ (กำลังหาคำตอบ)│     │ ยังไม่เริ่ม                  │
└─────────────────────────┘     └─────────────────────────┘     └─────────────────────────┘
```
- **5 Visual States per Stage Card:**
  1. **Waiting (`pending`):** Neutral border `--color-border`, muted `#64748B` hollow circle, status `รอขั้นก่อนหน้า`.
  2. **Running (`active`):** Cobalt border `2px solid var(--color-primary)`, `--color-primary-soft` tint, animated pulsing dot + thin indeterminate bar, live counter `กำลังทำงาน... ({elapsed} วินาที)`.
  3. **Done (`completed`):** Green border `--color-success-border`, green check circle `--color-success`, shows exact metrics from `stages[]`:
     - เวลาที่ใช้: `{seconds.toFixed(1)} วินาที`
     - ผิดกฎบังคับ: `{hard_violations} ข้อ` (green `0 ข้อ` for CP-SAT & GA; neutral text for Heuristic draft since drafts may be incomplete)
     - คะแนนความสมดุล: `{soft_score}` (small caption `ยิ่งต่ำยิ่งสมดุล`; GA stage shows improvement badge e.g. `ดีขึ้น -28 คะแนน` when `ga.soft_score < cpsat.soft_score`).
  4. **Failed (`infeasible` / `error`):** Red border `--color-error-border`, `--color-error-bg` fill, red `!` circle, label `จัดตารางไม่ได้` or `หมดเวลา`.
  5. **Skipped (`skipped`):** Dashed `--color-border` border, muted text `ข้ามขั้นนี้ (ขั้นก่อนหน้าจัดไม่ได้)` — used on GA when CP-SAT stops with `infeasible` or `error`.

### 5.3 Live Solving, Infeasible & Timeout States
- **While `queued` / `running`:**
  - Header: **`กำลังจัดตารางสอนอัตโนมัติ`** + live total timer `ใช้เวลาไปแล้ว {totalSec} วินาที (สูงสุด {timeLimit} วินาที)`
  - Reassurance note: `ระบบจะอัปเดตสถานะทุกวินาที หากรีเฟรชหน้าจะกลับมาแสดงความคืบหน้าต่อทันที`
- **When `optimal` or `feasible`:**
  - Brief confirmation banner: **`จัดตารางสอนสำเร็จ ไม่พบคาบชน (ใช้เวลา {totalSec} วินาที)`** → navigates to `/jobs/:id` with prominent link to `/jobs/:id/dashboard`.
- **When `infeasible` ("จัดตารางไม่ได้"):**
  - Red alert card: **`ไม่สามารถจัดตารางให้ตรงตามเงื่อนไขทั้งหมดได้`**
  - Plain explanation: `ขั้นตอน CP-SAT ตรวจสอบแล้วพบว่าเงื่อนไขในไฟล์ข้อมูลขัดแย้งกัน จึงไม่สามารถจัดตารางที่ไม่ชนกันได้ กรุณาตรวจสอบสาเหตุที่เป็นไปได้ด้านล่าง`
  - Renders `result.issues` in `IssueList.vue`.
  - Actions: Primary **`แก้ไขไฟล์และอัปโหลดใหม่`** (to `/`) + Secondary **`ดูสรุปบนแดชบอร์ด`** (to `/jobs/:id/dashboard`).
- **When `error` (timeout):**
  - Amber/red alert card: **`หมดเวลา ลองเพิ่มเวลาประมวลผล`**
  - Actions: Primary **`ลองจัดตารางอีกครั้ง (120 วินาที)`** + Secondary **`กลับไปแก้ไขไฟล์`**.

---

## 6. Timetable View & 3-View Grid (`TimetableView.vue` + `TimetableGrid.vue`)

### 6.1 Page Header & Controls (`/jobs/:id`)
1. **Header Bar:**
   - Left: `{college_name}` + **`ภาคเรียนที่ {semester}/{year}`** + verified status badge:
     - `optimal` / `feasible` with `clashes === 0`: Green pill **`ผ่านกฎบังคับ · คาบชน 0`**
   - Right:
     - Secondary button: **`ดูแดชบอร์ดสรุปผล`** (navigates to `/jobs/:id/dashboard`)
     - Primary button / Export Menu: **`ดาวน์โหลด PDF`** (opens compact popover or inline export bar with 4 choices matching `?view=group|teacher|room|all`:
       1. `PDF หน้านี้เท่านั้น (1 หน้า)` — `?view={currentView}&id={selectedId}`
       2. `PDF รายกลุ่มเรียนทั้งหมด ({groupsCount} หน้า)` — `?view=group`
       3. `PDF รายครูผู้สอนทั้งหมด ({teachersCount} หน้า)` — `?view=teacher`
       4. `PDF รายห้อง/โรงฝึกทั้งหมด ({roomsCount} หน้า)` — `?view=room`
       5. `PDF รวมทุกมุมมองในไฟล์เดียว ({totalPages} หน้า)` — `?view=all`)
2. **3-View Segmented Switcher (`role="tablist"`):**
   - Tab 1 (`group`): **`รายกลุ่มเรียน ({groupsCount})`**
   - Tab 2 (`teacher`): **`รายครูผู้สอน ({teachersCount})`**
   - Tab 3 (`room`): **`รายห้อง / โรงฝึก ({roomsCount})`**
   - Full-width equal 3-column segmented control on `375px` mobile (`รายกลุ่ม`, `รายครู`, `รายห้อง`), crisp pill tabs on desktop (`min-height: 44px`).
3. **Entity Picker & Context Bar:**
   - Left: Label (`เลือกกลุ่มเรียน:` / `เลือกครูผู้สอน:` / `เลือกห้อง/โรงฝึก:`) + `<select>` dropdown + **`‹ ก่อนหน้า`** / **`ถัดไป ›`** quick step buttons (`44px` height).
   - Right: Contextual summary pill for the selected item:
     - **Group view:** `สาขา{major} ปวช.{year} · ผู้เรียน {size} คน · เรียน {hours} ชม./สัปดาห์`
     - **Teacher view:** `แผนก{department} · สอนรวม {hours} ชม./สัปดาห์` (spec §10 requires weekly total hours visible!)
     - **Room view:** `{roomType} · ความจุ {capacity} คน · ใช้งาน {hours}/40 ชม. ({percent}%)`

### 6.2 CSS Grid Structure (Spanning Blocks + Lunch Column)

Because vocational teaching blocks span `1` to `4` contiguous periods (`entry.length`) and **never cross the lunch break**, `TimetableGrid.vue` MUST use **CSS Grid** (not fixed 1-column-per-slot HTML tables without spanning) so each teaching block renders as **one unified cell spanning `length` columns** (`grid-column: span ${entry.length}`).

#### Grid Column Track Definition (10 columns total)
| Grid Col # | Content | Desktop Width (`>= 1024px`) | Mobile Scroll Width (`375px`) |
|---|---|---|---|
| Col 1 | **Day header (`วัน / คาบ`)** | `96px` (sticky left) | `72px` (`position: sticky; left: 0; z-index: 10`) |
| Col 2 | `คาบ 1` (`08:00–09:00`) | `minmax(112px, 1fr)` | `104px` |
| Col 3 | `คาบ 2` (`09:00–10:00`) | `minmax(112px, 1fr)` | `104px` |
| Col 4 | `คาบ 3` (`10:00–11:00`) | `minmax(112px, 1fr)` | `104px` |
| Col 5 | `คาบ 4` (`11:00–12:00`) | `minmax(112px, 1fr)` | `104px` |
| **Col 6** | **`พักเที่ยง` (`12:00–13:00`)** | **`48px`** | **`42px`** |
| Col 7 | `คาบ 5` (`13:00–14:00`) | `minmax(112px, 1fr)` | `104px` |
| Col 8 | `คาบ 6` (`14:00–15:00`) | `minmax(112px, 1fr)` | `104px` |
| Col 9 | `คาบ 7` (`15:00–16:00`) | `minmax(112px, 1fr)` | `104px` |
| Col 10 | `คาบ 8` (`16:00–17:00`) | `minmax(112px, 1fr)` | `104px` |

- **Column placement formula for FRIDAY (`TimetableGrid.vue`):**
  - Morning periods `start_period ∈ {1, 2, 3, 4}` → `gridColumnStart = start_period + 1` (Cols 2–5).
  - Lunch spine → `gridColumn = 6`, `gridRow = "2 / span 5"` (spans จันทร์–ศุกร์ seamlessly).
  - Afternoon periods `start_period ∈ {5, 6, 7, 8}` → `gridColumnStart = start_period + 2` (Cols 7–10, skipping Col 6 lunch).
  - Block span → `gridColumn: "${colStart} / span ${entry.length}"` (or `grid-column: span ${entry.length}` when flowing left-to-right with empty slots explicitly emitted). Note: Plan Task 9 explicitly tests `grid-column: span 4` for a 4-period block — emitting explicit empty slots and setting `style="grid-column: span ${block.length}"` on each block guarantees both exact alignment and passing tests!

#### Lunch Column Styling
- Header cell (Col 6, Row 1): `--color-lunch-bg` (`#EEF2F6`), compact 2-line label `พักเที่ยง` / `12–13`.
- Body spine (Col 6, Rows 2–6): Background `--color-lunch-bg` (`#EEF2F6`) with subtle 45-degree hairline hatch (`repeating-linear-gradient(-45deg, transparent, transparent 6px, rgba(148,163,184,0.12) 6px, rgba(148,163,184,0.12) 7px)`), left and right borders `1px solid var(--color-lunch-border)`, centered rotated label `พักเที่ยง (12:00–13:00)` in `--color-lunch-text` (`12px`, `600`).

#### Teaching Block Styling (Regular vs. Activity)
- **Regular Teaching Block (`is_activity === false`):**
  - Surface `--color-block-bg` (`#FFFFFF`), border `1px solid var(--color-block-border)` with a `3px` left accent border in `--color-block-accent` (`#1D4ED8`), border-radius `8px`, inner padding `8px 10px`, `min-height: 82px`.
  - Top meta row: Course key (`20101-2011`) in `--color-text-muted` `11.5px` + right-aligned duration badge (`4 ชม.` / `3 ชม.` / `2 ชม.` / `1 ชม.`) in `--color-bg-subtle` `11px` semibold `tabular-nums`.
  - Multi-period blocks (`length >= 3`) benefit naturally from horizontal space, showing the full Thai course title on a single clean line without truncation.
- **Activity Cell (`is_activity === true`, Wednesday 14:00–16:00, คาบ 6–7):**
  - Visually unmistakable from every regular course across all 3 views:
    - Background: `--color-activity-bg` (`#ECFDF5`)
    - Border: `1px solid var(--color-activity-border)` (`#A7F3D0`) with `4px` solid left stripe `--color-activity-accent` (`#059669`)
    - Top badge: **`กิจกรรมเสริมหลักสูตร · 2 ชม.`** (`bg-activity-badge-bg text-activity-text`)
    - Course title in `--color-activity-text` (`#065F46`, `600`)
    - Subtitle shows activity area (`ACT-01 ลานกิจกรรมหน้าอาคารอำนวยการ`) + supervising teacher/group per view.
  - Note: Also include a compact 2-item legend right above the grid:
    - `[■] รายวิชาปกติ (ก้อนคาบต่อเนื่อง 1–4 ชม.)`
    - `[■] กิจกรรมเสริมหลักสูตร (พุธ 14:00–16:00)`
    - `[🔒] ครูที่ล็อกไว้` (shown if locks exist)
- **Empty Slot:** Subtle `--color-empty-cell` (`#FAFBFD`) cell with centered muted `—` (`#CBD5E1`), `min-height: 82px`.

### 6.3 Exact Cell Content Across All 3 Views (Spec §10)

| Row Inside Block | มุมมองรายกลุ่มเรียน (`group`) | มุมมองรายครูผู้สอน (`teacher`) | มุมมองรายห้อง / โรงฝึก (`room`) |
|---|---|---|---|
| **Top row** | `คีย์รายวิชา` + ป้าย `{length} ชม.` (หรือ `กิจกรรม · 2 ชม.`) | `คีย์รายวิชา` + ป้าย `{length} ชม.` | `คีย์รายวิชา` + ป้าย `{length} ชม.` |
| **Primary line** | **ชื่อรายวิชา** (`13.5px`, `600`, `--color-text-primary`) | **ชื่อรายวิชา** (`13.5px`, `600`, `--color-text-primary`) | **ชื่อรายวิชา** (`13.5px`, `600`, `--color-text-primary`) |
| **Secondary line** | **ชื่อครูผู้สอน** (`12.5px`, `--color-text-secondary`) + ป้าย `ล็อกครู` (ถ้าล็อก) | **ป้ายกลุ่มเรียน** (`692010101 · ชย.1`, `--color-primary` on `--color-primary-soft`) | **ป้ายกลุ่มเรียน** (`692010101 · ชย.1`) + **ชื่อครูผู้สอน** |
| **Footer line** | **รหัสห้อง + ชื่อห้อง** (`11.5px`, `--color-text-muted`, e.g., `AUT-02 โรงฝึกส่งกำลังฯ`) | **รหัสห้อง + ชื่อห้อง** (`11.5px`, `--color-text-muted`) | *(ไม่ต้องซ้ำชื่อห้อง เพราะอยู่บนหัวตารางแล้ว; แสดงจำนวนผู้เรียน/ความจุถ้าต้องการ หรือเว้นสะอาด)* |

### 6.4 Mobile Usability at `375px` Width
- **No page-level horizontal overflow:** Only the inner `.timetable-scroll` wrapper scrolls horizontally (`overflow-x: auto; -webkit-overflow-scrolling: touch`).
- **Sticky Day Column:** Column 1 (`72px` wide) uses `position: sticky; left: 0; z-index: 10; background: #FFFFFF; box-shadow: 2px 0 6px rgba(15, 23, 42, 0.08)` with the 4px Thai weekday color stripe intact so teachers never lose track of which day they are reading.
- **Scroll Cue:** Above the grid on `< 1024px`, display a compact pill hint: **`เลื่อนตารางซ้าย–ขวาเพื่อดูคาบ 1–8`**.
- **Stacked Controls:** On `375px`, the entity `<select>` spans 100% width, `‹ ก่อนหน้า` / `ถัดไป ›` sit side-by-side (`50%` each, `44px` tall), and the summary pills wrap neatly below without clipping.

---

## 7. Accessibility & Implementation Checklist for FRIDAY

- **Semantic landmarks:** `<header>`, `<nav aria-label="เมนูหลัก">`, `<main>`, `<div role="tablist">` / `<button role="tab" :aria-selected="...">`.
- **Live regions:** Put `aria-live="polite"` on the `StageProgress` status text, elapsed timer, and validation banners.
- **Keyboard focus:** Visible focus ring `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary` on every button, tab, select, and link.
- **Reduced motion:** Wrap pulsing animations in `@media (prefers-reduced-motion: no-preference)` or Tailwind `motion-safe:animate-pulse`.
- **Visual mockups:**
  - `design/mockup-dashboard.html` — Complete v2 static HTML reference covering the Dashboard (6 KPI cards, 3-stage pipeline panel, department teacher-load chart, room-use % chart, group daily hours heatmap), Empty ("ยังไม่มีข้อมูล") & Cannot-Schedule ("จัดไม่ได้") states, and the 3-view vocational timetable grid (Group / Teacher / Room) with spanning blocks, lunch column, Wednesday 14:00–16:00 activity cells, and teacher lock badges.
  - `design/mockup-app.html` — Preserved v1 mockup reference (kept untouched per v2 plan Task 8).
