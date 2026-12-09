"""Fast randomized placement used as a CP-SAT search hint."""

import random

from engine.timetable.grid import ACTIVITY_DAY, ACTIVITY_PERIODS, DAYS, valid_starts
from engine.timetable.model import Dataset, Entry


def greedy(ds: Dataset, seed: int) -> list[Entry]:
    rng = random.Random(seed)
    activity_groups = {section.group_id for section in ds.sections.values() if section.is_activity}
    teacher_by_section = {}
    days_by_section = {}
    occupied = set()
    result = []
    blocks = list(ds.blocks.values())
    rng.shuffle(blocks)
    blocks.sort(key=lambda block: (
        not ds.sections[block.section_id].is_activity,
        -block.length,
        len(ds.sections[block.section_id].teachers) * len(ds.sections[block.section_id].rooms),
    ))
    for block in blocks:
        section = ds.sections[block.section_id]
        teacher_ids = [section.locked_teacher] if section.locked_teacher else list(section.teachers)
        if not teacher_ids or not section.rooms:
            continue
        if section.is_activity:
            day_starts = [(ACTIVITY_DAY, ACTIVITY_PERIODS[0])]
        else:
            day_starts = [(day, start) for day in range(len(DAYS)) for start in valid_starts(block.length)
                          if not (section.group_id in activity_groups and day == ACTIVITY_DAY and
                                  any(start <= p < start + block.length for p in ACTIVITY_PERIODS))]
        options = []
        for teacher_id in teacher_ids:
            if section_id_teacher := teacher_by_section.get(section.id):
                if teacher_id != section_id_teacher:
                    continue
            for room_id in section.rooms:
                for day, start in day_starts:
                    if day in days_by_section.get(section.id, set()):
                        continue
                    slots = range(start, start + block.length)
                    if any((kind, identifier, day, period) in occupied for period in slots
                           for kind, identifier in (("group", section.group_id), ("teacher", teacher_id), ("room", room_id))):
                        continue
                    options.append((day, start, room_id, teacher_id))
        if not options:
            continue
        choice = rng.choice(options)
        day, start, room_id, teacher_id = choice
        teacher_by_section[section.id] = teacher_id
        days_by_section.setdefault(section.id, set()).add(day)
        for period in range(start, start + block.length):
            occupied.update((("group", section.group_id, day, period), ("teacher", teacher_id, day, period),
                             ("room", room_id, day, period)))
        result.append(Entry(day, start, block.length, section.group_id, section.course_key, teacher_id,
                            room_id, section.is_activity, section.id, block.id))
    return result

