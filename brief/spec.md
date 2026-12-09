# ระบบจัดตารางสอนอัตโนมัติ (Auto Teaching Timetable) – Spec v1

Owner: Hojun (Team Lead) · Updated: 2026-12-09

## 1. Goal
A local web app for a school: the user uploads one Excel file with teachers, classes, subjects, rooms and teaching loads → the system checks the data, builds a clash-free weekly timetable automatically → the user previews it and downloads PDF timetables (per class and per teacher).

UI language: **Thai**. Code, comments, API field names: English.

## 2. User flow
```
[1 ดาวน์โหลดแม่แบบ] → [2 อัปโหลดไฟล์ .xlsx] → [3 ตรวจข้อมูล: errors/warnings]
      → [4 จัดตาราง (progress)] → [5 ดูตัวอย่าง: รายห้อง / รายครู] → [6 ดาวน์โหลด PDF]
```

## 3. Input file (`.xlsx`, one workbook, 7 sheets, header row = row 1)
Sheet and column names are fixed (English). Values may be Thai.

| Sheet | Columns | Notes |
|---|---|---|
| `settings` | `key`, `value` | keys: `school_name`, `semester` (e.g. 2/2569), `days` (comma list, e.g. `จันทร์,อังคาร,พุธ,พฤหัสบดี,ศุกร์`) |
| `periods` | `period`, `start_time`, `end_time`, `type` | `type` = `teach` / `break` / `lunch`. Only `teach` periods get lessons |
| `teachers` | `teacher_id`, `name`, `max_periods_per_day`, `unavailable` | `max_periods_per_day` optional. `unavailable` optional, format `จันทร์:1-2;ศุกร์:7` |
| `classes` | `class_id`, `name`, `homeroom_room_id` | e.g. `M1-1`, `ม.1/1`, `R101` (homeroom optional) |
| `rooms` | `room_id`, `name`, `room_type` | `room_type`: `normal`, `science_lab`, `computer`, `gym`, `music`, `art`, ... free text |
| `subjects` | `subject_id`, `name`, `room_type` | `room_type` default `normal` |
| `assignments` | `class_id`, `subject_id`, `teacher_id`, `periods_per_week`, `max_per_day`, `block_size`, `room_id` | one row = one teacher teaches one subject to one class. `max_per_day` default 2. `block_size` 1 or 2 (2 = double period, consecutive). `room_id` optional fixed room |

Lessons of `room_type = normal` with no `room_id` go to the class `homeroom_room_id` if set, else any free `normal` room.

## 4. Scheduling rules
**Hard (must never break)**
1. A teacher teaches at most one lesson per slot.
2. A class has at most one lesson per slot.
3. A room hosts at most one lesson per slot.
4. Each assignment gets exactly `periods_per_week` periods.
5. No lessons in `break`/`lunch` periods or in a teacher's `unavailable` slots.
6. Room type of the lesson matches the room.
7. `max_per_day` per class+subject; `max_periods_per_day` per teacher.
8. `block_size = 2` lessons are consecutive in the same day and do not cross a break/lunch.

**Soft (optimise)**
- Spread a subject across different days.
- Balance each teacher's load across days.
- Few empty gaps in a teacher's day.

**Clarifications (Hojun, 2026-12-09)**
- `block_size = 2` with odd `periods_per_week` → as many doubles as possible + one single (e.g. 3 → one double + one single).
- `max_per_day` counts periods, doubles included (default 2 → at most one double per day for that class+subject).
- Summary fields: `teach_slots_per_week` = number of days × number of `teach` periods; `available_slots` = `teach_slots_per_week` × number of classes; `total_periods` = sum of `periods_per_week` of all assignments.
- Access code (§9a) protects every `/api/*` route except `/api/health`. The frontend downloads the template and PDFs with `fetch` + header `X-Access-Code`, then saves the blob (no plain `<a href>` links to the API).

**Before solving**, run quick checks and explain problems in plain Thai, e.g. "ครู ก มีคาบสอน 32 คาบ แต่มีช่องว่างได้แค่ 30 คาบ".
If no timetable is possible, say so with the most likely reasons, never crash.

## 5. Tech stack (Python only, no Node needed)
- Python 3.12, virtual env at `webapp-team/.venv`
- Backend: FastAPI + Uvicorn, `openpyxl` (read xlsx), `ortools` CP-SAT (solver), `fpdf2` + `uharfbuzz` with text shaping (Thai PDF), font **Sarabun** (OFL) in `backend/fonts/`
- Frontend: plain `index.html` + `styles.css` + `app.js` (no build step), served by FastAPI at `/`
- Run: `docs/start.bat` → http://localhost:8000
- Tests: `pytest`

