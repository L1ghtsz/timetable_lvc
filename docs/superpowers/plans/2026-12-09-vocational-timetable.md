# ระบบจัดตารางสอนอัตโนมัติ (อาชีวะ) – แผนลงมือทำ

> **สำหรับผู้ลงมือทำ:** ทำทีละงานตามลำดับ ทุกขั้นใช้ checkbox (`- [ ]`) เขียนเทสต์ก่อนเสมอ (test-driven-development) ก่อนบอกว่าเสร็จให้รันคำสั่งตรวจและแนบผล (verification-before-completion) เขียนโค้ดให้น้อยที่สุดที่ครบงาน (ponytail)

**Goal:** เว็บแอปที่รับไฟล์ข้อมูลวิทยาลัยอาชีวะ แล้วจัดตารางสอนที่ไม่มีคาบชน แสดงผล 3 มุมมอง มีแดชบอร์ด และส่งออก PDF ภาษาไทย

**Architecture:** Express (Node 20) รับคำขอ เก็บงานในโฟลเดอร์ `JOBS_DIR/<job_id>/` และเรียก Python engine ผ่าน `python -m engine.cli` (child process) โดยรับส่งไฟล์ JSON ในโฟลเดอร์งาน หน้าเว็บ Vue 3 + Tailwind build เป็น static ที่ `web/dist/` ให้ Express เสิร์ฟ Engine จัดตารางเป็นสายพาน Heuristic → CP-SAT → GA

**Tech Stack:** Node 26 LTS (Node 20 หมดอายุแล้ว ใช้ `node:26-bookworm-slim` แทน `node:20-bookworm-slim` ทุกที่ในแผนนี้), Express 4, multer, node:test + supertest · Vue 3, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), vue-router, Chart.js + vue-chartjs, Vitest + @vue/test-utils · Python 3.12, ortools, openpyxl, fpdf2 + uharfbuzz, pytest · Docker, Render

**Spec:** `docs/superpowers/specs/2026-12-09-vocational-timetable-design.md` (อ่านคู่กับแผนนี้เสมอ)

## Global Constraints
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทยทั้งหมด ชื่อไฟล์ ฟังก์ชัน ตัวแปร และ API เป็นภาษาอังกฤษตามแผนนี้ทุกตัวอักษร
- เวลา: วัน `["จันทร์","อังคาร","พุธ","พฤหัสบดี","ศุกร์"]` (index 0–4) คาบ 1–8 คาบละ 1 ชม. พักเที่ยงระหว่างคาบ 4 กับ 5 ช่วงกิจกรรม = วันพุธ (index 2) คาบ 6–7
- ก้อนคาบ: `split_hours(h)`: 1–4 → `[h]`, 5 → `[3,2]`, 6 → `[3,3]`, 7 → `[4,3]`, 8 → `[4,4]`, >8 → ข้อผิดพลาด ก้อนอยู่ในคาบ 1–4 หรือ 5–8 ทั้งก้อน ก้อนของรายการเดียวกันอยู่คนละวัน
- วิชากิจกรรม = `หมวดวิชา == "กิจกรรมเสริมหลักสูตร"`
- ห้ามส่งตารางที่ `hard_violations > 0` ออกจาก engine เด็ดขาด
- ห้าม log เนื้อหาไฟล์หรือชื่อครู
- env: `PORT`=8000, `APP_ACCESS_CODE` (ว่าง = ไม่ต้องใช้รหัส), `MAX_UPLOAD_MB`=5, `SOLVER_TIME_LIMIT_SEC`=60, `JOB_TTL_HOURS`=24, `JOBS_DIR`=/tmp/jobs (บน Windows ใช้ `%TEMP%\timetable-jobs`), `ENGINE_PYTHON` (ค่าเริ่มต้น `python3`; บน Windows `start.bat` ตั้งเป็น `.venv\Scripts\python.exe`)
- ทุก `/api/*` ต้องส่ง header `X-Access-Code` ถ้าตั้ง `APP_ACCESS_CODE` ไว้ ยกเว้น `/api/health`
- ข้อมูลอ้างอิงสำหรับเทสต์: `data/vocational_dataset_csv/` และ `data/vocational_dataset_csv.zip` (11 กลุ่ม, ครู 23, ห้อง 25, วิชา 62, รายการสอน 106, 342 ชม.)
- ห้าม push ขึ้น git remote ห้าม deploy ขึ้น Render จนกว่าผู้ใช้จะอนุมัติ
- Python: `.venv\Scripts\python.exe` (Windows) รันจากโฟลเดอร์ `webapp-team`

## Review Focus
1. CSV ที่บันทึกจาก Excel เป็น ANSI/cp874 (ไม่ใช่ UTF-8) → ข้อผิดพลาด "ไฟล์ X ต้องบันทึกเป็น CSV UTF-8" ไม่ใช่ตัวอักษรเพี้ยน (เทสต์ใน Task 2)
2. zip ที่ไฟล์อยู่ในโฟลเดอร์ย่อย (คลิกขวาโฟลเดอร์ > ส่งไปยัง zip) → ยังหาไฟล์เจอ (Task 2)
3. หัวคอลัมน์มีช่องว่างเกิน มี BOM หรือใช้ `-` แทน `–` ใน "ชื่อ–นามสกุลครู" → ยอมรับ (Task 2)
4. ชั่วโมงใน xlsx เป็น `2.0` หรือช่องว่าง → อ่านเป็น 2 และ 0 ตามลำดับ ค่าที่ไม่ใช่ตัวเลข → ข้อผิดพลาดระบุแถว (Task 2)
5. กด "จัดตาราง" ซ้ำ หรือรีเฟรชหน้าระหว่างจัด → ไม่รันซ้อน (409) และหน้าเว็บกลับมาแสดงความคืบหน้าต่อ (Task 7, Task 9)

