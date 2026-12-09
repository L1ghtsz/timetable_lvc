# แนวทางปรับหน้าตาเว็บสไตล์ Preline Admin Dashboard

- **ผู้เขียน:** KAREN (UX/UI Designer) · **สำหรับ:** FRIDAY (Frontend Developer) และ Hojun (Team Lead)
- **เป้าหมาย:** ปรับหน้าตาแอปจัดตารางสอนอาชีวะให้สะอาด โปร่ง และเป็นระเบียบแบบเทมเพลต **Preline Admin Dashboard** โดยคงภาษาไทยที่ครู/ฝ่ายวิชาการอ่านง่าย และไม่รื้อโครงสร้างหรือเทสต์เดิม
- **หลักการ (ponytail):** เปลี่ยนเฉพาะ token ใน `web/src/style.css` และคลาส Tailwind ของคอมโพเนนต์ที่มีอยู่แล้ว ไม่เพิ่มไลบรารี UI ใหม่ และเก็บของตกแต่งที่ไม่เกี่ยวกับงานไว้ในหัวข้อ "ทำทีหลัง"

---

## 1. ลิขสิทธิ์และการเลือกใช้ไลบรารี (Licence & Dependency)

- **ห้ามคัดลอกโค้ดหรือไฟล์จากเทมเพลต Preline Pro:** เทมเพลต Admin Dashboard เป็นของ Preline Pro (แบบเสียเงิน) และ repo ของเรา (`timetable_lvc`) เป็นสาธารณะ จึง **ห้ามคัดลอก HTML, CSS, SVG หรือรูปจากหน้าตัวอย่าง** ให้สร้างหน้าตาที่คล้ายกันขึ้นใหม่ด้วยคลาส Tailwind CSS v4 ของเราเองทั้งหมด
- **ไม่ต้องติดตั้งแพ็กเกจ `preline` เพิ่มใน `package.json`:**
  - ตรวจสอบแล้ว: แพ็กเกจ `preline` (`htmlstreamofficial/preline`) ใช้สัญญาอนุญาตแบบ **Dual License (MIT + Preline UI Fair Use License)** ไม่ใช่ MIT ล้วน
  - ด้านเทคนิค (ponytail): ปลั๊กอิน JS ของ `preline` (`data-hs-*`, `HSStaticMethods`) แก้ DOM นอกระบบ reactivity ของ Vue 3 และต้องคอย re-init ทุกครั้งที่เปลี่ยนหน้า ขณะที่เมนู ลิ้นชัก แท็บ modal และตารางของเรามี state ใน Vue 3 อยู่แล้วและครบทุกอย่างโดยไม่ต้องพึ่งไลบรารีเพิ่ม

---

## 2. Tailwind v4 Tokens (`web/src/style.css`)

คงชื่อ token เดิมทั้งหมดไว้เพื่อไม่ให้คอมโพเนนต์หรือเทสต์เดิมพัง โดยปรับโทนสีพื้น/เส้นขอบให้เป็นเทากลางสะอาด (neutral gray) คู่กับสีน้ำเงินหลักสดใส และเพิ่มความมนของการ์ดให้โปร่งขึ้น:

```css
@theme {
  /* Brand & Interactive (ปรับน้ำเงินหลักให้สดสะอาดแบบ Admin Dashboard; contrast บนขาว 5.17:1 ผ่าน AA) */
  --color-primary: #2563EB;
  --color-primary-hover: #1D4ED8;
  --color-primary-soft: #EFF6FF;
  --color-primary-border: #BFDBFE;

  /* Surfaces & Structural Borders (พื้นเทาอ่อนโปร่ง + การ์ดขาวขอบบาง) */
  --color-bg-page: #F9FAFB;
  --color-bg-surface: #FFFFFF;
  --color-bg-subtle: #F3F4F6;
  --color-border: #E5E7EB;
  --color-border-strong: #D1D5DB;

  /* Ink / Typography (เทาเข้มอ่านชัดสำหรับภาษาไทย) */
  --color-text-primary: #111827;
  --color-text-secondary: #4B5563;
  --color-text-muted: #6B7280;

  /* Radii & Elevation (การ์ดมนขึ้น เงาบางมาก เน้นเส้นขอบคม) */
  --radius-card: 14px;
  --radius-tile: 10px;      /* ใหม่: กล่องสถิติย่อยข้างในการ์ด */
  --radius-ctrl: 8px;
  --radius-pill: 9999px;
  --shadow-card: 0 1px 2px rgba(17, 24, 39, 0.04);
  --shadow-xs: 0 1px 1px rgba(17, 24, 39, 0.05); /* ใหม่: แท็บ active ใน segmented bar */
}
```

