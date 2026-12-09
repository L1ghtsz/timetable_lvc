"""Thai timetable PDFs using Sarabun shaping, coloured like the web timetable."""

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
# Same blue-pink palette as the web (web/src/style.css): blue headings, light blue/pink cells.
INK, INK_DARK, INK_ACTIVE, INK_SOFT = (27, 111, 181), (18, 74, 124), (18, 74, 124), (228, 240, 250)
PINK, PINK_TEXT = (192, 48, 110), (157, 42, 94)
TEXT, GRID, ZEBRA, BREAK, WHITE = (75, 82, 96), (203, 218, 235), (243, 248, 254), (252, 238, 245), (255, 255, 255)
BLOCK, ACTIVITY, ACTIVITY_ACCENT, ACTIVITY_TEXT = (226, 237, 248), (236, 253, 245), (5, 150, 105), (6, 95, 70)
DAY_STRIPES = ((234, 179, 8), (236, 72, 153), (22, 163, 74), (124, 92, 170), (58, 124, 165))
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
    # Blue band with the college name centred, pink edge like the web's selected menu.
    pdf.set_fill_color(*INK)
    pdf.rect(LEFT, 7, RIGHT - LEFT, 10, style="F")
    pdf.set_fill_color(*PINK)
    pdf.rect(LEFT, 17, RIGHT - LEFT, 0.8, style="F")
    pdf.set_text_color(*WHITE)
    pdf.set_font("Sarabun", "B", 13)
    college = wrap_and_truncate(pdf, _college_name(result), RIGHT - LEFT - 8, 1)[0]
    pdf.text((LEFT + RIGHT - pdf.get_string_width(college)) / 2, 13.8, college)
    # Title and term below the band.
    pdf.set_text_color(*INK_DARK)
    pdf.set_font("Sarabun", "B", 16)
    title_line = wrap_and_truncate(pdf, title, RIGHT - LEFT, 1)[0]
    pdf.text(LEFT, 24.5, title_line)
    pdf.set_font("Sarabun", "", 9.5)
    pdf.set_text_color(*TEXT)
    pdf.text(LEFT, 31.2, _term_label(result))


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
    # Blue header row with white bold text: headings read apart from the data cells.
    pdf.set_fill_color(*INK)
    pdf.rect(LEFT, header_y, RIGHT - LEFT, HEADER_HEIGHT, style="F")
    pdf.set_text_color(*WHITE)
    for index, (kind, width, period) in enumerate(cols):
        x = x_positions[index]
        if kind == "day":
            pdf.set_fill_color(*INK_DARK)
            pdf.rect(x, header_y, width, HEADER_HEIGHT, style="F")
            pdf.set_font("Sarabun", "B", 10)
            pdf.text(x + (width - pdf.get_string_width("วัน")) / 2, header_y + 9.8, "วัน")
        elif kind == "lunch":
            pdf.set_fill_color(*INK_ACTIVE)
            pdf.rect(x, header_y, width, HEADER_HEIGHT, style="F")
            pdf.set_font("Sarabun", "B", 7)
            pdf.text(x + (width - pdf.get_string_width("พักเที่ยง")) / 2, header_y + 7, "พักเที่ยง")
            pdf.set_font("Sarabun", "", 6.5)
            pdf.text(x + (width - pdf.get_string_width("12–13")) / 2, header_y + 11.5, "12–13")
        else:
            start_hour = 8 + period - 1 if period <= 4 else 13 + period - 5
            label, hours = f"คาบ {period}", f"{start_hour:02d}:00–{start_hour + 1:02d}:00"
            pdf.set_font("Sarabun", "B", 10)
            pdf.text(x + (width - pdf.get_string_width(label)) / 2, header_y + 7, label)
            pdf.set_font("Sarabun", "", 7)
            pdf.text(x + (width - pdf.get_string_width(hours)) / 2, header_y + 12, hours)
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
        if row % 2:  # zebra rows: white / light blue
            pdf.set_fill_color(*ZEBRA)
            pdf.rect(LEFT + DAY_WIDTH, y, RIGHT - LEFT - DAY_WIDTH, DAY_HEIGHT, style="F")
        pdf.set_fill_color(*INK_SOFT)
        pdf.rect(LEFT, y, DAY_WIDTH, DAY_HEIGHT, style="F")
        pdf.set_fill_color(*DAY_STRIPES[row % len(DAY_STRIPES)])
        pdf.rect(LEFT, y, 1.8, DAY_HEIGHT, style="F")
        pdf.set_font("Sarabun", "B", 11)
        pdf.set_text_color(*INK_DARK)
        pdf.text(LEFT + 1.8 + (DAY_WIDTH - 1.8 - pdf.get_string_width(day)) / 2, y + 14, day)
        lunch_x = x_positions[5]
        pdf.set_fill_color(*BREAK)
        pdf.rect(lunch_x, y, LUNCH_WIDTH, DAY_HEIGHT, style="F")
        pdf.set_font("Sarabun", "B", 7)
        pdf.set_text_color(*PINK_TEXT)
        pdf.text(lunch_x + (LUNCH_WIDTH - pdf.get_string_width("พักเที่ยง")) / 2, y + 14, "พักเที่ยง")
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
        # Fill the whole cell span, same size as the empty grid cells.
        x = period_x[start]
        width = TEACH_WIDTH * length
        activity = bool(entry.get("is_activity"))
        pdf.set_fill_color(*(ACTIVITY if activity else BLOCK))
        pdf.set_draw_color(*GRID)
        pdf.set_line_width(0.1)
        pdf.rect(x, y, width, DAY_HEIGHT, style="DF")
        pdf.set_fill_color(*(ACTIVITY_ACCENT if activity else INK))
        pdf.rect(x, y, 1.2, DAY_HEIGHT, style="F")
        x += 0.8
        lines = _entry_lines(result, entry, view)
        drawn = 0
        for line_index, text in enumerate(lines):
            subject = line_index == 0
            font_size = 7.0 if subject else 6.1
            pdf.set_font("Sarabun", "B" if subject else "", font_size)
            pdf.set_text_color(*((ACTIVITY_TEXT if activity else INK_DARK) if subject else TEXT))
            max_lines = 3 if subject else (2 if text.startswith("กลุ่ม:") else 1)
            wrapped = wrap_and_truncate(pdf, text, width - 3, max_lines)
            for line in wrapped:
                baseline = y + 5.1 + drawn * 3.5
                if baseline > y + DAY_HEIGHT - 1.4:
                    break
                pdf.text(x + 1.5, baseline, line)
                drawn += 1

    total = sum(int(entry.get("length", 0)) for entry in entries)
    total_label = f"รวม {total} ชม./สัปดาห์"
    pdf.set_font("Sarabun", "B", 9)
    pdf.set_text_color(*INK)
    pdf.text(LEFT, 184, total_label)
    pdf.set_font("Sarabun", "", 8)
    pdf.set_text_color(*TEXT)
    pdf.text(LEFT + pdf.get_string_width(total_label) + 3, 184, "· แสดงก้อนคาบต่อเนื่องเป็นช่องเดียว")
    pdf.set_draw_color(*GRID)
    pdf.set_line_width(0.1)
    pdf.line(LEFT, 189, RIGHT, 189)
    today = date.today()
    footer_date = f"จัดทำเมื่อวันที่ {today.day} {MONTHS_TH[today.month - 1]} {today.year + 543}"
    pdf.set_font("Sarabun", "", 8.2)
    pdf.set_text_color(*TEXT)
    pdf.text(LEFT, 195, footer_date)
    pdf.text(112, 195, wrap_and_truncate(pdf, f"{_college_name(result)} · {_term_label(result)}", RIGHT - 30 - 112, 1)[0])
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