---

## โครงไฟล์

```
webapp-team/
├─ engine/                     Python (JARVIS)
│  ├─ requirements.txt
│  ├─ cli.py                   คำสั่ง validate | solve | pdf | template
│  ├─ timetable/
│  │  ├─ grid.py               DAYS, PERIODS, ACTIVITY_DAY/PERIODS, split_hours, valid_starts
│  │  ├─ model.py              dataclasses + to_json/from_json
│  │  ├─ loader.py             zip/xlsx → RawTables
│  │  ├─ validate.py           RawTables → Dataset + issues
│  │  ├─ score.py              hard_violations, soft_score, dashboard_stats
│  │  ├─ heuristic.py          greedy
│  │  ├─ cpsat.py              solve_cpsat
│  │  ├─ ga.py                 improve
│  │  ├─ pipeline.py           run_pipeline
│  │  ├─ pdf.py                render_pdf
│  │  └─ template.py           write_template
│  └─ tests/
├─ server/                     Express (DUMe)
│  ├─ package.json
│  ├─ index.js
│  ├─ src/ config.js, auth.js, jobs.js, engine.js, app.js
│  └─ test/ app.test.js, fake-engine.py
├─ web/                        Vue + Tailwind (FRIDAY, design โดย KAREN)
│  ├─ package.json, vite.config.js, index.html
│  └─ src/ main.js, router.js, api.js, style.css, views/, components/
├─ qa/                         EDITH (มีอยู่แล้ว ปรับเป็น v2)
├─ design/                     KAREN (มีอยู่แล้ว เพิ่ม dashboard.md)
├─ docs/ start.bat, setup.bat, deploy.md, คู่มือการใช้งาน.md
├─ Dockerfile, .dockerignore, render.yaml
└─ archive/v1/                 backend/ และ frontend/ รุ่นเดิม (ย้าย ไม่ลบ)
```

**สัญญาโฟลเดอร์งาน** (ทุกส่วนใช้ตรงกัน) `JOBS_DIR/<job_id>/`:
- `upload.zip` หรือ `upload.xlsx`
- `validation.json` = `{ok, errors:[Issue], warnings:[Issue], summary:{groups, teachers, rooms, courses, sections, total_hours, locks}}`
- `dataset.json` = Dataset ที่ผ่านการตรวจแล้ว (มีเฉพาะเมื่อ `ok`)
- `progress.json` = `{status, stage, stages:[{stage, seconds, hard_violations, soft_score}]}` โดย `status ∈ queued|running|optimal|feasible|infeasible|error` และ `stage ∈ heuristic|cpsat|ga|done`
- `result.json` = Result ตาม spec ข้อ 9 + `stages` + `dashboard`
- `pdf-<view>-<id|all>.pdf` (แคช)

**รหัสออกของ `engine.cli`**: 0 = ทำงานจบ (รวมกรณีข้อมูลผิดหรือจัดไม่ได้ ซึ่งเขียนลงไฟล์ JSON) · 1 = โปรแกรมพัง (stderr เป็นข้อความไทยบรรทัดเดียว ไม่มี traceback)

---

### Task 0: เตรียมโปรเจกต์ (DUMe)

**Files:**
- ย้าย: `backend/` → `archive/v1/backend/`, `frontend/` → `archive/v1/frontend/` (ฟอนต์ `backend/fonts/` ย้ายไป `engine/fonts/`)
- Create: `engine/requirements.txt`, `engine/__init__.py`, `engine/timetable/__init__.py`, `engine/tests/__init__.py`, `.gitignore`, `data/vocational_dataset_csv.zip` (ถ้ายังไม่มี)
- Modify: `docs/setup.bat`

- [ ] **Step 1:** ติดตั้ง Node LTS: `winget install OpenJS.NodeJS.LTS` ตรวจ: `node -v` → `v20.x` หรือ `v22.x`
- [ ] **Step 2:** `engine/requirements.txt`: `ortools==9.12.4544`, `openpyxl==3.1.5`, `fpdf2==2.8.2`, `uharfbuzz==0.50.2`, `pytest==8.3.5` แล้ว `.venv\Scripts\python.exe -m pip install -r engine/requirements.txt`
- [ ] **Step 3:** `git init` (ไม่มี remote) `.gitignore`: `.venv/`, `node_modules/`, `web/dist/`, `__pycache__/`, `*.pyc`, `jobs/`
- [ ] **Step 4:** `docs/setup.bat` ทำ venv + pip install + `npm ci` ใน `server/` และ `web/`
- [ ] **Step 5:** ตรวจ: `.venv\Scripts\python.exe -c "import ortools, openpyxl, fpdf, uharfbuzz"` ไม่มี error และ `node -v` ใช้ได้
- [ ] **Step 6:** Commit `chore: scaffold v2 layout, archive v1`

### Task 1: ตาราง เวลา และโมเดลข้อมูล (JARVIS)

**Files:** Create `engine/timetable/grid.py`, `engine/timetable/model.py`, Test `engine/tests/test_grid.py`

