"""Validate normalized tables and assemble the immutable solver dataset."""

from collections import defaultdict

from engine.timetable.grid import split_hours
from engine.timetable.model import DEFAULT_COLLEGE_NAME, Block, Course, Dataset, Group, Issue, Room, Section, Teacher

ACTIVITY_CATEGORY = "กิจกรรมเสริมหลักสูตร"
ACTIVITY_HOURS = 2
MAX_BLOCK_HOURS = 8
MAX_GROUP_HOURS = 40
MAX_ACTIVITY_GROUP_HOURS = 38
MAX_TEACHER_HOURS = 40
ENUM_OPTIONS = {
    ("courses", "หมวดวิชา"): ("สมรรถนะแกนกลาง", "สมรรถนะวิชาชีพ", "สมรรถนะวิชาชีพพื้นฐาน",
                               "สมรรถนะวิชาชีพเฉพาะ", ACTIVITY_CATEGORY),
    ("rooms", "ประเภทห้อง"): ("ทั่วไป", "ห้องเรียนทฤษฎี", "ห้องปฏิบัติการ", "โรงฝึกงาน", "พื้นที่กิจกรรม",
                                "ลานกิจกรรม", "ลานฝึก", "สนามกิจกรรม", "ห้องคอมพิวเตอร์", "ห้องทฤษฎี",
                                "ห้องอเนกประสงค์"),
}

REQUIRED = {
    "courses": ("คีย์รายวิชา", "รายวิชา", "หมวดวิชา"),
    "course_rooms": ("คีย์รายวิชา", "รหัสห้อง"),
    "rooms": ("รหัสห้อง", "ชื่อห้องหรือพื้นที่", "ประเภทห้อง", "ความจุ (คน)"),
    "student_groups": ("รหัสกลุ่มเรียน", "สาขาวิชา", "ชั้นปี ปวช.", "จำนวนผู้เรียน (คน)", "แผ่นงานแผนการเรียน", "รหัสพื้นที่กิจกรรม"),
    "study_plans": ("แผ่นงานแผนการเรียน", "ภาคเรียน", "ปีการศึกษา", "คีย์รายวิชา", "ทฤษฎี (ชม./สัปดาห์)", "ปฏิบัติ (ชม./สัปดาห์)"),
    "teachers": ("รหัสครู", "ชื่อ–นามสกุลครู (สมมติ)", "แผนกวิชา"),
    "teacher_courses": ("รหัสครู", "คีย์รายวิชา", "แผนที่สอนได้"),
}
TABLE_LABELS = {
    "courses": "รายวิชา", "course_rooms": "ห้องที่วิชาใช้ได้", "rooms": "ห้องและพื้นที่",
    "student_groups": "กลุ่มเรียน", "study_plans": "แผนการเรียน", "teachers": "ครู",
    "teacher_courses": "วิชาที่ครูสอนได้", "teacher_locks": "การล็อกครู", "settings": "ตั้งค่า",
}
TABLE_KEYS = {
    "courses": ("คีย์รายวิชา",), "course_rooms": ("คีย์รายวิชา", "รหัสห้อง"),
    "rooms": ("รหัสห้อง",), "student_groups": ("รหัสกลุ่มเรียน",),
    "study_plans": ("แผ่นงานแผนการเรียน", "คีย์รายวิชา"), "teachers": ("รหัสครู",),
    "teacher_courses": ("รหัสครู", "คีย์รายวิชา", "แผนที่สอนได้"),
    "teacher_locks": ("รหัสกลุ่มเรียน", "คีย์รายวิชา"), "settings": ("key",),
}
TABLE_REFS = {
    "course_rooms": (("คีย์รายวิชา", "courses", "คีย์รายวิชา", True),
                     ("รหัสห้อง", "rooms", "รหัสห้อง", True)),
    "student_groups": (("แผ่นงานแผนการเรียน", "study_plans", "แผ่นงานแผนการเรียน", False),
                       ("รหัสพื้นที่กิจกรรม", "rooms", "รหัสห้อง", True)),
    "study_plans": (("คีย์รายวิชา", "courses", "คีย์รายวิชา", True),),
    "teacher_courses": (("รหัสครู", "teachers", "รหัสครู", True),
                         ("คีย์รายวิชา", "courses", "คีย์รายวิชา", True)),
    "teacher_locks": (("รหัสกลุ่มเรียน", "student_groups", "รหัสกลุ่มเรียน", True),
                      ("คีย์รายวิชา", "courses", "คีย์รายวิชา", True),
                      ("รหัสครู", "teachers", "รหัสครู", True)),
}
REQUIRED_VALUES = {
    "courses": ("คีย์รายวิชา",), "course_rooms": ("คีย์รายวิชา", "รหัสห้อง"),
    "rooms": ("รหัสห้อง",), "student_groups": ("รหัสกลุ่มเรียน", "แผ่นงานแผนการเรียน"),
    "study_plans": ("แผ่นงานแผนการเรียน", "คีย์รายวิชา"), "teachers": ("รหัสครู",),
    "teacher_courses": ("รหัสครู", "คีย์รายวิชา"),
    "teacher_locks": ("รหัสกลุ่มเรียน", "คีย์รายวิชา", "รหัสครู"), "settings": ("key",),
}


