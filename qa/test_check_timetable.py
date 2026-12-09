"""Tests of the QA checker and datasets. Run from webapp-team: pytest qa -v"""
import copy
import json
from pathlib import Path

import pytest

from check_timetable import DAYS, SPLIT, check, load_input, main

QA = Path(__file__).parent
REFERENCE = QA.parent / "data" / "vocational_dataset_csv"

TINY = {
    "courses": "คีย์รายวิชา,หมวดวิชา\nM,แกน\nS,วิชาชีพ\nACT,กิจกรรมเสริมหลักสูตร\n",
    "rooms": "รหัสห้อง,ความจุ (คน)\nR1,40\nR2,40\nSMALL,5\nHALL,50\n",
    "course_rooms": "คีย์รายวิชา,รหัสห้อง\nM,R1\nM,R2\nM,SMALL\nS,R1\nS,R2\nACT,HALL\nACT,R1\n",
    "student_groups": ("รหัสกลุ่มเรียน,จำนวนผู้เรียน (คน),แผ่นงานแผนการเรียน,รหัสพื้นที่กิจกรรม\n"
                       "G1,20,P1,HALL\nG2,20,P2,R1\n"),
    # G1: M 2h, S 5h (3+2), ACT 2h.  G2 (no activity): M 2h
    "study_plans": ("แผ่นงานแผนการเรียน,คีย์รายวิชา,ทฤษฎี (ชม./สัปดาห์),ปฏิบัติ (ชม./สัปดาห์)\n"
                    "P1,M,2.0,\nP1,S,1,4\nP1,ACT,0,2\nP2,M,0,2\n"),
    "teachers": "รหัสครู,แผนกวิชา\nT1,a\nT2,a\nT3,b\n",
    "teacher_courses": 'รหัสครู,คีย์รายวิชา,แผนที่สอนได้\nT1,M,"P1, P2"\nT2,M,P2\nT2,S,\nT3,ACT,P1\nT1,ACT,P1\n',
}


def entry(day, start, length, group, course, teacher, room, activity=False):
    return {"day": DAYS[day], "start_period": start, "length": length, "group_id": group, "course_key": course,
            "teacher_id": teacher, "room_id": room, "is_activity": activity}


GOOD = [
    entry(0, 1, 2, "G1", "M", "T1", "R1"),      # 0
    entry(1, 1, 3, "G1", "S", "T2", "R1"),      # 1
    entry(3, 5, 2, "G1", "S", "T2", "R2"),      # 2
    entry(2, 6, 2, "G1", "ACT", "T3", "HALL", True),  # 3
    entry(2, 6, 2, "G2", "M", "T2", "R2"),      # 4: G2 has no activity, may use Wed 6-7
]


def make_folder(tmp_path, **override):
    for name, text in {**TINY, **override}.items():
        (tmp_path / f"{name}.csv").write_text(text, encoding="utf-8-sig")
    return tmp_path


@pytest.fixture
def data(tmp_path):
    return load_input(make_folder(tmp_path))


def codes(data, patch=None, drop=None, extra=()):
    entries = copy.deepcopy(GOOD)
    for index, changes in (patch or {}).items():
        entries[index].update(changes)
    if drop is not None:
        del entries[drop]
    return {c for c, _ in check(data, {"entries": entries + list(extra)})}


def test_good_timetable_passes(data):
    assert check(data, {"entries": GOOD}) == []


@pytest.mark.parametrize("patch,code", [
    ({4: {"teacher_id": "T3"}}, "TEACHER"),                       # not qualified
    ({0: {"teacher_id": "T2"}}, "TEACHER"),                       # qualified only for another plan
    ({2: {"teacher_id": "T1"}}, "TEACHER"),                       # two teachers in one section
    ({0: {"room_id": "SMALL"}}, "ROOM"),                          # capacity
    ({0: {"room_id": "HALL"}}, "ROOM"),                           # not a room of this course
    ({3: {"room_id": "R1"}}, "ROOM"),                             # activity area ignored
    ({4: {"room_id": "HALL"}}, "ROOM"),
    ({3: {"day": DAYS[1]}}, "ACTIVITY"),
    ({3: {"start_period": 5}}, "ACTIVITY"),
    ({0: {"day": DAYS[2], "start_period": 7}}, "ACTIVITY"),       # other course in G1 activity time
    ({1: {"start_period": 3}}, "BLOCK"),                          # crosses lunch
    ({2: {"day": DAYS[1], "start_period": 5}}, "BLOCK"),          # two blocks on one day
    ({1: {"length": 4}, 2: {"length": 1}}, "BLOCK"),              # 4+1 instead of 3+2
    ({0: {"length": 1}}, "HOURS"),
    ({0: {"course_key": "NOPE"}}, "HOURS"),
    ({3: {"is_activity": False}}, "FORMAT"),
    ({0: {"start_period": 8}}, "FORMAT"),
    ({0: {"start_period": "1"}}, "FORMAT"),
])
def test_broken_timetables(data, patch, code):
    assert code in codes(data, patch)


