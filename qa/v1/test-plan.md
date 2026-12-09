# QA test plan: Auto Teaching Timetable v1

Owner: EDITH. Basis: `brief/spec.md` (including 9a), `design/ui-design.md`, `design/pdf-layout.md`.
Results go to `qa/results.md`, bugs to `qa/bugs.md` (Phase 2).

## How to run
- Datasets: `qa/datasets/` (expected result per file in its README). `data/` files come from the backend.
- Checker: `python qa/check_timetable.py <input.xlsx> <result.json>` (exit 0 pass, 1 rule break, 2 nothing to check).
- Checker self-test: `pytest qa/test_check_timetable.py`.
- App: `docs/start.bat`, then http://localhost:8000.
- **Common rule for every bad input:** a plain Thai message, no stack trace, no HTTP 500, server still answers `/api/health` afterwards.

## A. Upload and validation
| ID | Steps | Expected |
|---|---|---|
| A01 | `GET /api/template` | `template.xlsx` downloads, opens, has the 7 sheets and exact columns of spec 3 |
| A02 | Upload the untouched template | Either valid and solvable, or clear Thai errors; no crash |
| A03 | Upload `01_tiny_valid` | 200, `job_id`, ok=true, 0 errors, summary 3/2/3/3/6, total_periods 24; `available_slots` meaning is clear and matches the screen |
| A04 | Upload `02_thai_long_names`, `06_optional_blank` | ok=true; Thai text returned unchanged; defaults applied |
| A05 | Upload `03_blank_rows` | ok=true, same counts as A03 |
| A06 | Upload `04_blank_rows_then_error` | Error carries the real Excel row number from the README |
| A07 | Upload `10`, `11`, `12`, `13` (missing sheet / column / setting) | ok=false; error names the sheet and the missing item |
| A08 | Upload `14_header_only`, `15_empty_workbook` | Clear "no data / missing sheets" message |
| A09 | Upload `16_text_renamed`, `17_zero_bytes` | HTTP 4xx `{"detail": Thai}` |
| A10 | Upload a `.txt`, `.csv`, `.xls`, `.pdf` file | Rejected by UI and by API |
| A11 | Upload `20` to `23` (duplicate ids) | ok=false; error with sheet, row, id |
| A12 | Upload `24` to `28` (unknown ids) | ok=false; error with sheet, row, id |
| A13 | Upload `29` to `32` (bad numbers) | ok=false; error with sheet and row |
| A14 | Upload `33` to `36` (bad unavailable / period type) | Error (or warning for 34, 35); never silently dropped |
| A15 | File with several mistakes (edit a copy of 01: unknown teacher + duplicate class) | All reported at once, not one per upload |
| A16 | ids and values with leading/trailing spaces; numbers stored as text | Trimmed and accepted, or clear error |
| A17 | After any ok=false upload, call solve on its `job_id` | HTTP 4xx Thai message, no timetable |

## B. Hard rules (spec 4)
For each: upload, solve, save the Result JSON, run the checker.

| ID | Rule | Steps | Expected |
|---|---|---|---|
| B01 | 1 teacher clash | `data/sample_school.xlsx` and 01 | No `R1` |
| B02 | 2 class clash | same | No `R2` |
| B03 | 3 room clash | same; check the shared lab `LAB1` in 01 | No `R3` |
| B04 | 4 exact periods | same | No `R4`; `stats.lessons` = sum of periods_per_week |
| B05 | 5 break/lunch/unavailable | 01: T01 never Monday 1-2, T02 never Friday 7; nothing in periods 3, 6 | No `R5` |
| B06 | 6 room type | 01: SC only in LAB1 | No `R6` |
| B07 | 7 daily maximums | 01: TH max 1/day, T01 max 5/day | No `R7` |
| B08 | 8 double periods | 01: SC in pairs 1-2, 4-5 or 7-8 only | No `R8` |
| B09 | Odd double | `05_odd_double_period` | One double + one single, or a clear Thai rejection |
| B10 | Homeroom / fixed room (spec 3) | 01 and 06 | No `ROOM`; class without homeroom gets a free normal room |
| B11 | Repeatability | Solve sample_school 3 times | All 3 pass the checker |
| B12 | Short time limit | `time_limit_sec: 1` on sample_school | Complete valid timetable or clear failure; never a partial or broken one |

