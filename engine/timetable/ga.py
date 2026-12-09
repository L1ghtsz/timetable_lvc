"""Keep only valid timetable mutations and retain the best candidate."""

import random
import time

from engine.timetable.grid import DAYS, valid_starts
from engine.timetable.model import Dataset, Entry
from engine.timetable.score import hard_violations, soft_score


def _mutate(ds: Dataset, entries: list[Entry], rng: random.Random) -> list[Entry]:
    child = list(entries)
    sections = ds.sections
    movable = [i for i, entry in enumerate(child) if not entry.is_activity]
    if not movable:
        return child
    if rng.random() < 0.25:
        section_id = rng.choice(movable)
        section_id = child[section_id].section_id
        section = sections[section_id]
        if section.locked_teacher:
            return child
        current = next(entry.teacher_id for entry in child if entry.section_id == section_id)
        replacements = [teacher for teacher in section.teachers if teacher != current]
        if not replacements:
            return child
        new_teacher = rng.choice(replacements)
        child = [Entry(e.day, e.start_period, e.length, e.group_id, e.course_key,
                       new_teacher if e.section_id == section_id else e.teacher_id,
                       e.room_id, e.is_activity, e.section_id, e.block_id) for e in child]
        return child if not hard_violations(ds, child) else list(entries)

    index = rng.choice(movable)
    entry = child[index]
    section = sections[entry.section_id]
    other = [e for e in child if e.block_id != entry.block_id]
    occupied_days = {e.day for e in other if e.section_id == entry.section_id}
    choices = [(day, start, room) for day in range(len(DAYS)) for start in valid_starts(entry.length)
               for room in section.rooms if day not in occupied_days]
    rng.shuffle(choices)
    for day, start, room_id in choices[:80]:
        replacement = Entry(day, start, entry.length, entry.group_id, entry.course_key,
                            entry.teacher_id, room_id, False, entry.section_id, entry.block_id)
        candidate = other + [replacement]
        if not hard_violations(ds, candidate):
            return candidate
    return list(entries)


def improve(ds: Dataset, entries: list[Entry], time_limit: float, seed: int) -> list[Entry]:
    if hard_violations(ds, entries):
        raise ValueError("GA requires a complete timetable without hard-rule violations")
    best = list(entries)
    best_score = soft_score(ds, best)
    population = [(best_score, best) for _ in range(30)]
    rng = random.Random(seed)
    # A fixed generation count keeps results reproducible; the wall-clock cap only stops
    # a much slower machine from running past the server's timeout.
    generations = max(1, int(max(0.0, time_limit) * 60))
    deadline = time.perf_counter() + max(1.0, 2 * time_limit)
    for _ in range(generations):
        if time.perf_counter() > deadline:
            break
        tournament = rng.sample(population, 3)
        _, parent = min(tournament, key=lambda item: item[0])
        child = _mutate(ds, parent, rng)
        if hard_violations(ds, child):
            continue
        score = soft_score(ds, child)
        population.append((score, child))
        population.sort(key=lambda item: item[0])
        population = population[:30]
        if score < best_score:
            best, best_score = child, score
    return best

