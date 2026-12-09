# QA test plan v2: vocational timetable

Owner: EDITH. Basis: `docs/superpowers/specs/2026-12-09-vocational-timetable-design.md`, the plan (Global Constraints, Review Focus, T11), and `brief/spec.md` 9a for cloud limits. The v1 plan is in `qa/v1/`.
Results go to `qa/results.md`, bugs to `qa/bugs.md`. Bug reports use teacher ids, never names.

## How to run
- Checker: `.venv\Scripts\python.exe qa\check_timetable.py data\vocational_dataset_csv result.json` (exit 0 pass, 1 rule break, 2 nothing to check). It also accepts a `.zip` of CSVs.
- QA tests: `.venv\Scripts\python.exe -m pytest qa -v` (about 75 s, mostly the feasibility proofs).
- Upload files: `qa/datasets/` (expected result per file in its README). Reference upload: `data/vocational_dataset_csv.zip`.
- **Every bad input:** plain Thai message with table/row and how to fix, no `Traceback`/`Error:` text, no HTTP 500, `/api/health` still answers.

## A. Upload and validation
| ID | Steps | Expected |
|---|---|---|
| A01 | Upload the reference zip | ok=true; groups 11, teachers 23, rooms 25, courses 62, sections 106, total_hours 342, locks 0 |
| A02 | `GET /api/template`, open it, upload it | All 7 sheets plus optional ones, Thai headers, 2 sample rows each; no crash |
| A03 | `01_zip_subfolder`, `02_reference.xlsx` | Same summary as A01 |
| A04 | `03_locks_valid` | locks=2, no error |
| A05 | `04_lock_unqualified` | Warning only; solve allowed |
| A06 | `10_missing_file`, `11_missing_column` | Names the file / column |
| A07 | `12_cp874_csv` | Says which file must be saved as CSV UTF-8 |
| A08 | `13_group_over_38h` | "682191001 ... 39 ชม. ... 38 ชม." |
| A09 | `14_lock_unknown_teacher` | Error, table teacher_locks, row 2 |
| A10 | `17_course_over_8h` | Says maximum 8 h |
| A11 | `18_not_a_zip.txt`, `19_text_renamed.zip` | Rejected by UI and API |
| A12 | `20_over_6mb` | Rejected, names the 5 MB limit; `MAX_UPLOAD_MB` changes the limit |
| A13 | Edited copy: header with extra spaces, `-` instead of `–` in the name header, no BOM, hours `2.0` and blank | Accepted |
| A14 | Edited copy: hours "สอง"; duplicate id; unknown course in study_plans; section with no teacher; section with no room big enough | Each an error with table and row |
| A15 | Two mistakes in one file | Both reported at once |
| A16 | Edited copy: `study_plans` rows with different semester; `settings.college_name` present and absent | Warning; name used, else "วิทยาลัย" |
| A17 | Solve a job whose validation failed | 4xx Thai, no timetable |

## B. Hard rules (run the checker on every result)
| ID | Rule | Steps | Expected |
|---|---|---|---|
| B01 | Clashes (teacher, group, room) | Solve reference | No `CLASH` |
| B02 | Qualified teacher, one per section | same | No `TEACHER` |
| B03 | Locked teacher | `03`, `04` | Locked teacher teaches; checker PASS with the same zip as input |
| B04 | Room allowed and big enough | reference | No `ROOM` |
| B05 | Exact hours | reference | No `HOURS`; 342 h |
| B06 | Split sizes, different days, no lunch crossing | reference (7 h = 4+3, 6 h = 3+3) | No `BLOCK` |
| B07 | Activity Wed periods 6-7 only, in the activity area when allowed; nothing else for those groups then | reference | No `ACTIVITY`, `ROOM` |
| B08 | Timing | reference, default limit, 1 CPU if possible | Result within 60 s, `hard_violations` 0 at the final stage |
| B09 | Repeatability | Solve the same file twice | Same result (fixed seed per job, spec 12); both PASS |
| B10 | Very short time limit | `time_limit_sec: 1` | Valid timetable, or `error` "หมดเวลา..."; never partial, never `infeasible` |

