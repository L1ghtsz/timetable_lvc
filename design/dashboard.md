# Dashboard Design Specification — หน้าแดชบอร์ดสรุปผลการจัดตารางสอน

**Owner:** KAREN (UX/UI Designer)  
**Target Implementer:** FRIDAY (`web/src/views/DashboardView.vue`, `web/src/components/StageProgress.vue`)  
**Route:** `/jobs/:id/dashboard` (and `/dashboard` empty fallback if no active job)  
**Spec Reference:** `docs/superpowers/specs/2026-12-09-vocational-timetable-design.md` (§12, §13, §15)  
**Visual Reference:** `design/mockup-dashboard.html`  
**Shared Tokens:** Copy the full Tailwind v4 `@theme` block from `design/ui-design.md` §2 into `web/src/style.css`.

---

## 1. Purpose & Data Scope

- Shows **only the current job** (`GET /api/result/:id`); no cross-job history (spec §13).
- Lets vocational academic staff verify three things in under 10 seconds:
  1. **Integrity:** Zero clashes (`clashes === 0`) and all 3 solver pipeline stages finished cleanly.
  2. **Fairness:** Teacher weekly hours are balanced within each department (with daily breakdown on hover/tap to catch heavy single days, per spec §15).
  3. **Capacity & Pace:** Which workshops/rooms are heavily booked (`%` of 40 weekly slots) and whether every student group's daily hours are spread evenly across Mon–Fri.

### API Data Contract Consumed (`result.json`)
```json
{
  "status": "optimal",
  "college_name": "วิทยาลัยเทคนิคตัวอย่าง",
  "semester": "2",
  "year": "2569",
  "stages": [
    { "stage": "heuristic", "seconds": 0.4, "hard_violations": 3, "soft_score": 412.0 },
    { "stage": "cpsat",     "seconds": 18.6, "hard_violations": 0, "soft_score": 168.0 },
    { "stage": "ga",        "seconds": 11.2, "hard_violations": 0, "soft_score": 124.0 }
  ],
  "dashboard": {
    "cards": {
      "groups": 11, "teachers": 23, "rooms": 25,
      "courses": 62, "total_hours": 342, "clashes": 0
    },
    "teacher_load": [
      { "teacher_id": "AUT-01", "department": "ช่างยนต์", "hours": 22, "per_day": [5, 4, 4, 5, 4] }
    ],
    "room_use": [
      { "room_id": "AUT-01", "hours": 30, "percent": 75.0 }
    ],
    "group_day_hours": {
      "692010101": [7, 7, 6, 7, 6]
    }
  },
  "issues": []
}
```

---

## 2. Page Layout Architecture

### Desktop (`1280px`, container `max-width: 1240px`, padding `24px`)
```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Top App Bar: ระบบจัดตารางสอนอาชีวะ   [อัปโหลดข้อมูล] [ตารางสอน] [แดชบอร์ด*] │
├──────────────────────────────────────────────────────────────────────────────┤
│ Page Header: แดชบอร์ดสรุปผลการจัดตารางสอน     [ดูตารางสอน] [ดาวน์โหลด PDF]  │
│              วิทยาลัย... · ภาคเรียนที่ 2/2569 · ใช้เวลารวม 30.2 วินาที        │
├──────────────────────────────────────────────────────────────────────────────┤
│ 6 KPI Cards (6 equal cols on >=1024px, 3x2 on tablet, 2x3 on 375px):        │
│ [กลุ่มเรียน] [ครูผู้สอน] [ห้อง/โรงฝึก] [รายวิชา] [ชั่วโมงรวม] [★ คาบชน: 0]  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Solver Pipeline Stage Panel (full width, 3 horizontal connected steps):     │
│ [✓ 1. Heuristic] ───▶ [✓ 2. CP-SAT] ───▶ [✓ 3. GA · ดีขึ้น -44 คะแนน]       │
├──────────────────────────────────────────────────────────────────────────────┤
│ Teacher Load Bar Chart (full width — 23 teachers grouped by 5 departments)  │
│ [Filter pills: ทุกแผนก | สามัญฯ | ช่างยนต์ | ช่างไฟฟ้า | เทคนิคฯ | เทคโนฯ]  │
├──────────────────────────────────────┬───────────────────────────────────────┤
│ Room Utilization % Bar Chart (5 cols)│ Group Daily Hours Heatmap (7 cols)    │
│ Horizontal bars sorted desc by %     │ 11 groups × Mon–Fri + รวม (CSS Grid)  │
│ [Top 12 / แสดงทั้งหมด 25 ห้อง]       │ Click row → open group timetable      │
└──────────────────────────────────────┴───────────────────────────────────────┘
```