- **สีสถานะ สีวัน สีแผนก สีห้อง และ Heatmap:** คงค่าเดิมใน `web/src/style.css` (ไม่ต้องเปลี่ยน)
- **ฟอนต์ภาษาไทย (คง `Sarabun`):** ไม่เปลี่ยนไปใช้ Inter เพราะภาษาไทยต้องการวรรณยุกต์และสระลอยที่อ่านชัด คง `--font-sans` เดิม, `text-[15px]` หรือ `text-sm` (`14px`) พร้อม `leading-relaxed` (`1.6`) ในเนื้อหา, `leading-[1.35]` ในหัวข้อ และ `tabular-nums` ทุกตัวเลขสถิติ/ชั่วโมง/เลขแถว

### คลาสมาตรฐานที่ใช้ซ้ำทุกหน้า
| องค์ประกอบ | คลาส Tailwind ที่ใช้ |
|---|---|
| การ์ดหลัก | `rounded-card border border-border bg-bg-surface p-4 sm:p-5 shadow-card` |
| แถวหัวการ์ด | `flex items-center justify-between gap-2 mb-4` (ซ้าย: `text-base font-bold text-text-primary`, ขวา: ป้าย pill หรือปุ่มเล็ก) |
| ป้ายสถานะขอบบาง (แบบ `✓ Good`) | `inline-flex items-center gap-1 rounded-pill border border-border bg-bg-surface px-2.5 py-0.5 text-xs font-semibold text-text-secondary` (รุ่นผ่าน/เขียวเพิ่ม `border-success-border bg-success-bg text-success`) |
| กล่องสถิติย่อยในการ์ด | `rounded-tile border border-border/70 bg-bg-page p-3` |
| ปุ่มหลัก (Primary) | `min-h-[44px] sm:min-h-[38px] rounded-ctrl bg-primary px-3.5 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50` |
| ปุ่มรองขอบบาง (Outlined) | `min-h-[44px] sm:min-h-[38px] rounded-ctrl border border-border-strong bg-bg-surface px-3.5 py-2 text-sm font-medium text-text-primary hover:bg-bg-subtle disabled:opacity-40` |
| ช่องค้นหา / อินพุต | `min-h-[44px] sm:min-h-[38px] rounded-ctrl border border-border bg-bg-page px-3 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:bg-bg-surface focus:outline-none` |

---

## 3. โครงสร้างหลักของแอป (App Shell: `App.vue` + `AppDrawer.vue`)

### 3.1 แถบเมนูซ้าย (`AppDrawer.vue`)
- **ความกว้างและพื้นหลัง:** `w-64 bg-bg-surface border-r border-border` (คงพฤติกรรมลิ้นชักบน `<1024px` + `max-lg:invisible` และ `data-testid` เดิมทุกตัว)
- **ส่วนหัวโลโก้ (`h-14 px-4 border-b border-border`):** ไอคอนตารางเรียบง่ายขนาด `size-7 rounded-ctrl bg-primary text-white` คู่ชื่อ **`ระบบจัดตารางสอน`** (`font-bold text-text-primary`)
- **การจัดกลุ่มเมนู (ใช้หัวกลุ่มตัวเล็ก ไม่ต้องทำเมนูย่อยพับได้):**
  - หัวกลุ่ม `text-[11px] font-semibold tracking-wider text-text-muted px-3 pt-4 pb-1`:
    - **`ภาพรวม`:** `แดชบอร์ด` (`/`), `ตารางสอน` (`/jobs/:id`, ปิดไว้เมื่อยังไม่มีงาน)
    - **`จัดการข้อมูล`:** `อัปโหลดและจัดตาราง` (`/upload`), `ข้อมูล` (`/jobs/:id/data` หรือ `/data`)
    - **`เครื่องมือ`:** `ดาวน์โหลดแม่แบบ .xlsx` (ปุ่มเดิม)
