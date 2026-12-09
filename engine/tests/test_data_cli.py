import csv
import io
import json
import subprocess
import sys
from pathlib import Path
import zipfile

from openpyxl import load_workbook

from engine.timetable.loader import load_upload
from engine.timetable.template import SHEETS


ROOT = Path(__file__).resolve().parents[2]


def _run(*args):
    return subprocess.run([sys.executable, "-m", "engine.cli", *map(str, args)], cwd=ROOT,
                          capture_output=True, text=True, encoding="utf-8", timeout=30)


def _reference_tables():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    return {table: [{key: value for key, value in row.items() if key != "_row"}
                    for row in rows] for table, rows in tables.items()}


def test_validate_upload_writes_nine_thai_tables_without_row_metadata(tmp_path):
    job = tmp_path / "upload-job"
    result = _run("validate", "--upload", "data/vocational_dataset_csv.zip", "--job", job)
    assert result.returncode == 0
    tables = json.loads((job / "tables.json").read_text(encoding="utf-8"))
    assert set(tables) == set(SHEETS)
    assert all(isinstance(row, dict) and "_row" not in row
               and all(isinstance(value, str) for value in row.values())
               for rows in tables.values() for row in rows)
    assert list(tables["courses"][0])[:3] == SHEETS["courses"][0][:3]
    assert tables["teacher_locks"] == [] and tables["settings"] == []


def test_validate_tables_matches_upload_validation_and_dataset(tmp_path):
    upload_job, tables_job = tmp_path / "upload", tmp_path / "tables"
    assert _run("validate", "--upload", "data/vocational_dataset_csv.zip", "--job", upload_job).returncode == 0
    result = _run("validate", "--tables", upload_job / "tables.json", "--out", tables_job)
    assert result.returncode == 0
    assert json.loads((tables_job / "validation.json").read_text(encoding="utf-8")) == \
           json.loads((upload_job / "validation.json").read_text(encoding="utf-8"))
    assert json.loads((tables_job / "dataset.json").read_text(encoding="utf-8")) == \
           json.loads((upload_job / "dataset.json").read_text(encoding="utf-8"))


def test_tables_export_round_trip_preserves_data(tmp_path):
    job, exported = tmp_path / "job", tmp_path / "round-trip.xlsx"
    assert _run("validate", "--upload", "data/vocational_dataset_csv.zip", "--job", job).returncode == 0
    result = _run("export", "--tables", job / "tables.json", "--out", exported)
    assert result.returncode == 0
    reloaded, issues = load_upload(str(exported))
    expected = json.loads((job / "tables.json").read_text(encoding="utf-8"))
    actual = {table: [{key: value for key, value in row.items() if key != "_row"}
                      for row in reloaded.get(table, [])] for table in expected}
    assert not [issue for issue in issues if issue.level == "error"]
    assert actual == expected


def test_export_keeps_canonical_headers_when_table_rows_use_different_key_order(tmp_path):
    tables = {table: [] for table in SHEETS}
    tables["courses"] = [{"หมวดวิชา": "หมวด", "รายวิชา": "วิชา", "คีย์รายวิชา": "C-1"}]
    source, exported = tmp_path / "tables.json", tmp_path / "data.xlsx"
    source.write_text(json.dumps(tables, ensure_ascii=False), encoding="utf-8")

    result = _run("export", "--tables", source, "--out", exported)

    assert result.returncode == 0
    workbook = load_workbook(exported, read_only=True)
    assert [cell.value for cell in next(workbook["courses"].iter_rows())] == SHEETS["courses"][0]


def test_export_keeps_formula_like_values_as_text(tmp_path):
    tables = {table: [] for table in SHEETS}
    tables["courses"] = [{"คีย์รายวิชา": "=1+1", "รายวิชา": "+2+2", "หมวดวิชา": "@SUM(A1)",
                           "ทฤษฎี (ชม./สัปดาห์)": "0", "ปฏิบัติ (ชม./สัปดาห์)": "0"}]
    source, exported = tmp_path / "tables.json", tmp_path / "data.xlsx"
    source.write_text(json.dumps(tables, ensure_ascii=False), encoding="utf-8")

    result = _run("export", "--tables", source, "--out", exported)

    assert result.returncode == 0
    workbook = load_workbook(exported, data_only=False)
    for coordinate, value in (("A2", "=1+1"), ("B2", "+2+2"), ("C2", "@SUM(A1)")):
        cell = workbook["courses"][coordinate]
        assert cell.value == value and cell.data_type == "s"


