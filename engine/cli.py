"""CLI entry point consumed by the Express job runner."""

import argparse
import json
import os
from pathlib import Path
import sys
import time
import uuid

from engine.timetable.loader import load_upload
from engine.timetable.model import Dataset, Issue
from engine.timetable.template import SHEETS, write_template
from engine.timetable.validate import build_dataset, table_schema


class InputError(ValueError):
    pass


# Exit code the server maps to 404: the filter matched no group.
NO_MATCH_EXIT = 3


class NoMatchError(InputError):
    pass


def _check_tables(tables):
    if not isinstance(tables, dict):
        raise InputError("tables.json ต้องเป็นออบเจกต์")
    unknown = sorted(set(tables) - set(SHEETS))
    if unknown:
        raise InputError(f"ชื่อตารางไม่ถูกต้อง: {', '.join(unknown)}")


def _write(path: Path, value):
    temp_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp_path.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp_path, path)
    finally:
        temp_path.unlink(missing_ok=True)


def _validation(tables, issues):
    dataset, found, summary = build_dataset(tables)
    load_tables = {issue.table for issue in issues if issue.level == "error"}
    issues = issues + [issue for issue in found if not (
        issue.level == "error" and issue.table in load_tables and
        ("ไม่พบตาราง" in issue.message or "ขาดคอลัมน์" in issue.message))]
    deduped = []
    seen = set()
    for issue in issues:
        key = (issue.level, issue.table, issue.row, issue.message)
        if key not in seen:
            deduped.append(issue)
            seen.add(key)
    bounded = []
    counts = {}
    for issue in deduped:
        key = (issue.level, issue.table)
        if counts.get(key, 0) < 20:
            bounded.append(issue)
            counts[key] = counts.get(key, 0) + 1
    for (level, table), total in counts.items():
        omitted = sum(1 for issue in deduped if (issue.level, issue.table) == (level, table)) - total
        if omitted:
            bounded.append(Issue(level, table, 1, f"แสดง 20 รายการแรก และอีก {omitted} รายการ"))
    issues = bounded
    errors = [issue.__dict__ for issue in issues if issue.level == "error"]
    warnings = [issue.__dict__ for issue in issues if issue.level == "warning"]
    return dataset, {"ok": not errors, "errors": errors, "warnings": warnings, "summary": summary}


def _normalize_tables(tables):
    _check_tables(tables)
    rows_for_validation = {}
    payload = {}
    for table in SHEETS:
        rows = tables.get(table, [])
        if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
            raise ValueError("รูปแบบตารางไม่ถูกต้อง")
        validated_rows, saved_rows = [], []
        columns = SHEETS[table][0]
        for row_index, row in enumerate(rows, start=2):
            validated = {column: str(row[column] if row.get(column) is not None else "")
                         for column in row if column in columns}
            validated_rows.append({**validated, "_row": row_index})
            saved = {column: str(row.get(column, "") if row.get(column) is not None else "")
                     for column in columns}
            saved_rows.append(saved)
        rows_for_validation[table] = validated_rows
        payload[table] = saved_rows
    return rows_for_validation, payload


def filtered_group_ids(dataset, dept, level) -> set:
    # Same rule as the web filter: department = สาขาวิชา, level = ชั้นปี ปวช.
    return {key for key, group in dataset.groups.items()
            if (not dept or str(group.major).strip() == dept) and (not level or str(group.year) == level)}


def _parser():
    parser = argparse.ArgumentParser(prog="python -m engine.cli", description="เครื่องมือจัดตารางสอน")
    commands = parser.add_subparsers(dest="command", required=True)
    validate = commands.add_parser("validate", help="ตรวจไฟล์ข้อมูล")
    source = validate.add_mutually_exclusive_group(required=True)
    source.add_argument("--upload")
    source.add_argument("--tables")
    output = validate.add_mutually_exclusive_group(required=True)
    output.add_argument("--job")
    output.add_argument("--out")
    solve = commands.add_parser("solve", help="สร้างตารางสอน")
    solve.add_argument("--job", required=True)
    solve.add_argument("--time-limit", type=float, default=60)
    solve.add_argument("--workers", type=int, default=0)
    solve.add_argument("--seed", type=int, default=1)
    pdf = commands.add_parser("pdf", help="ส่งออกตารางเป็น PDF")
    pdf.add_argument("--job", required=True)
    pdf.add_argument("--view", choices=("group", "teacher", "room", "all"), required=True)
    pdf.add_argument("--id")
    pdf.add_argument("--out", required=True)
    pdf.add_argument("--dept")
    pdf.add_argument("--level")
    template = commands.add_parser("template", help="สร้างไฟล์แม่แบบ")
    template.add_argument("--out", required=True)
    export = commands.add_parser("export", help="ส่งออกข้อมูลเป็น Excel")
    export.add_argument("--tables", required=True)
    export.add_argument("--out", required=True)
    commands.add_parser("schema", help="แสดงโครงสร้างและเงื่อนไขของข้อมูล")
    return parser


