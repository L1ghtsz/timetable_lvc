"""Build v2 upload test files into qa/datasets/ from data/vocational_dataset_csv/.

Run from anywhere: .venv\\Scripts\\python.exe qa\\make_datasets.py
"""
import copy
import csv
import io
import zipfile
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "data" / "vocational_dataset_csv"
OUT = ROOT / "qa" / "datasets"
NOTES = []

COURSE, TEACHER, GROUP = "คีย์รายวิชา", "รหัสครู", "รหัสกลุ่มเรียน"
THEORY, PRACTICE = "ทฤษฎี (ชม./สัปดาห์)", "ปฏิบัติ (ชม./สัปดาห์)"
PLAN = "แผ่นงานแผนการเรียน"


def reference():
    """{table: [header, row, ...]} as lists of strings."""
    return {p.stem: list(csv.reader(io.StringIO(p.read_text(encoding="utf-8-sig")))) for p in sorted(SOURCE.glob("*.csv"))}


def to_csv(rows, encoding="utf-8-sig"):
    s = io.StringIO()
    csv.writer(s).writerows(rows)
    return s.getvalue().encode(encoding)


def save(name, tables, expected, prefix="", encodings=None, extra=None):
    with zipfile.ZipFile(OUT / name, "w", zipfile.ZIP_DEFLATED) as z:
        for table, rows in tables.items():
            z.writestr(f"{prefix}{table}.csv", to_csv(rows, (encodings or {}).get(table, "utf-8-sig")))
        for entry, content in (extra or {}).items():
            z.writestr(entry, content, compress_type=zipfile.ZIP_STORED)
    NOTES.append((name, expected))


def col(rows, name):
    return rows[0].index(name)


def append(rows, **values):
    rows.append([values.get(h, "") for h in rows[0]])


def locks(*items):
    return [[GROUP, COURSE, TEACHER]] + [list(i) for i in items]


