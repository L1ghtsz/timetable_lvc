import pytest

from engine.timetable.ga import improve
from engine.timetable.pipeline import run_pipeline
from engine.timetable.score import hard_violations, soft_score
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
    result = run_pipeline(ref_ds, 60, 1, 1, seen.append)
    assert [stage["stage"] for stage in result["stages"]] == ["heuristic", "cpsat", "ga"]
    assert [stage["stage"] for stage in seen] == ["heuristic", "cpsat", "ga"]
    assert result["status"] in ("optimal", "feasible")
    assert result["dashboard"]["cards"]["clashes"] == 0
    assert result["college_name"] == "วิทยาลัย"
    assert result["semester"] == "2" and result["year"] == "2569"


def test_pipeline_same_seed_same_result(ref_ds):
    first = run_pipeline(ref_ds, 60, 1, 1, lambda _: None)
    second = run_pipeline(ref_ds, 60, 1, 1, lambda _: None)
    assert first["entries"] == second["entries"]