@pytest.mark.parametrize("a,b,changes", [
    ("teacher", 4, {"day": DAYS[1], "start_period": 2, "teacher_id": "T2"}),
    ("room", 4, {"day": DAYS[1], "start_period": 2, "room_id": "R1"}),
    ("group", 0, {"day": DAYS[1], "start_period": 2}),
])
def test_clashes(data, a, b, changes):
    entries = copy.deepcopy(GOOD)
    entries[b].update(changes)
    assert any(c == "CLASH" and m.startswith(a) for c, m in check(data, {"entries": entries}))


def test_missing_and_extra_block(data):
    assert "HOURS" in codes(data, drop=4)
    assert "HOURS" in codes(data, extra=[entry(4, 1, 2, "G1", "M", "T1", "R1")])


def test_locked_teacher(tmp_path):
    folder = make_folder(tmp_path, teacher_locks="รหัสกลุ่มเรียน,คีย์รายวิชา,รหัสครู\nG1,M,T3\n")
    d = load_input(folder)
    assert ("TEACHER" in codes(d))  # T1 used although T3 is locked
    assert check(d, {"entries": [dict(GOOD[0], teacher_id="T3")] + GOOD[1:]}) == []


def test_command_line_exit_codes(tmp_path, capsys):
    folder = make_folder(tmp_path)
    result = tmp_path / "result.json"
    for payload, expected in (({"entries": GOOD}, 0), ({"entries": GOOD[:-1]}, 1),
                              ({"status": "infeasible", "entries": []}, 2)):
        result.write_text(json.dumps(payload), encoding="utf-8")
        assert main(["x", str(folder), str(result)]) == expected


def test_reference_summary():
    d = load_input(REFERENCE)
    assert len(d["groups"]) == 11 and len(d["sections"]) == 106
    assert sum(s["hours"] for s in d["sections"].values()) == 342
    assert load_input(QA / "datasets" / "01_zip_subfolder.zip")["sections"] == d["sections"]


def solve(d):
    """Minimal independent CP-SAT model, only to prove the datasets' expected feasibility."""
    cp_model = pytest.importorskip("ortools.sat.python.cp_model")
    m = cp_model.CpModel()
    busy, options = {}, []
    for (g, c), s in d["sections"].items():
        teacher = {t: m.new_bool_var("") for t in sorted(s["teachers"])}
        m.add_exactly_one(teacher.values())
        per_day = {day: [] for day in DAYS}
        for length in SPLIT[s["hours"]]:
            choices = []
            for day in DAYS:
                for start in range(1, 10 - length):
                    if start <= 4 < start + length - 1:
                        continue
                    slots = {start + i for i in range(length)}
                    has_activity = any(k[0] == g and v["activity"] for k, v in d["sections"].items())
                    if s["activity"] and (day != DAYS[2] or slots != {6, 7}):
                        continue
                    if not s["activity"] and has_activity and day == DAYS[2] and slots & {6, 7}:
                        continue
                    for room in sorted(s["rooms"]):
                        for t, tv in teacher.items():
                            x = m.new_bool_var("")
                            m.add_implication(x, tv)
                            choices.append(x)
                            per_day[day].append(x)
                            options.append((x, entry(DAYS.index(day), start, length, g, c, t, room, s["activity"])))
                            for p in slots:
                                for key in (("t", t), ("r", room), ("g", g)):
                                    busy.setdefault((key, day, p), []).append(x)
            m.add_exactly_one(choices)
        for xs in per_day.values():
            m.add_at_most_one(xs)
    for xs in busy.values():
        m.add_at_most_one(xs)
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 120
    status = solver.solve(m)
    if status == cp_model.INFEASIBLE:
        return None
    assert status in (cp_model.OPTIMAL, cp_model.FEASIBLE), "solver ran out of time"
    return [e for x, e in options if solver.value(x)]


@pytest.mark.parametrize("name", ["01_zip_subfolder.zip", "03_locks_valid.zip", "04_lock_unqualified.zip"])
def test_accepted_datasets_are_solvable_and_pass(name):
    d = load_input(QA / "datasets" / name)
    entries = solve(d)
    assert entries is not None
    assert check(d, {"entries": entries}) == []


@pytest.mark.parametrize("name", ["15_activity_teacher_shortage.zip", "16_infeasible_same_activity_lock.zip"])
def test_infeasible_datasets_really_are(name):
    assert solve(load_input(QA / "datasets" / name)) is None
