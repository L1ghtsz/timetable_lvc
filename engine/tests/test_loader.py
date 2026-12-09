import csv
import io
import zipfile
from zipfile import ZIP_DEFLATED

from openpyxl import Workbook

from engine.timetable.loader import load_upload
from engine.timetable.validate import build_dataset

ROOT = "data/vocational_dataset_csv.zip"
EXPECTED = {"groups": 11, "teachers": 23, "rooms": 25, "courses": 62, "sections": 106, "total_hours": 342, "locks": 0}


def _zip_csv(path, files):
    with zipfile.ZipFile(path, "w") as archive:
        for name, content in files.items():
            archive.writestr(name, content.encode("utf-8-sig"))


def test_reference_zip_ok():
    tables, issues = load_upload(ROOT)
    ds, issues2, summary = build_dataset(tables)
    assert not [issue for issue in issues + issues2 if issue.level == "error"]
    assert ds is not None and summary == EXPECTED


def test_xlsx_same_as_zip(tmp_path):
    tables, _ = load_upload(ROOT)
    wb = Workbook()
    wb.remove(wb.active)
    for name, rows in tables.items():
        ws = wb.create_sheet(name)
        headers = list(rows[0]) if rows else []
        ws.append(headers)
        for row in rows:
            ws.append([row.get(header, "") for header in headers])
    path = tmp_path / "input.xlsx"
    wb.save(path)
    xlsx_tables, issues = load_upload(str(path))
    _, issues2, summary = build_dataset(xlsx_tables)
    assert not [issue for issue in issues + issues2 if issue.level == "error"]
    assert summary == EXPECTED


def test_zip_with_subfolder(tmp_path):
    tables, _ = load_upload(ROOT)
    files = {}
    for table, rows in tables.items():
        stream = io.StringIO(newline="")
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
        files[f"source-folder/{table}.csv"] = stream.getvalue()
    path = tmp_path / "subfolder.zip"
    _zip_csv(path, files)
    loaded, issues = load_upload(str(path))
    _, validation_issues, summary = build_dataset(loaded)
    assert not [issue for issue in issues + validation_issues if issue.level == "error"]
    assert summary == EXPECTED


def test_cp874_csv_error(tmp_path):
    path = tmp_path / "cp874.zip"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("courses.csv", "คีย์รายวิชา,รายวิชา\n".encode("cp874"))
    _, issues = load_upload(str(path))
    assert any(i.level == "error" and "UTF-8" in i.message and "courses.csv" in i.message for i in issues)


def test_zip_expanded_size_is_limited_before_read(tmp_path):
    path = tmp_path / "oversized.zip"
    with zipfile.ZipFile(path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("courses.csv", "x" * (10 * 1024 * 1024 + 1))
    tables, issues = load_upload(str(path))
    assert tables == {}
    assert len(issues) == 1 and issues[0].table == "upload" and issues[0].row == 1


def test_zip_total_expanded_size_is_limited(tmp_path):
    path = tmp_path / "oversized-total.zip"
    payload = "x" * (7 * 1024 * 1024)
    with zipfile.ZipFile(path, "w", compression=ZIP_DEFLATED) as archive:
        for table in ("courses", "course_rooms", "rooms"):
            archive.writestr(f"{table}.csv", payload)
    tables, issues = load_upload(str(path))
    assert tables == {}
    assert len(issues) == 1 and issues[0].table == "upload" and issues[0].row == 1


def test_header_variants(tmp_path):
    # The loader must accept a BOM, whitespace, em dash, and the teacher name without its note.
    source_tables, _ = load_upload(ROOT)
    path = tmp_path / "variants.xlsx"
    wb = Workbook()
    wb.remove(wb.active)
    for table, rows in source_tables.items():
        ws = wb.create_sheet(table)
        headers = list(rows[0])
        source_headers = headers[:]
        if table == "teachers":
            headers[1] = "\ufeff ชื่อ—นามสกุลครู "
        ws.append(headers)
        for row in rows:
            ws.append([row.get(header, "") for header in source_headers])
    wb.save(path)
    tables, issues = load_upload(str(path))
    assert not [i for i in issues if i.level == "error"]
    assert tables["teachers"][0]["ชื่อ–นามสกุลครู (สมมติ)"] == source_tables["teachers"][0]["ชื่อ–นามสกุลครู (สมมติ)"]


def test_hours_float_and_blank():
    tables, _ = load_upload(ROOT)
    row = tables["study_plans"][0]
    row["ทฤษฎี (ชม./สัปดาห์)"] = "2.0"
    row["ปฏิบัติ (ชม./สัปดาห์)"] = ""
    ds, issues, _ = build_dataset(tables)
    assert ds is not None
    assert not [i for i in issues if i.level == "error"]
    assert ds.sections[f'{next(iter(ds.groups))}-{row["คีย์รายวิชา"]}'].hours == 2


def test_hours_invalid_reports_sheet_and_row():
    tables, _ = load_upload(ROOT)
    tables["study_plans"][0]["ทฤษฎี (ชม./สัปดาห์)"] = "สอง"
    _, issues, _ = build_dataset(tables)
    assert any(i.level == "error" and i.table == "study_plans" and i.row == 2 for i in issues)


def test_broken_dataset_errors_are_bounded_per_table():
    from engine.cli import _validation
    for filename in ("10_missing_file.zip", "11_missing_column.zip", "12_cp874_csv.zip"):
        tables, load_issues = load_upload(f"qa/datasets/{filename}")
        _, validation = _validation(tables, load_issues)
        assert len(validation["errors"]) <= 21
        assert len({(issue["table"], issue["row"], issue["message"]) for issue in validation["errors"]}) == len(validation["errors"])