- **หน้าตาเมนูที่เลือกอยู่ (Active):** เปลี่ยนจากพื้นฟ้าเป็น **พื้นเทาอ่อนมน** ตามเทมเพลต:
  - Active: `bg-bg-subtle font-semibold text-text-primary` (ไอคอน `size-[18px] text-text-primary`)
  - Inactive: `text-text-secondary hover:bg-bg-subtle/70 hover:text-text-primary` (ไอคอน `size-[18px] text-text-muted`)
  - ทุกแถวเมนู `min-h-[44px] sm:min-h-[40px] rounded-ctrl px-3 flex items-center gap-2.5 text-sm`
- **กล่องท้ายแถบซ้าย (แทนกล่องบัญชีในเทมเพลต):** `mt-auto border-t border-border p-3` แสดงบริบทงานปัจจุบันแบบอ่านอย่างเดียว เช่น ชื่อวิทยาลัย + `ภาคเรียนที่ 1/2568` (ถ้ายังไม่มีงานแสดง `ยังไม่มีงานในระบบ · เก็บข้อมูลชั่วคราว 24 ชม.`)

### 3.2 แถบด้านบน (`App.vue` Top Bar)
- แสดง **ทั้งเดสก์ท็อปและมือถือ** (`sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-bg-surface px-4 lg:px-6`)
- **ซ้าย:** ปุ่มแฮมเบอร์เกอร์ (`lg:hidden`, คง `data-testid="menu-btn"`) + ชื่อหน้าปัจจุบัน (`text-sm font-semibold text-text-primary`, เช่น `แดชบอร์ด`, `ข้อมูลสำหรับจัดตาราง`, `ตารางสอน`, `อัปโหลดและจัดตาราง`)
- **ขวา:** ปุ่มลัดจริงตามบริบท (1–2 ปุ่ม ไม่มีปุ่มตกแต่ง):
  - เมื่ออยู่หน้าอื่นที่ไม่ใช่ `/upload`: ปุ่มขอบบาง **`อัปโหลดไฟล์`** (`hidden sm:inline-flex`)
  - เมื่อมีงานที่จัดเสร็จแล้วและไม่ได้อยู่หน้า `/jobs/:id`: ปุ่มขอบบาง **`ดูตารางสอน`**
- **พื้นที่เนื้อหา (`<main>`):** `mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6` (ขยายจาก `max-w-6xl` เป็น `max-w-7xl` ให้การ์ดและตารางข้อมูลหายใจได้มากขึ้นที่ 1280px)

---

## 4. การปรับหน้าตาแต่ละหน้า

### 4.1 แดชบอร์ด (`DashboardView.vue`)
- **การ์ดตัวเลข 6 ใบ (คง `data-testid="card-*"` ครบทุกใบ):**
  - ใช้การ์ดขาว `rounded-card border border-border bg-bg-surface p-4 shadow-card`
  - ตัวเลขใหญ่ขึ้นเป็น `text-3xl font-bold tracking-tight tabular-nums` (การ์ด `คาบชน = 0` ใช้สี `text-success` พร้อมป้าย pill มุมขวาบน `✓ ผ่านกฎครบ`; หาก `> 0` ใช้ `text-error` + ป้ายแดง `พบข้อขัดแย้ง`)
