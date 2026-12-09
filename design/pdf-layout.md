# PDF Layout Specification — ตารางเรียน / ตารางสอน (A4 Landscape)

**Owner:** KAREN (UX/UI Designer)  
**Target Implementer:** JARVIS (Backend Developer — `fpdf2` + `uharfbuzz` in `backend/app/pdf_export.py`)  
**Spec Reference:** `brief/spec.md` §8  
**Visual Reference:** `design/mockup-pdf.html` (shows both Class View and Teacher View pages at true A4 Landscape aspect ratio)

---

## 1. Page Setup & Printable Area

- **Paper Size:** A4 Landscape — **`297.0 mm` (width) × `210.0 mm` (height)**
- **Margins:**
  - Top: **`12.0 mm`**
  - Bottom: **`12.0 mm`**
  - Left: **`12.0 mm`**
  - Right: **`12.0 mm`**
- **Printable Content Box:**
  - Width: **`273.0 mm`** (`X = 12.0` to `285.0 mm`)
  - Height: **`186.0 mm`** (`Y = 12.0` to `198.0 mm`)
- **Pagination Rules:**
  - `view=class`: **1 page per class** (sorted naturally by `class_id` or `name`, e.g., `ม.1/1`, `ม.1/2`, …).
  - `view=teacher`: **1 page per teacher** (sorted by `teacher_id` or Thai name).
  - `view=all`: All class pages first, followed immediately by all teacher pages. Continuous page numbering across the entire exported PDF (`หน้า 1 / 37`).
  - `id=<single_id>`: Single 1-page PDF (`หน้า 1 / 1`).

---

## 2. Font & Grayscale Print Palette

### 2.1 Font Family
- **Font:** `Sarabun` (OFL, loaded from `backend/fonts/`)
  - Regular: `Sarabun-Regular.ttf`
  - Bold: `Sarabun-Bold.ttf` (use `Sarabun-SemiBold.ttf` if bundled, else `Sarabun-Bold.ttf`)
- **`fpdf2` Thai Shaping:** Must enable `pdf.set_text_shaping(True)` (powered by `uharfbuzz`) so Thai above-line vowels (`ิ ี ึ ื ั`), tone marks (`่ ้ ๊ ๋`), and below-line vowels (`ุ ู`) position cleanly without overlap.

### 2.2 Grayscale-First Color Palette
Designed to look sharp and official on **black-and-white school laser printers** and photocopiers without wasting toner:

| Element | Hex | RGB | Grayscale Print Look |
|---|---|---|---|
| Primary text (school, subject, title) | `#111827` | `(17, 24, 39)` | Crisp near-black |
| Secondary text (teacher, class, meta) | `#374151` | `(55, 65, 81)` | Dark charcoal |
| Muted text (room, time range, footer) | `#4B5563` | `(75, 85, 99)` | Medium dark gray (still readable on B&W) |
| Outer border & header divider | `#1F2937` | `(31, 41, 55)` | Solid dark line (`0.55 pt` / `0.20 mm`) |
| Inner grid lines | `#9CA3AF` | `(156, 163, 175)` | Clean thin gray line (`0.35 pt` / `0.12 mm`) |
| Table header row & Day column fill | `#F3F4F6` | `(243, 244, 246)` | Very light gray (~5% tint) |
| Break / Lunch column fill | `#E5E7EB` | `(229, 231, 235)` | Soft light gray (~12% tint, prints cleanly) |
| Lesson & empty cell fill | `#FFFFFF` | `(255, 255, 255)` | Pure white (low toner, easy to annotate by pen) |
| Document type badge border/fill | `#F3F4F6` / `#374151` | `(243,244,246)` | Subtle framed pill in top-right header |

> **Print Safety Rule:** Never rely on bright color fills or thin pastel borders. Every cell boundary uses `#9CA3AF` or darker; all body text uses `#4B5563` or darker.

---