**Interfaces – Produces:**
- `grid.DAYS: list[str]`, `grid.PERIODS: list[dict]` (`{"period":1,"start_time":"08:00","end_time":"09:00","type":"teach"}` …, พักเที่ยงเป็น `{"period":None,"start_time":"12:00","end_time":"13:00","type":"lunch"}`), `grid.ACTIVITY_DAY = 2`, `grid.ACTIVITY_PERIODS = (6, 7)`
- `grid.split_hours(h: int) -> list[int]` (ValueError เมื่อ h<1 หรือ h>8)
- `grid.valid_starts(length: int) -> list[int]` คาบเริ่มที่ทั้งก้อนไม่ข้ามพักเที่ยง
- `model.py` (dataclass, frozen): `Course(key, name, category, theory, practice)`, `Room(id, name, type, capacity)`, `Group(id, major, year, size, plan, activity_room)`, `Teacher(id, name, department)`, `Section(id, group_id, course_key, hours, is_activity, teachers: tuple[str,...], rooms: tuple[str,...], locked_teacher: str|None)`, `Block(id, section_id, length, index)`, `Dataset(college_name, semester, year, courses, rooms, groups, teachers, sections, blocks)` (dict ตาม id), `Entry(day:int, start_period:int, length:int, group_id, course_key, teacher_id, room_id, is_activity, section_id, block_id)`, `Issue(level, table, row, message)`
- `Dataset.to_json()/from_json()` และ `Entry.to_json()` (แปลง `day` เป็นชื่อวันไทยตาม spec ข้อ 9)

- [ ] **Step 1: เทสต์**
```python
def test_split_hours():
    assert [split_hours(h) for h in range(1, 9)] == [[1],[2],[3],[4],[3,2],[3,3],[4,3],[4,4]]
    with pytest.raises(ValueError): split_hours(9)
def test_valid_starts():
    assert valid_starts(4) == [1, 5]
    assert valid_starts(2) == [1, 2, 3, 5, 6, 7]
def test_dataset_roundtrip(tiny_dataset):
    assert Dataset.from_json(tiny_dataset.to_json()) == tiny_dataset
```
(`tiny_dataset` fixture ใน `engine/tests/conftest.py`: 2 กลุ่ม, 2 ครู, 2 ห้อง, 3 วิชา รวมวิชากิจกรรม 1 วิชา ใช้ต่อในทุก Task)
- [ ] **Step 2:** รัน `.venv\Scripts\python.exe -m pytest engine/tests/test_grid.py -v` → FAIL
- [ ] **Step 3:** เขียนโค้ด
- [ ] **Step 4:** รันซ้ำ → PASS
- [ ] **Step 5:** Commit `feat(engine): time grid and data model`

### Task 2: อ่านไฟล์และตรวจข้อมูล (JARVIS)

**Files:** Create `engine/timetable/loader.py`, `engine/timetable/validate.py`, Test `engine/tests/test_loader.py`, `engine/tests/test_validate.py`

**Interfaces:**
- Consumes: Task 1
- Produces: `loader.load_upload(path: str) -> tuple[dict[str, list[dict]], list[Issue]]` (key = ชื่อตาราง เช่น `"courses"`, row = dict หัวคอลัมน์ไทยที่ normalize แล้ว พร้อม `"_row"` = เลขแถวในไฟล์ นับหัวตารางเป็นแถว 1) · `validate.build_dataset(tables) -> tuple[Dataset | None, list[Issue], dict]` (dict = summary)
- กฎ normalize หัวคอลัมน์: ตัด BOM และช่องว่างหัวท้าย, ยุบช่องว่างซ้อน, `-`/`—` → `–`, `ชื่อ–นามสกุลครู` = `ชื่อ–นามสกุลครู (สมมติ)`
- รายการสอนสร้างจาก `student_groups × study_plans` ครู = `teacher_courses` ที่ `แผนที่สอนได้` มีแผนของกลุ่ม (ว่าง = ทุกแผน) ห้อง = `course_rooms` ที่ความจุ ≥ จำนวนผู้เรียน วิชากิจกรรมใช้ `รหัสพื้นที่กิจกรรม` เป็นห้องเดียวถ้าอยู่ในรายการห้องที่ใช้ได้ ไม่งั้นใช้ทุกห้องที่ใช้ได้ + คำเตือน

- [ ] **Step 1: เทสต์**
```python
def test_reference_zip_ok():
    tables, issues = load_upload("data/vocational_dataset_csv.zip")
    ds, issues2, summary = build_dataset(tables)
    assert not [i for i in issues + issues2 if i.level == "error"]
    assert summary == {"groups": 11, "teachers": 23, "rooms": 25, "courses": 62,
                       "sections": 106, "total_hours": 342, "locks": 0}
def test_xlsx_same_as_zip(tmp_path): ...  # เขียน xlsx 7 แผ่นจาก CSV แล้ว summary ต้องเท่ากัน
def test_zip_with_subfolder(tmp_path): ...  # Review Focus 2 → summary เท่าเดิม
def test_cp874_csv_error(tmp_path): ...  # Review Focus 1 → error มีคำว่า "UTF-8" และชื่อไฟล์
def test_header_variants(tmp_path): ...  # Review Focus 3 → ไม่มี error
def test_hours_float_and_blank(tmp_path): ...  # Review Focus 4: "2.0"→2, ""→0, "สอง"→error table="study_plans" row ถูกต้อง
def test_missing_column_error(): ...  # error message มีชื่อคอลัมน์ที่ขาด
def test_unknown_course_in_plan(): ...  # error table="study_plans"
def test_block_over_8_hours(): ...  # error "เกินที่ระบบรองรับ (สูงสุด 8)"
def test_group_hours_over_38(): ...  # error ข้อความตาม spec ข้อ 8
def test_lock_unknown_teacher_error(): ...
def test_lock_unqualified_warning(): ...  # warning และ section.locked_teacher ถูกตั้ง
def test_activity_teacher_shortage(): ...  # แผนกมีกลุ่มกิจกรรมมากกว่าครูที่คุมได้ → error
def test_settings_college_name(): ...  # ไม่มี settings → "วิทยาลัย"
```
- [ ] **Step 2:** รัน `pytest engine/tests/test_loader.py engine/tests/test_validate.py -v` → FAIL
- [ ] **Step 3:** เขียนโค้ด CSV อ่านด้วย `utf-8-sig` ถ้า `UnicodeDecodeError` → Issue error ตาม Review Focus 1
- [ ] **Step 4:** รันซ้ำ → PASS
- [ ] **Step 5:** Commit `feat(engine): load and validate vocational data`

