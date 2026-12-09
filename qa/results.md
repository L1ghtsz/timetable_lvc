# e2e results: 2026-12-09, http://localhost:8011 (real engine)

Run: `python qa/e2e_test.py upload`, then `solve`, then `pages` (needs Playwright and Edge). Bugs: `qa/bugs.md`.
The script records what the browser shows; pass/fail below was judged by reading that record and the screenshots.

## Passed
- 01, 02: accepted, summary 11/23/25/62/106/342.
- 03: accepted, 2 locks; result has 692010101 = AUT-02, 692010102 = AUT-01.
- 04: accepted with 1 Thai warning; GEN-01 teaches the locked course.
- 10-15, 17, 19: Thai errors, solve button disabled (list noise: B5).
- 18, 20: Thai message (only .zip/.xlsx; over 5 MB), no solve button.
- 16: infeasible in about 5 s, Thai message, no entries, no hang (wording: B4).
- Solve 01-04: optimal in about 63 s; `check_timetable.py` PASS, 0 hard-rule breaks each.
- Double click, second POST (409) and F5 during solving: one solver run only.
- The known red "ทำรายการไม่สำเร็จ..." box did not appear.
- Timetable tabs: 11 groups, 23 teachers, 25 rooms.
- PDF now works on 8011: current view 11 pages, all 59 pages (layout: B6).
- Template download gives template.xlsx.
- Unknown job id goes home with the "expired" message.
- No sideways page scroll at 375px or 1280px on any page; wide tables scroll inside their box.

## Not checked
- Real phones, Safari, Firefox (Edge only, phone width simulated).
- Server restart during a job, access code, engine crash message, two users at once, `MAX_UPLOAD_MB` other than 5.
- PDF: only page 1 looked at.
