"""Thai timetable PDFs using Sarabun shaping and grayscale-safe lines."""

from datetime import date
from pathlib import Path
import re

from fpdf import FPDF

from engine.timetable.model import DEFAULT_COLLEGE_NAME


MONTHS_TH = ("มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
             "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม")
PAGE_WIDTH, PAGE_HEIGHT = 297, 210
LEFT, RIGHT, TABLE_TOP = 12, 285, 34.5
DAY_WIDTH, LUNCH_WIDTH, HEADER_HEIGHT, DAY_HEIGHT = 24, 11.5, 16, 25.0
TEACH_WIDTH = (RIGHT - LEFT - DAY_WIDTH - LUNCH_WIDTH) / 8
INK, TEXT, GRID, LIGHT, BREAK = (31, 41, 55), (55, 65, 81), (156, 163, 175), (243, 244, 246), (229, 231, 235)
THAI_MARKS = set("\u0e31\u0e34\u0e35\u0e36\u0e37\u0e38\u0e39\u0e3a\u0e47\u0e48\u0e49\u0e4a\u0e4b\u0e4c\u0e4d\u0e4e")


def _width(pdf, text):
    return pdf.get_string_width(text)


def _college_name(result):
    return str(result.get("college_name") or "").strip() or DEFAULT_COLLEGE_NAME


def _term_label(result):
    semester = str(result.get("semester") or "-")
    year = str(result.get("year") or "")
    return f"ภาคเรียนที่ {semester}/{year}".rstrip("/")


def wrap_and_truncate(pdf, text: str, max_width_mm: float, max_lines: int) -> list[str]:
    units = []
    for part in re.findall(r"\([^)]*\)|[ก-๙]+\.\d+|[A-Za-z0-9._-]+|.", str(text)):
        units.extend([part] if len(part) == 1 or _width(pdf, part) <= max_width_mm else list(part))
    lines = []
    line = ""
    for unit in units:
        candidate = line + unit
        if line and unit not in THAI_MARKS and _width(pdf, candidate) > max_width_mm:
            lines.append(line.rstrip())
            line = unit.lstrip() if unit not in THAI_MARKS else line + unit
        else:
            line = candidate
    if line or not lines:
        lines.append(line.rstrip())
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        last = lines[-1].rstrip()
        while last and _width(pdf, last + "…") > max_width_mm:
            last = last[:-1]
            while last and last[-1] in THAI_MARKS:
                last = last[:-1]
        lines[-1] = last + "…"
    return lines


def _natural(value):
    return [int(part) if part.isdigit() else part.casefold() for part in re.split(r"(\d+)", value)]


def _period_columns():
    cols = [("day", DAY_WIDTH, None)]
    for period in range(1, 9):
        if period == 5:
            cols.append(("lunch", LUNCH_WIDTH, None))
        cols.append(("teach", TEACH_WIDTH, period))
    return cols


def _draw_header(pdf, result, view, title):
    pdf.set_text_color(*INK)
    pdf.set_font("Sarabun", "B", 13)
    pdf.text(LEFT, 16.5, _college_name(result))
    badge = {"group": "ตารางเรียนประจำกลุ่ม", "teacher": "ตารางสอนประจำครู", "room": "ตารางการใช้ห้อง"}[view]
    badge_w = pdf.get_string_width(badge) + 8
    pdf.set_fill_color(*LIGHT)
    pdf.set_draw_color(*TEXT)
    pdf.rect(RIGHT - badge_w, 12, badge_w, 6.5, style="DF")
    pdf.set_font("Sarabun", "B", 9.5)
    pdf.text(RIGHT - badge_w + 4, 16.5, badge)
    pdf.set_font("Sarabun", "B", 15)
    title_line = wrap_and_truncate(pdf, title, RIGHT - LEFT - 100, 1)[0]
    pdf.text(LEFT, 23.8, title_line)
    pdf.set_font("Sarabun", "", 9.5)
    pdf.set_text_color(*TEXT)
    pdf.text(LEFT, 30.8, _term_label(result))
    pdf.set_draw_color(*INK)
    pdf.set_line_width(0.22)
    pdf.line(LEFT, 32.8, RIGHT, 32.8)