### Task 3: ตัวให้คะแนนและข้อมูลแดชบอร์ด (JARVIS)

**Files:** Create `engine/timetable/score.py`, Test `engine/tests/test_score.py`

**Interfaces – Produces:**
- `hard_violations(ds: Dataset, entries: list[Entry]) -> list[str]` (ข้อความไทยต่อการผิด 1 ครั้ง ว่าง = ถูกกฎ) ตรวจกฎบังคับ 1–6 ของ spec ข้อ 6 + ก้อนครบ + ก้อนคนละวัน + ไม่ข้ามพักเที่ยง
- `soft_score(ds, entries) -> float` = `100*load_gap + 10*day_spread + 1*teacher_gaps` (ต่ำ = ดี) โดย `load_gap` = ค่ามากสุดของ |ชั่วโมงครู − ค่าเฉลี่ยแผนก| · `day_spread` = ผลรวมทุกกลุ่มของ (ชม.วันที่มากสุด − วันที่น้อยสุด) · `teacher_gaps` = จำนวนคาบว่างระหว่างคาบแรกกับคาบสุดท้ายของครูในแต่ละวัน ไม่นับพักเที่ยง
- `dashboard_stats(ds, entries) -> dict` = `{"cards":{"groups","teachers","rooms","courses","total_hours","clashes"}, "teacher_load":[{"teacher_id","department","hours","per_day":[5 ints]}], "room_use":[{"room_id","hours","percent"}], "group_day_hours":{group_id:[5 ints]}}` โดย `percent = round(hours/40*100, 1)` และ `clashes = len(hard_violations)`

- [ ] **Step 1: เทสต์** (ใช้ `tiny_dataset`)
```python
def test_valid_timetable_has_no_violations(tiny_valid_entries): assert hard_violations(ds, e) == []
def test_teacher_clash_detected(): ...   # ครูคนเดียว 2 ก้อนทับคาบ → 1 รายการ
def test_room_clash_detected(): ...
def test_activity_outside_wed_detected(): ...
def test_block_crosses_lunch_detected(): ...  # start 3 length 3
def test_same_section_same_day_detected(): ...
def test_unqualified_teacher_detected(): ...
def test_soft_score_prefers_balanced(): assert soft_score(ds, balanced) < soft_score(ds, unbalanced)
def test_dashboard_room_percent(): ...  # ห้องใช้ 20 ชม. → percent 50.0
```
- [ ] **Step 2–4:** FAIL → เขียนโค้ด → PASS (`pytest engine/tests/test_score.py -v`)
- [ ] **Step 5:** Commit `feat(engine): hard/soft scoring and dashboard stats`

### Task 4: Heuristic + CP-SAT (JARVIS)

**Files:** Create `engine/timetable/heuristic.py`, `engine/timetable/cpsat.py`, Test `engine/tests/test_solvers.py`

**Interfaces:**
- Consumes: Task 1–3
- Produces: `greedy(ds: Dataset, seed: int) -> list[Entry]` (อาจไม่ครบ ห้ามมีคาบชนในส่วนที่วางแล้ว) · `solve_cpsat(ds, hint: list[Entry], time_limit: float, workers: int) -> tuple[str, list[Entry]]` (status ∈ `optimal|feasible|infeasible|unknown`)
- CP-SAT ตามร่างใน spec ข้อ 7: ตัวแปร `x[block, day, start, room, teacher]` เฉพาะชุดที่เป็นไปได้ · `t[section, teacher]` = 1 ตัว · ผลรวมต่อช่องเวลาของครู/กลุ่ม/ห้อง ≤ 1 · วิชากิจกรรมกำหนดวันพุธคาบ 6 ตายตัว · ก้อนของรายการเดียวกันใช้วันต่างกัน · objective = ลด `load_gap` อย่างเดียว (ที่เหลือให้ GA) · ใส่ hint จาก greedy ด้วย `model.AddHint` · `num_workers = max(1, workers)`