## C. Soft goals (checker `soft:` line, improvements not failures)
| ID | Check | Expected |
|---|---|---|
| C01 | `max_load_gap_from_department_average` | Not worse after the GA stage than after CP-SAT |
| C02 | `group_day_spread_total` | No group with an 8 h day next to a 4 h day without reason |
| C03 | `teacher_gap_periods` and 3 teacher grids | No obviously avoidable gaps |

## D. Infeasible data
| ID | Steps | Expected |
|---|---|---|
| D01 | `15_activity_teacher_shortage` | Thai reason naming the automotive department, 4 needed, 3 available |
| D02 | `16_infeasible_same_activity_lock` | Upload error or `infeasible` with likely cause; no entries; GA not run |
| D03 | After D02, solve the reference | Works normally |

## E. API, jobs, security
| ID | Steps | Expected |
|---|---|---|
| E01 | Compare upload and result JSON with spec 9 | Fields present: `days`, `periods` (lunch), `groups`, `teachers`, `rooms`, `courses`, `entries`, `teacher_load`, `issues`, `stats` |
| E02 | `POST /api/solve/{id}` then poll result | Returns at once; `queued/running` with `stage` heuristic → cpsat → ga → done |
| E03 | Solve twice at once | Second gets 409; one run only |
| E04 | Unknown job id, `../..` ids, export before solving, bad `view`/`id` | 4xx Thai; nothing outside `JOBS_DIR` touched |
| E05 | `APP_ACCESS_CODE` set: every `/api/*` without, wrong, right header | 401, 401, OK; `/api/health` open without code |
| E06 | `/api/health` | 200 `{"status":"ok",...}` |
| E07 | Restart server after solving; shorten `JOB_TTL_HOURS` | Lost/expired job gives "กรุณาอัปโหลดใหม่"; old folders removed |
| E08 | Read server and engine logs after uploads and errors | No teacher names, no file contents |
| E09 | Zip with `../` entry names; zip that unpacks very large | Rejected, nothing written outside the job folder |
| E10 | Name containing `<img src=x onerror=alert(1)>` | Plain text in UI and PDF |
| E11 | `PORT`, `JOBS_DIR`, `SOLVER_TIME_LIMIT_SEC` overrides | Followed; `time_limit_sec` in the request is clamped to 10–300 s; without it the server uses `SOLVER_TIME_LIMIT_SEC` (default 60) |

## F. PDF
| ID | Steps | Expected |
|---|---|---|
| F01 | `view=group`, `teacher`, `room`, `all`, and each with `id` | A4 landscape, one page per entity, `id` gives 1 page |
| F02 | Render pages to images and inspect | Thai vowels and tone marks correct, nothing clipped, Sarabun embedded |
| F03 | Compare 3 pages with result.json | One wide cell per block, right periods, course name + code, teacher / group / group+teacher, room |
| F04 | Header and footer | College, semester/year, entity name, teacher view weekly hours, Buddhist-year date, page number |

## G. Web UI (desktop 1280 px and phone 375 px)
| ID | Steps | Expected |
|---|---|---|
| G01 | Open, download template, upload (button and drag), solve | Thai UI, no console errors, stage progress shown |
| G02 | Refresh during solving, press solve again | Progress resumes; no second run |
| G03 | Group, teacher and room views | Match result.json; blocks span the right columns |
| G04 | Dashboard | Cards match summary, clashes 0, load / room use / group-day charts match result.json |
| G05 | PDF buttons, with and without access code | Correct download both ways |
| G06 | Each bad file from `qa/datasets` | Thai message, solve blocked where expected |
| G07 | Phone width | No page-level sideways scroll; tables scroll inside their box; buttons tappable |

## H. Done criteria (spec 14)
| ID | Expected |
|---|---|
| H01 | Reference zip → timetable within 60 s, checker 0 breaks |
| H02 | All activities Wednesday 14:00-16:00; locked teachers respected |
| H03 | Bad files give Thai messages only; PDF Thai correct |
| H04 | `docs/setup.bat` + `docs/start.bat` work from a copy without `.venv` / `node_modules` (a truly clean PC is marked untested if unavailable) |
| H05 | Docker image works if Docker is available, else marked untested. No Render deploy without the user's approval |

## QA assumptions to confirm
1. Activity room: the group's activity area is mandatory when it is in the course's room list and large enough.
2. A locked teacher who is not listed for the course is valid (warning only).
