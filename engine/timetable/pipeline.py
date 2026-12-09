"""Run heuristic, CP-SAT, and GA and return the API's stable result shape."""

import time
from typing import Callable

from engine.timetable.cpsat import solve_cpsat
from engine.timetable.ga import improve
from engine.timetable.grid import DAYS, PERIODS
from engine.timetable.heuristic import greedy
from engine.timetable.model import Dataset, Issue
from engine.timetable.score import dashboard_stats, hard_violations, soft_score


def _stage(name, started, ds, entries):
    return {"stage": name, "seconds": round(time.perf_counter() - started, 3),
            "hard_violations": len(hard_violations(ds, entries, complete=name != "heuristic")),
            "soft_score": soft_score(ds, entries)}


def run_pipeline(ds: Dataset, time_limit: float, workers: int, seed: int,
                 on_progress: Callable[[dict], None]) -> dict:
    stages = []
    started = time.perf_counter()
    hint = greedy(ds, seed)
    heuristic_seconds = time.perf_counter() - started
    event = _stage("heuristic", started, ds, hint)
    stages.append(event)
    on_progress(event)

    remaining = max(0.01, time_limit - heuristic_seconds)
    cp_started = time.perf_counter()
    cp_status, entries = solve_cpsat(ds, hint, remaining * 0.70, workers)
    cp_seconds = time.perf_counter() - cp_started
    event = (_stage("cpsat", cp_started, ds, entries) if cp_status not in ("infeasible", "unknown") else
             {"stage": "cpsat", "seconds": round(cp_seconds, 3), "hard_violations": 0, "soft_score": None})
    stages.append(event)
    on_progress(event)

    base = {"days": DAYS, "periods": PERIODS,
            "groups": {key: f"{g.major} ปวช.{g.year} ({key})" for key, g in ds.groups.items()},
            "teachers": {key: teacher.name for key, teacher in ds.teachers.items()},
            "rooms": {key: room.name for key, room in ds.rooms.items()},
            "courses": {key: course.name for key, course in ds.courses.items()},
            "college_name": ds.college_name, "semester": ds.semester, "year": ds.year,
            "stages": stages}
    if cp_status == "infeasible":
        issue = Issue("error", "solver", 1, "จัดตารางไม่ได้ภายใต้ข้อกำหนดปัจจุบัน กรุณาตรวจจำนวนครู ห้อง และช่วงเวลากิจกรรม")
        return {**base, "status": "infeasible", "entries": [], "issues": [issue.__dict__],
                "stats": {"solve_seconds": round(sum(stage["seconds"] for stage in stages), 3)}}
    if cp_status == "unknown":
        issue = Issue("error", "solver", 1, "หมดเวลา ลองเพิ่มเวลาประมวลผล")
        return {**base, "status": "error", "entries": [], "issues": [issue.__dict__],
                "dashboard": dashboard_stats(ds, []), "teacher_load": {key: 0 for key in ds.teachers},
                "stats": {"solve_seconds": round(sum(stage["seconds"] for stage in stages), 3)}}

    if hard_violations(ds, entries):
        issue = Issue("error", "solver", 1, "ระบบหยุดเพื่อป้องกันการส่งตารางที่ผิดกฎ กรุณาลองจัดตารางใหม่")
        return {**base, "status": "error", "entries": [], "issues": [issue.__dict__],
                "dashboard": dashboard_stats(ds, []), "teacher_load": {key: 0 for key in ds.teachers},
                "stats": {"solve_seconds": round(sum(stage["seconds"] for stage in stages), 3)}}

    ga_started = time.perf_counter()
    entries = improve(ds, entries, max(0.0, time_limit - heuristic_seconds - cp_seconds), seed)
    event = _stage("ga", ga_started, ds, entries)
    stages.append(event)
    on_progress(event)
    dashboard = dashboard_stats(ds, entries)
    teacher_load = {item["teacher_id"]: item["hours"] for item in dashboard["teacher_load"]}
    return {**base, "status": cp_status, "entries": [entry.to_json() for entry in entries], "issues": [],
            "dashboard": dashboard, "teacher_load": teacher_load,
            "stats": {"solve_seconds": round(sum(stage["seconds"] for stage in stages), 3)}}