def _entry_lines(result, entry, view):
    courses = result.get("courses", {})
    teachers = result.get("teachers", {})
    groups = result.get("groups", {})
    rooms = result.get("rooms", {})
    subject = f"{courses.get(entry.get('course_key'), entry.get('course_key', ''))} ({entry.get('course_key', '')})"
    if view == "group":
        return [subject, f"ครู: {teachers.get(entry.get('teacher_id'), entry.get('teacher_id', ''))}",
                f"ห้อง: {rooms.get(entry.get('room_id'), entry.get('room_id', ''))}"]
    if view == "teacher":
        return [subject, f"กลุ่ม: {groups.get(entry.get('group_id'), entry.get('group_id', ''))}",
                f"ห้อง: {rooms.get(entry.get('room_id'), entry.get('room_id', ''))}"]
    return [subject, f"กลุ่ม: {groups.get(entry.get('group_id'), entry.get('group_id', ''))}",
            f"ครู: {teachers.get(entry.get('teacher_id'), entry.get('teacher_id', ''))}"]


def _page_entities(result, view, identifier, group_ids=None):
    key = {"group": "groups", "teacher": "teachers", "room": "rooms"}[view]
    items = result.get(key, {})
    if group_ids is not None:
        # Same rule as the web picker: the groups themselves, and teachers/rooms that serve them.
        field = {"group": "group_id", "teacher": "teacher_id", "room": "room_id"}[view]
        keep = {e.get(field) for e in result.get("entries", []) if e.get("group_id") in group_ids}
        if view == "group":
            keep = set(group_ids)
        items = {k: v for k, v in items.items() if k in keep}
    if identifier:
        if identifier not in items:
            raise ValueError("ไม่พบรายการที่ต้องการส่งออก")
        return [(identifier, items[identifier])]
    return sorted(items.items(), key=lambda item: _natural(str(item[0])))


