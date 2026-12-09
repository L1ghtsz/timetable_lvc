"""Independent hard-rule checker for the timetable app (spec v1, sections 3, 4, 7).

Usage:  python check_timetable.py input.xlsx result.json
Exit:   0 = no hard-rule break, 1 = breaks found, 2 = nothing could be checked.
Needs:  openpyxl only. Imports NOTHING from the backend on purpose.

Interpretations where the spec is silent:
- Periods are "consecutive" when adjacent in period order and both are `teach`.
- block_size=2 with an odd periods_per_week: pairs plus exactly one single is allowed.
- Rows sharing class+subject: the smallest max_per_day applies to that class+subject.
- max_per_day empty = 2 (spec default), also when block_size = 2.
"""
import json
import sys
from collections import Counter, defaultdict

import openpyxl


def text(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def rows(wb, sheet):
    if sheet not in wb.sheetnames:
        raise ValueError(f"input has no sheet '{sheet}'")
    it = wb[sheet].iter_rows(values_only=True)
    head = [text(c) for c in next(it, [])]
    out = []
    for r in it:
        if any(text(c) for c in r):
            out.append({h: text(c) for h, c in zip(head, r) if h})
    return out


def parse_unavailable(s):
    slots = set()
    for part in filter(None, (p.strip() for p in s.split(";"))):
        day, spec = part.split(":", 1)
        for piece in spec.split(","):
            a, _, b = piece.strip().partition("-")
            for p in range(int(a), int(b or a) + 1):
                slots.add((day.strip(), p))
    return slots


def load_input(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    settings = {r["key"]: r["value"] for r in rows(wb, "settings")}
    periods = sorted((int(r["period"]), r["type"].lower()) for r in rows(wb, "periods"))
    data = {
        "days": [d.strip() for d in settings["days"].split(",") if d.strip()],
        "periods": periods,
        "teachers": {
            r["teacher_id"]: {
                "max_day": int(r["max_periods_per_day"]) if r.get("max_periods_per_day") else None,
                "unavailable": parse_unavailable(r.get("unavailable", "")),
            }
            for r in rows(wb, "teachers")
        },
        "classes": {r["class_id"]: r.get("homeroom_room_id", "") for r in rows(wb, "classes")},
        "rooms": {r["room_id"]: r.get("room_type") or "normal" for r in rows(wb, "rooms")},
        "subjects": {r["subject_id"]: r.get("room_type") or "normal" for r in rows(wb, "subjects")},
        "assignments": [
            {
                "class_id": r["class_id"],
                "subject_id": r["subject_id"],
                "teacher_id": r["teacher_id"],
                "ppw": int(r["periods_per_week"]),
                "max_per_day": int(r.get("max_per_day") or 2),
                "block": int(r.get("block_size") or 1),
                "room_id": r.get("room_id", ""),
            }
            for r in rows(wb, "assignments")
        ],
    }
    return data


def check(data, result):
    """Return a list of (rule, message). Empty list = all hard rules hold."""
    bad = []

    def add(rule, msg):
        bad.append((rule, msg))

    days = data["days"]
    ptype = dict(data["periods"])
    order = [p for p, _ in data["periods"]]
    entries = result.get("entries") or []

    groups = defaultdict(list)  # (class, subject, teacher) -> assignment rows
    for a in data["assignments"]:
        groups[(a["class_id"], a["subject_id"], a["teacher_id"])].append(a)

    teacher_slot, class_slot, room_slot = Counter(), Counter(), Counter()
    got = defaultdict(list)  # key -> [(day, period, room)]
    class_subject_day, teacher_day = Counter(), Counter()

    for i, e in enumerate(entries):
        try:
            day, period = text(e["day"]), int(e["period"])
            c, s, t, r = (text(e[k]) for k in ("class_id", "subject_id", "teacher_id", "room_id"))
        except (KeyError, TypeError, ValueError) as exc:
            add("FORMAT", f"entry {i} is malformed ({exc!r}): {e}")
            continue
        where = f"{day} period {period}: class {c}, subject {s}, teacher {t}, room {r or '-'}"

        if day not in days:
            add("FORMAT", f"unknown day. {where}")
        if period not in ptype:
            add("R5", f"unknown period. {where}")
        elif ptype[period] != "teach":
            add("R5", f"lesson in a {ptype[period]} period. {where}")
        if t in data["teachers"] and (day, period) in data["teachers"][t]["unavailable"]:
            add("R5", f"teacher is unavailable. {where}")
        for kind, value, table in (("class", c, "classes"), ("subject", s, "subjects"),
                                   ("teacher", t, "teachers"), ("room", r, "rooms")):
            if value not in data[table]:
                add("FORMAT", f"unknown {kind} id '{value}'. {where}")

        key = (c, s, t)
        if key not in groups:
            add("R4", f"lesson matches no assignment row. {where}")
        else:
            got[key].append((day, period, r))

        if r in data["rooms"] and s in data["subjects"]:
            need, have = data["subjects"][s], data["rooms"][r]
            if need != have:
                add("R6", f"needs a '{need}' room, room is '{have}'. {where}")
            fixed = {a["room_id"] for a in groups.get(key, [])}
            if fixed and "" not in fixed and r not in fixed:
                add("ROOM", f"fixed room is {sorted(fixed)}. {where}")
            home = data["classes"].get(c, "")
            if need == "normal" and fixed == {""} and home and r != home:
                add("ROOM", f"should be in homeroom {home}. {where}")

        teacher_slot[(t, day, period)] += 1
        class_slot[(c, day, period)] += 1
        if r:
            room_slot[(r, day, period)] += 1
        class_subject_day[(c, s, day)] += 1
        teacher_day[(t, day)] += 1

    for rule, name, counter in (("R1", "teacher", teacher_slot), ("R2", "class", class_slot),
                                ("R3", "room", room_slot)):
        for (who, day, period), n in counter.items():
            if n > 1:
                add(rule, f"{name} {who} has {n} lessons on {day} period {period}")

    for key, assigned in groups.items():
        want = sum(a["ppw"] for a in assigned)
        have = len(got.get(key, []))
        if want != have:
            add("R4", f"class {key[0]} subject {key[1]} teacher {key[2]}: need {want} periods, got {have}")

    limit = {}
    for a in data["assignments"]:
        k = (a["class_id"], a["subject_id"])
        limit[k] = min(limit.get(k, a["max_per_day"]), a["max_per_day"])
    for (c, s, day), n in class_subject_day.items():
        if (c, s) in limit and n > limit[(c, s)]:
            add("R7", f"class {c} subject {s} has {n} periods on {day}, max_per_day {limit[(c, s)]}")
    for (t, day), n in teacher_day.items():
        cap = data["teachers"].get(t, {}).get("max_day")
        if cap is not None and n > cap:
            add("R7", f"teacher {t} has {n} periods on {day}, max_periods_per_day {cap}")

    for key, assigned in groups.items():
        # only unambiguous when every row of this key is a double period
        if not all(a["block"] == 2 for a in assigned):
            continue
        allowed_singles = sum(a["ppw"] % 2 for a in assigned)
        singles = []
        for day in days:
            mine = {p: r for d, p, r in got.get(key, []) if d == day}
            i = 0
            while i < len(order):
                p = order[i]
                if p not in mine or ptype[p] != "teach":
                    i += 1
                    continue
                q = order[i + 1] if i + 1 < len(order) else None
                if q in mine and ptype[q] == "teach" and mine[q] == mine[p]:
                    i += 2
                else:
                    singles.append(f"{day}:{p}")
                    i += 1
        if len(singles) > allowed_singles:
            add("R8", f"class {key[0]} subject {key[1]}: double periods split, singles at {', '.join(singles)}"
                      f" (allowed {allowed_singles})")
    return bad


def soft_stats(data, result):
    """Informational only: used for the soft-goal spot checks."""
    order = [p for p, t in data["periods"] if t == "teach"]
    by_teacher = defaultdict(lambda: defaultdict(set))
    subject_days, subject_count = defaultdict(set), Counter()
    for e in result.get("entries") or []:
        by_teacher[e["teacher_id"]][e["day"]].add(int(e["period"]))
        subject_days[(e["class_id"], e["subject_id"])].add(e["day"])
        subject_count[(e["class_id"], e["subject_id"])] += 1
    gaps, spreads = {}, {}
    for t, per_day in by_teacher.items():
        loads = [len(per_day.get(d, ())) for d in data["days"]]
        spreads[t] = max(loads) - min(loads)
        total = 0
        for used in per_day.values():
            idx = [order.index(p) for p in used if p in order]
            if idx:
                total += max(idx) - min(idx) + 1 - len(idx)
        gaps[t] = total
    bunched = [f"{c}/{s}" for (c, s), n in subject_count.items()
               if len(subject_days[(c, s)]) < min(n, len(data["days"])) ]
    return {"teacher_gaps_per_week": gaps, "teacher_max_minus_min_per_day": spreads,
            "subjects_not_on_separate_days": bunched}


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    if len(argv) != 3:
        print(__doc__)
        return 2
    try:
        data = load_input(argv[1])
        with open(argv[2], encoding="utf-8-sig") as f:
            result = json.load(f)
    except Exception as exc:  # report, never traceback
        print(f"CANNOT CHECK: {type(exc).__name__}: {exc}")
        return 2
    status = result.get("status")
    if status not in ("optimal", "feasible"):
        print(f"CANNOT CHECK: result status is {status!r}; entries: {len(result.get('entries') or [])}")
        return 2
    bad = check(data, result)
    expected = sum(a["ppw"] for a in data["assignments"])
    print(f"status={status} entries={len(result.get('entries') or [])} expected={expected}")
    for rule, msg in bad:
        print(f"BREAK {rule}: {msg}")
    print("soft:", json.dumps(soft_stats(data, result), ensure_ascii=False))
    print(f"FAIL: {len(bad)} hard-rule break(s)" if bad else "PASS: 0 hard-rule breaks")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
