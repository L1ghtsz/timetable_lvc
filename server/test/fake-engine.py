"""Minimal fake engine CLI for Express server tests."""

import argparse
import json
import os
import time
from pathlib import Path

TABLES = (
    "courses",
    "course_rooms",
    "rooms",
    "student_groups",
    "study_plans",
    "teachers",
    "teacher_courses",
    "teacher_locks",
    "settings",
)

SAMPLE_SCHEMA = {
    table: {
        "label": table,
        "columns": [{"name": "รหัส" if table != "settings" else "key", "required": True, "type": "text"}],
        "key": ["รหัส" if table != "settings" else "key"],
        "refs": [],
        "rules": [],
    }
    for table in TABLES
}


def _default_tables():
    return {
        "courses": [{"รหัสวิชา": "20000-1001", "ชื่อวิชา": "คณิตศาสตร์"}],
        "course_rooms": [],
        "rooms": [{"รหัสห้อง": "R101"}],
        "student_groups": [{"รหัสกลุ่ม": "G1"}],
        "study_plans": [],
        "teachers": [{"รหัสครู": "T01", "ชื่อ–นามสกุลครู (สมมติ)": "ครูสมชาย"}],
        "teacher_courses": [],
        "teacher_locks": [],
        "settings": [],
    }


def _validate_tables(tables: dict, bad: bool = False) -> dict:
    errors = []
    if bad or any(row.get("รหัสครู") == "BAD" for row in tables.get("teachers", [])):
        errors.append({"level": "error", "table": "teachers", "row": 2, "message": "ข้อมูลผิดพลาด"})
    elif not any(tables.get(t) for t in ("courses", "teachers", "rooms", "student_groups")):
        errors.append({"level": "error", "table": "courses", "row": 1, "message": "ไม่พบข้อมูลรายวิชา"})

    return {
        "ok": not errors,
        "errors": errors,
        "warnings": [],
        "summary": {
            "groups": len(tables.get("student_groups", [])) or (0 if errors else 11),
            "teachers": len(tables.get("teachers", [])) or (0 if errors else 23),
            "rooms": len(tables.get("rooms", [])) or (0 if errors else 25),
            "courses": len(tables.get("courses", [])) or (0 if errors else 62),
            "sections": 0 if errors else 106,
            "total_hours": 0 if errors else 342,
            "locks": len(tables.get("teacher_locks", [])),
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_val = sub.add_parser("validate")
    p_val.add_argument("--upload")
    p_val.add_argument("--job")
    p_val.add_argument("--tables")
    p_val.add_argument("--out")

    p_solve = sub.add_parser("solve")
    p_solve.add_argument("--job", required=True)
    p_solve.add_argument("--time-limit", type=float, default=60)
    p_solve.add_argument("--workers", type=int, default=0)
    p_solve.add_argument("--seed", type=int, default=1)

    p_pdf = sub.add_parser("pdf")
    p_pdf.add_argument("--job", required=True)
    p_pdf.add_argument("--view", required=True)
    p_pdf.add_argument("--id", default=None)
    p_pdf.add_argument("--out", required=True)
    p_pdf.add_argument("--dept", default="")
    p_pdf.add_argument("--level", default="")

    p_tpl = sub.add_parser("template")
    p_tpl.add_argument("--out", required=True)

    p_exp = sub.add_parser("export")
    p_exp.add_argument("--tables", required=True)
    p_exp.add_argument("--out", required=True)

    sub.add_parser("schema")

    args = parser.parse_args()

    if args.cmd == "validate":
        out_dir = Path(args.out or args.job)
        out_dir.mkdir(parents=True, exist_ok=True)
        delay = float(os.environ.get("FAKE_VALIDATE_DELAY_SEC", "0"))
        if delay > 0:
            time.sleep(delay)

        if args.tables:
            tables = json.loads(Path(args.tables).read_text(encoding="utf-8"))
            validation = _validate_tables(tables)
        else:
            bad = "invalid" in Path(args.upload).name.lower()
            tables = _default_tables()
            (out_dir / "tables.json").write_text(json.dumps(tables, ensure_ascii=False), encoding="utf-8")
            validation = _validate_tables(tables, bad=bad)

        (out_dir / "validation.json").write_text(json.dumps(validation, ensure_ascii=False), encoding="utf-8")
        dataset_path = out_dir / "dataset.json"
        if validation["ok"]:
            dataset_path.write_text("{}", encoding="utf-8")
        elif dataset_path.exists():
            dataset_path.unlink()
        return 0

    if args.cmd == "solve":
        job = Path(args.job)
        (job / "solve_args.json").write_text(
            json.dumps({"time_limit": args.time_limit, "workers": args.workers, "seed": args.seed}),
            encoding="utf-8",
        )
        stages = [{"stage": "heuristic", "seconds": 0.01, "hard_violations": 0, "soft_score": 10.0}]
        (job / "progress.json").write_text(
            json.dumps({"status": "running", "stage": "cpsat", "stages": stages}, ensure_ascii=False),
            encoding="utf-8",
        )
        time.sleep(float(os.environ.get("FAKE_SOLVE_DELAY_SEC", "0.2")))
        stages = [
            {"stage": "heuristic", "seconds": 0.01, "hard_violations": 0, "soft_score": 10.0},
            {"stage": "cpsat", "seconds": 0.1, "hard_violations": 0, "soft_score": 5.0},
            {"stage": "ga", "seconds": 0.05, "hard_violations": 0, "soft_score": 2.0},
        ]
        result = {
            "status": "optimal",
            "stages": stages,
            "days": ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์"],
            "periods": [],
            "groups": {"G1": "ชย.1/1"},
            "teachers": {"T1": "ครูสมชาย"},
            "rooms": {"R1": "ห้อง 101"},
            "courses": {"C1": "คณิตศาสตร์"},
            "entries": [],
            "teacher_load": {"T1": 2},
            "issues": [],
            "stats": {"solve_seconds": 0.16},
            "dashboard": {"cards": {"groups": 1, "teachers": 1, "rooms": 1, "courses": 1, "total_hours": 2, "clashes": 0}},
        }
        # Manual UI demo: FAKE_RESULT_JSON points at a full sample result (e.g. web/src/mock/result.json).
        if os.environ.get("FAKE_RESULT_JSON"):
            result = json.loads(Path(os.environ["FAKE_RESULT_JSON"]).read_text(encoding="utf-8"))
        (job / "result.json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
        (job / "progress.json").write_text(
            json.dumps({"status": "optimal", "stage": "done", "stages": stages}, ensure_ascii=False),
            encoding="utf-8",
        )
        return 0

    if args.cmd == "pdf":
        if args.dept == "ไม่มี":
            return 3
        Path(args.out).write_bytes(f"%PDF-1.4\n%{time.time_ns()}\n%filter={args.dept}|{args.level}\n".encode("utf-8"))
        return 0

    if args.cmd == "template":
        Path(args.out).write_bytes(b"PK\x03\x04fake-xlsx")
        return 0

    if args.cmd == "export":
        raw = Path(args.tables).read_bytes()
        Path(args.out).write_bytes(b"PK\x03\x04fake-export:" + str(len(raw)).encode("ascii"))
        return 0

    if args.cmd == "schema":
        print(json.dumps(SAMPLE_SCHEMA, ensure_ascii=False))
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
