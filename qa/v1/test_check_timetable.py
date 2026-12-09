"""Self-test of the QA checker and datasets. Run: pytest qa/test_check_timetable.py"""
import random
from pathlib import Path

import pytest

from check_timetable import check, load_input

DATA = Path(__file__).parent / "datasets"
VALID = ["01_tiny_valid", "02_thai_long_names", "03_blank_rows", "05_odd_double_period", "06_optional_blank"]


def brute_solve(d, seed=0):
    """Tiny randomized backtracking; only for the small QA files."""
    rng = random.Random(seed)
    teach = [p for p, t in d["periods"] if t == "teach"]
    types = dict(d["periods"])
    units = []
    for a in d["assignments"]:
        left = a["ppw"]
        while left:
            size = 2 if a["block"] == 2 and left >= 2 else 1
            units.append((a, size))
            left -= size
    units.sort(key=lambda u: -u[1])
    entries = []

    def place(i):
        if i == len(units):
            return True
        a, size = units[i]
        options = [(day, [p, p + 1][:size]) for day in d["days"] for p in teach
                   if size == 1 or types.get(p + 1) == "teach"]
        rng.shuffle(options)
        rooms = [a["room_id"]] if a["room_id"] else (
            [d["classes"][a["class_id"]]] if d["subjects"][a["subject_id"]] == "normal" and d["classes"][a["class_id"]]
            else [r for r, t in d["rooms"].items() if t == d["subjects"][a["subject_id"]]])
        for day, ps in options:
            for room in rooms:
                new = [{"day": day, "period": p, "class_id": a["class_id"], "subject_id": a["subject_id"],
                        "teacher_id": a["teacher_id"], "room_id": room} for p in ps]
                entries.extend(new)
                # R4 is incomplete until the end, every other rule must already hold
                if not [b for b in check(d, {"entries": entries}) if b[0] not in ("R4", "R8")] and place(i + 1):
                    return True
                del entries[-len(new):]
        return False

    assert place(0), "no timetable found"
    return {"status": "feasible", "entries": entries}


@pytest.mark.parametrize("name", VALID)
def test_valid_datasets_have_a_clean_timetable(name):
    d = load_input(DATA / f"{name}.xlsx")
    assert check(d, brute_solve(d)) == []


def setup():
    d = load_input(DATA / "01_tiny_valid.xlsx")
    return d, brute_solve(d)


def rules(d, r):
    return {rule for rule, _ in check(d, r)}


def first(r, **match):
    return next(e for e in r["entries"] if all(e[k] == v for k, v in match.items()))


@pytest.mark.parametrize("rule", ["R1", "R2", "R3"])
def test_double_booking(rule):
    d, r = setup()
    key = {"R1": "teacher_id", "R2": "class_id", "R3": "room_id"}[rule]
    a = r["entries"][0]
    b = next(e for e in r["entries"] if e is not a and e[key] == a[key])
    b.update(day=a["day"], period=a["period"])
    assert rule in rules(d, r)


def test_missing_and_extra_period():
    d, r = setup()
    r["entries"].pop()
    assert "R4" in rules(d, r)
    d, r = setup()
    r["entries"].append(dict(r["entries"][0]))
    assert "R4" in rules(d, r)


def test_break_lunch_unavailable():
    for patch in ({"period": 3}, {"period": 6}, {"period": 99}):
        d, r = setup()
        r["entries"][0].update(patch)
        assert "R5" in rules(d, r)
    d, r = setup()
    first(r, teacher_id="T01").update(day="จันทร์", period=1)
    assert "R5" in rules(d, r)


def test_room_type_fixed_and_homeroom():
    d, r = setup()
    first(r, subject_id="SC")["room_id"] = "R101"
    assert {"R6", "ROOM"} <= rules(d, r)
    d, r = setup()
    first(r, subject_id="TH", class_id="M1-1")["room_id"] = "R102"
    assert "ROOM" in rules(d, r)


def test_daily_limits():
    d, r = setup()
    th = [e for e in r["entries"] if e["class_id"] == "M1-1" and e["subject_id"] == "TH"]
    th[1]["day"] = th[0]["day"]
    assert "R7" in rules(d, r)
    d, r = setup()
    d["teachers"]["T03"]["max_day"] = 1
    assert "R7" in rules(d, r)


@pytest.mark.parametrize("pair", [(1, 4), (2, 4), (5, 7), (1, 8)])
def test_double_period_split_or_across_break(pair):
    d, r = setup()
    sc = [e for e in r["entries"] if e["class_id"] == "M1-1" and e["subject_id"] == "SC"]
    day = sc[0]["day"]
    same = [e for e in sc if e["day"] == day]
    for e, p in zip(same, pair):
        e["period"] = p
    assert "R8" in rules(d, r)