def _draw_page(pdf, result, view, identifier, title, page_number, total_pages):
    _draw_header(pdf, result, view, title)
    cols = _period_columns()
    x_positions = [LEFT]
    for _, width, _ in cols:
        x_positions.append(x_positions[-1] + width)
    header_y = TABLE_TOP
    pdf.set_fill_color(*LIGHT)
    pdf.rect(LEFT, header_y, RIGHT - LEFT, HEADER_HEIGHT, style="F")
    pdf.set_font("Sarabun", "B", 8.5)
    pdf.set_text_color(*INK)
    for index, (kind, width, period) in enumerate(cols):
        x = x_positions[index]
        if kind == "day":
            pdf.text(x + 3, header_y + 9.5, "วัน")
        elif kind == "lunch":
            pdf.set_fill_color(*BREAK)
            pdf.rect(x, header_y, width, HEADER_HEIGHT, style="F")
            pdf.set_font("Sarabun", "B", 7)
            pdf.text(x + 1, header_y + 9.5, "พักเที่ยง")
            pdf.set_font("Sarabun", "B", 8.5)
        else:
            start_hour = 8 + period - 1 if period <= 4 else 13 + period - 5
            pdf.set_font("Sarabun", "B", 8.5)
            pdf.text(x + 2, header_y + 6, str(period))
            pdf.set_font("Sarabun", "", 6.5)
            pdf.text(x + 2, header_y + 11, f"{start_hour:02d}:00–{start_hour + 1:02d}:00")
    entries = [entry for entry in result.get("entries", []) if entry.get(f"{view}_id") == identifier]
    row_y = {day: TABLE_TOP + HEADER_HEIGHT + i * DAY_HEIGHT for i, day in enumerate(result.get("days", []))}
    day_numbers = {day: i for i, day in enumerate(result.get("days", []))}
    period_x = {}
    for index, (kind, width, period) in enumerate(cols):
        if kind == "teach":
            period_x[period] = x_positions[index]
    # Draw all grid and background layers first so their lines stay behind entry text.
    table_bottom = TABLE_TOP + HEADER_HEIGHT + len(result.get("days", [])) * DAY_HEIGHT
    for row, day in enumerate(result.get("days", [])):
        y = TABLE_TOP + HEADER_HEIGHT + row * DAY_HEIGHT
        pdf.set_fill_color(*LIGHT)
        pdf.rect(LEFT, y, DAY_WIDTH, DAY_HEIGHT, style="F")
        pdf.set_font("Sarabun", "B", 9)
        pdf.set_text_color(*INK)
        pdf.text(LEFT + 2, y + 14, day)
        lunch_x = x_positions[5]
        pdf.set_fill_color(*BREAK)
        pdf.rect(lunch_x, y, LUNCH_WIDTH, DAY_HEIGHT, style="F")
    pdf.set_draw_color(*GRID)
    pdf.set_line_width(0.12)
    for x in x_positions:
        pdf.line(x, TABLE_TOP, x, table_bottom)
    pdf.line(RIGHT, TABLE_TOP, RIGHT, table_bottom)
    lunch_left, lunch_right = x_positions[5], x_positions[6]
    for row in range(len(result.get("days", [])) + 1):
        y = TABLE_TOP + HEADER_HEIGHT + row * DAY_HEIGHT
        if 0 < row < len(result.get("days", [])):
            pdf.line(LEFT, y, lunch_left, y)
            pdf.line(lunch_right, y, RIGHT, y)
        else:
            pdf.line(LEFT, y, RIGHT, y)
    pdf.set_draw_color(*INK)
    pdf.set_line_width(0.2)
    pdf.rect(LEFT, TABLE_TOP, RIGHT - LEFT, table_bottom - TABLE_TOP)

    for entry in entries:
        day_value = entry.get("day")
        day_num = day_value if isinstance(day_value, int) else day_numbers.get(day_value)
        if day_num is None or day_num >= len(result.get("days", [])):
            continue
        y = row_y[result["days"][day_num]]
        start = int(entry["start_period"])
        length = int(entry["length"])
        x = period_x[start] + 0.6
        width = TEACH_WIDTH * length - 1.2
        pdf.set_fill_color(249, 250, 251) if entry.get("is_activity") else pdf.set_fill_color(255, 255, 255)
        pdf.set_draw_color(*GRID)
        pdf.set_line_width(0.1)
        pdf.rect(x, y + 0.6, width, DAY_HEIGHT - 1.2, style="DF")
        lines = _entry_lines(result, entry, view)
        drawn = 0
        for line_index, text in enumerate(lines):
            subject = line_index == 0
            font_size = 7.0 if subject else 6.1
            pdf.set_font("Sarabun", "B" if subject else "", font_size)
            pdf.set_text_color(*(INK if subject else TEXT))
            max_lines = 3 if subject else (2 if text.startswith("กลุ่ม:") else 1)
            wrapped = wrap_and_truncate(pdf, text, width - 3, max_lines)
            for line in wrapped:
                baseline = y + 5.1 + drawn * 3.5
                if baseline > y + DAY_HEIGHT - 1.4:
                    break
                pdf.text(x + 1.5, baseline, line)
                drawn += 1

    total = sum(int(entry.get("length", 0)) for entry in entries)
    summary = f"รวม {total} ชม./สัปดาห์ · แสดงก้อนคาบต่อเนื่องเป็นช่องเดียว"
    pdf.set_font("Sarabun", "", 8)
    pdf.set_text_color(*TEXT)
    pdf.text(LEFT, 184, wrap_and_truncate(pdf, summary, RIGHT - LEFT, 1)[0])
    pdf.set_draw_color(*GRID)
    pdf.set_line_width(0.1)
    pdf.line(LEFT, 189, RIGHT, 189)
    today = date.today()
    footer_date = f"จัดทำเมื่อวันที่ {today.day} {MONTHS_TH[today.month - 1]} {today.year + 543}"
    pdf.set_font("Sarabun", "", 8.2)
    pdf.set_text_color(*TEXT)
    pdf.text(LEFT, 195, footer_date)
    pdf.text(112, 195, f"{_college_name(result)} · {_term_label(result)}")
    pdf.set_font("Sarabun", "B", 8.2)
    pdf.text(RIGHT - 26, 195, f"หน้า {page_number} / {total_pages}")


def render_pdf(result: dict, view: str, id: str | None, out_path: str, group_ids: set | None = None) -> int:
    if view not in ("group", "teacher", "room", "all"):
        raise ValueError("มุมมอง PDF ไม่ถูกต้อง")
    views = ("group", "teacher", "room") if view == "all" else (view,)
    pages = [(current_view, entity_id, title) for current_view in views
             for entity_id, title in _page_entities(result, current_view, id if current_view == view else None, group_ids)]
    if not pages:
        raise ValueError("ไม่มีรายการตรงกับตัวกรอง")
    pdf = FPDF(orientation="L", unit="mm", format="A4")
    pdf.set_margins(LEFT, 12, PAGE_WIDTH - RIGHT)
    pdf.set_auto_page_break(False)
    fonts = Path(__file__).parents[1] / "fonts"
    pdf.add_font("Sarabun", "", str(fonts / "Sarabun-Regular.ttf"))
    pdf.add_font("Sarabun", "B", str(fonts / "Sarabun-Bold.ttf"))
    pdf.set_text_shaping(True)
    for index, (current_view, entity_id, title) in enumerate(pages, 1):
        pdf.add_page()
        _draw_page(pdf, result, current_view, entity_id, str(title), index, len(pages))
    pdf.output(str(out_path))
    return len(pages)

