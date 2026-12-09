"""Minimal fake engine CLI for Express server tests."""

import argparse
import json
import os
import time
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_val = sub.add_parser("validate")
    p_val.add_argument("--upload", required=True)
    p_val.add_argument("--job", required=True)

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

    p_tpl = sub.add_parser("template")
    p_tpl.add_argument("--out", required=True)

    args = parser.parse_args()

    if args.cmd == "validate":
        job = Path(args.job)
        job.mkdir(parents=True, exist_ok=True)
        bad = "invalid" in Path(args.upload).name.lower()
        validation = {
            "ok": not bad,
            "errors": [{"level": "error", "table": "courses", "row": 2, "message": "ข้อมูลผิดพลาด"}] if bad else [],
            "warnings": [],
            "summary": {
                "groups": 11,
                "teachers": 23,
                "rooms": 25,
                "courses": 62,
                "sections": 106,
                "total_hours": 342,
                "locks": 0,
            },
        }
        (job / "validation.json").write_text(json.dumps(validation, ensure_ascii=False), encoding="utf-8")
        if not bad:
            (job / "dataset.json").write_text("{}", encoding="utf-8")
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
        Path(args.out).write_bytes(f"%PDF-1.4\n%{time.time_ns()}\n".encode("ascii"))
        return 0

    if args.cmd == "template":
        Path(args.out).write_bytes(b"PK\x03\x04fake-xlsx")
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