## C. Soft goals (spot checks, checker prints a `soft:` line)
| ID | Steps | Expected |
|---|---|---|
| C01 | Check `subjects_not_on_separate_days` on sample_school | Mostly empty apart from double periods |
| C02 | Check `teacher_max_minus_min_per_day` | Typically 2 or less; investigate outliers |
| C03 | Check `teacher_gaps_per_week` and 3 teachers' grids | No obviously avoidable long gaps |

Soft findings are reported as improvements, not failures.

## D. Infeasible data
| ID | Steps | Expected |
|---|---|---|
| D01 | `40_teacher_overloaded` | Thai message naming the teacher and both numbers (like "32 คาบ ... 30 คาบ") |
| D02 | `41_teacher_daily_cap`, `46`, `47` | Reason names the daily limit |
| D03 | `42_class_overloaded` | Reason names class M1-1, 31 vs 30 |
| D04 | `43_room_type_missing`, `44_fixed_room_wrong_type` | Reason names the subject / room type |
| D05 | `45_impossible_double` | Reason mentions double periods |
| D06 | `48_lab_overbooked` | Reason mentions the lab / room type |
| D07 | `49_hidden_conflict` | status=infeasible, entries empty, likely reasons in `issues`, within time limit |
| D08 | After D07, upload 01 and solve | Works normally |