### Mobile (`375px`, padding `12px`)
- Single-column vertical stack (`gap: 16px`), zero horizontal overflow on the page body.
- **6 KPI Cards:** 2 columns × 3 rows (`gap: 10px`). Card 6 (`คาบชน`) keeps its green seal styling so it stands out immediately in the top fold.
- **Pipeline Stage Panel:** Vertical 3-step stack with subtle connecting rail on the left.
- **Teacher Load Chart:** Department filter pills scroll horizontally (`overflow-x-auto`) so users can inspect 1 department cleanly on a narrow screen, or scroll the chart inside `.chart-scroll` (`min-width: 560px`).
- **Room Utilization Chart:** Full-width horizontal bar list (defaults to Top 10 rooms with `แสดงห้องทั้งหมด (25)` toggle button).
- **Group Daily Hours Heatmap:** Compact 6-column CSS grid (`กลุ่ม` + `จ อ พ พฤ ศ` + `รวม`) fits cleanly inside `351px` content width without needing horizontal scroll!

---

## 3. Component-by-Component Specification

### 3.1 Summary KPI Strip (6 Cards)
Grid: `grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3`.

| # | Thai Label | Value Format | Sub-caption | Styling |
|---|---|---|---|---|
| 1 | `กลุ่มเรียน` | `{cards.groups}` | `กลุ่ม ปวช.` | White card (`bg-bg-surface border border-border`), tabular numeral `28px` bold `--color-text-primary` |
| 2 | `ครูผู้สอน` | `{cards.teachers}` | `คน` | Same clean ledger card |
| 3 | `ห้อง / โรงฝึก` | `{cards.rooms}` | `ห้องและพื้นที่` | Same clean ledger card |
| 4 | `รายวิชา` | `{cards.courses}` | `วิชาที่เปิดสอน` | Same clean ledger card |
| 5 | `ชั่วโมงรวม` | `{cards.total_hours}` | `ชม./สัปดาห์` | Same clean ledger card |
| 6 | `คาบชน` | `{cards.clashes}` | `ผ่านกฎบังคับครบ` (when `0`) / `พบข้อขัดแย้ง` (when `> 0`) | **Integrity Seal:** When `0` → `bg-success-bg border-success-border`, numeral & check icon in `--color-success` (`#15803D`). When `> 0` → `bg-error-bg border-error-border`, numeral & alert icon in `--color-error` (`#B91C1C`). |

### 3.2 Solver Pipeline Stage Panel (`ผลการประมวลผลสายพาน 3 ขั้น`)
Reuses `StageProgress.vue` in `mode="summary"`.
- **Card Header:**
  - Left: **`ผลการประมวลผลสายพาน 3 ขั้น`**
  - Right: Total elapsed pill **`เวลารวม {sumSeconds.toFixed(1)} วินาที`** + status badge (`เสร็จสมบูรณ์` for `optimal`, `จัดตารางสำเร็จ` for `feasible`).
- **3 Stage Boxes (connected by subtle arrows):**
  1. **`1. จัดตารางร่างเริ่มต้น` (`Heuristic`)**
     - Metrics row: `เวลา {seconds} วิ` · `ผิดกฎ {hard_violations} ข้อ` · `คะแนน {soft_score}`
     - Helper note if `hard_violations > 0`: `ตารางร่างเบื้องต้น (ส่งต่อให้ CP-SAT แก้ให้ถูกกฎ)` — reassures non-technical teachers that non-zero violations in Step 1 are expected!
  2. **`2. จัดตารางตามกฎบังคับ` (`CP-SAT`)**
     - Metrics row: `เวลา {seconds} วิ` · **`ผิดกฎ 0 ข้อ`** (green bold) · `คะแนน {soft_score}`
  3. **`3. ปรับสมดุลตารางสอน` (`GA`)**
     - Metrics row: `เวลา {seconds} วิ` · **`ผิดกฎ 0 ข้อ`** (green bold) · `คะแนน {soft_score}`
     - Improvement badge (when `ga.soft_score < cpsat.soft_score`): green pill **`ดีขึ้น -{diff} คะแนน`** (or `คงเดิม (สมดุลดีที่สุดแล้ว)` when equal).