def test_schema_describes_all_tables_using_validator_limits():
    result = _run("schema")
    assert result.returncode == 0
    schema = json.loads(result.stdout)
    assert set(schema) == set(SHEETS)
    assert all(item["label"] and item["columns"] and isinstance(item["rules"], list)
               for item in schema.values())
    assert any(column["type"] == "int" for table in schema.values() for column in table["columns"])
    assert any("8" in rule for table in schema.values() for rule in table["rules"])
    plan_ref = schema["student_groups"]["refs"][0]
    assert plan_ref == {"column": "แผ่นงานแผนการเรียน", "table": "study_plans",
                        "to": "แผ่นงานแผนการเรียน", "unique": False}
    activity_room_ref = schema["student_groups"]["refs"][1]
    assert activity_room_ref == {"column": "รหัสพื้นที่กิจกรรม", "table": "rooms",
                                 "to": "รหัสห้อง", "unique": True}
    course_category = next(column for column in schema["courses"]["columns"]
                           if column["name"] == "หมวดวิชา")
    room_type = next(column for column in schema["rooms"]["columns"]
                     if column["name"] == "ประเภทห้อง")
    assert course_category["type"] == "enum" and course_category["options"]
    assert room_type["type"] == "enum" and room_type["options"]


def test_validate_missing_column_reports_one_clear_error(tmp_path):
    job = tmp_path / "missing-column-job"
    result = _run("validate", "--upload", "qa/datasets/11_missing_column.zip", "--out", job)
    assert result.returncode == 0
    validation = json.loads((job / "validation.json").read_text(encoding="utf-8"))
    errors = validation["errors"]
    assert len(errors) == 1
    assert "ขาดคอลัมน์ คีย์รายวิชา" in errors[0]["message"]


def test_invalid_tables_input_exits_with_error_code(tmp_path):
    path = tmp_path / "bad-tables.json"
    path.write_text("[]", encoding="utf-8")

    result = _run("validate", "--tables", path, "--out", tmp_path / "job")

    assert result.returncode == 1
    assert "tables.json ต้องเป็นออบเจกต์" in result.stderr
    assert _run("validate").returncode == 2


def test_unknown_table_key_is_rejected_by_validate_and_export(tmp_path):
    source = tmp_path / "typo.json"
    source.write_text(json.dumps({"coursez": [{"lost": "data"}]}), encoding="utf-8")

    validate = _run("validate", "--tables", source, "--out", tmp_path / "job")
    export = _run("export", "--tables", source, "--out", tmp_path / "export.xlsx")

    assert validate.returncode == export.returncode == 1
    assert "ชื่อตารางไม่ถูกต้อง" in validate.stderr
    assert "ชื่อตารางไม่ถูกต้อง" in export.stderr


def test_blank_settings_key_is_rejected_on_settings_row(tmp_path):
    tables = {table: [] for table in SHEETS}
    tables["settings"] = [{"key": "", "value": "value"}]
    source, job = tmp_path / "tables.json", tmp_path / "job"
    source.write_text(json.dumps(tables), encoding="utf-8")

    result = _run("validate", "--tables", source, "--out", job)

    assert result.returncode == 0
    errors = json.loads((job / "validation.json").read_text(encoding="utf-8"))["errors"]
    assert len(errors) == 1
    assert errors[0]["table"] == "settings" and errors[0]["row"] == 2
    assert "กรุณากรอก key" in errors[0]["message"]


