from engine.timetable.loader import load_upload
from engine.timetable.validate import build_dataset


def test_missing_column_error():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    del tables["courses"][0]["คีย์รายวิชา"]
    _, issues, _ = build_dataset(tables)
    assert any(i.level == "error" and i.table == "courses" and "คีย์รายวิชา" in i.message for i in issues)


def test_unknown_course_in_plan():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    tables["study_plans"][0]["คีย์รายวิชา"] = "UNKNOWN"
    _, issues, _ = build_dataset(tables)
    assert any(i.level == "error" and i.table == "study_plans" for i in issues)


def test_block_over_8_hours():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    tables["study_plans"][0]["ทฤษฎี (ชม./สัปดาห์)"] = "9"
    _, issues, _ = build_dataset(tables)
    assert any(i.level == "error" and "เกินที่ระบบรองรับ (สูงสุด 8)" in i.message for i in issues)


def test_group_hours_over_38():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    plan = tables["student_groups"][0]["แผ่นงานแผนการเรียน"]
    rows = [row for row in tables["study_plans"] if row["แผ่นงานแผนการเรียน"] == plan]
    for row in rows[:5]:
        row["ทฤษฎี (ชม./สัปดาห์)"], row["ปฏิบัติ (ชม./สัปดาห์)"] = "4", "4"
    _, issues, _ = build_dataset(tables)
    group_row = tables["student_groups"][0]
    assert any(i.level == "error" and i.table == "student_groups" and i.row == group_row["_row"]
               and "ช่องเรียนได้ 38 ชม." in i.message for i in issues)


def test_lock_unknown_teacher_error():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    tables["teacher_locks"] = [{"รหัสกลุ่มเรียน": next(iter(tables["student_groups"])) , "คีย์รายวิชา": tables["study_plans"][0]["คีย์รายวิชา"], "รหัสครู": "NOPE", "_row": 2}]
    _, issues, _ = build_dataset(tables)
    assert any(i.level == "error" and i.table == "teacher_locks" for i in issues)


def test_lock_unqualified_warning():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    group = tables["student_groups"][0]
    course = next(row for row in tables["study_plans"] if row["แผ่นงานแผนการเรียน"] == group["แผ่นงานแผนการเรียน"])
    teacher = next(row["รหัสครู"] for row in tables["teachers"] if "คีย์รายวิชา" not in row)
    tables["teacher_locks"] = [{"รหัสกลุ่มเรียน": group["รหัสกลุ่มเรียน"], "คีย์รายวิชา": course["คีย์รายวิชา"], "รหัสครู": teacher, "_row": 2}]
    ds, issues, _ = build_dataset(tables)
    assert ds is not None
    assert any(i.level == "warning" and i.table == "teacher_locks" for i in issues)
    assert ds.sections[f'{group["รหัสกลุ่มเรียน"]}-{course["คีย์รายวิชา"]}'].locked_teacher == teacher


def test_settings_college_name():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    tables.pop("settings", None)
    ds, _, _ = build_dataset(tables)
    assert ds.college_name == "วิทยาลัยการอาชีพแพร่"


def test_activity_teacher_shortage():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    activity_category = "กิจกรรมเสริมหลักสูตร"
    course = tables["courses"][0]
    course["หมวดวิชา"] = activity_category
    course_key = course["คีย์รายวิชา"]
    matching_plans = {row["แผ่นงานแผนการเรียน"] for row in tables["study_plans"] if row["คีย์รายวิชา"] == course_key}
    for row in tables["teacher_courses"]:
        if row["คีย์รายวิชา"] == course_key:
            row["แผนที่สอนได้"] = next(iter(matching_plans))
    _, issues, _ = build_dataset(tables)
    assert any(i.level == "error" and "คุมกิจกรรม" in i.message for i in issues)


def test_activity_staffing_counts_qualified_teachers_across_departments():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    teacher = next(row for row in tables["teachers"] if row["รหัสครู"] == "AUT-01")
    teacher["แผนกวิชา"] = "สาขาอื่น"
    _, issues, _ = build_dataset(tables)
    assert not any(i.level == "error" and "คุมกิจกรรม" in i.message for i in issues)


def test_zero_hour_plan_is_reported_at_excel_row():
    tables, _ = load_upload("data/vocational_dataset_csv.zip")
    row = tables["study_plans"][0]
    row["ทฤษฎี (ชม./สัปดาห์)"] = "0"
    row["ปฏิบัติ (ชม./สัปดาห์)"] = ""
    _, issues, _ = build_dataset(tables)
    assert any(i.level == "error" and i.table == "study_plans" and i.row == row["_row"]
               and "ชั่วโมง" in i.message for i in issues)


def test_locked_activity_teacher_conflict_points_to_locks_rows():
    tables, _ = load_upload("qa/datasets/16_infeasible_same_activity_lock.zip")
    _, issues, _ = build_dataset(tables)
    conflicts = [i for i in issues if i.level == "error" and i.table == "teacher_locks" and "AUT-01" in i.message]
    assert conflicts
    assert all(isinstance(i.row, int) and i.row > 1 for i in conflicts)
    assert not any(i.table == "solver" and i.row == 1 for i in issues)

