import os
from dataclasses import replace

import pytest

from engine.timetable.grid import split_hours
from engine.timetable.model import Block, Course, Dataset, Section
from engine.timetable.score import hard_violations
from engine.timetable.heuristic import greedy
from engine.timetable.cpsat import solve_cpsat
from engine.timetable.loader import load_upload
from engine.timetable.validate import build_dataset


@pytest.fixture
def ref_ds():
    tables, issues = load_upload("data/vocational_dataset_csv.zip")
    ds, issues2, _ = build_dataset(tables)
    assert ds is not None and not [i for i in issues + issues2 if i.level == "error"]
    return ds


def test_greedy_no_clash_in_placed(ref_ds):
    entries = greedy(ref_ds, seed=1)
    assert hard_violations(ref_ds, entries, complete=False) == []


def test_cpsat_reference_data(ref_ds):
    status, entries = solve_cpsat(ref_ds, greedy(ref_ds, 1), time_limit=60, workers=os.cpu_count() or 1)
    assert status in ("optimal", "feasible")
    assert hard_violations(ref_ds, entries) == []
    assert sum(entry.length for entry in entries) == 342
    assert all(entry.day == 2 and entry.start_period == 6 for entry in entries if entry.is_activity)
    # Free-period objective (2026-12-09): 72 free periods before the last class of the day before it.
    periods = {}
    for entry in entries:
        periods.setdefault((entry.group_id, entry.day), set()).update(range(entry.start_period, entry.start_period + entry.length))
    assert sum(max(p) - len(p) for p in periods.values()) <= 30


def test_cpsat_respects_lock(ref_ds):
    section_id = next(key for key, value in ref_ds.sections.items() if value.teachers)
    section = ref_ds.sections[section_id]
    locked = section.teachers[0]
    sections = {**ref_ds.sections, section_id: replace(section, locked_teacher=locked)}
    ds = replace(ref_ds, sections=sections)
    status, entries = solve_cpsat(ds, [], time_limit=60, workers=1)
    assert status in ("optimal", "feasible")
    assert {entry.teacher_id for entry in entries if entry.section_id == section_id} == {locked}


def test_cpsat_infeasible_tiny(tiny_dataset):
    sections = dict(tiny_dataset.sections)
    sections["G2-C2"] = Section("G2-C2", "G2", "C2", 2, True, ("T1",), ("R1",), None)
    blocks = {
        f"{section.id}-1": Block(f"{section.id}-1", section.id, 2, 1)
        for section in sections.values()
    }
    courses = dict(tiny_dataset.courses)
    courses["C2"] = replace(courses["C2"], category="กิจกรรมเสริมหลักสูตร")
    ds = replace(tiny_dataset, courses=courses, sections=sections, blocks=blocks)
    status, entries = solve_cpsat(ds, [], time_limit=5, workers=1)
    assert status == "infeasible"
    assert entries == []


def test_cpsat_uses_seed_and_deterministic_time_budget(tiny_dataset, monkeypatch):
    from types import SimpleNamespace
    import engine.timetable.cpsat as module

    captured = {}

    class FakeSolver:
        def __init__(self):
            self.parameters = SimpleNamespace()

        def Solve(self, model):
            captured.update(vars(self.parameters))
            return module.cp_model.OPTIMAL

        def BooleanValue(self, variable):
            return False

        def Value(self, variable):
            return 0

        def WallTime(self):
            return 0.0

    monkeypatch.setattr(module.cp_model, "CpSolver", FakeSolver)
    status, _ = module.solve_cpsat(tiny_dataset, [], time_limit=3, workers=4, seed=19)
    assert status == "optimal"
    assert captured["random_seed"] == 19
    assert captured["max_deterministic_time"] == 3
    assert captured["num_search_workers"] == 4