## 3. Vertical Page Budget (`186.0 mm` total, `Y = 12.0` to `198.0 mm`)

```
Y = 12.0 mm ┌────────────────────────────────────────────────────────┐
            │  HEADER BLOCK (20.0 mm)                                │
            │  Row 1 (Y 12–19): School Name        [ตารางเรียนประจำชั้น] │
            │  Row 2 (Y 19–28): Class/Teacher Title   Semester/Stats │
            │  Rule  (Y 30.0):  0.6pt solid #1F2937                  │
Y = 32.0 mm ├────────────────────────────────────────────────────────┤ (2.0 mm gap → table starts at Y = 34.0 mm)
Y = 34.0 mm │  TIMETABLE GRID (max 144.0 mm)                         │
            │  ├─ Header Row: 16.0 mm (Y 34.0–50.0)                  │
            │  └─ Day Rows:   5 × 25.2 mm = 126.0 mm (Y 50.0–176.0)  │
Y = 176.0mm ├────────────────────────────────────────────────────────┤ (4.0 mm gap)
Y = 180.0mm │  SUMMARY / NOTE STRIP (6.0 mm, Y 180.0–186.0)          │
Y = 188.0mm │  Footer Divider Rule (0.3pt #D1D5DB)                   │
            │  FOOTER BLOCK (8.0 mm, Y 189.5–198.0)                  │
            │  Thai Buddhist Date (left)  School+Sem (center)  Page  │
Y = 198.0mm └────────────────────────────────────────────────────────┘
```

### 3.1 Header Block (`Y = 12.0 mm` to `30.0 mm`)
- **Top Line (`Y = 12.0` to `19.0 mm`):**
  - Left: **School Name** (`school_name`, e.g., `โรงเรียนสาธิตพัฒนาวิทยา`) — `Sarabun Bold`, **`13 pt`**, `#111827`.
  - Right: **View Badge** (framed box `height: 6.5 mm`, `padding: 0 3 mm`, fill `#F3F4F6`, border `0.35 pt #374151`):
    - Class view: **`ตารางเรียนประจำชั้น`** (`Sarabun Bold`, **`9.5 pt`**, `#111827`)
    - Teacher view: **`ตารางสอนประจำครู`** (`Sarabun Bold`, **`9.5 pt`**, `#111827`)
- **Second Line (`Y = 19.5` to `28.5 mm`):**
  - Left: **Entity Title** — `Sarabun Bold`, **`16 pt`**, `#111827`:
    - Class view: e.g., `ห้อง ม.1/1` (or `{class_name}` directly if it already starts with `ชั้น` / `ม.` / `ป.`, e.g., `ชั้นเรียน: ม.1/1`)
    - Teacher view: e.g., `ครูสมชาย ใจดี` (`{teacher_name}`)
  - Right: **Metadata Line** — `Sarabun Regular`, **`9.5 pt`**, `#374151`, right-aligned:
    - Class view: `ภาคเรียนที่ {semester}   |   ห้องประจำชั้น: {homeroom}   |   รวม {total} คาบ/สัปดาห์` (omit `ห้องประจำชั้น` segment if not set)
    - Teacher view: `ภาคเรียนที่ {semester}   |   รวม {total} คาบสอน/สัปดาห์`
- **Header Bottom Rule:** Horizontal line at `Y = 30.0 mm`, `X = 12.0` to `285.0 mm`, line width `0.22 mm` (`~0.6 pt`), `#1F2937`.
- **Gap before grid:** `4.0 mm` → Grid starts at **`Y = 34.0 mm`**.

---

## 4. Timetable Grid Dimensions (in mm)

### 4.1 Horizontal Column Widths (`Total = 273.0 mm`)