- [ ] **Step 1: เทสต์**
```python
def test_greedy_no_clash_in_placed(ref_ds):
    e = greedy(ref_ds, seed=1); assert hard_violations_partial(ref_ds, e) == []
def test_cpsat_reference_data(ref_ds):
    status, e = solve_cpsat(ref_ds, greedy(ref_ds, 1), time_limit=60, workers=1)
    assert status in ("optimal", "feasible")
    assert hard_violations(ref_ds, e) == []
    assert sum(x.length for x in e) == 342
    assert all(x.day == 2 and x.start_period == 6 for x in e if x.is_activity)
def test_cpsat_respects_lock(ref_ds_with_lock): ...
def test_cpsat_infeasible_tiny(): ...  # 1 ครู 2 กลุ่ม วิชากิจกรรมพร้อมกัน → "infeasible"
```
(`hard_violations_partial` = `hard_violations` ที่ข้ามการตรวจ "ชั่วโมงครบ" ใส่ไว้ใน `score.py` เป็นพารามิเตอร์ `complete: bool = True`)
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** เขียนโค้ด
- [ ] **Step 4:** PASS และเวลา `test_cpsat_reference_data` < 60 วินาที (`pytest --durations=5`)
- [ ] **Step 5:** Commit `feat(engine): greedy heuristic and CP-SAT model`

### Task 5: GA + สายพาน + คำสั่ง solve (JARVIS)

**Files:** Create `engine/timetable/ga.py`, `engine/timetable/pipeline.py`, `engine/cli.py` (คำสั่ง `validate`, `solve`), Test `engine/tests/test_pipeline.py`, `engine/tests/test_cli.py`

**Interfaces:**
- Produces: `improve(ds, entries, time_limit: float, seed: int) -> list[Entry]` (คืนผลที่ `soft_score` ≤ เดิม และ `hard_violations == []` เสมอ) · `run_pipeline(ds, time_limit: float, workers: int, seed: int, on_progress: Callable[[dict], None]) -> dict` (Result) · CLI:
  - `python -m engine.cli validate --upload <file> --job <dir>` → `validation.json` (+ `dataset.json` เมื่อ ok)
  - `python -m engine.cli solve --job <dir> --time-limit 60 --workers 0 --seed 1` (`workers 0` = จำนวนคอร์) → อัปเดต `progress.json` ทุกขั้น และเขียน `result.json`
- GA: ประชากร 30 ตัว เริ่มจากผล CP-SAT การกลายพันธุ์ = ย้ายก้อนไปวัน/คาบ/ห้องที่ว่างและถูกกฎ หรือสลับครูของรายการเป็นครูที่สอนได้คนอื่น (ทุกก้อนของรายการต้องว่าง) ลูกที่ผิดกฎบังคับทิ้งทันที เลือกพ่อแม่แบบ tournament 3 ตัว เก็บตัวดีที่สุดไว้เสมอ
- แบ่งเวลา: heuristic ≤ 5 วินาที, CP-SAT 70% ของที่เหลือ, GA ที่เหลือทั้งหมด
- Result มี `status`, `stages`, `dashboard` (จาก `dashboard_stats`), `teacher_load`, `college_name`, `semester` (เช่น `"2"`), `year` (เช่น `"2569"`) และฟิลด์ตาม spec ข้อ 9 ถ้า CP-SAT `infeasible` → `status: "infeasible"` พร้อม `issues` จากการตรวจในข้อ 8 ถ้า `unknown` → `status: "error"` ข้อความ "หมดเวลา ลองเพิ่มเวลาประมวลผล"

- [ ] **Step 1: เทสต์**
```python
def test_ga_never_breaks_rules(ref_ds, cpsat_entries):
    out = improve(ref_ds, cpsat_entries, time_limit=10, seed=1)
    assert hard_violations(ref_ds, out) == []
    assert soft_score(ref_ds, out) <= soft_score(ref_ds, cpsat_entries)
def test_pipeline_stages(ref_ds):
    seen = []; r = run_pipeline(ref_ds, 60, 1, 1, seen.append)
    assert [s["stage"] for s in r["stages"]] == ["heuristic", "cpsat", "ga"]
    assert r["status"] in ("optimal", "feasible") and r["dashboard"]["cards"]["clashes"] == 0
def test_pipeline_same_seed_same_result(ref_ds): ...  # workers=1 ผล entries เท่ากัน 2 รอบ
def test_cli_validate_and_solve(tmp_path): ...  # subprocess: exit 0, มี validation.json, progress.json status จบ, result.json
def test_cli_bad_file_exit0_with_errors(tmp_path): ...  # ไฟล์ .txt → validation.ok == False
def test_cli_crash_message_thai(tmp_path): ...  # --job ไม่มีอยู่ → exit 1, stderr ไม่มี "Traceback"
```
- [ ] **Step 2–4:** FAIL → เขียนโค้ด → PASS (`pytest engine/tests -v`)
- [ ] **Step 5:** Commit `feat(engine): GA, pipeline and CLI`

### Task 6: PDF และไฟล์แม่แบบ (JARVIS)

**Files:** Create `engine/timetable/pdf.py`, `engine/timetable/template.py`, Modify `engine/cli.py` (คำสั่ง `pdf`, `template`), Test `engine/tests/test_pdf.py`

**Interfaces – Produces:** `render_pdf(result: dict, view: str, id: str | None, out_path: str) -> int` (คืนจำนวนหน้า; `view ∈ group|teacher|room|all`) · `write_template(path: str) -> None` · CLI `pdf --job <dir> --view group --id <id> --out <file>` และ `template --out <file>`
- fpdf2 + `set_text_shaping(True)` ฟอนต์ `engine/fonts/Sarabun-*.ttf` A4 แนวนอน ตาม `design/pdf-layout.md` และ spec ข้อ 10 `all` = กลุ่มทั้งหมด แล้วครูทั้งหมด แล้วห้องทั้งหมด

