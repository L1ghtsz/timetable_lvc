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
| `--color-action` (new) | `#C2470A` (workshop orange, white text 5.0:1) | **only** the one "next step" button per page; never as text on white |
| `--color-action-hover` (new) | `#A83A06` (6.4:1) | |
| `--color-ink-active` (new) | `#34447A` | active sidebar item (white text 9.3:1), plus a 3 px white left bar |
| `--color-bg-page` | `#F4F6FA` | page background (cool grey, not cream) |
| `--color-border` | `#DCE2EA` | panel borders only |
| `--color-border-field` (new) | `#8A94A6` (3.06:1) | borders of inputs and selects (WCAG 1.4.11) |

**Inside the navy sidebar:**
- **Focus ring:** white, 2 px. The blue primary is only 2.4:1 on navy.
- **Muted text:** white at 70% opacity or more.
- **Error counts:** light red `#F87171` text, 4.8:1.

Keep the status colours (success, warning, error, info) and the timetable cell colours.

**Type:**
- **UI font:** IBM Plex Sans Thai (OFL licence), weights 400, 500 and 600.
  - Bundle woff2 files in `web/public/fonts/` next to `OFL.txt`; do not use a CDN.
  - Use `font-display: swap` and the stack `"IBM Plex Sans Thai", Sarabun, system-ui, sans-serif`.
  - Sarabun stays for the PDF.
- **Size scale:** 13 (captions only) / 15 (body) / 18 / 22 / 28 px.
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
3 จัดตาราง          -> /jobs/:id/data, with the solve button (data-solve-btn) focused
                       (disabled until imported, and while data errors exist: the server answers 400)
4 ตารางสอนและ PDF   -> /jobs/:id        (disabled until a timetable exists)
---
ดาวน์โหลดแม่แบบ .xlsx
```

- **Data dropdown (user request):** step 2 "ตรวจและแก้ข้อมูล" opens a dropdown (disclosure, `aria-expanded`) listing each data type in `TABLE_ORDER` order plus "ช่วงเวลาและกฎการจัด" (the rules tab):
  - Labels come from `tableLabel()`, each with its row count and an error count when there are any.
  - Clicking an item opens `/jobs/:id/data?table=<key>`; the rules tab key is `rules`.
    - Part 2 (97af20e) already makes DataView read and update `?table=` with `router.replace`, and an unknown key falls back to the first tab. Reuse that.
  - **Counts:** fetch them once per job and refresh them after a save or a new import. If the fetch fails or the job is gone, show the items without counts; the menu still works.
  - **Open or closed:** the dropdown starts open on a data page and closed elsewhere.
  - **Keyboard:** Enter or Space toggles it and Escape closes it.
  - **Mobile:** it works the same way in the mobile drawer.
- **Step numbers:** they are a real sequence here, so they are allowed.
  - Show a ✓ on a step when it is done (from the job status the home hub already reads).
  - The ✓ also has visually hidden text "เสร็จแล้ว" for screen readers.
- **Disabled steps:** use `aria-disabled="true"` and keep them in the tab order. The one-line reason (e.g. "นำเข้าไฟล์ก่อน") is visible on hover or focus and linked with `aria-describedby`. Enter does nothing.
- **Mobile drawer:** focus moves into the drawer when it opens and back to the menu button when it closes. Escape closes it.

**Header:**
- Show the page title only, plus the current job name, e.g. "ภาคเรียน 2/2569", when there is one.
- Only one header button, the menu button on mobile. The old "อัปโหลดไฟล์" and "ดูตารางสอน" header links are gone (committed in 97af20e).

**One next-step button per page:** orange (`--color-action`), top right of the page content. Never offer PDF unless a timetable exists.

| Job state | หน้าหลัก | นำเข้าไฟล์ page | ข้อมูล page | ตารางสอน page |
|---|---|---|---|---|
| No job, or job expired (404 → `/upload?lost=1`) | นำเข้าไฟล์ | none (the drop zone is the action) | นำเข้าไฟล์ | นำเข้าไฟล์ |
| Imported, has errors | แก้ข้อมูลที่ผิด (n รายการ) | แก้ข้อมูลที่ผิด (n รายการ) | none; errors listed per tab | แก้ข้อมูลที่ผิด |
| Imported, warnings only or clean | เริ่มจัดตาราง | เริ่มจัดตาราง | เริ่มจัดตาราง | เริ่มจัดตาราง |
| Queued or running (also after the user left and came back: resume the progress view; there is no cancel) | none; show progress | none; show progress | none; editing locked | none; show progress |
| Infeasible | แก้ข้อมูล | แก้ข้อมูล | จัดตารางใหม่ | แก้ข้อมูล |
| Error or timeout ("หมดเวลา") | จัดตารางใหม่ (เพิ่มเวลา) | จัดตารางใหม่ (เพิ่มเวลา) | จัดตารางใหม่ (เพิ่มเวลา) | จัดตารางใหม่ (เพิ่มเวลา) |
| Data edited after a solve (result removed, stale banner) | จัดตารางใหม่ | จัดตารางใหม่ | จัดตารางใหม่ | จัดตารางใหม่ |
| Timetable ready | ดาวน์โหลด PDF ทั้งหมด | ดูตารางสอน | ดูตารางสอน | ดาวน์โหลด PDF ทั้งหมด |
| Status fetch failed | ลองใหม่ | ลองใหม่ | ลองใหม่ | ลองใหม่ |

Put this in one function `nextStep(jobState, page)` so each page and the tests share it.

**Empty and error states:** say what happened and what to do, with the next-step button. Example: "ยังไม่มีตารางสอน นำเข้าไฟล์ Excel เพื่อเริ่ม". No apologies, no vague text.

**Dashboard charts:** keep them inside the home hub under "รายละเอียด" (home-hub spec §7). Do not add more charts.

## 4. Quality floor

- **Widths:** 1280 px and 375 px both work. On mobile the sidebar becomes the existing drawer, with the same order and step marks.
- **Keyboard focus:** visible on every link and button, with a focus ring of at least 3:1 against its background.
- **Text contrast:** at least 4.5:1, including white on navy and white on orange.
- **Reduced motion:** respect `prefers-reduced-motion`.

## 5. Tests

**vitest:**
- **Sidebar:**
  - Items appear in the order above, in the desktop sidebar and in the mobile drawer, with the same ✓ marks.
  - Disabled steps 2, 3 and 4 are focusable, have `aria-disabled="true"`, and have their reason via `aria-describedby`.
- **`nextStep`:** one test per row of the next-step table, at least for no job, expired job, errors, warnings only, running, infeasible, timeout, stale and ready.
- **Data dropdown:**
  - It lists all 9 types plus `rules`, and Enter, Space and Escape work.
  - `aria-expanded` changes when it opens and closes.
  - It is open on a data page and closed elsewhere.
  - Clicking "ครู" opens `?table=teachers` with the ครู tab active, and the counts update after a save.
- **Contrast:** a token test reads `web/src/style.css` and fails if any of these pairs drops below its minimum:
  - white on `--color-action` and white on `--color-ink`: 4.5:1
  - the sidebar focus ring: 3:1
- **Text guards:**
  - No "→" in buttons, no `uppercase` classes, no "แดชบอร์ด" label.
  - `package.json` has no `preline`.
  - The font files and `OFL.txt` exist and `style.css` references them.
  - A `prefers-reduced-motion` rule exists.
- **Old tests:** update the existing tests that check the old colours or Preline classes.

**Final check:** EDITH checks contrast and checks screenshots at 1280 px and 375 px. Use sample data only; no real teacher names in screenshots.