| Column | Width (mm) | Formula / Notes |
|---|---|---|
| **Day Column (Col 0)** | **`24.0 mm`** | Fits `พฤหัสบดี` comfortably at `10 pt Bold` with `2.0 mm` horizontal padding |
| **Break Column (`type="break"`)** | **`9.5 mm`** | Narrow shaded vertical column |
| **Lunch Column (`type="lunch"`)** | **`11.5 mm`** | Narrow shaded vertical column (slightly wider for `พักกลางวัน`) |
| **Teaching Column (`type="teach"`)** | **Dynamic** | `teach_w = (273.0 - 24.0 - 9.5*n_break - 11.5*n_lunch) / n_teach` |

#### Worked Width Examples (Standard Thai School Schedules)

| Schedule Configuration | `day` | `break` | `lunch` | `teach_w` (each) | Total |
|---|---|---|---|---|---|
| **7 teach + 1 lunch** | `24.0` | `0` | `11.5` | **`33.93 mm`** | `273.0 mm` |
| **8 teach + 1 break + 1 lunch** *(typical)* | `24.0` | `9.5` | `11.5` | **`28.50 mm`** | `273.0 mm` |
| **9 teach + 1 break + 1 lunch** | `24.0` | `9.5` | `11.5` | **`25.33 mm`** | `273.0 mm` |
| **10 teach + 1 lunch** | `24.0` | `0` | `11.5` | **`23.75 mm`** | `273.0 mm` |

> **Auto-scaling Font Rule for Dense Schedules (9+ teaching periods):**
> - If `teach_w >= 26.0 mm` (standard 6–8 periods): use default font sizes below (`9.0 pt` / `8.0 pt` / `7.5 pt`).
> - If `23.0 mm <= teach_w < 26.0 mm` (9–10 periods): reduce cell font sizes by `0.5 pt` (`8.5 pt` / `7.5 pt` / `7.0 pt`).
> - If `teach_w < 23.0 mm` (11+ periods): reduce cell font sizes by `1.0 pt` (`8.0 pt` / `7.0 pt` / `6.5 pt`).

### 4.2 Vertical Row Heights (`Total <= 142.0 mm`, `Y = 34.0` to `176.0 mm`)

| Row | Height (mm) | Notes |
|---|---|---|
| **Table Header Row** | **`16.0 mm`** | Line 1 (`Y + 3.0 mm`): `คาบ {period}` (`9.5 pt Bold`); Line 2 (`Y + 9.2 mm`): `{start}–{end}` (`7.5 pt Regular`, `#4B5563`) |
| **Day Row (5 days: Mon–Fri)** | **`25.0 mm`** | `5 × 25.0 = 125.0 mm` → Total grid = `141.0 mm` (`Y = 34.0` to `175.0 mm`) |
| **Day Row (N days, dynamic)** | **`min(25.0, floor(1260 / N) / 10)`** | 6 days → `21.0 mm`; 7 days → `18.0 mm` |

### 4.3 Borders
- **Outer Grid Frame:** `0.22 mm` (`0.6 pt`), `#1F2937`
- **Header Row Bottom Divider:** `0.22 mm` (`0.6 pt`), `#1F2937`
- **Day Column Right Divider:** `0.18 mm` (`0.5 pt`), `#374151`
- **Inner Cell Borders:** `0.12 mm` (`0.35 pt`), `#9CA3AF`

---

## 5. Cell Content & Typography Rules

### 5.1 Corner & Header Cells
- **Top-Left Corner Cell (`24.0 × 16.0 mm`, fill `#F3F4F6`):**
  - Centered text: **`วัน / คาบ`** (`Sarabun Bold`, `9.5 pt`, `#111827`).
- **Teaching Period Header (`teach_w × 16.0 mm`, fill `#F3F4F6`):**
  - Line 1 (centered): **`คาบที่ {period}`** (`Sarabun Bold`, `9.5 pt`, `#111827`)
  - Line 2 (centered): **`{start_time}–{end_time}`** (`Sarabun Regular`, `7.5 pt`, `#4B5563`)