- **Footnote:** `คะแนนความสมดุล (ยิ่งต่ำยิ่งดี) คำนวณจากความต่างภาระสอนครูในแผนก ความสม่ำเสมอของชั่วโมงเรียนรายวัน และคาบว่างคั่นกลางวัน`

### 3.3 Teacher Load Bar Chart Grouped by Department (Chart.js)
- **Card Title:** **`ภาระสอนรายสัปดาห์ของครู แยกตามแผนกวิชา`**
- **Subtitle:** `เปรียบเทียบชั่วโมงสอนต่อสัปดาห์ของครูแต่ละคนกับค่าเฉลี่ยแผนก (ชี้หรือแตะแท่งกราฟเพื่อดูชั่วโมงรายวัน จ.–ศ.)`
- **Department Filter & Average Strip (above canvas):**
  - Filter pills (`min-height: 36px`, `rounded-full`):
    - `ทุกแผนก (23)` (active default)
    - `● สามัญสัมพันธ์ (เฉลี่ย 10.7 ชม.)` — dot `--color-dept-gen` (`#2563EB`)
    - `● ช่างยนต์ (เฉลี่ย 21.0 ชม.)` — dot `--color-dept-aut` (`#D97706`)
    - `● ช่างไฟฟ้า (เฉลี่ย 18.4 ชม.)` — dot `--color-dept-ele` (`#0284C7`)
    - `● เทคนิคพื้นฐาน (เฉลี่ย 13.3 ชม.)` — dot `--color-dept-bas` (`#6D28D9`)
    - `● เทคโนโลยีธุรกิจดิจิทัล (เฉลี่ย 12.4 ชม.)` — dot `--color-dept-dbt` (`#0D9488`)
- **Chart.js Configuration Guidelines (`vue-chartjs` `<Bar>`):**
  - **Ordering:** Group `teacher_load` contiguously by `department`, sorted descending by `hours` within each department.
  - **Colors:** Map each department to its `@theme` token (`--color-dept-gen`, `--color-dept-aut`, `--color-dept-ele`, `--color-dept-bas`, `--color-dept-dbt`). Fallback palette for custom departments in other colleges: `#4F46E5`, `#DB2777`, `#059669`, `#EA580C`, `#475569`.
  - **Axes:**
    - X-axis: Teacher short label (`รหัสครู` + first name, e.g., `AUT-01 วรเชษฐ์` or `AUT-01` on narrow view).
    - Y-axis: `ชั่วโมง / สัปดาห์` starting at `0`, suggested max `max(24, maxHours + 2)`, subtle horizontal gridlines `#E2E8F0`.
  - **Custom Tooltip (Critical for spec §15):**
    ```
    วรเชษฐ์ พูนทรัพย์ (AUT-01) · แผนกช่างยนต์
    รวม 22 ชม./สัปดาห์ (ค่าเฉลี่ยแผนก 21.0 ชม.)
    รายวัน: จ. 5 | อ. 4 | พ. 4 | พฤ. 5 | ศ. 4 ชม.
    ```
    If any single day in `per_day` is `>= 7`, add a subtle warning line in tooltip: `หมายเหตุ: มีวันสอนหนัก 7–8 ชม.`
  - **Accessibility fallback:** Clicking a bar navigates to `/jobs/:id?view=teacher&id={teacher_id}` so staff can inspect that teacher's timetable directly.

### 3.4 Room Utilization % Bar Chart (Chart.js)
- **Card Title:** **`อัตราการใช้ห้องเรียนและโรงฝึกงาน (%)`**
- **Subtitle:** `คำนวณจากชั่วโมงใช้งานจริงเทียบกับ 40 คาบเรียนต่อสัปดาห์`
- **Quick Summary Chips:**
  - `ใช้สูงสุด: {roomId} ({percent}%)`
  - `เฉลี่ยทั้งวิทยาลัย: {avgPercent}%`
