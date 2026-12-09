"""Generate QA edge-case workbooks into qa/datasets/ plus their README. Needs openpyxl."""
import copy
from pathlib import Path

import openpyxl

OUT = Path(__file__).parent / "datasets"
DAYS = "จันทร์,อังคาร,พุธ,พฤหัสบดี,ศุกร์"
ORDER = ["settings", "periods", "teachers", "classes", "rooms", "subjects", "assignments"]

# 6 teach periods a day (1,2,4,5,7,8) x 5 days = 30 slots per class.
BASE = {
    "settings": [["key", "value"], ["school_name", "โรงเรียนทดสอบวิทยา"], ["semester", "2/2569"], ["days", DAYS]],
    "periods": [["period", "start_time", "end_time", "type"],
                [1, "08:30", "09:20", "teach"], [2, "09:20", "10:10", "teach"], [3, "10:10", "10:25", "break"],
                [4, "10:25", "11:15", "teach"], [5, "11:15", "12:05", "teach"], [6, "12:05", "13:00", "lunch"],
                [7, "13:00", "13:50", "teach"], [8, "13:50", "14:40", "teach"]],
    "teachers": [["teacher_id", "name", "max_periods_per_day", "unavailable"],
                 ["T01", "ครูสมชาย", 5, "จันทร์:1-2"], ["T02", "ครูสมหญิง", None, "ศุกร์:7"],
                 ["T03", "ครูวิชัย", None, None]],
    "classes": [["class_id", "name", "homeroom_room_id"], ["M1-1", "ม.1/1", "R101"], ["M1-2", "ม.1/2", "R102"]],
    "rooms": [["room_id", "name", "room_type"], ["R101", "ห้อง 101", "normal"], ["R102", "ห้อง 102", "normal"],
              ["LAB1", "ห้องวิทยาศาสตร์", "science_lab"]],
    "subjects": [["subject_id", "name", "room_type"], ["TH", "ภาษาไทย", "normal"], ["MA", "คณิตศาสตร์", "normal"],
                 ["SC", "วิทยาศาสตร์", "science_lab"]],
    "assignments": [["class_id", "subject_id", "teacher_id", "periods_per_week", "max_per_day", "block_size", "room_id"],
                    ["M1-1", "TH", "T01", 4, 1, 1, None], ["M1-1", "MA", "T02", 4, 2, 1, None],
                    ["M1-1", "SC", "T03", 4, 2, 2, "LAB1"], ["M1-2", "TH", "T01", 4, 1, 1, None],
                    ["M1-2", "MA", "T02", 4, 2, 1, None], ["M1-2", "SC", "T03", 4, 2, 2, "LAB1"]],
}

NOTES = []  # (filename, expected)


def base():
    return copy.deepcopy(BASE)


def save(name, data, expected):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for sheet in [s for s in ORDER if s in data] + [s for s in data if s not in ORDER]:
        ws = wb.create_sheet(sheet)
        for row in data[sheet]:
            ws.append(row)
    wb.save(OUT / name)
    NOTES.append((name, expected))


def raw(name, content, expected):
    (OUT / name).write_bytes(content)
    NOTES.append((name, expected))


def variant(name, expected, mutate):
    d = base()
    mutate(d)
    save(name, d, expected)


def setc(sheet, excel_row, col, value):
    """Set one cell by Excel row number and column name."""
    def f(d):
        d[sheet][excel_row - 1][d[sheet][0].index(col)] = value
    return f


def add(sheet, *new_rows):
    def f(d):
        d[sheet].extend(list(r) for r in new_rows)
    return f


def replace(sheet, body):
    def f(d):
        d[sheet] = [d[sheet][0]] + body
    return f


def chain(*fs):
    def f(d):
        for g in fs:
            g(d)
    return f


def err(sheet, row, why):
    at = f"{sheet} row {row}" if row else sheet
    return f"upload: ok=false, Thai error at {at}: {why}"


def infeasible(why):
    return (f"{why} Expect: Thai explanation, either an upload error or solve status=infeasible; "
            "no entries, no crash")