- [ ] **Step 1: เทสต์**
```python
def test_pdf_pages(ref_result, tmp_path):
    assert render_pdf(ref_result, "group", None, tmp_path/"g.pdf") == 11
    assert render_pdf(ref_result, "teacher", None, tmp_path/"t.pdf") == 23
    assert render_pdf(ref_result, "group", "692010101", tmp_path/"one.pdf") == 1
    assert (tmp_path/"g.pdf").read_bytes()[:4] == b"%PDF"
def test_template_loads_clean(tmp_path):
    write_template(tmp_path/"t.xlsx"); tables, i1 = load_upload(tmp_path/"t.xlsx")
    ds, i2, _ = build_dataset(tables); assert not [i for i in i1+i2 if i.level == "error"]
```
- [ ] **Step 2–4:** FAIL → เขียนโค้ด → PASS
- [ ] **Step 5:** เปิด `g.pdf` ดูด้วยตา: สระ/วรรณยุกต์ถูกตำแหน่ง ก้อนคาบเป็นช่องเดียว มีคอลัมน์พักเที่ยง แนบภาพหน้าจอในรายงาน
- [ ] **Step 6:** Commit `feat(engine): Thai PDF export and xlsx template`

### Task 7: เซิร์ฟเวอร์ Express (DUMe) – ทำคู่ขนานกับ Task 1–6 ได้ด้วย fake engine

**Files:** Create `server/package.json`, `server/index.js`, `server/src/config.js`, `server/src/auth.js`, `server/src/jobs.js`, `server/src/engine.js`, `server/src/app.js`, `server/test/app.test.js`, `server/test/fake-engine.py`

**Interfaces:**
- Consumes: สัญญาโฟลเดอร์งานและ CLI ด้านบน
- Produces: `createApp(config) -> express.Application` · `config = {port, accessCode, maxUploadMb, solverTimeLimitSec, jobTtlHours, jobsDir, enginePython, engineCwd, webDist}` · `runEngine(args: string[], {cwd, timeoutMs}) -> Promise<{code, stdout, stderr}>`
- Routes (ตาม spec ข้อ 9):
  - `GET /api/health` → `{"status":"ok","version":"2.0.0"}` (ไม่ต้องใช้รหัส)
  - `GET /api/template` → xlsx (แคชไฟล์ที่ `jobsDir/template.xlsx`)
  - `POST /api/upload` (multer field `file`; รับเฉพาะ `.zip`/`.xlsx` ไม่งั้น 400 `{"detail":"รองรับเฉพาะไฟล์ .zip หรือ .xlsx"}`; เกินขนาด 413 `{"detail":"ไฟล์ใหญ่เกิน 5 MB"}`) → รัน `validate` แล้วตอบ `{job_id, validation:{ok, errors, warnings}, summary}`
  - `POST /api/solve/:id` → 202 `{status:"queued"}` แล้วรัน `solve` เบื้องหลัง (`--time-limit` = ค่าใน body หรือ `SOLVER_TIME_LIMIT_SEC`) ถ้างานกำลังรัน → 409 `{"detail":"กำลังจัดตารางอยู่ กรุณารอสักครู่"}` · ข้อมูลยังมี error → 400
  - `GET /api/result/:id` → `result.json` ถ้ามี ไม่งั้น `progress.json`
  - `GET /api/export/:id.pdf?view=&id=` → รัน `pdf` (แคช) ส่ง `application/pdf`
  - ไม่พบงาน → 404 `{"detail":"ไม่พบงานนี้ กรุณาอัปโหลดใหม่"}` · ไม่มีรหัส/รหัสผิด → 401 `{"detail":"กรุณาใส่รหัสเข้าใช้งาน"}`
  - เสิร์ฟ `web/dist` ที่ `/` และส่ง `index.html` ให้ทุก path ที่ไม่ใช่ `/api` (SPA)
- ลบงานที่เก่ากว่า `JOB_TTL_HOURS` ทุก 10 นาที `job_id` = `crypto.randomUUID()` (ห้ามรับ id ที่ไม่ตรงรูปแบบ UUID เพื่อกันการเข้าถึง path อื่น)
- `fake-engine.py` เขียนไฟล์ JSON ตามสัญญาแบบตายตัว ใช้ในเทสต์ผ่าน `ENGINE_PYTHON` + `ENGINE_MODULE` env (ค่าเริ่มต้น `engine.cli`)

- [ ] **Step 1: เทสต์** (`node --test server/test`) ชื่อเทสต์และสิ่งที่ตรวจ:
  - `health works without code` → 200, `status:"ok"`
  - `api needs access code when set` → 401 + detail ข้างต้น; ใส่ header ถูก → 200
  - `upload rejects txt` → 400; `upload rejects oversize` → 413
  - `upload returns job and validation` → มี `job_id`, `validation.ok`, `summary`
  - `solve twice returns 409` (Review Focus 5)
  - `unknown job 404 thai` และ `job id with ../ 404`
  - `result returns progress then result`
  - `spa fallback serves index.html`
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** เขียนโค้ด
- [ ] **Step 4:** PASS
- [ ] **Step 5:** หลัง Task 5 เสร็จ: เทสต์ `full flow with real engine` (อัปโหลด `data/vocational_dataset_csv.zip` → solve → รอ status จบ → `dashboard.cards.clashes == 0` → PDF ขึ้นต้น `%PDF`) ข้ามได้ถ้าไม่มี `.venv`
- [ ] **Step 6:** Commit `feat(server): express API with job store and engine runner`

### Task 8: ออกแบบแดชบอร์ดและหน้าเว็บ v2 (KAREN)

