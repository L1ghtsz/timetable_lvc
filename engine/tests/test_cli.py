import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_cli_validate_and_solve(tmp_path):
    job = tmp_path / "job"
    validate = subprocess.run([sys.executable, "-m", "engine.cli", "validate", "--upload",
                               "data/vocational_dataset_csv.zip", "--job", str(job)], cwd=ROOT,
                              capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert validate.returncode == 0
    assert json.loads((job / "validation.json").read_text(encoding="utf-8"))["ok"]
    assert (job / "dataset.json").exists()
    solve = subprocess.run([sys.executable, "-m", "engine.cli", "solve", "--job", str(job),
                            "--time-limit", "60", "--workers", "1", "--seed", "1"], cwd=ROOT,
                           capture_output=True, text=True, encoding="utf-8", timeout=90)
    assert solve.returncode == 0
    assert json.loads((job / "progress.json").read_text(encoding="utf-8"))["status"] in ("optimal", "feasible")
    assert (job / "result.json").exists()


def test_solve_progress_records_start_and_time_limit(tmp_path, monkeypatch):
    from engine import cli

    job = tmp_path / "job"
    job.mkdir()
    (job / "dataset.json").write_text("{}", encoding="utf-8")
    seen = []
    monkeypatch.setattr(cli.Dataset, "from_json", staticmethod(lambda _: object()))

    def fake_pipeline(ds, time_limit, workers, seed, on_progress):
        seen.append(json.loads((job / "progress.json").read_text(encoding="utf-8")))
        return {"status": "feasible", "issues": []}

    import engine.timetable.pipeline as pipeline
    monkeypatch.setattr(pipeline, "run_pipeline", fake_pipeline)
    assert cli.main(["solve", "--job", str(job), "--time-limit", "45"]) == 0
    running = seen[0]
    assert running["status"] == "running"
    assert running["time_limit"] == 45
    assert abs(running["started_at"] - __import__("time").time()) < 30


def test_pdf_filter_without_match_exits_3(tmp_path, monkeypatch):
    from types import SimpleNamespace
    from engine import cli

    job = tmp_path / "job"
    job.mkdir()
    (job / "result.json").write_text("{}", encoding="utf-8")
    (job / "dataset.json").write_text("{}", encoding="utf-8")
    ds = SimpleNamespace(groups={"A1": SimpleNamespace(major="ช่างยนต์", year=1)})
    monkeypatch.setattr(cli.Dataset, "from_json", staticmethod(lambda _: ds))
    args = ["pdf", "--job", str(job), "--view", "all", "--out", str(tmp_path / "x.pdf")]
    assert cli.main(args + ["--dept=-x"]) == cli.NO_MATCH_EXIT
    assert cli.main(args + ["--level=9"]) == cli.NO_MATCH_EXIT


def test_cli_bad_file_exit0_with_errors(tmp_path):
    bad = tmp_path / "bad.txt"
    bad.write_text("bad", encoding="utf-8")
    result = subprocess.run([sys.executable, "-m", "engine.cli", "validate", "--upload", str(bad),
                             "--job", str(tmp_path / "bad-job")], cwd=ROOT, capture_output=True,
                            text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0
    validation = json.loads((tmp_path / "bad-job" / "validation.json").read_text(encoding="utf-8"))
    assert not validation["ok"] and validation["errors"]


def test_cli_crash_message_thai(tmp_path):
    result = subprocess.run([sys.executable, "-m", "engine.cli", "solve", "--job", str(tmp_path / "missing")],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 1
    assert "Traceback" not in result.stderr
    assert any(0x0E00 <= ord(char) <= 0x0E7F for char in result.stderr)


def test_cli_reports_error_type_without_file_contents(tmp_path):
    job = tmp_path / "bad-job"
    job.mkdir()
    (job / "dataset.json").write_text("PRIVATE-CONTENT", encoding="utf-8")
    result = subprocess.run([sys.executable, "-m", "engine.cli", "solve", "--job", str(job)],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 1
    assert "JSONDecodeError" in result.stderr
    assert "PRIVATE-CONTENT" not in result.stderr
    assert "Traceback" not in result.stderr


def test_write_json_uses_atomic_replace(tmp_path, monkeypatch):
    from engine import cli

    path = tmp_path / "progress.json"
    calls = []
    real_replace = cli.os.replace

    def replace(source, target):
        calls.append((Path(source).parent, Path(target)))
        real_replace(source, target)

    monkeypatch.setattr(cli.os, "replace", replace)
    cli._write(path, {"status": "running"})
    assert json.loads(path.read_text(encoding="utf-8")) == {"status": "running"}
    assert calls == [(tmp_path, path)]
    assert list(tmp_path.iterdir()) == [path]

