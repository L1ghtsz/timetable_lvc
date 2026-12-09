"""Independent hard-rule checker for the vocational timetable (spec v2, sections 3-6).

Usage:  python qa/check_timetable.py <csv_folder_or_zip> <result.json>
Exit:   0 = no hard-rule break, 1 = breaks found, 2 = nothing could be checked.
Stdlib only. Imports NOTHING from engine/ on purpose. Prints ids, never teacher names.

Rule codes: TEACHER (rule 1), ROOM (rule 2), CLASH (rule 3), HOURS (rule 4),
ACTIVITY (rules 5-6), BLOCK (split sizes, one day each, no lunch crossing), FORMAT.
"""
import csv
import io
import json
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

DAYS = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์"]
WED, ACT_PERIODS = DAYS[2], {6, 7}
SPLIT = {1: [1], 2: [2], 3: [3], 4: [4], 5: [3, 2], 6: [3, 3], 7: [4, 3], 8: [4, 4]}
ACTIVITY = "กิจกรรมเสริมหลักสูตร"
REQUIRED = ["courses", "course_rooms", "rooms", "student_groups", "study_plans", "teachers", "teacher_courses"]
THEORY, PRACTICE = "ทฤษฎี (ชม./สัปดาห์)", "ปฏิบัติ (ชม./สัปดาห์)"
PLAN = "แผ่นงานแผนการเรียน"
COURSE, ROOM, GROUP, TEACHER = "คีย์รายวิชา", "รหัสห้อง", "รหัสกลุ่มเรียน", "รหัสครู"


def clean_header(h):
    return " ".join((h or "").replace("﻿", "").split()).replace("-", "–").replace("—", "–")


def read_csv(raw):
    rows = csv.reader(io.StringIO(raw.decode("utf-8-sig")))
    head = [clean_header(h) for h in next(rows, [])]
    return [{h: v.strip() for h, v in zip(head, r)} for r in rows if any(v.strip() for v in r)]


def read_tables(path):
    path = Path(path)
    if path.is_dir():
        files = {p.stem: p.read_bytes() for p in path.glob("*.csv")}
    else:
        with zipfile.ZipFile(path) as z:
            files = {Path(n).stem: z.read(n) for n in z.namelist() if n.lower().endswith(".csv")}
    missing = [n for n in REQUIRED if n not in files]
    if missing:
        raise ValueError(f"missing tables: {', '.join(missing)}")
    return {n: read_csv(files[n]) for n in REQUIRED + ["teacher_locks"] if n in files}


def hours(v):
    return int(float(v)) if v else 0


def load_input(path):
    t = read_tables(path)
    category = {r[COURSE]: r["หมวดวิชา"] for r in t["courses"]}
    capacity = {r[ROOM]: hours(r["ความจุ (คน)"]) for r in t["rooms"]}
    course_rooms = defaultdict(set)
    for r in t["course_rooms"]:
        course_rooms[r[COURSE]].add(r[ROOM])
    teaches = defaultdict(set)  # (course, plan or "*") -> teachers
    for r in t["teacher_courses"]:
        plans = [p.strip() for p in r.get("แผนที่สอนได้", "").split(",") if p.strip()]
        for p in plans or ["*"]:
            teaches[(r[COURSE], p)].add(r[TEACHER])
    groups = {r[GROUP]: {"size": hours(r["จำนวนผู้เรียน (คน)"]), "plan": r[PLAN],
                         "activity_room": r.get("รหัสพื้นที่กิจกรรม", "")} for r in t["student_groups"]}
    locks = {(r[GROUP], r[COURSE]): r[TEACHER] for r in t.get("teacher_locks", [])}
    sections = {}
    for gid, g in groups.items():
        for p in t["study_plans"]:
            if p[PLAN] != g["plan"]:
                continue
            key = (gid, p[COURSE])
            rooms = {r for r in course_rooms[p[COURSE]] if capacity.get(r, 0) >= g["size"]}
            activity = category.get(p[COURSE]) == ACTIVITY
            if activity and g["activity_room"] in rooms:
                rooms = {g["activity_room"]}
            lock = locks.get(key)
            sections[key] = {
                "hours": hours(p[THEORY]) + hours(p[PRACTICE]),
                "activity": activity,
                "rooms": rooms,
                "teachers": {lock} if lock else teaches[(p[COURSE], g["plan"])] | teaches[(p[COURSE], "*")],
                "locked": bool(lock),
            }
    return {"sections": sections, "groups": groups, "capacity": capacity,
            "departments": {r[TEACHER]: r.get("แผนกวิชา", "") for r in t["teachers"]}}