- **แผงขั้นตอนการจัดตาราง (`StageProgress.vue`):**
  - ครอบด้วยการ์ดขาวที่มีแถวหัวการ์ด (`ขั้นตอนการจัดตาราง` + ป้าย pill สถานะรวมมุมขวาบน เช่น `✓ เสร็จสมบูรณ์`) และแสดงแต่ละขั้นเป็น **กล่องย่อย 3 ช่องเรียงแนวนอน** (`grid grid-cols-1 sm:grid-cols-3 gap-2.5`) ใช้สไตล์ `rounded-tile border border-border/70 bg-bg-page p-3` (เลียนแบบกล่องสถิติย่อย Chrome/Firefox/Safari ในเทมเพลต)
- **กราฟภาระสอนครู (`teacherChart`):** การ์ด `p-5` หัวข้อซ้าย + คำอธิบายสั้นขวา/ใต้หัวข้อ เส้นตารางกราฟใช้สีอ่อน `#F3F4F6`
- **การ์ดอัตราการใช้ห้อง (`roomChart`):**
  - แถวหัวการ์ด: หัวข้อซ้าย + ป้าย pill ขวา **`เฉลี่ย {roomAvg}%`**
  - เพิ่ม **แถบสีแบ่งสัดส่วน 3 ช่วง (Segmented Bar)** ด้วย CSS ล้วน (`flex h-2.5 w-full gap-1 overflow-hidden rounded-pill my-3`) แสดงสัดส่วนจำนวนห้อง `หนาแน่น (bg-room-high)` / `สมดุล (bg-room-mid)` / `ว่างมาก (bg-room-low)` พร้อมรายการ legend ที่มีจุดสี + จำนวนห้องขวาสุด เหนือกราฟแท่งแนวนอนเดิม (ได้อารมณ์การ์ด Referral Traffic โดยไม่เพิ่มไลบรารี)
- **การ์ดชั่วโมงเรียนรายวัน (Heatmap):** การ์ด `p-5` คงตารางและสี 5 ระดับเดิม ปรับขอบช่อง `rounded-md` ให้เข้าชุด
- **หน้าว่างและหน้าจัดตารางไม่ได้:** การ์ดขาวกึ่งกลาง `p-8 sm:p-12` มีไอคอนวงกลม `size-12 rounded-full bg-bg-subtle text-text-secondary` ด้านบน หัวข้อชัด คำอธิบาย 1–2 บรรทัด และปุ่มหลักสีน้ำเงิน

### 4.2 หน้าอัปโหลด (`UploadView.vue` + `FileDropZone.vue`)
- แต่ละขั้น (`1. เลือกไฟล์ข้อมูล`, `2. ผลการตรวจข้อมูล`, `3. จัดตาราง`) เป็นการ์ดขาว `p-5` ที่มีแถวหัวการ์ด + ป้าย pill สถานะมุมขวาบน (เช่น `พร้อมจัดตาราง`, `ต้องแก้ {E} ข้อ`)
- โซนลากวางไฟล์ (`FileDropZone`): ใช้ `rounded-tile border-2 border-dashed border-border-strong bg-bg-page` เมื่อลากมาวางเปลี่ยนเป็น `border-primary bg-primary-soft`
- ตารางสรุปข้อมูล 7 ช่อง (`SUMMARY`) ใช้สไตล์กล่องย่อย `rounded-tile border border-border/70 bg-bg-page p-3`
- ปุ่ม `ดาวน์โหลดแม่แบบ .xlsx` เป็นปุ่มรองขอบบาง, ปุ่ม `อัปโหลดและตรวจข้อมูล` และ `จัดตาราง` เป็นปุ่มหลักสีน้ำเงิน

