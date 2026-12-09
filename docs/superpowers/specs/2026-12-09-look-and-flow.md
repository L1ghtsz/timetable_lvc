# Look and flow refresh (Part 3)

User, 2026-12-09: the scheduler works now, but the web pages "look not modern" and "are hard to use".
This spec fixes both. It builds on the home hub (2026-12-09-home-hub.md) and comes after it.

## 1. Who and what

- **Users:** academic staff at a Thai vocational college (ฝ่ายวิชาการ). They use it a few times per term, often for the first time, on a laptop, sometimes on a phone.
- **Main job:** get from "I have the Excel file" to "I have a timetable PDF to print", with the least thought.
- **Why it feels hard now:**
  - The menu groups pages by type ("ภาพรวม / จัดการข้อมูล / เครื่องมือ"), not by the order of the work.
  - No page says what to do next.
  - Two buttons on the same page lead to the same place.
- **Why it feels generic now:** it uses the Preline admin-kit look. Every block is the same rounded white card with the same shadow, the brand colour is standard blue (#2563EB), and the font is Sarabun, which reads like a government form.

## 2. Look (tokens)

Replace the `@theme` colours in `web/src/style.css`. Keep the token names, so components keep working; change only the values below and add the new ones.

| Token | Value | Use |
|---|---|---|
| `--color-ink` (new) | `#1F2D5C` (กรมท่า, navy) | sidebar background, page titles |
| `--color-primary` | `#2F5BEA` | links, selected tabs, focus ring |
| `--color-primary-hover` | `#2449C4` | |
| `--color-action` (new) | `#E8590C` (workshop orange) | **only** the one "next step" button per page |
| `--color-action-hover` (new) | `#C2470A` | |
| `--color-bg-page` | `#F4F6FA` | page background (cool grey, not cream) |
| `--color-border` | `#DCE2EA` | |

Keep the status colours (success, warning, error, info) and the timetable cell colours.

**Type:**
- **UI font:** IBM Plex Sans Thai (OFL licence), weights 400, 500 and 600.
  - Bundle the TTF files in `web/public/fonts/` next to `OFL.txt`; do not use a CDN.
  - Sarabun stays for the PDF only.
- **Size scale:** 13 / 15 (body) / 18 / 22 / 28 px.
- **Numbers:** use `font-variant-numeric: tabular-nums` in tables and counts.

**Surfaces:** stop using the same card for everything.
- **Main panels:** white background, 1 px border, 8 px radius, no shadow.
- **Small stats:** no card. Show them as a quiet row of number + label, divided by thin lines.
- **Shadow:** only on things that float, i.e. dialogs, the drawer and dropdowns.

**Do not use:**
- all-caps labels
- a small label above every heading
- gradient backgrounds
- "→" in button text
- hover animation on every card
- the preline npm package or copied Preline Pro code

## 3. Flow (the main fix)

**Sidebar:** navy (`--color-ink`) with white text. Items follow the order of the work:

```
หน้าหลัก
1 นำเข้าไฟล์        -> /upload
2 ตรวจและแก้ข้อมูล  -> /jobs/:id/data   (disabled until a file is imported)
3 จัดตาราง          -> /upload step "จัดตาราง" or the job's solve action
4 ตารางสอนและ PDF   -> /jobs/:id        (disabled until a timetable exists)
---
ดาวน์โหลดแม่แบบ .xlsx
```

- **Data dropdown (user request):** step 2 "ตรวจและแก้ข้อมูล" opens a dropdown (disclosure, `aria-expanded`) listing each data type in `TABLE_ORDER` order plus "ช่วงเวลาและกฎการจัด" (the rules tab):
  - Labels come from `tableLabel()`, each with its row count and a red count of errors when there are any.
  - Clicking an item opens `/jobs/:id/data?table=<key>`. DataView reads `route.query.table` to pick the tab, and selecting a tab updates the query with `router.replace`, so a link or a page refresh keeps the tab.
  - An unknown key falls back to the first tab.
  - The dropdown starts open on a data page and closed elsewhere. It works the same way in the mobile drawer.
- **Step numbers:** they are a real sequence here, so they are allowed. Show a ✓ on a step when it is done (from the job status the home hub already reads).
- **Disabled steps:** show a one-line reason when hovered or focused, e.g. "นำเข้าไฟล์ก่อน".

**Header:**
- Show the page title only, plus the current job name, e.g. "ภาคเรียน 2/2569", when there is one.
- No duplicate buttons: the uncommitted change that removed them stays removed.

**One next-step button per page:** orange (`--color-action`), top right of the page content.

| Page | Next-step button |
|---|---|
| หน้าหลัก, no job | นำเข้าไฟล์ |
| After import with errors | แก้ข้อมูลที่ผิด (n รายการ) |
| After import, no errors | เริ่มจัดตาราง |
| While solving | none; show progress |
| Timetable ready | ดาวน์โหลด PDF ทั้งหมด |

**Empty and error states:** say what happened and what to do, with the next-step button. Example: "ยังไม่มีตารางสอน นำเข้าไฟล์ Excel เพื่อเริ่ม". No apologies, no vague text.

**Dashboard charts:** keep them inside the home hub under "รายละเอียด" (home-hub spec §7). Do not add more charts.

## 4. Quality floor

- **Widths:** 1280 px and 375 px both work. On mobile the sidebar becomes the existing drawer, with the same order and step marks.
- **Keyboard focus:** visible on every link and button; contrast at least 4.5:1 for text, including white on navy and white on orange.
- **Reduced motion:** respect `prefers-reduced-motion`.

## 5. Tests

**vitest:**
- The sidebar shows items in the order above.
- Steps 2 and 4 are disabled with a reason when there is no job, or no timetable.
- Each next-step label in the table matches its state.
- The data dropdown lists all 9 types plus the rules tab. Clicking "ครู" opens `?table=teachers` with the ครู tab active. `?table=bogus` shows the first tab.
- The header has no duplicate "ดูตารางสอน"/"อัปโหลดไฟล์" links.

**Final check:** EDITH checks contrast and checks screenshots at 1280 px and 375 px. Use sample data only; no real teacher names in screenshots.