## E. API contract and errors
| ID | Steps | Expected |
|---|---|---|
| E01 | Compare upload, solve and result JSON with spec 7 | All fields present with the right types |
| E02 | `POST /api/solve/nope`, `GET /api/result/nope`, `GET /api/export/nope.pdf?view=class` | 404 `{"detail": Thai}` |
| E03 | `GET /api/result/{id}` and export before solving | 4xx Thai, no crash |
| E04 | `POST /api/upload` without a file | 4xx with Thai `detail` string (not FastAPI's default English list) |
| E05 | `view=bad`, no `view`, `id=nope` on export | 4xx Thai, or documented default for no view |
| E06 | Solve with no body, `{}`, `time_limit_sec` -1, 0, "abc", 999999, broken JSON | Default or 4xx; server limit never exceeded |
| E07 | `job_id` like `../../x` or `..%2F..%2Fx` | 404; no file outside `JOBS_DIR` is read or written |
| E08 | Two users upload different files and solve at the same time | Each gets only their own result |
| E09 | Names containing `<img src=x onerror=alert(1)>` | Shown as plain text in UI and PDF |

## F. PDF (spec 8, pdf-layout.md)
| ID | Steps | Expected |
|---|---|---|
| F01 | Export `view=class` for sample_school | A4 landscape, pages = number of classes, one class per page |
| F02 | `view=teacher` | Pages = number of teachers; cells show class instead of teacher |
| F03 | `view=all` | Class pages then teacher pages; `หน้า X / Y` continuous |
| F04 | `view=class&id=<one>`, `view=teacher&id=<one>` | Exactly 1 page, right entity |
| F05 | Render pages to images, inspect `02_thai_long_names` (ปิ่น, ฟ้า, ผึ้ง, น้ำ, ผู้ใหญ่, กฤษฎิ์ฐิติ) | Vowels and tone marks not overlapping, clipped or detached; no empty boxes |
| F06 | Same file, long names | Text stays inside its cell/header; truncation does not split a mark from its letter |
| F07 | Compare 3 pages cell by cell with Result JSON | Same day, period, subject, teacher/class, room |
| F08 | Header and footer | School, semester, class/teacher; Thai date with Buddhist year (2569); page number |
| F09 | Grid | Rows = days, columns = periods with times; break/lunch narrow and shaded |
| F10 | 6-day week and 10+ periods (edit a copy of 01) | Still fits one page |
| F11 | Fonts and file name | Sarabun embedded; download name readable |

## G. UI flow
Run G01 to G09 at desktop 1280 px, then G10 to G12 at phone 375 px.

| ID | Steps | Expected |
|---|---|---|
| G01 | Open `/` | Thai page, steps 1-2 visible, no console errors, no missing files |
| G02 | Download template, then upload 01 by button and by drag-and-drop | Moves to step 3 with correct summary |
| G03 | Upload an error file | Errors with sheet and row; solve button disabled |
| G04 | Upload warnings-only file | Warnings shown, solve still allowed |
| G05 | Solve | Progress with elapsed time; button cannot double-submit |
| G06 | Preview: switch class/teacher, picker, previous/next | Grid matches Result JSON; ends disabled |
| G07 | All PDF buttons in steps 5 and 6 | Correct file each time |
| G08 | Infeasible file (49) | Thai reasons and a way back to upload |
| G09 | `เริ่มใหม่`, refresh mid-flow, browser back, stop the server mid-solve | No stuck spinner or blank page; Thai message |
| G10 | Full flow at 375 px | Compact stepper; no sideways page scroll; buttons at least 44 px |
| G11 | Timetable at 375 px | Grid scrolls inside its box; day column stays fixed |
| G12 | Long Thai names at 375 px and 768 px | No clipping or overlap |

## H. Done criteria (spec 9)
| ID | Steps | Expected |
|---|---|---|
| H01 | Upload and solve `data/sample_school.xlsx`, time it, run checker | Under 60 s, 0 hard-rule breaks, about 12 classes and 25 teachers |
| H02 | All of A, D, E | No crash or stack trace anywhere |
| H03 | F05 to F08 | PDF opens in browser and a PDF reader with correct Thai |
| H04 | On a copy with no `.venv`: `docs/setup.bat` (if needed) then `docs/start.bat` | App starts at localhost:8000; missing Python gives a readable message. A truly clean Windows machine is noted as untested if unavailable |
| H05 | Whole plan | All pass, or open bugs listed with severity |

## I. Cloud readiness (spec 9a)
Test locally with env vars; nothing is deployed or published.

| ID | Steps | Expected |
|---|---|---|
| I01 | `GET /api/health` | 200 `{"status":"ok","version":"1.0.0"}`, also when an access code is set |
| I02 | No `APP_ACCESS_CODE`: use the app | No code screen, no 401 |
| I03 | With code set: upload, solve, result, export, template **without** header | 401 Thai `detail` on each protected call (spec says "API"; health stays open) |
| I04 | Same with a wrong header, then the right header | 401, then normal |
| I05 | UI with code set | Asks once, wrong code shows Thai error, right code reused; PDF and template downloads still work (they need the header, a plain link will not send it) |
| I06 | `MAX_UPLOAD_MB=5` with `18_over_5mb`; then `MAX_UPLOAD_MB=1` with a 2 MB file | 4xx Thai; limit follows the variable |
| I07 | `50`, `51`, `52` | Rejected with the limit named; exactly 200 / 500 / 5000 accepted |
| I08 | `SOLVER_TIME_LIMIT_SEC=5`, request `time_limit_sec: 600` | Server cap wins |
| I09 | Send two solves for one job at once | One runs; the other gets a clear 4xx (409) |
| I10 | Solve, restart server, request result/export; then use the UI | 404 or reload from `JOBS_DIR`; if lost, "กรุณาอัปโหลดใหม่" and back to step 2 |
| I11 | Set `JOB_TTL_HOURS` very small (or age a job file), trigger cleanup | Old job removed from memory and disk; new jobs kept |
| I12 | `PORT=9123`, `JOBS_DIR=<temp folder>` | Server and files follow the variables |
| I13 | Read server logs after uploads and errors | No teacher names or file contents |
| I14 | If Docker is installed: build and run the image, repeat I01, H01, F05 | Works, Thai PDF correct inside the container. Otherwise mark untested |
| I15 | Limit the process to 1 CPU / 512 MB if possible, solve sample_school | Valid timetable (Render small plan); 1 CPU / 1 GB finishes within the limit |
| I16 | Review `render.yaml`, `Dockerfile`, `.dockerignore` | Health check path, env vars, no secrets or local jobs in the image |

## Spec gaps to confirm (QA assumption used until told otherwise)
1. `block_size=2` with odd `periods_per_week`: one single allowed.
2. `max_per_day` default 2 also applies to double periods.
3. `available_slots`: per class (days x teach periods) or school total is not defined.
4. Which endpoints need the access code: assumed all except `/api/health` and the static page.