### 4.3 หน้าตารางสอน (`TimetableView.vue` + `TimetableGrid.vue`)
- รวบส่วนเลือกมุมมอง ตัวเลือกกลุ่ม/ครู/ห้อง ปุ่ม PDF และตารางลงในการ์ดขาวหลัก (`rounded-card border border-border bg-bg-surface shadow-card overflow-hidden`) แบ่งส่วนบน–ล่างด้วยเส้นบาง `border-b border-border`:
  - **แถบหัวการ์ดชั้นที่ 1:** แท็บมุมมองแบบ **Segmented Control** (`inline-grid grid-cols-3 sm:inline-flex rounded-ctrl bg-bg-subtle p-1 gap-1`) แท็บที่เลือกใช้ `bg-bg-surface text-text-primary font-semibold shadow-xs rounded-[6px]`, แท็บอื่น `text-text-secondary hover:text-text-primary` + มุมขวาเป็นปุ่ม **`ดาวน์โหลด PDF {กลุ่ม/ครู/ห้อง}นี้`** (ปุ่มรองขอบบาง) และ **`ดาวน์โหลด PDF ทั้งหมด`** (ปุ่มหลักสีน้ำเงิน)
  - **แถบหัวการ์ดชั้นที่ 2:** ช่อง `<select>` เลือกรายการ + ปุ่ม `‹ ก่อนหน้า` / `ถัดไป ›` (ปุ่มรองขอบบาง) + ป้าย pill ชั่วโมงสอนรวมเมื่ออยู่แท็บรายครู
  - **ตัวตาราง (`TimetableGrid`):** คงสีแถบวัน คอลัมน์พักเที่ยง กิจกรรมวันพุธสีเขียว และการเลื่อนแนวนอนบน 375px ตามเดิม เส้นตารางใช้ `border-border` (`#E5E7EB`)

### 4.4 หน้า "ข้อมูล" (`DataView.vue`)
- ใช้รูปแบบ **Data Table Card** ตามเทมเพลตอย่างเต็มรูปแบบ: การ์ดขาวใบเดียวที่มีแถบเครื่องมือด้านบน (ค้นหา, กรอง, นำเข้า/ส่งออก Excel, `+ เพิ่มแถว`) → ตารางแถวคมชัดพร้อมป้าย tag chip → แถบแบ่งหน้าด้านล่าง (`ก่อนหน้า` `1 จาก N` `ถัดไป`)
- รายละเอียดครบทุกจุดอัปเดตไว้แล้วใน `docs/superpowers/specs/2026-12-09-data-page-ui.md` (ข้อ 5)

---

## 5. รายการที่เลื่อนไว้ทำทีหลัง (Later)

ของในเทมเพลตที่ **ยังไม่ต้องทำตอนนี้** เพื่อไม่ให้รกหน้าจอและไม่เพิ่มงานเกินจำเป็น:
- **โหมดมืด (Dark Mode Toggle):** ครูใช้ในห้องทำงานสว่างและพิมพ์ PDF บนกระดาษขาว รอทำเมื่อผู้ใช้ขอจริง
- **ช่องค้นหารวมทุกหน้าบน Top Bar (`⌘ + /`):** ตารางในหน้า "ข้อมูล" มีช่องค้นหาเฉพาะตารางที่เร็วกว่าอยู่แล้ว
- **เมนูย่อยแบบพับเปิดได้ในแถบซ้าย:** แอปมี 4 หน้าหลัก เมนูชั้นเดียวแบ่งกลุ่มกดถึงได้ในคลิกเดียว
- **รูปโปรไฟล์ผู้ใช้, กระดิ่งแจ้งเตือน, ไอคอนกราฟมุมขวา, ปุ่ม `Share`, ตัวสลับบัญชี/องค์กร:** ระบบใช้ในวิทยาลัยด้วยรหัสเข้าใช้เดียว ไม่มีบัญชีผู้ใช้แยกและไม่มีลิงก์แชร์
- **คอลัมน์ Checkbox เลือกหลายแถว และ Avatar ในตาราง:** ยังไม่มีคำสั่งลบทีละหลายแถวและไม่มีรูปครู
- **กราฟเส้น ("Total sales"):** ข้อมูลตารางสอนเป็นภาพรวมของภาคเรียนเดียว กราฟแท่งและ Heatmap เหมาะกว่ากราฟตามช่วงเวลา