def test_upload_issue_row_preserves_blank_excel_rows(tmp_path):
    csv_data = io.StringIO(newline="")
    writer = csv.writer(csv_data)
    writer.writerow(SHEETS["courses"][0])
    writer.writerow(["C-1", "วิชา", "สมรรถนะแกนกลาง", "1", "0"])
    writer.writerow([])
    writer.writerow(["", "วิชา", "สมรรถนะแกนกลาง", "1", "0"])
    upload = tmp_path / "blank-row.zip"
    with zipfile.ZipFile(upload, "w") as archive:
        archive.writestr("courses.csv", csv_data.getvalue().encode("utf-8"))

    job = tmp_path / "blank-row-job"
    result = _run("validate", "--upload", upload, "--out", job)

    assert result.returncode == 0
    validation = json.loads((job / "validation.json").read_text(encoding="utf-8"))
    issue = next(issue for issue in validation["errors"] if issue["table"] == "courses")
    assert issue["row"] == 3 and "กรุณากรอก คีย์รายวิชา" in issue["message"]


def test_unknown_enum_values_warn_but_still_build_dataset(tmp_path):
    tables = _reference_tables()
    tables["courses"][0]["หมวดวิชา"] = "หมวดเฉพาะของวิทยาลัย"
    tables["rooms"][0]["ประเภทห้อง"] = "ห้องทดลองเฉพาะ"
    source, job = tmp_path / "tables.json", tmp_path / "job"
    source.write_text(json.dumps(tables, ensure_ascii=False), encoding="utf-8")

    result = _run("validate", "--tables", source, "--out", job)

    assert result.returncode == 0
    validation = json.loads((job / "validation.json").read_text(encoding="utf-8"))
    warnings = validation["warnings"]
    assert validation["errors"] == []
    assert any(issue["table"] == "rooms" and "ใช้ได้ แต่ไม่อยู่ในรายการแนะนำ" in issue["message"]
               for issue in warnings)
    assert any(issue["table"] == "courses" and "ใช้ได้ แต่ไม่อยู่ในรายการแนะนำ" in issue["message"]
               for issue in warnings)
    assert (job / "dataset.json").is_file()


def test_unknown_activity_room_is_an_error_on_group_row(tmp_path):
    tables = _reference_tables()
    tables["student_groups"][0]["รหัสพื้นที่กิจกรรม"] = "NOPE"
    source, job = tmp_path / "tables.json", tmp_path / "job"
    source.write_text(json.dumps(tables, ensure_ascii=False), encoding="utf-8")

    result = _run("validate", "--tables", source, "--out", job)

    assert result.returncode == 0
    errors = json.loads((job / "validation.json").read_text(encoding="utf-8"))["errors"]
    activity_room_errors = [issue for issue in errors if "ห้องพื้นที่กิจกรรม" in issue["message"]]
    assert len(activity_room_errors) == 1
    assert activity_room_errors[0]["table"] == "student_groups"
    assert activity_room_errors[0]["row"] == 2 and "NOPE" in activity_room_errors[0]["message"]


def test_validation_issues_always_have_numeric_excel_rows(tmp_path):
    upload = tmp_path / "invalid.zip"
    upload.write_text("not a zip", encoding="utf-8")
    job = tmp_path / "invalid-job"
    assert _run("validate", "--upload", upload, "--job", job).returncode == 0
    validation = json.loads((job / "validation.json").read_text(encoding="utf-8"))
    assert validation["errors"]
    assert all(issue.get("table") and isinstance(issue.get("row"), int) and issue["row"] >= 1
               for issue in validation["errors"] + validation["warnings"])


def test_empty_tables_job_validates_with_nine_empty_tables(tmp_path):
    tables = {table: [] for table in SHEETS}
    path = tmp_path / "tables.json"
    path.write_text(json.dumps(tables, ensure_ascii=False), encoding="utf-8")
    job = tmp_path / "empty-job"
    result = _run("validate", "--tables", path, "--out", job)
    assert result.returncode == 0
    validation = json.loads((job / "validation.json").read_text(encoding="utf-8"))
    assert validation["ok"] and validation["summary"]["sections"] == 0
    assert set(json.loads((job / "tables.json").read_text(encoding="utf-8"))) == set(SHEETS)