## 6. Folder layout
```
webapp-team/
├─ backend/   app/main.py, parser.py, validator.py, solver.py, pdf_export.py, fonts/, tests/, requirements.txt
├─ frontend/  index.html, styles.css, app.js, assets/
├─ design/    ui-design.md, pdf-layout.md, mockups (*.html)
├─ data/      template.xlsx, sample_small.xlsx, sample_school.xlsx
├─ qa/        test-plan.md, datasets/, bugs.md, results.md
├─ docs/      start.bat, setup.bat, คู่มือการใช้งาน.md
└─ brief/     spec.md (this), tasks.md
```

## 7. API contract (frontend and backend both follow this)
| Method | Path | In | Out |
|---|---|---|---|
| GET | `/api/template` | – | `template.xlsx` download |
| POST | `/api/upload` | multipart `file` (.xlsx, max 5 MB) | `{job_id, validation:{ok, errors:[Issue], warnings:[Issue]}, summary:{teachers, classes, rooms, subjects, assignments, total_periods, available_slots}}` |
| POST | `/api/solve/{job_id}` | JSON `{time_limit_sec: 60}` (optional) | `Result` |
| GET | `/api/result/{job_id}` | – | `Result` |
| GET | `/api/export/{job_id}.pdf?view=class\|teacher\|all&id=<optional one id>` | – | PDF download |

```jsonc
// Issue
{"level": "error|warning", "sheet": "assignments", "row": 12, "message": "ภาษาไทยอ่านง่าย"}
// Result
{
  "job_id": "abc123",
  "status": "optimal|feasible|infeasible|error",
  "school_name": "...", "semester": "...",
  "days": ["จันทร์", "..."],
  "periods": [{"period": 1, "start_time": "08:30", "end_time": "09:20", "type": "teach"}],
  "teachers": {"T01": "ครูสมชาย"}, "classes": {"M1-1": "ม.1/1"},
  "subjects": {"TH101": "ภาษาไทย"}, "rooms": {"R101": "ห้อง 101"},
  "entries": [{"day": "จันทร์", "period": 1, "class_id": "M1-1", "subject_id": "TH101", "teacher_id": "T01", "room_id": "R101"}],
  "issues": [Issue],
  "stats": {"solve_seconds": 4.2, "lessons": 340}
}
```
Errors: HTTP 4xx with `{"detail": "Thai message"}`. Jobs live in memory + `backend/jobs/` (JSON) is fine for v1.

## 8. PDF output
A4 landscape, Sarabun font, one page per class (view=class) or per teacher (view=teacher). Grid: rows = days, columns = periods (with time under the number; break/lunch as narrow shaded columns). Cell: subject name, teacher (class view) or class (teacher view), room. Header: school name, semester, class/teacher name. Footer: generated date (Thai Buddhist year) and page number. Layout details: `design/pdf-layout.md`.

## 9a. Cloud / web deployment (added 2026-12-09, required)
The same app must run locally **and** on the cloud as a public web app.
- One **Docker image** (`Dockerfile` at the project root, `python:3.12-slim`), serves frontend + API on `$PORT` (default 8000). No Node, no build step.
- **Stateless-friendly**: config only from env vars (`PORT`, `APP_ACCESS_CODE`, `MAX_UPLOAD_MB`=5, `SOLVER_TIME_LIMIT_SEC`=60, `JOB_TTL_HOURS`=24, `JOBS_DIR`=/tmp/jobs). Jobs in memory + `JOBS_DIR`; delete jobs older than TTL. Works with 1 instance and with a restart (lost jobs → Thai message "กรุณาอัปโหลดใหม่").
- **Privacy**: uploaded files hold teacher names, so never log file contents; optional access code: if `APP_ACCESS_CODE` is set, the UI asks for it once and sends header `X-Access-Code`; API returns 401 without it.
- **Safety limits**: upload size limit, .xlsx only, max 200 classes / 500 teachers / 5000 assignment rows, solver time limit, one solve per job at a time, `GET /api/health` → `{"status":"ok","version":"1.0.0"}`.
- **Targets** (deploy guide for each, in `docs/deploy.md`): Render (Docker web service), Google Cloud Run, Hugging Face Spaces (Docker). The user signs in; the team never publishes without the user's approval.
- **User decision 2026-12-09: primary target = Render.** Add `render.yaml` (Blueprint, Docker runtime, health check `/api/health`, env vars from §9a). Small Render plans have a fraction of a CPU and ~512 MB RAM: the solver must stay correct there (longer time limit is OK, it must return the best timetable found, never a broken one) and the guide must state which plan we recommend after checking render.com/pricing.
- Solver uses all CPU cores of the instance (`num_workers` = cores, min 1) and must still finish within the time limit on 1 vCPU / 1 GB RAM for `sample_school.xlsx`.

## 9. Done means
- Upload `data/sample_school.xlsx` (≈ 12 classes, 25 teachers) → timetable in < 60 s with 0 hard-rule breaks.
- Bad files give clear Thai messages, never a crash or stack trace.
- PDF opens correctly with Thai text (vowels/tone marks in the right place).
- EDITH's test plan passes; `docs/start.bat` works on a clean Windows machine with Python 3.12.