**Files:** Create `design/dashboard.md`, `design/mockup-dashboard.html` · Modify `design/ui-design.md` (3 มุมมอง, ความคืบหน้าแต่ละขั้น, การล็อกครูในแม่แบบ)

- [ ] **Step 1:** ระบุโทเคนสีเป็นตัวแปร Tailwind v4 (`@theme { --color-primary: #1D4ED8; ... }`) ให้ FRIDAY คัดลอกไปใช้ได้ตรง ๆ
- [ ] **Step 2:** แบบหน้าแดชบอร์ดตาม spec ข้อ 13: การ์ด 6 ใบ, กราฟภาระครูแยกแผนก, กราฟการใช้ห้อง, แผนที่ความร้อนชั่วโมงรายวันของกลุ่ม, แผงขั้นของสายพาน พร้อมข้อความไทยทุกจุด และสภาพหน้าตอน "ยังไม่มีข้อมูล" และ "จัดไม่ได้"
- [ ] **Step 3:** แบบตาราง 3 มุมมอง (กลุ่ม/ครู/ห้อง) ก้อนคาบกินหลายคอลัมน์ ช่องกิจกรรมสีต่างจากวิชาปกติ ใช้บนมือถือ 375px ได้
- [ ] **Step 4:** ส่ง Hojun ตรวจ เสร็จเมื่อ Hojun อนุมัติ

### Task 9: หน้าเว็บ Vue + Tailwind (FRIDAY) – เริ่มด้วยข้อมูลจำลองได้ทันที ใช้แบบจาก Task 8 เมื่อพร้อม

**Files:** Create `web/package.json`, `web/vite.config.js` (proxy `/api` → `http://localhost:8000`), `web/index.html`, `web/src/main.js`, `web/src/router.js`, `web/src/api.js`, `web/src/style.css`, `web/src/views/UploadView.vue`, `web/src/views/TimetableView.vue`, `web/src/views/DashboardView.vue`, `web/src/components/TimetableGrid.vue`, `web/src/components/StageProgress.vue`, `web/src/components/IssueList.vue`, `web/src/components/AccessCodeDialog.vue`, `web/src/mock/result.json`, tests `web/src/**/*.test.js`

**Interfaces:**
- Consumes: API จาก Task 7, รูปแบบ Result จาก Task 5 (`entries`, `stages`, `dashboard`)
- Produces: `api.js`: `apiFetch(path, options) -> Promise<any>` (ใส่ `X-Access-Code` จาก `sessionStorage`; 401 → เปิด `AccessCodeDialog` แล้วลองใหม่; 404 → พาไปหน้าอัปโหลดพร้อมข้อความ), `downloadFile(path, filename) -> Promise<void>` (fetch + blob)
- Routes: `/` อัปโหลด + ตรวจข้อมูล + ปุ่มจัดตาราง, `/jobs/:id` ตาราง 3 มุมมอง + ปุ่ม PDF, `/jobs/:id/dashboard` แดชบอร์ด · เก็บ `job_id` ล่าสุดใน `localStorage` เพื่อให้รีเฟรชแล้วกลับมาดูความคืบหน้าต่อได้ (Review Focus 5)
- ระหว่างจัดตาราง poll `GET /api/result/:id` ทุก 1 วินาที ปุ่มจัดตารางกดไม่ได้ระหว่างรัน กราฟใช้ Chart.js ส่วนแผนที่ความร้อนใช้ตาราง CSS grid
- `?mock=1` ใช้ `src/mock/result.json` (นำวิธีจาก `archive/v1/frontend/app.js` มาใช้ได้)

- [ ] **Step 1: เทสต์** (`npx vitest run`)
  - `apiFetch sends access code header`
  - `apiFetch on 401 asks for code and retries once`
  - `TimetableGrid renders block spanning length columns` (ก้อน 4 คาบ → 1 ช่อง `grid-column: span 4`)
  - `TimetableGrid shows lunch column and activity style`
  - `TimetableGrid switches group/teacher/room views` (ข้อความในช่องตาม spec ข้อ 10)
  - `StageProgress shows three stages with seconds`
  - `DashboardView shows clashes card 0 from mock`
  - `solve button disabled while running`
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** เขียนโค้ด
- [ ] **Step 4:** PASS และ `npm run build` สร้าง `web/dist/` ได้โดยไม่มี error
- [ ] **Step 5:** ตรวจในเบราว์เซอร์ด้วย `?mock=1` ที่ความกว้าง 1280 และ 375px แนบภาพหน้าจอ
- [ ] **Step 6:** Commit `feat(web): Vue + Tailwind app with dashboard`

### Task 10: รันบนเครื่องและ Docker/Render (DUMe)

**Files:** Modify `Dockerfile`, `.dockerignore`, `render.yaml`, `docs/start.bat`, `docs/setup.bat`, `docs/deploy.md`

- `Dockerfile` แบบหลายขั้น: ขั้น `web` (`node:20-bookworm-slim`, `npm ci && npm run build` ใน `web/`) → ขั้นสุดท้าย `python:3.12-slim` + `COPY --from=node:20-bookworm-slim /usr/local/bin/node /usr/local/bin/node` + `pip install -r engine/requirements.txt` + `npm ci --omit=dev` ใน `server/` + คัดลอก `engine/`, `server/`, `web/dist/` · `ENV ENGINE_PYTHON=python3 JOBS_DIR=/tmp/jobs` · `CMD ["node","server/index.js"]` · ผู้ใช้ไม่ใช่ root
- `render.yaml`: runtime docker, healthCheckPath `/api/health`, env ตาม Global Constraints (`APP_ACCESS_CODE` เป็น `sync: false`)
- `docs/start.bat`: build web ถ้ายังไม่มี `web/dist` แล้ว `node server/index.js` ด้วย `ENGINE_PYTHON=.venv\Scripts\python.exe` เปิด http://localhost:8000