def main():
    OUT.mkdir(exist_ok=True)

    # --- valid files
    save("01_tiny_valid.xlsx", base(),
         "VALID: ok=true, 0 errors; 3 teachers, 2 classes, 3 rooms, 3 subjects, 6 assignments, total_periods 24; "
         "solve optimal/feasible, checker PASS")

    d = base()
    d["settings"][1][1] = "โรงเรียนเฉลิมพระเกียรติสมเด็จพระศรีนครินทร์ ร้อยเอ็ด (ผู้ใหญ่ใฝ่รู้) น้ำใจดีวิทยาคม"
    d["teachers"][1][1] = "ครูปิ่นแก้ว ณ ป่าตึงห้วยน้ำเย็นเจริญรุ่งเรืองยิ่งใหญ่ไพบูลย์"
    d["teachers"][2][1] = "ว่าที่ร้อยตรีหญิง ดร.กฤษฎิ์ฐิติพร ปู่ฟ้าผึ้งน้อย"
    d["teachers"][3][1] = "ครูน้ำอ้อย ชื่นจิตต์ (ฝึกสอน)"
    d["classes"][1][1] = "ชั้นมัธยมศึกษาปีที่ 1/1 ห้องเรียนพิเศษวิทยาศาสตร์"
    d["subjects"][1][1] = "ภาษาไทยเพื่อการสื่อสารและวรรณคดีวิจักษ์ ชั้นต้น"
    d["subjects"][3][1] = "วิทยาศาสตร์และเทคโนโลยี (ปฏิบัติการ)"
    d["rooms"][3][1] = "ห้องปฏิบัติการวิทยาศาสตร์ อาคารเฉลิมพระเกียรติ ชั้น ๒"
    save("02_thai_long_names.xlsx", d,
         "VALID: solves; UI and PDF show every name with correct vowels/tone marks, long text wraps or shrinks, "
         "never overlaps or leaves its cell")

    d = base()
    for s in ("teachers", "classes", "assignments"):
        d[s].insert(2, [None] * len(d[s][0]))
        d[s].append([None] * len(d[s][0]))
        d[s].append(["   "] + [None] * (len(d[s][0]) - 1))
    save("03_blank_rows.xlsx", d,
         "VALID: blank and space-only rows ignored; same summary as 01 (3 teachers, 2 classes, 6 assignments, 24 periods)")

    bad = copy.deepcopy(d)
    bad["assignments"][-3] = ["M1-1", "TH", "T99", 1, 1, 1, None]
    row = len(bad["assignments"]) - 2
    save("04_blank_rows_then_error.xlsx", bad,
         err("assignments", row, f"unknown teacher T99 (reported row must be the real Excel row {row})"))

    variant("05_odd_double_period.xlsx",
            "VALID by QA reading (spec silent): SC 3 periods with block_size 2 = one double + one single; "
            "if rejected, it needs a clear Thai message",
            chain(setc("assignments", 4, "periods_per_week", 3), setc("assignments", 7, "periods_per_week", 3)))

    variant("06_optional_blank.xlsx",
            "VALID: empty max_per_day/block_size/homeroom/subject room_type use defaults (2, 1, any normal room, normal)",
            chain(setc("classes", 2, "homeroom_room_id", None), setc("subjects", 2, "room_type", None),
                  setc("assignments", 3, "max_per_day", None), setc("assignments", 3, "block_size", None)))

    # --- structure errors
    variant("10_missing_sheet.xlsx", err("rooms", None, "sheet 'rooms' is missing"), lambda d: d.pop("rooms"))
    variant("11_misspelled_column.xlsx", err("assignments", 1, "column periods_per_week missing (found periods_per_weak)"),
            lambda d: d["assignments"][0].__setitem__(3, "periods_per_weak"))
    variant("12_missing_column.xlsx", err("teachers", 1, "column teacher_id missing"),
            lambda d: d.__setitem__("teachers", [r[1:] for r in d["teachers"]]))
    variant("13_missing_setting_days.xlsx", err("settings", None, "key 'days' is missing"),
            lambda d: d["settings"].pop(3))
    save("14_header_only.xlsx", {k: [v[0]] for k, v in BASE.items()},
         "upload: ok=false, Thai errors that the sheets have no data; no crash, no divide-by-zero")
    wb = openpyxl.Workbook()
    wb.save(OUT / "15_empty_workbook.xlsx")
    NOTES.append(("15_empty_workbook.xlsx", "ok=false or HTTP 4xx: Thai message listing the missing sheets"))
    raw("16_text_renamed.xlsx", "นี่คือไฟล์ข้อความ ไม่ใช่ Excel\n".encode("utf-8"),
        "HTTP 4xx with Thai detail 'not a valid .xlsx'; no stack trace")
    raw("17_zero_bytes.xlsx", b"", "HTTP 4xx with Thai detail; no stack trace")
    raw("18_over_5mb.xlsx", b"PK\x03\x04" + b"0" * (5 * 1024 * 1024 + 10),
        "HTTP 4xx (413 or 400) with Thai detail saying the limit is 5 MB")

    # --- value errors
    variant("20_duplicate_teacher_id.xlsx", err("teachers", 5, "duplicate teacher_id T01"),
            add("teachers", ["T01", "ครูซ้ำ", None, None]))
    variant("21_duplicate_class_id.xlsx", err("classes", 4, "duplicate class_id M1-1"),
            add("classes", ["M1-1", "ม.1/1 ซ้ำ", None]))
    variant("22_duplicate_room_id.xlsx", err("rooms", 5, "duplicate room_id R101"),
            add("rooms", ["R101", "ห้องซ้ำ", "normal"]))
    variant("23_duplicate_subject_id.xlsx", err("subjects", 5, "duplicate subject_id TH"),
            add("subjects", ["TH", "วิชาซ้ำ", "normal"]))
    variant("24_unknown_teacher.xlsx", err("assignments", 2, "unknown teacher_id T99"), setc("assignments", 2, "teacher_id", "T99"))
    variant("25_unknown_class.xlsx", err("assignments", 2, "unknown class_id M9-9"), setc("assignments", 2, "class_id", "M9-9"))
    variant("26_unknown_subject.xlsx", err("assignments", 2, "unknown subject_id XX"), setc("assignments", 2, "subject_id", "XX"))
    variant("27_unknown_room.xlsx", err("assignments", 4, "unknown room_id LAB9"), setc("assignments", 4, "room_id", "LAB9"))
    variant("28_unknown_homeroom.xlsx", err("classes", 2, "unknown homeroom_room_id R999"),
            setc("classes", 2, "homeroom_room_id", "R999"))
    variant("29_periods_not_number.xlsx", err("assignments", 2, "periods_per_week 'สี่' is not a number"),
            setc("assignments", 2, "periods_per_week", "สี่"))
    variant("30_periods_negative.xlsx", err("assignments", 2, "periods_per_week must be a positive whole number (-2)"),
            setc("assignments", 2, "periods_per_week", -2))
    variant("31_periods_decimal.xlsx", err("assignments", 2, "periods_per_week 2.5 is not a whole number"),
            setc("assignments", 2, "periods_per_week", 2.5))
    variant("32_bad_block_size.xlsx", err("assignments", 2, "block_size must be 1 or 2 (got 3)"),
            setc("assignments", 2, "block_size", 3))
    variant("33_bad_unavailable_format.xlsx", err("teachers", 2, "unavailable 'จันทร์ 1-2' has the wrong format"),
            setc("teachers", 2, "unavailable", "จันทร์ 1-2"))
    variant("34_unavailable_unknown_day.xlsx", err("teachers", 2, "day 'จันทรื' is not in settings.days (error or warning)"),
            setc("teachers", 2, "unavailable", "จันทรื:1"))
    variant("35_unavailable_reversed_range.xlsx", err("teachers", 2, "range 5-1 is reversed (error or warning, never silently ignored)"),
            setc("teachers", 2, "unavailable", "จันทร์:5-1"))
    variant("36_bad_period_type.xlsx", err("periods", 2, "type 'study' must be teach/break/lunch"),
            setc("periods", 2, "type", "study"))

    # --- infeasible
    eight = [["M1-1", "TH", "T01", 8, 2, 1, None], ["M1-1", "MA", "T01", 8, 2, 1, None],
             ["M1-2", "TH", "T01", 8, 2, 1, None], ["M1-2", "MA", "T01", 8, 2, 1, None]]
    variant("40_teacher_overloaded.xlsx", infeasible("T01 has 32 periods but only 30 slots (28 with unavailable)."),
            chain(setc("teachers", 2, "max_periods_per_day", None), replace("assignments", eight)))
    variant("41_teacher_daily_cap.xlsx", infeasible("T01 has 8 periods but max_periods_per_day 1 x 5 days = 5."),
            setc("teachers", 2, "max_periods_per_day", 1))
    variant("42_class_overloaded.xlsx", infeasible("Class M1-1 needs 31 periods, only 30 teach slots."),
            replace("assignments", [["M1-1", "TH", "T01", 11, 3, 1, None], ["M1-1", "MA", "T02", 10, 2, 1, None],
                                    ["M1-1", "MA", "T03", 10, 2, 1, None]]))
    variant("43_room_type_missing.xlsx", infeasible("Subject SC needs 'computer' rooms and no such room exists."),
            chain(setc("subjects", 4, "room_type", "computer"), setc("assignments", 4, "room_id", None),
                  setc("assignments", 7, "room_id", None)))
    variant("44_fixed_room_wrong_type.xlsx", infeasible("SC (science_lab) is fixed to normal room R101."),
            setc("assignments", 4, "room_id", "R101"))
    d = base()
    d["periods"] = [d["periods"][0]] + [
        [i, f"{7 + i:02d}:00", f"{7 + i:02d}:50", "teach" if i % 2 else "break"] for i in range(1, 12)]
    save("45_impossible_double.xlsx", d, infeasible("block_size 2 but no two teach periods are adjacent."))
    variant("46_max_per_day_too_small.xlsx", infeasible("TH needs 6 periods but max_per_day 1 x 5 days = 5."),
            setc("assignments", 2, "periods_per_week", 6))
    variant("47_block_exceeds_max_per_day.xlsx", infeasible("block_size 2 with max_per_day 1."),
            setc("assignments", 4, "max_per_day", 1))
    variant("48_lab_overbooked.xlsx", infeasible("One lab has 30 slots but SC needs 16+16=32 periods."),
            replace("assignments", [["M1-1", "SC", "T02", 16, 4, 2, None], ["M1-2", "SC", "T03", 16, 4, 2, None]]))
    only_mon1 = "จันทร์:2-8;อังคาร:1-8;พุธ:1-8;พฤหัสบดี:1-8;ศุกร์:1-8"
    variant("49_hidden_conflict.xlsx",
            infeasible("T01 and T02 are both free only Monday period 1 and both must teach M1-1 once "
                       "(passes simple counting checks, the solver must detect it)."),
            chain(setc("teachers", 2, "unavailable", only_mon1), setc("teachers", 3, "unavailable", only_mon1),
                  replace("assignments", [["M1-1", "TH", "T01", 1, 1, 1, None], ["M1-1", "MA", "T02", 1, 1, 1, None]])))

    # --- cloud safety limits (spec 9a): one over each cap
    variant("50_over_200_classes.xlsx", "ok=false or HTTP 4xx: Thai message, max 200 classes (file has 201)",
            add("classes", *[[f"X{i}", f"ห้อง {i}", None] for i in range(199)]))
    variant("51_over_500_teachers.xlsx", "ok=false or HTTP 4xx: Thai message, max 500 teachers (file has 501)",
            add("teachers", *[[f"X{i}", f"ครู {i}", None, None] for i in range(498)]))
    variant("52_over_5000_assignments.xlsx",
            "ok=false or HTTP 4xx: Thai message, max 5000 assignment rows (file has 5001), answered quickly",
            add("assignments", *[["M1-1", "TH", "T01", 1, 1, 1, None]] * 4995))

    lines = ["# QA datasets", "", "Regenerate with `python qa/make_datasets.py`. Row numbers are Excel row numbers.",
             "Base layout: 5 days, teach periods 1,2,4,5,7,8 (3 = break, 6 = lunch).", "",
             "| File | Expected result |", "|---|---|"]
    lines += [f"| `{n}` | {e.replace('|', '/')} |" for n, e in NOTES]
    (OUT / "README.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(NOTES)} datasets written to {OUT}")


if __name__ == "__main__":
    main()
