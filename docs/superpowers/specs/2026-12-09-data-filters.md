# Data page filters (Part 2b)

User, 2026-12-09, with a screenshot of the ข้อมูล page:
"เพิ่มตัวกรองข้อมูล เช่น แผนก ระดับชั้น เพิ่มตัวกรองคุณครู แผนก ตัวกรองห้องเรียน แยกปฏิบัติ ทฤษฎี".

Today each table has one filter dropdown ("กรอง: ทั้งหมด"), picked by guessing the column (`filterColumn` in DataView.vue). Replace that with a fixed list of filters per table.

## Filters per table

Put this list in `web/src/dataRules.js` as `TABLE_FILTERS`. DataView renders one `<select>` per filter, next to the search box. Each select's first option is "ทั้งหมด".

| Table | Filter label | Column | Options |
|---|---|---|---|
| student_groups (กลุ่มเรียน) | แผนก | สาขาวิชา | distinct values in the rows |
| student_groups | ระดับชั้น | ชั้นปี ปวช. | distinct values, shown as "ปวช.1", "ปวช.2", "ปวช.3", sorted by number |
| teachers (ครู) | แผนก | แผนกวิชา | distinct values |
| rooms (ห้อง) | ลักษณะห้อง | ประเภทห้อง (grouped) | ทฤษฎี, ปฏิบัติ, กิจกรรม, อื่น ๆ |
| rooms | ประเภทห้อง | ประเภทห้อง | distinct values |
| courses (รายวิชา) | หมวดวิชา | หมวดวิชา | distinct values (kept as today) |
| courses | ลักษณะวิชา | from ทฤษฎี/ปฏิบัติ hours | มีทฤษฎี, มีปฏิบัติ, ทฤษฎีอย่างเดียว, ปฏิบัติอย่างเดียว |
| teacher_courses, course_rooms, study_plans | none | | search box only |

**Room groups (ลักษณะห้อง):**
- **ทฤษฎี:** ทั่วไป, ห้องเรียนทฤษฎี, ห้องทฤษฎี
- **ปฏิบัติ:** ห้องปฏิบัติการ, โรงฝึกงาน, ห้องคอมพิวเตอร์, ลานฝึก
- **กิจกรรม:** พื้นที่กิจกรรม, ลานกิจกรรม, สนามกิจกรรม, ห้องอเนกประสงค์
- **อื่น ๆ:** any other value, or an empty one

**Course kinds (ลักษณะวิชา):** read the two hour columns "ทฤษฎี (ชม./สัปดาห์)" and "ปฏิบัติ (ชม./สัปดาห์)"; treat an empty value as 0.
- "มีทฤษฎี" means theory > 0.
- "มีปฏิบัติ" means practice > 0.
- "ทฤษฎีอย่างเดียว" means theory > 0 and practice = 0.
- "ปฏิบัติอย่างเดียว" means practice > 0 and theory = 0.

## Behaviour

- **Combining:** all filters and the search box combine with AND, and the "only problem rows" toggle still works.
  - Changing any filter goes back to page 1.
  - The "แสดง x–y จาก n รายการ (ทั้งหมด N)" text keeps working.
- **Counts:** each option shows its row count, e.g. "ช่างยนต์ (4)".
- **Clearing:** when any filter is set, a "ล้างตัวกรอง" button clears all filters and the search box.
- **URL:** keep the filters in the query as `f_<key>=<value>`, so a link or a refresh keeps them.
  - Each filter in `TABLE_FILTERS` has a short key: `dept`, `level`, `roomkind`, `roomtype`, `category`, `coursekind`.
  - Switching tabs drops the `f_` keys.
  - An unknown value means no filter.
- **Mobile:** on a 375 px screen the selects wrap to their own lines at full width.
- **Code:** remove `filterColumn`/`filterOptions`; filters come only from `TABLE_FILTERS`. No new npm packages.

## Home page (dashboard) filters, Part 2c

User, 2026-12-09, with a screenshot of the dashboard and its teacher-load chart: "ในหน้าแดชบอร์ด ต้องการเพิ่มตัวกรองข้อมูลเหมือนกัน ให้แยกเป็นแผนก และระดับชั้น".

**Where:** one filter bar on the home page (DashboardView), above the summary numbers. It has two selects, **แผนก** and **ระดับชั้น**, plus "ล้างตัวกรอง".

**Rule:** the filter picks student groups, and every number and chart on the page is recomputed from the timetable entries of those groups only.
- **Picking groups:**
  - Options come from the `student_groups` rows, which the home hub already fetches with getJobData.
  - แผนก matches สาขาวิชา; ระดับชั้น matches ชั้นปี ปวช. and is shown as ปวช.1, ปวช.2 and so on.
  - Join entries to groups by `group_id` = รหัสกลุ่มเรียน.
- **What gets recomputed:**
  - Summary numbers: group count, the teachers and rooms that appear in the filtered entries, course count, and total hours. Clashes stay a whole-timetable number, labelled as such.
  - **Teacher-load chart:** shows only teachers who teach the chosen groups, and counts only those hours. The caption changes to "ชั่วโมงที่สอนกลุ่มเรียนที่เลือก" while a filter is on.
  - **Room chart and group-day chart:** both use only the filtered entries.
  - **Coverage and unused lists:** these stay whole-job and are not filtered. Show a short note when a filter is on.
- **Empty result:** if the filter leaves no groups, show "ไม่มีกลุ่มเรียนตรงกับตัวกรอง" and the clear button instead of empty charts.
- **URL:** keep the filters as `f_dept` and `f_level` in the query, like the data page. A bad value means no filter.
- **Code:** use one helper, `filterEntries(entries, groupRows, {dept, level})`, in dataRules.js or a small new file. The page and the tests share it.

**Tests:**
- แผนก ช่างยนต์ keeps only entries of ช่างยนต์ groups.
- แผนก + ระดับชั้น combine with AND.
- Teacher-load totals equal the sum of the filtered entry lengths.
- An empty filter result shows the empty message.
- `?f_dept=bogus` shows everything.

## Tests (vitest)

- **กลุ่มเรียน:** แผนก "ช่างยนต์" together with ระดับชั้น "ปวช.1" shows only those rows. Clearing returns all of them.
- **ครู:** filtering by แผนก works.
- **ห้อง:** ลักษณะห้อง "ปฏิบัติ" shows ห้องปฏิบัติการ, โรงฝึกงาน, ห้องคอมพิวเตอร์ and ลานฝึก. An unknown type goes to "อื่น ๆ".
- **รายวิชา:** "ปฏิบัติอย่างเดียว" excludes a course with theory > 0. An empty hour value counts as 0.
- **Combining and paging:** a filter plus the search box combine; the page resets to 1; the option counts are right.
- **URL:** `?table=rooms&f_roomkind=ปฏิบัติ` restores the filter, and a bad value shows all rows.
- **No filters:** tables without filters show no selects.
