"""Hard-rule checker and the small set of dashboard/soft-score summaries."""

from collections import defaultdict

from engine.timetable.grid import ACTIVITY_DAY, ACTIVITY_PERIODS, DAYS, split_hours
from engine.timetable.model import Dataset, Entry


def hard_violations(ds: Dataset, entries: list[Entry], complete: bool = True) -> list[str]:
    violations = []
    sections = ds.sections
    seen_blocks = set()
    totals = defaultdict(int)
    section_days = defaultdict(set)
    section_teachers = defaultdict(set)
    section_lengths = defaultdict(list)
    occupied = defaultdict(dict)
    collisions = set()
    activity_groups = {section.group_id for section in sections.values() if section.is_activity}
    group_activity_slots = set()

    for entry in entries:
        section = sections.get(entry.section_id)
        if not section:
            violations.append(f"ไม่พบรายการสอน {entry.section_id}")
            continue
        if entry.block_id in seen_blocks:
            violations.append(f"ก้อนคาบ {entry.block_id} ซ้ำ")
        seen_blocks.add(entry.block_id)
        if entry.group_id != section.group_id or entry.course_key != section.course_key:
            violations.append(f"ก้อนคาบ {entry.block_id} ไม่ตรงกับรายการสอน")
        if entry.teacher_id not in ds.teachers:
            violations.append(f"ไม่พบครู {entry.teacher_id} ในก้อนคาบ {entry.block_id}")
        elif section.locked_teacher:
            if entry.teacher_id != section.locked_teacher:
                violations.append(f"ก้อนคาบ {entry.block_id} ไม่ใช้ครูที่ล็อกไว้")
        elif entry.teacher_id not in section.teachers:
            violations.append(f"ครูในก้อนคาบ {entry.block_id} ไม่ใช่ครูที่สอนได้")
        if entry.room_id not in ds.rooms or entry.room_id not in section.rooms:
            violations.append(f"ห้องในก้อนคาบ {entry.block_id} ไม่อยู่ในรายการห้องที่ใช้ได้")
        elif ds.rooms[entry.room_id].capacity < ds.groups[section.group_id].size:
            violations.append(f"ห้องในก้อนคาบ {entry.block_id} จุผู้เรียนไม่พอ")

        end_period = entry.start_period + entry.length
        if not ((1 <= entry.start_period and end_period <= 5) or (5 <= entry.start_period and end_period <= 9)):
            violations.append(f"ก้อนคาบ {entry.block_id} ข้ามช่วงพักเที่ยงหรืออยู่นอกเวลาเรียน")
        if entry.day < 0 or entry.day >= len(DAYS) or entry.length < 1:
            violations.append(f"ก้อนคาบ {entry.block_id} มีวันหรือความยาวไม่ถูกต้อง")
            continue

        if entry.is_activity != section.is_activity:
            violations.append(f"ก้อนคาบ {entry.block_id} ระบุประเภทกิจกรรมไม่ตรงกับวิชา")
        if section.is_activity:
            if entry.day != ACTIVITY_DAY or entry.start_period != ACTIVITY_PERIODS[0] or entry.length != 2:
                violations.append(f"วิชากิจกรรมในก้อนคาบ {entry.block_id} ต้องอยู่วันพุธคาบ 6–7")
            if entry.room_id in ds.rooms and ds.groups[section.group_id].activity_room in section.rooms and entry.room_id != ds.groups[section.group_id].activity_room:
                violations.append(f"ก้อนคาบกิจกรรม {entry.block_id} ต้องใช้พื้นที่กิจกรรมของกลุ่ม")
            group_activity_slots.update((section.group_id, entry.day, period) for period in range(entry.start_period, end_period))
        if entry.day in section_days[section.id]:
            violations.append(f"ก้อนคาบของวิชาเดียวกัน {section.id} ต้องอยู่คนละวัน")
        section_days[section.id].add(entry.day)
        section_teachers[section.id].add(entry.teacher_id)
        section_lengths[section.id].append(entry.length)
        totals[section.id] += entry.length

        for period in range(entry.start_period, end_period):
            for kind, identifier in (("กลุ่ม", entry.group_id), ("ครู", entry.teacher_id), ("ห้อง", entry.room_id)):
                key = (kind, identifier, entry.day, period)
                previous = occupied[key]
                for previous_block in previous:
                    if previous_block != entry.block_id:
                        collisions.add((kind, identifier, previous_block, entry.block_id, entry.day))
                previous[entry.block_id] = True

    violations.extend(f"{kind} {identifier} ชนกันวัน{DAYS[day]}" for kind, identifier, _, _, day in collisions)
    for section in sections.values():
        if complete and totals[section.id] != section.hours:
            violations.append(f"รายการสอน {section.id} มี {totals[section.id]} จาก {section.hours} ชั่วโมง")
        if complete and section.hours <= 8 and sorted(section_lengths[section.id]) != sorted(split_hours(section.hours)):
            violations.append(f"รายการสอน {section.id} แบ่งก้อนคาบไม่ตรงตามชั่วโมงที่กำหนด")
        if len(section_teachers[section.id]) > 1:
            violations.append(f"รายการสอน {section.id} ต้องใช้ครูคนเดียวกันทุกก้อนคาบ")
    if activity_groups:
        for entry in entries:
            if entry.group_id in activity_groups and entry.day == ACTIVITY_DAY:
                for period in ACTIVITY_PERIODS:
                    if entry.start_period <= period < entry.start_period + entry.length and not entry.is_activity:
                        violations.append(f"กลุ่ม {entry.group_id} มีวิชาอื่นทับช่วงกิจกรรมวันพุธคาบ {period}")
    return violations