- **Break / Lunch Header (`9.5` or `11.5 × 16.0 mm`, fill `#E5E7EB`):**
  - Line 1 (centered): **`พัก`** (break) or **`พัก`** (lunch) (`Sarabun Bold`, `8.0 pt`, `#374151`)
  - Line 2 (centered, stacked compact time so it fits `9.5–11.5 mm`):
    - `{start_time}` (`6.5 pt`, `#4B5563`)
    - `{end_time}` (`6.5 pt`, `#4B5563`)
- **Day Label Cells (`24.0 × row_h mm`, fill `#F3F4F6`):**
  - Centered vertically & horizontally: **`{day}`** (e.g., `จันทร์`, `อังคาร`, `พุธ`, `พฤหัสบดี`, `ศุกร์`) — `Sarabun Bold`, **`10.0 pt`**, `#111827`.

### 5.2 Break / Lunch Merged Body Column
- **Dimensions:** `break_col_w` (`9.5 mm`) or `lunch_col_w` (`11.5 mm`) × full body height (`N × row_h`, e.g., `125.0 mm`).
- **Fill:** `#E5E7EB` (solid light gray — no horizontal day dividers inside the break/lunch column so it reads immediately as a continuous school-wide break).
- **Text Label (Centered vertically & horizontally):**
  - **`fpdf2` + `uharfbuzz` Recommendation:** Use **stacked horizontal Thai lines** rather than 90°-rotated text, because horizontal Thai shaping in `uharfbuzz` guarantees accurate vowel/tone placement with zero rotation-anchor drift:
    - For `break`: **`พัก`** (`Sarabun Bold`, `8.5 pt`, `#4B5563`)
    - For `lunch`: **`พัก`** / **`กลาง`** / **`วัน`** (3 stacked centered lines, `line-height: 4.5 mm`, `Sarabun Bold`, `8.5 pt`, `#4B5563`)

### 5.3 Lesson Cells — Class View vs. Teacher View

All lesson cells have internal padding **`1.5 mm` left/right**, **`1.5 mm` top/bottom**, white `#FFFFFF` background, centered horizontally (or left-aligned — **centered** looks cleaner and balanced in Thai school timetables).

#### Class View (`view=class`) — Per Spec §8: Subject, Teacher, Room
| Line | Field | Font | Size | Color | Line Height | Behavior |
|---|---|---|---|---|---|---|
| **Line 1–2** | **ชื่อวิชา** (`subject_name`) | Sarabun Bold | **`9.0 pt`** | `#111827` | `3.8 mm` | Wrap up to **2 lines** max; truncate with `…` if longer |
| **Line 3** | **ชื่อครูผู้สอน** (`teacher_name`) | Sarabun Regular | **`8.0 pt`** | `#374151` | `3.5 mm` | Single line; truncate with `…` if wider than cell |
| **Line 4** | **ห้องเรียน/สถานที่** (`room_name`) | Sarabun Regular | **`7.5 pt`** | `#4B5563` | `3.2 mm` | Single line (e.g., `ห้อง 101` or `ห้องวิทย์ 1`) |

#### Teacher View (`view=teacher`) — Per Spec §8: Subject, Class, Room
| Line | Field | Font | Size | Color | Line Height | Behavior |
|---|---|---|---|---|---|---|
| **Line 1–2** | **ชื่อวิชา** (`subject_name`) | Sarabun Bold | **`9.0 pt`** | `#111827` | `3.8 mm` | Wrap up to **2 lines** max; truncate with `…` if longer |
| **Line 3** | **ชื่อห้องเรียน** (`class_name`) | Sarabun Bold | **`8.5 pt`** | `#111827` | `3.6 mm` | Single line, bold so teacher spots class instantly (e.g., **`ม.1/1`**) |
| **Line 4** | **ห้องเรียน/สถานที่** (`room_name`) | Sarabun Regular | **`7.5 pt`** | `#4B5563` | `3.2 mm` | Single line (e.g., `ห้อง 101`, `ห้องคอม 2`) |