def check(data, result):
    """Return a list of (code, message). Empty list = all hard rules hold."""
    bad = []

    def add(code, msg):
        bad.append((code, msg))

    sections = data["sections"]
    busy = Counter()  # (kind, id, day, period)
    blocks, section_teachers = defaultdict(list), defaultdict(set)
    activity_groups = {g for (g, _), s in sections.items() if s["activity"]}

    for i, e in enumerate(result.get("entries") or []):
        try:
            day, start, length = e["day"], e["start_period"], e["length"]
            g, c, t, r = (e[k] for k in ("group_id", "course_key", "teacher_id", "room_id"))
            flag = e["is_activity"]
            if type(start) is not int or type(length) is not int:
                raise TypeError("start_period and length must be integers")
        except (KeyError, TypeError) as exc:
            add("FORMAT", f"entry {i} is malformed ({exc!r})")
            continue
        where = f"group {g} course {c} {day} start {start} len {length} teacher {t} room {r}"
        if day not in DAYS or length < 1 or start < 1 or start + length - 1 > 8:
            add("FORMAT", f"day or period out of range: {where}")
            continue
        periods = range(start, start + length)
        if start <= 4 < periods[-1]:
            add("BLOCK", f"crosses lunch: {where}")
        for kind, ident in (("teacher", t), ("group", g), ("room", r)):
            for p in periods:
                busy[(kind, ident, day, p)] += 1

        s = sections.get((g, c))
        if s is None:
            add("HOURS", f"course is not in this group's plan (or unknown group): {where}")
            continue
        blocks[(g, c)].append((day, length))
        section_teachers[(g, c)].add(t)
        if t not in data["departments"]:
            add("TEACHER", f"unknown teacher: {where}")
        elif t not in s["teachers"]:
            add("TEACHER", f"{'not the locked teacher' if s['locked'] else 'not qualified for this plan'}: {where}")
        if r not in data["capacity"]:
            add("ROOM", f"unknown room: {where}")
        elif data["capacity"][r] < data["groups"][g]["size"]:
            add("ROOM", f"capacity {data['capacity'][r]} < group size {data['groups'][g]['size']}: {where}")
        elif r not in s["rooms"]:
            add("ROOM", f"room not allowed for this course/group (allowed {sorted(s['rooms'])}): {where}")
        if bool(flag) != s["activity"]:
            add("FORMAT", f"is_activity should be {s['activity']}: {where}")
        if s["activity"]:
            if day != WED or not set(periods) <= ACT_PERIODS:
                add("ACTIVITY", f"activity must be Wednesday periods 6-7: {where}")
        elif g in activity_groups and day == WED and ACT_PERIODS & set(periods):
            add("ACTIVITY", f"other course inside this group's activity time: {where}")

    for (kind, ident, day, p), n in busy.items():
        if n > 1:
            add("CLASH", f"{kind} {ident} has {n} lessons on {day} period {p}")

    for key, s in sections.items():
        g, c = key
        got = blocks.get(key, [])
        total = sum(length for _, length in got)
        if total != s["hours"]:
            add("HOURS", f"group {g} course {c}: need {s['hours']} h, got {total}")
        elif sorted(n for _, n in got) != sorted(SPLIT.get(s["hours"], [])):
            add("BLOCK", f"group {g} course {c}: blocks {[n for _, n in got]}, expected {SPLIT.get(s['hours'])}")
        if len({d for d, _ in got}) < len(got):
            add("BLOCK", f"group {g} course {c}: two blocks on the same day")
        if len(section_teachers.get(key, ())) > 1:
            add("TEACHER", f"group {g} course {c}: more than one teacher {sorted(section_teachers[key])}")
    return bad


def teacher_hours(result):
    load = Counter()
    for e in result.get("entries") or []:
        load[e["teacher_id"]] += e["length"]
    return load


def soft_stats(data, result):
    """Informational only (spec 6 secondary goals)."""
    load = teacher_hours(result)
    by_dept = defaultdict(list)
    for t, dept in data["departments"].items():
        by_dept[dept].append(load[t])
    gap = max((abs(h - sum(v) / len(v)) for v in by_dept.values() for h in v), default=0)
    days, slots = defaultdict(Counter), defaultdict(set)
    for e in result.get("entries") or []:
        days[e["group_id"]][e["day"]] += e["length"]
        slots[(e["teacher_id"], e["day"])].update(range(e["start_period"], e["start_period"] + e["length"]))
    return {
        "max_load_gap_from_department_average": round(gap, 1),
        "group_day_spread_total": sum(max(d[x] for x in DAYS) - min(d[x] for x in DAYS) for d in days.values()),
        "teacher_gap_periods": sum(max(s) - min(s) + 1 - len(s) for s in slots.values()),
    }


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    if len(argv) != 3:
        print(__doc__)
        return 2
    try:
        data = load_input(argv[1])
        result = json.loads(Path(argv[2]).read_text(encoding="utf-8-sig"))
        status = result.get("status")
        if status not in (None, "optimal", "feasible"):
            print(f"CANNOT CHECK: status {status!r}, entries {len(result.get('entries') or [])}")
            return 2
        if not data["sections"]:
            raise ValueError("input has no teaching sections")
        bad = check(data, result)
    except Exception as exc:  # report, never traceback
        print(f"CANNOT CHECK: {type(exc).__name__}: {exc}")
        return 2
    total = sum(s["hours"] for s in data["sections"].values())
    print(f"status={status} entries={len(result.get('entries') or [])} sections={len(data['sections'])} hours={total}")
    for code, msg in bad:
        print(f"BREAK {code}: {msg}")
    if "teacher_load" in result:
        load = teacher_hours(result)
        wrong = [t for t in data["departments"] if result["teacher_load"].get(t, 0) != load[t]]
        if wrong:
            print(f"WARN: teacher_load disagrees with entries for {wrong}")
    if not bad:
        print("soft:", json.dumps(soft_stats(data, result)))
    print(f"FAIL: {len(bad)} hard-rule break(s)" if bad else "PASS: 0 hard-rule breaks")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
