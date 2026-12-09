"""Joint teacher, room, and time assignment using OR-Tools CP-SAT."""

from collections import defaultdict

from ortools.sat.python import cp_model

from engine.timetable.grid import ACTIVITY_DAY, ACTIVITY_PERIODS, DAYS, valid_starts
from engine.timetable.model import Dataset, Entry


def solve_cpsat(ds: Dataset, hint: list[Entry], time_limit: float, workers: int, seed: int = 1) -> tuple[str, list[Entry]]:
    model = cp_model.CpModel()
    activities_by_group = {section.group_id for section in ds.sections.values() if section.is_activity}
    teacher_vars = {}
    section_teachers = defaultdict(list)
    for section in ds.sections.values():
        choices = [section.locked_teacher] if section.locked_teacher else list(section.teachers)
        for teacher_id in dict.fromkeys(choices):
            var = model.NewBoolVar(f"teacher_{section.id}_{teacher_id}")
            teacher_vars[(section.id, teacher_id)] = var
            section_teachers[section.id].append(var)
        if section_teachers[section.id]:
            model.AddExactlyOne(section_teachers[section.id])
        else:
            model.AddBoolOr([])

    assignments = {}
    block_vars = defaultdict(list)
    resource_vars = defaultdict(list)
    section_day_vars = defaultdict(list)
    teacher_load_terms = defaultdict(list)
    for block in ds.blocks.values():
        section = ds.sections[block.section_id]
        group = ds.groups[section.group_id]
        teachers = [section.locked_teacher] if section.locked_teacher else list(section.teachers)
        rooms = [room_id for room_id in section.rooms if room_id in ds.rooms and ds.rooms[room_id].capacity >= group.size]
        if section.is_activity:
            day_starts = [(ACTIVITY_DAY, ACTIVITY_PERIODS[0])]
        else:
            day_starts = [(day, start) for day in range(len(DAYS)) for start in valid_starts(block.length)
                          if not (section.group_id in activities_by_group and day == ACTIVITY_DAY and
                                  any(start <= period < start + block.length for period in ACTIVITY_PERIODS))]
        for day, start in day_starts:
            for room_id in rooms:
                for teacher_id in teachers:
                    if (section.id, teacher_id) not in teacher_vars:
                        continue
                    key = (block.id, day, start, room_id, teacher_id)
                    var = model.NewBoolVar(f"x_{block.id}_{day}_{start}_{room_id}_{teacher_id}")
                    assignments[key] = var
                    block_vars[block.id].append(var)
                    model.Add(var <= teacher_vars[(section.id, teacher_id)])
                    section_day_vars[(section.id, day)].append(var)
                    teacher_load_terms[teacher_id].append(block.length * var)
                    for period in range(start, start + block.length):
                        resource_vars[("group", section.group_id, day, period)].append(var)
                        resource_vars[("teacher", teacher_id, day, period)].append(var)
                        resource_vars[("room", room_id, day, period)].append(var)
        if block_vars[block.id]:
            model.AddExactlyOne(block_vars[block.id])
        else:
            model.AddBoolOr([])

    for variables in resource_vars.values():
        model.AddAtMostOne(variables)
    for variables in section_day_vars.values():
        model.AddAtMostOne(variables)

    # Minimize the largest scaled distance from each department's mean teacher load.
    department_members = defaultdict(list)
    for teacher_id, teacher in ds.teachers.items():
        department_members[teacher.department].append(teacher_id)
    deviations = []
    total_hours = sum(section.hours for section in ds.sections.values())
    for department, members in department_members.items():
        total = sum((term for teacher_id in members for term in teacher_load_terms[teacher_id]), 0)
        count = len(members)
        for teacher_id in members:
            teacher_load = sum(teacher_load_terms[teacher_id], 0)
            deviation = model.NewIntVar(0, max(1, total_hours * count), f"load_gap_{teacher_id}")
            model.Add(deviation >= count * teacher_load - total)
            model.Add(deviation >= total - count * teacher_load)
            deviations.append(deviation)
    if deviations:
        maximum = model.NewIntVar(0, max(1, total_hours * max((len(members) for members in department_members.values()), default=1)), "max_load_gap")
        model.AddMaxEquality(maximum, deviations)
        model.Minimize(maximum)

    hinted = set()
    for entry in hint:
        hint_key = (entry.block_id, entry.day, entry.start_period, entry.room_id, entry.teacher_id)
        if hint_key in assignments:
            model.AddHint(assignments[hint_key], 1)
        teacher_var = teacher_vars.get((entry.section_id, entry.teacher_id))
        teacher_key = (entry.section_id, entry.teacher_id)
        if teacher_var is not None and teacher_key not in hinted:
            model.AddHint(teacher_var, 1)
            hinted.add(teacher_key)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(0.01, float(time_limit))
    # A single search worker keeps the seeded search reproducible across runs.
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = int(seed)
    solver.parameters.max_deterministic_time = max(0.01, float(time_limit))
    status_code = solver.Solve(model)
    if status_code == cp_model.INFEASIBLE:
        return "infeasible", []
    if status_code not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return "unknown", []
    entries = []
    for (block_id, day, start, room_id, teacher_id), var in assignments.items():
        if solver.BooleanValue(var):
            block = ds.blocks[block_id]
            section = ds.sections[block.section_id]
            entries.append(Entry(day, start, block.length, section.group_id, section.course_key, teacher_id,
                                 room_id, section.is_activity, section.id, block.id))
    return ("optimal" if status_code == cp_model.OPTIMAL else "feasible"), entries