- [ ] **Step 1:** รัน `docs\start.bat` บนเครื่องนี้ → `curl http://localhost:8000/api/health` ได้ `{"status":"ok","version":"2.0.0"}` และหน้าเว็บเปิดได้
- [ ] **Step 2:** เครื่องนี้ไม่มี Docker: ตรวจ `Dockerfile` ด้วย `ponytail-review` และเขียนใน `docs/deploy.md` ว่าการ build จริงครั้งแรกจะเกิดบน Render (หลังผู้ใช้อนุมัติ) ถ้าติดตั้ง Docker ได้ในภายหลัง ให้รัน `docker build -t timetable .` และ `docker run -p 8000:8000 timetable` แล้วตรวจ health
- [ ] **Step 3:** Commit `build: docker, render blueprint and local scripts for v2`

### Task 11: ทดสอบทั้งระบบ (EDITH)

**Files:** Modify `qa/check_timetable.py` (กฎ v2, ตรวจอิสระจาก `engine/timetable/score.py` ห้าม import โค้ด engine), `qa/test_check_timetable.py`, `qa/make_datasets.py`, `qa/datasets/` (ชุดผิดรูปแบบสำหรับ v2), `qa/test-plan.md` · Create `qa/e2e_test.py` (Playwright ผ่านสกิล webapp-testing), `qa/results.md`, `qa/bugs.md`

- [ ] **Step 1:** ปรับ `check_timetable.py` ให้อ่าน `result.json` + โฟลเดอร์ CSV แล้วตรวจกฎบังคับ 1–6 ของ spec และ Global Constraints ด้วยตัวเอง เทสต์ของตัวตรวจต้องผ่าน (`pytest qa -v`)
- [ ] **Step 2:** สร้างชุดข้อมูลผิดอย่างน้อย: ขาดไฟล์, ขาดคอลัมน์, CSV cp874, zip มีโฟลเดอร์ย่อย, ชั่วโมงเกิน 38, ครูถูกล็อกที่ไม่มีอยู่, ข้อมูลที่จัดไม่ได้ (ครูไม่พอช่วงกิจกรรม), ไฟล์ .txt, ไฟล์ใหญ่ 6 MB
- [ ] **Step 3:** `e2e_test.py`: เปิดเว็บ → อัปโหลด zip อ้างอิง → จัดตาราง → รอเสร็จ → เปิด 3 มุมมอง → แดชบอร์ดแสดงคาบชน 0 → ดาวน์โหลด PDF → ส่ง `result.json` ให้ `check_timetable.py` ต้องได้ 0 ข้อผิด · กรณีรหัสเข้าใช้ (ตั้ง `APP_ACCESS_CODE`) · รีเฟรชระหว่างจัด · อัปโหลดชุดผิดแต่ละชุดต้องได้ข้อความไทย ไม่มี "Traceback"/"Error:" หลุด
- [ ] **Step 4:** บันทึกผลใน `qa/results.md` และบั๊กใน `qa/bugs.md` (ระบุขั้นตอนทำซ้ำ ผลที่คาด ผลจริง เจ้าของงาน)

### Task 12: แก้บั๊ก คู่มือ ตรวจรวม และส่งมอบ (JARVIS / FRIDAY / DUMe / Hojun)

- [ ] **Step 1:** เจ้าของงานแก้บั๊กใน `qa/bugs.md` ทุกตัวด้วย systematic-debugging (เขียนเทสต์ที่ทำให้บั๊กปรากฏก่อนแก้) EDITH รันซ้ำจนผ่าน
- [ ] **Step 2:** DUMe เขียน `docs/คู่มือการใช้งาน.md` ภาษาไทย พร้อมภาพหน้าจอ (ติดตั้ง เตรียมไฟล์ ล็อกครู อ่านแดชบอร์ด ดาวน์โหลด PDF)
- [ ] **Step 3:** Hojun ตรวจทั้งโปรเจกต์ด้วย ponytail-audit และรันเทสต์ทั้งหมด: `pytest engine/tests qa -v`, `node --test server/test`, `npx vitest run` (ใน `web/`), `qa/e2e_test.py` ทุกชุดต้องผ่าน
- [ ] **Step 4:** สรุปผลให้ผู้ใช้ และขออนุมัติก่อน deploy ขึ้น Render

---

## ลำดับและการทำคู่ขนาน
```mermaid
flowchart LR
  T0[0 เตรียมโปรเจกต์ DUMe] --> T1[1 โมเดล] --> T2[2 อ่าน/ตรวจไฟล์] --> T3[3 คะแนน] --> T4[4 Heuristic+CP-SAT] --> T5[5 GA+สายพาน+CLI] --> T6[6 PDF]
  T0 --> T7[7 Express DUMe]
  T0 --> T8[8 แบบหน้าเว็บ KAREN] --> T9[9 Vue FRIDAY]
  T0 --> T11a[11 เตรียมตัวตรวจ+ชุดข้อมูล EDITH]
  T5 --> T7b[7 step 5 ทดสอบกับ engine จริง]
  T6 & T7b & T9 --> T10[10 start.bat/Docker DUMe] --> T11[11 e2e EDITH] --> T12[12 แก้บั๊ก ตรวจรวม ส่งมอบ]
```