# A group's day should stay within one hour of its daily average (user, 2026-12-09).
OUT_OF_RANGE_WEIGHT = 100_000


def day_range(week_hours: int) -> tuple[int, int]:
    return max(0, week_hours // len(DAYS) - 1), -(-week_hours // len(DAYS)) + 1


def soft_score(ds: Dataset, entries: list[Entry]) -> float:
    loads = defaultdict(int)
    department_teachers = defaultdict(list)
    group_days = defaultdict(lambda: [0] * 5)
    teacher_days = defaultdict(lambda: defaultdict(set))
    group_periods = defaultdict(lambda: defaultdict(set))
    for teacher_id, teacher in ds.teachers.items():
        department_teachers[teacher.department].append(teacher_id)
    for entry in entries:
        periods = range(entry.start_period, entry.start_period + entry.length)
        loads[entry.teacher_id] += entry.length
        group_days[entry.group_id][entry.day] += entry.length
        teacher_days[entry.teacher_id][entry.day].update(periods)
        group_periods[entry.group_id][entry.day].update(periods)

    load_gap = 0.0
    for members in department_teachers.values():
        average = sum(loads[teacher_id] for teacher_id in members) / len(members)
        load_gap = max(load_gap, *(abs(loads[teacher_id] - average) for teacher_id in members))
    day_spread = sum(max(hours) - min(hours) for hours in group_days.values())
    out_of_range = 0
    for week in group_days.values():
        low, high = day_range(sum(week))
        out_of_range += sum(max(0, low - hours, hours - high) for hours in week)
    # Same goal as the CP-SAT objective: even hours per day first, then few free periods and gaps.
    group_free = sum(max(occupied) - len(occupied) for days in group_periods.values() for occupied in days.values())
    return OUT_OF_RANGE_WEIGHT * out_of_range + 2000 * day_spread + 1000 * (group_free + _gaps(group_periods)) + 100 * load_gap + _gaps(teacher_days)


def _gaps(periods_by_owner) -> int:
    """Empty periods between the first and last class of each day (lunch is not a period)."""
    return sum(max(occupied) - min(occupied) + 1 - len(occupied)
               for days in periods_by_owner.values() for occupied in days.values() if occupied)


def dashboard_stats(ds: Dataset, entries: list[Entry]) -> dict:
    teacher_hours = defaultdict(int)
    teacher_days = defaultdict(lambda: [0] * 5)
    room_hours = defaultdict(int)
    group_days = defaultdict(lambda: [0] * 5)
    for entry in entries:
        teacher_hours[entry.teacher_id] += entry.length
        teacher_days[entry.teacher_id][entry.day] += entry.length
        room_hours[entry.room_id] += entry.length
        group_days[entry.group_id][entry.day] += entry.length
    return {
        "cards": {
            "groups": len(ds.groups), "teachers": len(ds.teachers), "rooms": len(ds.rooms),
            "courses": len(ds.courses), "total_hours": sum(section.hours for section in ds.sections.values()),
            "clashes": len(hard_violations(ds, entries)),
        },
        "teacher_load": [
            {"teacher_id": teacher_id, "department": teacher.department, "hours": teacher_hours[teacher_id],
             "per_day": teacher_days[teacher_id]}
            for teacher_id, teacher in ds.teachers.items()
        ],
        "room_use": [
            {"room_id": room_id, "hours": room_hours[room_id], "percent": round(room_hours[room_id] / 40 * 100, 1)}
            for room_id in ds.rooms
        ],
        "group_day_hours": {group_id: group_days[group_id] for group_id in ds.groups},
    }

