"""Write a Thai-header workbook with one connected example timetable dataset."""

from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter


SHEETS = {
    "courses": (["คีย์รายวิชา", "รายวิชา", "หมวดวิชา", "ทฤษฎี (ชม./สัปดาห์)", "ปฏิบัติ (ชม./สัปดาห์)"],
                ["C-001", "ภาษาไทยเพื่ออาชีพ", "สมรรถนะแกนกลาง", 2, 0]),
    "course_rooms": (["คีย์รายวิชา", "รหัสห้อง"], ["C-001", "ROOM-01"]),
    "rooms": (["รหัสห้อง", "ชื่อห้องหรือพื้นที่", "ประเภทห้อง", "ความจุ (คน)"], ["ROOM-01", "ห้องเรียน 1", "ทั่วไป", 40]),
    "student_groups": (["รหัสกลุ่มเรียน", "สาขาวิชา", "ชั้นปี ปวช.", "กลุ่มที่", "จำนวนผู้เรียน (คน)", "แผ่นงานแผนการเรียน", "รหัสพื้นที่กิจกรรม"],
                       ["GROUP-01", "สาขาวิชาตัวอย่าง", 1, 1, 30, "PLAN-01", ""]),
    "study_plans": (["แผ่นงานแผนการเรียน", "ภาคเรียน", "ปีการศึกษา", "คีย์รายวิชา", "ทฤษฎี (ชม./สัปดาห์)", "ปฏิบัติ (ชม./สัปดาห์)"],
                    ["PLAN-01", 2, 2569, "C-001", 2, 0]),
    "teachers": (["รหัสครู", "ชื่อ–นามสกุลครู (สมมติ)", "แผนกวิชา"], ["TEACHER-01", "ครูตัวอย่าง", "สาขาวิชาตัวอย่าง"]),
    "teacher_courses": (["รหัสครู", "คีย์รายวิชา", "แผนที่สอนได้"], ["TEACHER-01", "C-001", ""]),
    "teacher_locks": (["รหัสกลุ่มเรียน", "คีย์รายวิชา", "รหัสครู"], None),
    "settings": (["key", "value"], ["college_name", "วิทยาลัยการอาชีพแพร่"]),
}


def write_template(path: str, tables: dict[str, list[dict]] | None = None) -> None:
    workbook = Workbook()
    workbook.remove(workbook.active)
    for name, (default_headers, example) in SHEETS.items():
        rows = (tables or {}).get(name, []) if tables is not None else []
        headers = default_headers
        sheet = workbook.create_sheet(name)
        sheet.append(headers)
        if tables is not None:
            for row in rows:
                row_number = sheet.max_row + 1
                for column, header in enumerate(headers, 1):
                    cell = sheet.cell(row=row_number, column=column,
                                      value=str(row.get(header, "") if row.get(header) is not None else ""))
                    cell.data_type = "s"
        elif example:
            sheet.append(example)
        sheet.freeze_panes = "A2"
        sheet.auto_filter.ref = sheet.dimensions
        sheet.row_dimensions[1].height = 30
        for column, header in enumerate(headers, 1):
            cell = sheet.cell(1, column)
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="1D4ED8")
            cell.comment = Comment("กรอกข้อมูลตามหัวคอลัมน์ ตัวอย่างแถวที่ 2 ลบหรือแทนที่ได้", "OpenBot")
            sheet.column_dimensions[get_column_letter(column)].width = max(16, min(34, len(header) * 1.5))
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    workbook.save(target)