def table_schema() -> dict:
    from engine.timetable.template import SHEETS

    rules = {
        "courses": ["รหัสวิชาต้องไม่ซ้ำ", "รายการหมวดวิชาเป็นคำแนะนำ ค่าที่กำหนดเองใช้ได้"],
        "course_rooms": ["ห้องที่เลือกต้องมีอยู่ในตารางห้อง"],
        "rooms": ["ความจุต้องเป็นจำนวนเต็มตั้งแต่ 0 คนขึ้นไป", "รายการประเภทห้องเป็นคำแนะนำ ค่าอื่นใช้ได้"],
        "student_groups": [f"ชั่วโมงรวมต่อสัปดาห์ไม่เกิน {MAX_ACTIVITY_GROUP_HOURS} เมื่อมีกิจกรรม หรือ {MAX_GROUP_HOURS} เมื่อไม่มีกิจกรรม"],
        "study_plans": [f"แต่ละวิชามีชั่วโมงรวมไม่เกิน {MAX_BLOCK_HOURS}",
                        f"วิชากิจกรรม ({ACTIVITY_CATEGORY}) ต้องมี {ACTIVITY_HOURS} ชั่วโมงต่อสัปดาห์",
                        "แผนเดียวกันต้องไม่มีรหัสวิชาซ้ำ"],
        "teachers": ["รหัสครูต้องไม่ซ้ำ"],
        "teacher_courses": [f"ชั่วโมงสอนที่บังคับของครูไม่เกิน {MAX_TEACHER_HOURS} ชั่วโมงต่อสัปดาห์",
                            "ครูคุมกิจกรรมต้องมีจำนวนเพียงพอ"],
        "teacher_locks": ["กลุ่มเรียน วิชา และครูที่ล็อกต้องมีอยู่", "ครูที่ไม่อยู่ในรายชื่อผู้สอนได้รับคำเตือน แต่ยังคงล็อกตามที่ระบุ"],
        "settings": [],
    }
    integer_columns = {"ชั้นปี ปวช.", "กลุ่มที่", "จำนวนผู้เรียน (คน)", "ภาคเรียน", "ปีการศึกษา",
                       "ทฤษฎี (ชม./สัปดาห์)", "ปฏิบัติ (ชม./สัปดาห์)", "ความจุ (คน)"}
    schema = {}
    for table, (headers, _) in SHEETS.items():
        required = set(REQUIRED_VALUES.get(table, ()))
        columns = []
        for name in headers:
            options = ENUM_OPTIONS.get((table, name))
            column = {"name": name, "required": name in required,
                      "type": "enum" if options else "int" if name in integer_columns else "text"}
            if options:
                column["options"] = list(options)
            columns.append(column)
        schema[table] = {
            "label": TABLE_LABELS[table],
            "columns": columns,
            "key": list(TABLE_KEYS[table]),
            "refs": [{"column": column, "table": ref_table, "to": target, "unique": unique}
                     for column, ref_table, target, unique in TABLE_REFS.get(table, ())],
            "rules": rules[table],
        }
    return schema


