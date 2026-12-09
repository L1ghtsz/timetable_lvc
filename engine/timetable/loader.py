"""Load the school's CSV ZIP or workbook into normalized table rows."""

import csv
import io
from pathlib import Path
import re
import zipfile

from openpyxl import load_workbook

from engine.timetable.model import Issue
from engine.timetable.validate import REQUIRED

TABLES = ("courses", "course_rooms", "rooms", "student_groups", "study_plans", "teachers", "teacher_courses")
OPTIONAL = ("teacher_locks", "settings")
MAX_MEMBER_BYTES = 10 * 1024 * 1024
MAX_TOTAL_BYTES = 20 * 1024 * 1024


def _header(value) -> str:
    text = " ".join(str(value or "").replace("\ufeff", "").split())
    text = text.replace("—", "–").replace("-", "–")
    if text == "ชื่อ–นามสกุลครู":
        text = "ชื่อ–นามสกุลครู (สมมติ)"
    return text


def _rows(headers, records, table: str) -> list[dict]:
    names = [_header(value) for value in headers]
    return [
        {**{name: ("" if value is None else str(value).strip()) for name, value in zip(names, values)}, "_row": row_number}
        for row_number, values in enumerate(records, start=2)
        if any(value is not None and str(value).strip() for value in values)
    ]


def _header_issues(headers, table: str) -> list[Issue]:
    names = {_header(value) for value in headers}
    return [Issue("error", table, 1, f"ขาดคอลัมน์ {column}")
            for column in REQUIRED.get(table, ()) if column not in names]


def load_upload(path: str) -> tuple[dict[str, list[dict]], list[Issue]]:
    source = Path(path)
    tables: dict[str, list[dict]] = {}
    issues: list[Issue] = []
    if source.suffix.lower() == ".zip":
        try:
            with zipfile.ZipFile(source) as archive:
                members = {Path(name).name.lower(): name for name in archive.namelist() if not name.endswith("/")}
                total_bytes = sum(archive.getinfo(name).file_size for name in members.values()
                                  if Path(name).name.lower() in {f"{table}.csv" for table in (*TABLES, *OPTIONAL)})
                if total_bytes > MAX_TOTAL_BYTES:
                    return {}, [Issue("error", "upload", 1, "ขนาดข้อมูลหลังแตก ZIP เกินขีดจำกัดที่รองรับ")]
                for table in (*TABLES, *OPTIONAL):
                    filename = f"{table}.csv"
                    member = members.get(filename)
                    if member is None:
                        if table in TABLES:
                            issues.append(Issue("error", table, 1, f"ไม่พบไฟล์ {filename} ใน ZIP"))
                        continue
                    if archive.getinfo(member).file_size > MAX_MEMBER_BYTES:
                        return {}, [Issue("error", "upload", 1, "ขนาดข้อมูลหลังแตก ZIP เกินขีดจำกัดที่รองรับ")]
                    try:
                        text = archive.read(member).decode("utf-8-sig")
                    except UnicodeDecodeError:
                        issues.append(Issue("error", table, 1, f"ไฟล์ {filename} ต้องบันทึกเป็น UTF-8"))
                        continue
                    reader = csv.reader(io.StringIO(text))
                    headers = next(reader, [])
                    issues.extend(_header_issues(headers, table))
                    tables[table] = _rows(headers, reader, table)
        except (OSError, zipfile.BadZipFile):
            issues.append(Issue("error", "upload", 1, "เปิดไฟล์ ZIP ไม่ได้ กรุณาตรวจสอบไฟล์"))
    elif source.suffix.lower() == ".xlsx":
        try:
            workbook = load_workbook(source, read_only=True, data_only=True)
            for table in (*TABLES, *OPTIONAL):
                if table not in workbook.sheetnames:
                    if table in TABLES:
                        issues.append(Issue("error", table, 1, f"ไม่พบแผ่นงาน {table}"))
                    continue
                values = workbook[table].iter_rows(values_only=True)
                headers = next(values, ())
                issues.extend(_header_issues(headers, table))
                tables[table] = _rows(headers, values, table)
            workbook.close()
        except Exception:
            issues.append(Issue("error", "upload", 1, "เปิดไฟล์ Excel ไม่ได้ กรุณาตรวจสอบไฟล์"))
    else:
        issues.append(Issue("error", "upload", 1, "รองรับเฉพาะไฟล์ .zip หรือ .xlsx"))
    return tables, issues

