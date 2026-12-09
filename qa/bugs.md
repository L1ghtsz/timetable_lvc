# Bugs: e2e on http://localhost:8011 (real engine), 2026-12-09

Tested: commit 7a2884b plus the uncommitted working tree (engine, DashboardView); web build index-DESX6xEV.js (10:00); Edge, 375px and 1280px.
Severity: High = wrong or lost information in a normal flow; Medium = confusing or hard to act on; Low = cosmetic.
Screenshots are in `qa/screenshots/`.

## B1 High: refresh after upload (before solving) says the job expired (owner: web / server)
- File: `01_zip_subfolder.zip`
- Steps: upload, wait for the summary, press F5.
- Expected: summary and the "จัดตาราง" button come back.
- Actual: red "งานนี้หมดอายุหรือเซิร์ฟเวอร์เริ่มใหม่ กรุณาอัปโหลดใหม่"; the job is forgotten. `GET /api/result/:id` answers 404 for a job that exists but was never solved, and the web reads 404 as "lost".
- Screenshot: `reload-before-solve-*.png`

## B2 High: uploading a new file while solving mixes two jobs (owner: web)
- Files: `01_zip_subfolder.zip`, then `13_group_over_38h.zip`
- Steps: upload 01, press จัดตาราง, after 3 s upload 13 (the upload button stays enabled).
- Expected: upload blocked while solving, or the old job stops updating the page.
- Actual: 13's error list shows under old progress still saying "กำลังจัดตาราง"; when 01 finishes the page jumps to 01's timetable and 13's errors are gone. `lastJobId` points to 13.
- Cause seen in code: `UploadView.vue` does not stop the old poller on a new upload.

## B3 High: dashboard of an infeasible job looks like a real result (owner: web / engine)
- File: `16_infeasible_same_activity_lock.zip`
- Steps: upload, solve, open `/jobs/<id>/dashboard`.
- Expected: the "ไม่สามารถจัดตารางให้ตรงตามเงื่อนไขทั้งหมดได้" panel.
- Actual: empty charts, all groups "0 ชม. สม่ำเสมอ", and "คาบชน 212". The error panel never shows because the engine still sends `dashboard` for failed jobs, so the `v-else-if` is never reached. The CP-SAT step also reads "ผิดกฎ 212 ข้อ".
- Screenshot: `dashboard-infeasible-*.png`

## B4 Medium: infeasible reason does not say what to fix (owner: engine / web)
- File: `16_infeasible_same_activity_lock.zip` (AUT-01 locked to two activities at the same time)
- Expected: Thai reason naming the teacher lock (teacher_locks table).
- Actual: "ข้อมูล แถวที่ 1 / จัดตารางไม่ได้ภายใต้ข้อกำหนดปัจจุบัน กรุณาตรวจจำนวนครู ห้อง และช่วงเวลากิจกรรม". "แถวที่ 1" points to no real row. It ends in about 5 s and does not hang.

## B5 Medium: one broken table floods the error list (owner: engine)
- Expected: the root error, maybe a few related ones.
- Actual: `10_missing_file.zip` 111 errors (19 exact repeats); `11_missing_column.zip` 88 ("ไม่พบรายวิชารหัส" with an empty code); `12_cp874_csv.zip` 265 ("ไม่พบครูรหัส ..."). The root error is first, but on a phone the list is very long. File-level errors also say "แถวที่ 1".

## B6 Medium: PDF lines run through text (owner: engine)
- File: `01_zip_subfolder.zip`, "ดาวน์โหลด PDF" (page 1)
- Expected: a multi-period block is one cell; header text is clear.
- Actual: period borders cross the course/room text of merged blocks; the header rule strikes through "ภาคเรียนที่ 2/2569"; some course names are cut ("(20000-1...", "(20...").

## B7 Low: after F5 during solving, no jump to the timetable (owner: web)
- File: `01_zip_subfolder.zip`
- Expected: same as without refresh (page opens `/jobs/<id>`).
- Actual: stays on `/` with "ดูตารางล่าสุด"; the upload summary is gone. Progress itself is correct.

## B8 Low: phone dashboard chart labels (owner: web)
- At 375px the room names are cut on the left, and only 8 of 23 teachers and about half of the 25 rooms have a label.
- Screenshot: `dashboard-375.png`

## B9 Low: unknown address shows a blank page (owner: web)
- Steps: open `/nope`. Expected: redirect home or "not found". Actual: header only.