def _value(row, key, default=""):
    return str(row.get(key, default) or "").strip()


def _integer(row, key, table, issues, *, default=0, row_number=None):
    value = _value(row, key)
    if not value:
        return default
    try:
        number = float(value)
        if number < 0 or not number.is_integer():
            raise ValueError
        return int(number)
    except (ValueError, OverflowError):
        issues.append(Issue("error", table, row_number or row.get("_row", 1), f"คอลัมน์ {key} ต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป"))
        return default


def _csv_list(value):
    return tuple(part.strip() for part in value.split(",") if part.strip())


def build_dataset(tables: dict[str, list[dict]]) -> tuple[Dataset | None, list[Issue], dict]:
    issues: list[Issue] = []
    malformed = False
    for table, columns in REQUIRED.items():
        rows = tables.get(table)
        if rows is None:
            issues.append(Issue("error", table, 1, f"ไม่พบตาราง {table}"))
            malformed = True
            continue
        present = set().union(*(row.keys() for row in rows)) if rows else set(columns)
        for column in columns:
            if column not in present:
                issues.append(Issue("error", table, 1, f"ขาดคอลัมน์ {column}"))
                malformed = True
    if malformed:
        return None, issues, {}

    courses: dict[str, Course] = {}
    rooms: dict[str, Room] = {}
    groups: dict[str, Group] = {}
    teachers: dict[str, Teacher] = {}

    def records(table, id_column):
        result = {}
        for row in tables.get(table, []):
            key = _value(row, id_column)
            row_num = row.get("_row", 1)
            if not key:
                issues.append(Issue("error", table, row_num, f"กรุณากรอก {id_column}"))
            elif key in result:
                issues.append(Issue("error", table, row_num, f"รหัส {key} ซ้ำ กรุณาแก้ให้ไม่ซ้ำ"))
            else:
                result[key] = row
        return result

    course_rows = records("courses", "คีย์รายวิชา")
    for key, row in course_rows.items():
        category = _value(row, "หมวดวิชา")
        if category and category not in ENUM_OPTIONS[("courses", "หมวดวิชา")]:
            issues.append(Issue("warning", "courses", row.get("_row", 1),
                                "หมวดวิชาไม่อยู่ในรายการที่รองรับ (ใช้ได้ แต่ไม่อยู่ในรายการแนะนำ)"))
        courses[key] = Course(key, _value(row, "รายวิชา"), category,
                              _integer(row, "ทฤษฎี (ชม./สัปดาห์)", "courses", issues),
                              _integer(row, "ปฏิบัติ (ชม./สัปดาห์)", "courses", issues))
    room_rows = records("rooms", "รหัสห้อง")
    for key, row in room_rows.items():
        room_type = _value(row, "ประเภทห้อง")
        if room_type and room_type not in ENUM_OPTIONS[("rooms", "ประเภทห้อง")]:
            issues.append(Issue("warning", "rooms", row.get("_row", 1),
                                "ประเภทห้องไม่อยู่ในรายการที่รองรับ (ใช้ได้ แต่ไม่อยู่ในรายการแนะนำ)"))
        rooms[key] = Room(key, _value(row, "ชื่อห้องหรือพื้นที่"), _value(row, "ประเภทห้อง"),
                          _integer(row, "ความจุ (คน)", "rooms", issues))
    group_rows = records("student_groups", "รหัสกลุ่มเรียน")
    for key, row in group_rows.items():
        groups[key] = Group(key, _value(row, "สาขาวิชา"), _integer(row, "ชั้นปี ปวช.", "student_groups", issues),
                            _integer(row, "จำนวนผู้เรียน (คน)", "student_groups", issues),
                            _value(row, "แผ่นงานแผนการเรียน"), _value(row, "รหัสพื้นที่กิจกรรม"))
    teacher_rows = records("teachers", "รหัสครู")
    for key, row in teacher_rows.items():
        teachers[key] = Teacher(key, _value(row, "ชื่อ–นามสกุลครู (สมมติ)"), _value(row, "แผนกวิชา"))

    room_choices = defaultdict(list)
    for row in tables.get("course_rooms", []):
        course, room = _value(row, "คีย์รายวิชา"), _value(row, "รหัสห้อง")
        if course not in courses:
            issues.append(Issue("error", "course_rooms", row.get("_row", 1), f"ไม่พบรายวิชา {course}"))
        if room not in rooms:
            issues.append(Issue("error", "course_rooms", row.get("_row", 1), f"ไม่พบห้อง {room}"))
        if room and room not in room_choices[course]:
            room_choices[course].append(room)

    teacher_choices = defaultdict(list)
    for row in tables.get("teacher_courses", []):
        teacher, course = _value(row, "รหัสครู"), _value(row, "คีย์รายวิชา")
        if teacher not in teachers:
            issues.append(Issue("error", "teacher_courses", row.get("_row", 1), f"ไม่พบครูรหัส {teacher}"))
        if course not in courses:
            issues.append(Issue("error", "teacher_courses", row.get("_row", 1), f"ไม่พบรายวิชา {course}"))
        if teacher and teacher not in teacher_choices[(course, _value(row, "แผนที่สอนได้"))]:
            teacher_choices[(course, _value(row, "แผนที่สอนได้"))].append(teacher)

    sections: dict[str, Section] = {}
    blocks: dict[str, Block] = {}
    group_hours = defaultdict(int)
    group_activity = set()
    study_rows = tables.get("study_plans", [])
    plans = {_value(row, "แผ่นงานแผนการเรียน") for row in study_rows}
    for group_id, group in groups.items():
        if group.plan not in plans:
            issues.append(Issue("error", "student_groups", group_rows[group_id].get("_row", 1), f"ไม่พบแผนการเรียน {group.plan}"))
        if group.activity_room and group.activity_room not in rooms:
            issues.append(Issue("error", "student_groups", group_rows[group_id].get("_row", 1),
                                f"ไม่พบห้องพื้นที่กิจกรรม {group.activity_room}"))

    for row in study_rows:
        plan = _value(row, "แผ่นงานแผนการเรียน")
        course_key = _value(row, "คีย์รายวิชา")
        row_num = row.get("_row", 1)
        if course_key not in courses:
            issues.append(Issue("error", "study_plans", row_num, f"ไม่พบรายวิชารหัส {course_key}"))
            continue
        theory = _integer(row, "ทฤษฎี (ชม./สัปดาห์)", "study_plans", issues, row_number=row_num)
        practice = _integer(row, "ปฏิบัติ (ชม./สัปดาห์)", "study_plans", issues, row_number=row_num)
        hours = theory + practice
        course = courses[course_key]
        is_activity = course.category == ACTIVITY_CATEGORY
        if hours == 0:
            issues.append(Issue("error", "study_plans", row_num, "วิชาต้องมีชั่วโมงเรียนอย่างน้อย 1 ชั่วโมงต่อสัปดาห์"))
            continue
        if hours > MAX_BLOCK_HOURS:
            issues.append(Issue("error", "study_plans", row_num,
                                f"วิชา {course.name} มี {hours} ชม./สัปดาห์ เกินที่ระบบรองรับ (สูงสุด {MAX_BLOCK_HOURS})"))
            continue
        if is_activity and hours != ACTIVITY_HOURS:
            issues.append(Issue("error", "study_plans", row_num, f"วิชากิจกรรม {course.name} ต้องมี {ACTIVITY_HOURS} ชม./สัปดาห์"))
        for group_id, group in groups.items():
            if group.plan != plan:
                continue
            section_id = f"{group_id}-{course_key}"
            if section_id in sections:
                issues.append(Issue("error", "study_plans", row_num, f"กลุ่ม {group_id} มีรายวิชา {course_key} ซ้ำในแผน"))
                continue
            group_hours[group_id] += hours
            if is_activity:
                group_activity.add(group_id)
            allowed_teachers = []
            for (key, taught_plans), ids in teacher_choices.items():
                if key == course_key and (not taught_plans or plan in _csv_list(taught_plans)):
                    allowed_teachers.extend(ids)
            allowed_teachers = tuple(dict.fromkeys(allowed_teachers))
            if not allowed_teachers:
                issues.append(Issue("error", "study_plans", row_num, f"วิชา {course.name} ในแผน {plan} ไม่มีครูที่สอนได้"))
            allowed_rooms = [rid for rid in room_choices.get(course_key, []) if rid in rooms and rooms[rid].capacity >= group.size]
            if not allowed_rooms:
                issues.append(Issue("error", "study_plans", row_num, f"วิชา {course.name} ไม่มีห้องที่รองรับผู้เรียน {group.size} คน"))
            if is_activity and group.activity_room in allowed_rooms:
                allowed_rooms = [group.activity_room]
            elif is_activity:
                issues.append(Issue("warning", "study_plans", row_num, f"พื้นที่กิจกรรมของกลุ่ม {group_id} ใช้ไม่ได้กับวิชา {course.name} จึงเลือกห้องอื่นที่รองรับแทน"))
            locked = None
            lock_rows = [lock for lock in tables.get("teacher_locks", [])
                         if _value(lock, "รหัสกลุ่มเรียน") == group_id and _value(lock, "คีย์รายวิชา") == course_key]
            if len(lock_rows) > 1:
                issues.append(Issue("error", "teacher_locks", lock_rows[1].get("_row", 1), f"ล็อกครูของกลุ่ม {group_id} วิชา {course_key} ซ้ำ"))
            if lock_rows:
                lock = lock_rows[0]
                locked = _value(lock, "รหัสครู")
                if locked not in teachers:
                    issues.append(Issue("error", "teacher_locks", lock.get("_row", 1), f"ไม่พบครูรหัส {locked}"))
                    locked = None
                else:
                    plan_qualified = any(key == course_key and teacher_id == locked and
                                         (not taught_plan or plan in _csv_list(taught_plan))
                                         for (key, taught_plan), ids in teacher_choices.items() for teacher_id in ids)
                    if not plan_qualified:
                        issues.append(Issue("warning", "teacher_locks", lock.get("_row", 1), f"ครูที่ล็อกไว้ไม่อยู่ในรายชื่อผู้สอนวิชา {course_key} ของแผน {plan} แต่ระบบจะล็อกตามที่ระบุ"))
                    else:
                        allowed_teachers = (locked,)
            sections[section_id] = Section(section_id, group_id, course_key, hours, is_activity,
                                           allowed_teachers, tuple(allowed_rooms), locked)
            if hours <= MAX_BLOCK_HOURS:
                try:
                    for index, length in enumerate(split_hours(hours), 1):
                        block_id = f"{section_id}-{index}"
                        blocks[block_id] = Block(block_id, section_id, length, index)
                except ValueError:
                    pass

    for group_id, total in group_hours.items():
        limit = MAX_ACTIVITY_GROUP_HOURS if group_id in group_activity else MAX_GROUP_HOURS
        if total > limit:
            issues.append(Issue("error", "student_groups", group_rows[group_id].get("_row", 1),
                                f"กลุ่ม {group_id} มีชั่วโมงเรียน {total} ชม. แต่มีช่องเรียนได้ {limit} ชม."))

    lock_table = tables.get("teacher_locks", [])
    for row in lock_table:
        group_id, course_key = _value(row, "รหัสกลุ่มเรียน"), _value(row, "คีย์รายวิชา")
        if group_id not in groups:
            issues.append(Issue("error", "teacher_locks", row.get("_row", 1), f"ไม่พบกลุ่มเรียน {group_id}"))
        elif course_key not in courses or f"{group_id}-{course_key}" not in sections:
            issues.append(Issue("error", "teacher_locks", row.get("_row", 1), f"วิชา {course_key} ไม่อยู่ในแผนของกลุ่ม {group_id}"))

    activity_locks = defaultdict(list)
    for section in sections.values():
        if section.is_activity and section.locked_teacher:
            lock = next((row for row in lock_table
                         if _value(row, "รหัสกลุ่มเรียน") == section.group_id
                         and _value(row, "คีย์รายวิชา") == section.course_key), {})
            activity_locks[section.locked_teacher].append((section, lock.get("_row", 1)))
    for teacher_id, locked_sections in activity_locks.items():
        if len(locked_sections) > 1:
            for _, row_num in locked_sections[1:]:
                issues.append(Issue("error", "teacher_locks", row_num,
                                    f"ครูรหัส {teacher_id} ถูกล็อกให้สอนกิจกรรมพร้อมกันวันพุธคาบ 6–7"))

    forced_load = defaultdict(int)
    for section in sections.values():
        if section.locked_teacher:
            forced_load[section.locked_teacher] += section.hours
        elif len(section.teachers) == 1:
            forced_load[section.teachers[0]] += section.hours
    for teacher_id, hours in forced_load.items():
        if hours > MAX_TEACHER_HOURS:
            issue_row = next((row.get("_row", 1) for row in tables.get("teacher_courses", [])
                              if _value(row, "รหัสครู") == teacher_id), 1)
            issues.append(Issue("error", "teacher_courses", issue_row,
                                f"ครูรหัส {teacher_id} มีชั่วโมงที่ต้องสอน {hours} ชม. เกิน {MAX_TEACHER_HOURS} ชม./สัปดาห์"))

    for department in {teacher.department for teacher in teachers.values()}:
        activity_sections = [section for section in sections.values() if section.is_activity and groups[section.group_id].major == department]
        eligible = {teacher_id for section in activity_sections
                    for teacher_id in (*section.teachers, section.locked_teacher)
                    if teacher_id and teacher_id in teachers}
        if len(activity_sections) > len(eligible):
            row_num = next((row.get("_row", 1) for row in study_rows
                            if _value(row, "คีย์รายวิชา") in {section.course_key for section in activity_sections}), 1)
            issues.append(Issue("error", "study_plans", row_num,
                                f"แผนก {department} ต้องใช้ครูคุมกิจกรรม {len(activity_sections)} คน แต่มีครูที่สอนได้ {len(eligible)} คน"))

    settings = {key: _value(row, "value") for key, row in records("settings", "key").items()}
    study_first = next(iter(study_rows), {})
    semesters = {_value(row, "ภาคเรียน") for row in study_rows if _value(row, "ภาคเรียน")}
    years = {_value(row, "ปีการศึกษา") for row in study_rows if _value(row, "ปีการศึกษา")}
    if len(semesters) > 1:
        issues.append(Issue("warning", "study_plans", 2, "ข้อมูลมีหลายภาคเรียน หัวรายงานจะใช้ค่าจากแถวแรก"))
    if len(years) > 1:
        issues.append(Issue("warning", "study_plans", 2, "ข้อมูลมีหลายปีการศึกษา หัวรายงานจะใช้ค่าจากแถวแรก"))

    summary = {"groups": len(groups), "teachers": len(teachers), "rooms": len(rooms), "courses": len(courses),
               "sections": len(sections), "total_hours": sum(section.hours for section in sections.values()),
               "locks": len(lock_table)}
    if any(issue.level == "error" for issue in issues):
        return None, issues, summary
    dataset = Dataset(settings.get("college_name") or DEFAULT_COLLEGE_NAME, _value(study_first, "ภาคเรียน"),
                      _value(study_first, "ปีการศึกษา"), courses, rooms, groups, teachers, sections, blocks)
    return dataset, issues, summary