- **Chart.js Configuration (`indexAxis: 'y'` horizontal bar):**
  - **Sorting:** Descending by `percent` (busiest workshops/labs at top).
  - **Default display:** Top 12 rooms so bars stay comfortable (`height: ~320px`), with toggle button below: **`แสดงห้องทั้งหมด ({roomsCount} ห้อง)`** / **`ย่อเหลือ 12 ห้องแรก`**.
  - **Bar Colors by Tier:**
    - `>= 75%` → `--color-room-high` (`#B45309` — ใช้งานหนาแน่น)
    - `40% – 74.9%` → `--color-room-mid` (`#1D4ED8` — สมดุล)
    - `< 40%` → `--color-room-low` (`#64748B` — ว่างมาก)
  - **Legend:** 3 compact dots: `หนาแน่น (≥ 75%)`, `สมดุล (40–74%)`, `ว่างมาก (< 40%)`.
  - **Tooltip:** `{room_id} {roomName} — ใช้งาน {hours}/40 ชม. ({percent}%)`.
  - **Click action:** Opens `/jobs/:id?view=room&id={room_id}`.

### 3.5 Group Daily Hours Heatmap (CSS Grid Table)
Per plan Task 9, implement as a **semantic CSS Grid table** (no Chart.js dependency needed).
- **Card Title:** **`ชั่วโมงเรียนรายวันของแต่ละกลุ่มเรียน (แผนที่ความร้อน)`**
- **Subtitle:** `ตรวจสอบความสม่ำเสมอตลอดสัปดาห์ (รวมกิจกรรมวันพุธ 2 ชม. แล้ว) · คลิกแถวเพื่อเปิดตารางของกลุ่มนั้น`
- **Color Legend Strip:**
  - `0 ชม.` (`--color-heat-0` `#F8FAFC`, border `#E2E8F0`, text `#64748B`)
  - `1–3 ชม.` (`--color-heat-1` `#DBEAFE`, text `#1E3A8A`)
  - `4–5 ชม.` (`--color-heat-2` `#93C5FD`, text `#0F172A`)
  - `6–7 ชม.` (`--color-heat-3` `#3B82F6`, text `#FFFFFF`)
  - `8 ชม.` (`--color-heat-4` `#1E3A8A`, text `#FFFFFF`)
- **Columns (CSS Grid `grid-template-columns: minmax(128px, 1.8fr) repeat(5, minmax(40px, 1fr)) minmax(64px, 0.9fr)` on desktop; `minmax(108px, 1.6fr) repeat(5, 36px) 50px` on 375px):**
  - Col 1: **กลุ่มเรียน** — Line 1: bold short label (`ชย.1 กลุ่ม 1`), Line 2: muted code (`692010101`).
  - Cols 2–6: **`จ.`**, **`อ.`**, **`พ.`**, **`พฤ.`**, **`ศ.`** — centered `36px` tall rounded (`6px`) heat tile showing exact integer hours (`7`, `6`, `8`, `5`) in `tabular-nums` semibold.
  - Col 7: **`รวม`** — weekly total (`33 ชม.`) + subtle balance indicator (`±1` in muted green when `max - min <= 1`, `±2` neutral, amber badge `ต่าง {spread}` when `max - min >= 3`).
- **Interactive state:** Row hover adds subtle `--color-bg-subtle` highlight; clicking navigates to `/jobs/:id?view=group&id={group_id}`.

---

## 4. Dashboard States (Exact Thai Copy)

### 4.1 Empty State — ยังไม่มีข้อมูล
Shown when `/dashboard` is visited without a solved job, or when the current job has been validated but not yet solved.
- **Layout:** Centered card (`max-width: 560px`, `padding: 40px 24px`, dashed border `1px dashed var(--color-border-strong)`, white surface).
- **Visual:** Calm muted dashboard bar-chart outline icon (`48px`, `#94A3B8`).
- **Heading:** **`ยังไม่มีข้อมูลตารางสอนสำหรับแสดงบนแดชบอร์ด`**
- **Body:** **`กรุณาอัปโหลดไฟล์ข้อมูลวิทยาลัย (.zip หรือ .xlsx) และกด "เริ่มจัดตารางสอน" เมื่อจัดเสร็จแล้ว ระบบจะแสดงสรุปภาระสอนครู อัตราการใช้ห้อง และแผนที่ความร้อนที่นี่`**
- **Primary Button:** **`ไปหน้าอัปโหลดข้อมูล`** (navigates to `/`)
- **Subtle Footnote:** `หมายเหตุ: แดชบอร์ดแสดงผลเฉพาะงานจัดตารางปัจจุบัน ไม่เก็บประวัติข้ามงาน`

