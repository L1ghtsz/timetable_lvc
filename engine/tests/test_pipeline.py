import pytest
from dataclasses import replace

from engine.timetable.ga import improve
from engine.timetable.pipeline import run_pipeline
from engine.timetable.score import day_range, hard_violations, soft_score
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


@pytest.fixture
def cpsat_entries(ref_ds):
    status, entries = solve_cpsat(ref_ds, greedy(ref_ds, 1), time_limit=60, workers=1)
    assert status in ("optimal", "feasible")
    return entries


def test_ga_never_breaks_rules(ref_ds, cpsat_entries):
    out = improve(ref_ds, cpsat_entries, time_limit=2, seed=1)
    assert hard_violations(ref_ds, out) == []
    assert soft_score(ref_ds, out) <= soft_score(ref_ds, cpsat_entries)


def test_pipeline_stages(ref_ds):
    seen = []
    result = run_pipeline(ref_ds, 60, 2, 1, seen.append)  # the CLI default worker count
    assert [stage["stage"] for stage in result["stages"]] == ["heuristic", "cpsat", "ga"]
    assert [stage["stage"] for stage in seen] == ["heuristic", "cpsat", "ga"]
    assert result["status"] in ("optimal", "feasible")
    assert result["dashboard"]["cards"]["clashes"] == 0
    assert result["college_name"] == "วิทยาลัยการอาชีพแพร่"
    assert result["semester"] == "2" and result["year"] == "2569"
    # Free periods before each group's last class of the day: 72 before 2026-12-09, about 21 after.
    periods = {}
    for entry in result["entries"]:
        periods.setdefault((entry["group_id"], entry["day"]), set()).update(range(entry["start_period"], entry["start_period"] + entry["length"]))
    assert sum(max(p) - len(p) for p in periods.values()) <= 30
    # Every day stays within one hour of the group's daily average, so no empty or overloaded day.
    for hours in result["dashboard"]["group_day_hours"].values():
        low, high = day_range(sum(hours))
        assert all(low <= day <= high for day in hours), hours


def test_pipeline_same_seed_same_result(ref_ds):
    first = run_pipeline(ref_ds, 60, 1, 1, lambda _: None)
    second = run_pipeline(ref_ds, 60, 1, 1, lambda _: None)
    assert first["entries"] == second["entries"]


@pytest.mark.parametrize("path", ["data/vocational_dataset_csv.zip", "qa/datasets/03_locks_valid.zip"])
def test_shortest_server_time_limit_still_gives_a_timetable(path):
    # The server lets users pick 10 s; 03 at 10 s used to return "หมดเวลา" with no timetable (EDITH, f81a201).
    tables, _ = load_upload(path)
    ds, _, _ = build_dataset(tables)
    result = run_pipeline(ds, 10, 2, 1, lambda _: None)
    assert result["status"] in ("optimal", "feasible")
    assert result["dashboard"]["cards"]["clashes"] == 0


def test_infeasible_result_has_no_fake_clashes(tiny_dataset):
    sections = dict(tiny_dataset.sections)
    sections["G2-C2"] = replace(sections["G2-C2"], is_activity=True, teachers=("T1",))
    from engine.timetable.model import Block
    blocks = {f"{section.id}-1": Block(f"{section.id}-1", section.id, 2, 1) for section in sections.values()}
    courses = dict(tiny_dataset.courses)
    courses["C2"] = replace(courses["C2"], category="กิจกรรมเสริมหลักสูตร")
    ds = replace(tiny_dataset, courses=courses, sections=sections, blocks=blocks)
    result = run_pipeline(ds, 5, 1, 1, lambda _: None)
    assert result["status"] == "infeasible"
    assert result["entries"] == []
    assert "dashboard" not in result
    assert result["stages"][1]["hard_violations"] == 0