> **Vertical Positioning inside `25.0 mm` cell:**
> - Total height of a 4-line cell (2-line subject + teacher/class + room): `3.8 + 3.8 + 3.6 + 3.2 + 2.0 (gaps) = 16.4 mm` — leaves **`~8.6 mm`** of comfortable breathing room inside `25.0 mm` (and still fits inside `21.0 mm` for 6-day schedules!).
> - Vertically center the text block within the cell (`y_start = cell_y + (row_h - block_h) / 2`).
> - **Empty / Free Slot:** Leave pure white `#FFFFFF` with no clutter (or a very light centered `–` in `#D1D5DB`, `8 pt`). Pure white or faint `–` both print cleanly; **`–` in `#D1D5DB`** is recommended so empty slots are clearly distinguished from missing data while staying faint on print.

---

## 6. Summary Strip & Footer (`Y = 178.0` to `198.0 mm`)

### 6.1 Optional Summary Note (`Y = 179.0` to `185.0 mm`)
- Left-aligned (`Sarabun Regular`, `8.0 pt`, `#4B5563`):
  - Class view: `หมายเหตุ: จัดตารางโดยระบบจัดตารางสอนอัตโนมัติ · เรียนทั้งหมด {N} คาบ/สัปดาห์`
  - Teacher view: `หมายเหตุ: จัดตารางโดยระบบจัดตารางสอนอัตโนมัติ · สอนทั้งหมด {N} คาบ/สัปดาห์ ({M} ห้องเรียน)`

### 6.2 Footer Block (`Y = 189.0` to `198.0 mm`)
- **Top Divider:** Horizontal rule at `Y = 189.0 mm`, `X = 12.0` to `285.0 mm`, `0.10 mm` (`0.3 pt`), `#D1D5DB`.
- **Single Footer Baseline (`Y = 191.5` to `197.5 mm`, `Sarabun Regular`, `8.5 pt`, `#4B5563`):**
  - **Left:** Thai Buddhist-year generation date:  
    **`จัดทำเมื่อวันที่ {day} {thai_month} {ce_year + 543}`**  
    Example: `จัดทำเมื่อวันที่ 9 ธันวาคม 2569`
  - **Center:** `{school_name} · ภาคเรียนที่ {semester}` (`#6B7280`)
  - **Right:** Page number (`Sarabun Bold`, `8.5 pt`, `#374151`):  
    **`หน้า {page_no} / {total_pages}`** (e.g., `หน้า 1 / 12`)

#### Thai Month Names Lookup (for JARVIS)
1. `มกราคม` · 2. `กุมภาพันธ์` · 3. `มีนาคม` · 4. `เมษายน` · 5. `พฤษภาคม` · 6. `มิถุนายน`  
7. `กรกฎาคม` · 8. `สิงหาคม` · 9. `กันยายน` · 10. `ตุลาคม` · 11. `พฤศจิกายน` · 12. `ธันวาคม`

---

## 7. Implementation Checklist for JARVIS (`pdf_export.py`)

1. Initialize `FPDF(orientation="L", unit="mm", format="A4")` with `set_auto_page_break(False)` and `set_margins(12, 12, 12)`.
2. Register `Sarabun` Regular and Bold TTFs from `backend/fonts/` and call `pdf.set_text_shaping(True)`.
3. Implement a helper `wrap_and_truncate(pdf, text, max_width_mm, max_lines)` that measures shaped text width (`pdf.get_string_width`) and truncates cleanly with `…` without splitting combining Thai marks (slice on base characters, never right before a combining mark `[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]`).
4. Draw backgrounds first, then text, then crisp inner/outer borders last so no fill overlaps a border line.
5. Verify output PDF visually and in grayscale print preview to confirm zero clipped vowels/tone marks and exact `หน้า X / Y` totals.