def main():
    OUT.mkdir(exist_ok=True)
    ref = reference()
    ok = "ACCEPT: ok=true; groups 11, teachers 23, rooms 25, courses 62, sections 106, total_hours 342"

    # --- accepted variants
    save("01_zip_subfolder.zip", ref, ok + "; solves, checker PASS (files are inside a folder)",
         prefix="vocational_dataset_csv/")

    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for table, rows in ref.items():
        ws = wb.create_sheet(table)
        for r in rows:
            ws.append(r)
    wb.save(OUT / "02_reference.xlsx")
    NOTES.append(("02_reference.xlsx", ok + "; same summary as the zip"))

    t = copy.deepcopy(ref)
    t["teacher_locks"] = locks(("692010101", "20000-2002", "AUT-02"), ("692010102", "20000-2002", "AUT-01"))
    save("03_locks_valid.zip", t, "ACCEPT: locks=2; in the result 692010101 activity = AUT-02, 692010102 = AUT-01")

    t = copy.deepcopy(ref)
    t["teacher_locks"] = locks(("692010101", "20000-2002", "GEN-01"))
    save("04_lock_unqualified.zip", t, "ACCEPT with 1 WARNING (GEN-01 not listed for this course); GEN-01 still teaches it")

    # --- rejected input
    t = copy.deepcopy(ref)
    del t["teacher_courses"]
    save("10_missing_file.zip", t, "REJECT: Thai error naming teacher_courses.csv")

    t = copy.deepcopy(ref)
    i = col(t["study_plans"], COURSE)
    t["study_plans"] = [r[:i] + r[i + 1:] for r in t["study_plans"]]
    save("11_missing_column.zip", t, f"REJECT: Thai error naming study_plans and column {COURSE}")

    save("12_cp874_csv.zip", ref, "REJECT: error names teachers.csv and says to save as CSV UTF-8; no garbled text",
         encodings={"teachers": "cp874"})

    # group 682191001 (the only group on its plan) has 26 h; add 4+4+3+2 = 13 -> 39
    t = copy.deepcopy(ref)
    group = next(r for r in t["student_groups"] if r and r[col(t["student_groups"], GROUP)] == "682191001")
    plan = group[col(t["student_groups"], PLAN)]
    for n, h in enumerate((4, 4, 3, 2), 1):
        key = f"QA-{n}"
        values = {COURSE: key, "รายวิชา": f"วิชาทดสอบ {n}", "หมวดวิชา": "สมรรถนะแกนกลาง", THEORY: "0", PRACTICE: str(h)}
        append(t["courses"], **values)
        append(t["study_plans"], **values, **{PLAN: plan, "ภาคเรียน": "2", "ปีการศึกษา": "2569"})
        append(t["course_rooms"], **{COURSE: key, "รหัสห้อง": f"GEN-0{(n - 1) % 3 + 1}"})
        append(t["teacher_courses"], **{COURSE: key, TEACHER: f"DBT-0{n}", "แผนที่สอนได้": plan})
    save("13_group_over_38h.zip", t, "REJECT: Thai error: group 682191001 has 39 h but only 38 slots")

    t = copy.deepcopy(ref)
    t["teacher_locks"] = locks(("692010101", "20000-2002", "NOPE-99"))
    save("14_lock_unknown_teacher.zip", t, "REJECT: error table teacher_locks row 2, unknown teacher NOPE-99")

    # 4 automotive groups need 4 activity leaders at the same time; leave only 3
    t = copy.deepcopy(ref)
    head = t["teacher_courses"][0]
    t["teacher_courses"] = [head] + [
        r for r in t["teacher_courses"][1:]
        if not (r[head.index(TEACHER)] == "AUT-04" and r[head.index(COURSE)] in ("20000-2002", "20000-2004", "20000-2006"))]
    save("15_activity_teacher_shortage.zip", t,
         "REJECT (or status infeasible): Thai reason: automotive needs 4 activity teachers on Wed afternoon, has 3")

    t = copy.deepcopy(ref)
    t["teacher_locks"] = locks(("692010101", "20000-2002", "AUT-01"), ("692010102", "20000-2002", "AUT-01"))
    save("16_infeasible_same_activity_lock.zip", t,
         "AUT-01 locked to two activities at the same time: upload error, or status infeasible with Thai reason; no entries")

    t = copy.deepcopy(ref)
    head = t["study_plans"][0]
    row = next(r for r in t["study_plans"][1:] if r[head.index(PLAN)] == "เทคโน.3" and r[head.index("หมวดวิชา")] != "กิจกรรมเสริมหลักสูตร")
    row[head.index(THEORY)], row[head.index(PRACTICE)] = "0", "9"
    save("17_course_over_8h.zip", t, "REJECT: Thai error: course has 9 h/week, maximum is 8")

    (OUT / "18_not_a_zip.txt").write_text("ไฟล์ข้อความ ไม่ใช่ข้อมูลตารางสอน\n", encoding="utf-8")
    NOTES.append(("18_not_a_zip.txt", "REJECT: HTTP 4xx Thai message: only .zip or .xlsx"))
    (OUT / "19_text_renamed.zip").write_text("ไม่ใช่ zip\n", encoding="utf-8")
    NOTES.append(("19_text_renamed.zip", "REJECT: Thai message, not a valid zip; no stack trace"))

    save("20_over_6mb.zip", ref, "REJECT: HTTP 4xx Thai message about the 5 MB limit",
         extra={"padding.bin": b"0" * (6 * 1024 * 1024)})

    lines = ["# QA upload files (spec v2)", "",
             "Rebuild: `.venv\\Scripts\\python.exe qa\\make_datasets.py`. Each file is the reference data with one change.",
             "Every REJECT must be plain Thai with no `Traceback` / `Error:` text. Teacher names are the dataset's fictional ones.",
             "", "| File | Expected |", "|---|---|"]
    lines += [f"| `{n}` | {e} |" for n, e in NOTES]
    (OUT / "README.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(NOTES)} files written to {OUT}")


if __name__ == "__main__":
    main()