### 4.2 Running / Loading State — กำลังจัดตารางสอน
Shown if the user navigates to `/jobs/:id/dashboard` while `status` is `queued` or `running`.
- **Top Section:** Active `StageProgress.vue` showing live progress across `Heuristic` → `CP-SAT` → `GA` (polling `GET /api/result/:id` every 1 second).
- **Below:** Subtle skeleton placeholders for the 6 KPI cards and chart boxes with caption **`กำลังรอผลการจัดตารางเพื่อคำนวณสถิติแดชบอร์ด...`**.

### 4.3 Cannot Schedule State — จัดตารางไม่ได้ (`infeasible` / `error`)
Shown when `status === "infeasible"` or `status === "error"`. **Do NOT render empty 0-filled charts** (which mislead users); instead show diagnostic evidence clearly:
1. **KPI Strip (6 Cards):**
   - Cards 1–5 display the uploaded dataset counts (`groups`, `teachers`, `rooms`, `courses`, `total_hours` from `summary`/result if present, or `—` if unavailable).
   - Card 6 turns solid red-tinted alert (`bg-error-bg border-error-border`): label `สถานะตาราง`, value **`จัดไม่ได้`** (or **`หมดเวลา`** for `error`).
2. **Pipeline Stage Panel:** Shows exact failure point:
   - `Heuristic`: `เสร็จ (ตารางร่าง)`
   - `CP-SAT`: Red badge **`จัดตารางไม่ได้`** (for `infeasible`) or **`หมดเวลา`** (for `error`) with elapsed seconds
   - `GA`: Muted dashed badge **`ข้ามขั้นนี้`**
3. **Diagnostic Issue Card (Red Left Border):**
   - Heading (if `infeasible`): **`ไม่สามารถจัดตารางให้ตรงตามเงื่อนไขทั้งหมดได้`**
   - Subtext: **`ระบบตรวจสอบพบเงื่อนไขที่ขัดแย้งกันในข้อมูลนำเข้า จึงไม่สร้างตารางที่มีคาบชน กรุณาตรวจสอบและแก้ไขตามรายการด้านล่าง`**
   - Heading (if `error`): **`หมดเวลา ลองเพิ่มเวลาประมวลผล`**
   - Subtext: **`ระบบยังไม่พบตารางที่ตรงตามกฎบังคับภายในเวลาที่กำหนด คุณสามารถลองเพิ่มเวลาเป็น 120 วินาที หรือลดความตึงของเงื่อนไขในไฟล์ข้อมูล`**
   - Renders `result.issues` via `IssueList.vue` (e.g., `แผนกช่างยนต์มีกลุ่มทำกิจกรรมวันพุธบ่าย 4 กลุ่ม แต่มีครูคุมได้ 3 คน`).
   - If `result.issues` is empty, displays a 3-point plain Thai vocational checklist:
     - `ตรวจสอบจำนวนครูที่คุมกิจกรรมวันพุธ 14:00–16:00 ว่าเพียงพอกับจำนวนกลุ่มเรียนในแต่ละแผนกหรือไม่`
     - `ตรวจสอบแผ่นงาน teacher_locks ว่าไม่ได้ล็อกครูคนเดียวกันให้สอนเกิน 40 ชม. หรือซ้ำช่วงกิจกรรม`
     - `ตรวจสอบความจุของห้องเรียน/โรงฝึกใน course_rooms ว่ามีห้องจุผู้เรียนได้เพียงพอหรือไม่`
   - Action Buttons:
     - Primary: **`แก้ไขไฟล์และอัปโหลดใหม่`** (navigates to `/`)
     - Secondary (shown on `error` timeout): **`ลองจัดตารางใหม่ (เพิ่มเวลา 120 วินาที)`**

---

## 5. Reference Implementation Notes for FRIDAY

- **Chart.js responsive height:** Wrap each Chart.js `<Bar>` in a fixed-height container (`h-[320px]` for Teacher Load, dynamic `min-h-[340px]` for Room Use) with `responsive: true, maintainAspectRatio: false`, and register `Sarabun` as `Chart.defaults.font.family`.
- **Single-source Thai formatting:** Use `Intl.NumberFormat('th-TH')` or `.toFixed(1)` for percentages and seconds; always pair numeric badges with `tabular-nums`.
- **Visual verification:** Compare rendered `DashboardView.vue` with `design/mockup-dashboard.html` at both `1280px` and `375px` widths.