def main(argv=None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        args = _parser().parse_args(argv)
        if args.command == "validate":
            job = Path(args.out or args.job)
            job.mkdir(parents=True, exist_ok=True)
            if args.upload:
                loaded_tables, load_issues = load_upload(args.upload)
            else:
                loaded_tables = json.loads(Path(args.tables).read_text(encoding="utf-8"))
                load_issues = []
            tables, payload = _normalize_tables(loaded_tables)
            dataset, validation = _validation(tables, load_issues)
            _write(job / "tables.json", payload)
            _write(job / "validation.json", validation)
            if validation["ok"] and dataset is not None:
                (job / "dataset.json").write_text(dataset.to_json(), encoding="utf-8")
            else:
                (job / "dataset.json").unlink(missing_ok=True)
            print("ตรวจข้อมูลเสร็จแล้ว" if validation["ok"] else "พบปัญหาในไฟล์ กรุณาตรวจรายการแจ้งเตือน")
            return 0
        if args.command == "solve":
            from engine.timetable.pipeline import run_pipeline
            job = Path(args.job)
            dataset_path = job / "dataset.json"
            if not dataset_path.is_file():
                print("ไม่พบข้อมูลสำหรับจัดตาราง กรุณาตรวจโฟลเดอร์งาน", file=sys.stderr)
                return 1
            job.mkdir(parents=True, exist_ok=True)
            dataset = Dataset.from_json(dataset_path.read_text(encoding="utf-8"))
            # started_at + time_limit let the web draw a time-based progress bar.
            progress = {"status": "running", "stages": [], "started_at": time.time(), "time_limit": args.time_limit}
            _write(job / "progress.json", progress)

            def on_progress(stage):
                progress["stages"].append(stage)
                progress["stage"] = stage["stage"]
                _write(job / "progress.json", progress)

            # 2 workers: about 310 MB peak on real data (8 workers: about 710 MB, over Render's 512 MB) with equal quality.
            workers = args.workers or int(os.environ.get("TIMETABLE_WORKERS", "2"))
            result = run_pipeline(dataset, args.time_limit, workers, args.seed, on_progress)
            _write(job / "result.json", result)
            progress.update(status=result["status"], stage="done", issues=result["issues"])
            _write(job / "progress.json", progress)
            print("จัดตารางเสร็จแล้ว" if result["status"] in ("optimal", "feasible") else "จัดตารางไม่สำเร็จ กรุณาตรวจข้อความแจ้งเตือน")
            return 0
        if args.command == "pdf":
            from engine.timetable.pdf import render_pdf
            result_path = Path(args.job) / "result.json"
            result = json.loads(result_path.read_text(encoding="utf-8"))
            group_ids = None
            if args.dept or args.level:
                dataset = Dataset.from_json((Path(args.job) / "dataset.json").read_text(encoding="utf-8"))
                group_ids = filtered_group_ids(dataset, args.dept, args.level)
                if not group_ids:
                    raise NoMatchError("ไม่มีรายการตรงกับตัวกรอง")
            pages = render_pdf(result, args.view, args.id, args.out, group_ids=group_ids)
            print(f"สร้าง PDF แล้ว {pages} หน้า")
            return 0
        if args.command == "template":
            write_template(args.out)
            print("สร้างไฟล์แม่แบบแล้ว")
            return 0
        if args.command == "export":
            tables = json.loads(Path(args.tables).read_text(encoding="utf-8"))
            _check_tables(tables)
            write_template(args.out, tables)
            print("ส่งออกข้อมูลเป็น Excel แล้ว")
            return 0
        if args.command == "schema":
            print(json.dumps(table_schema(), ensure_ascii=False))
            return 0
    except SystemExit as error:
        return int(error.code or 0)
    except InputError as error:
        print(f"ทำรายการไม่สำเร็จ: {error}", file=sys.stderr)
        return NO_MATCH_EXIT if isinstance(error, NoMatchError) else 1
    except Exception as error:
        print(f"ทำรายการไม่สำเร็จ ({type(error).__name__}) กรุณาตรวจสอบไฟล์และข้อมูลที่ระบุ", file=sys.stderr)
        return 1
    return 1


if __name__ == "__main__":
    raise SystemExit(main())

