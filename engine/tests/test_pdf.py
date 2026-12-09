import json
import subprocess
import sys
from pathlib import Path

from engine.timetable.loader import load_upload
from engine.timetable.pdf import render_pdf, wrap_and_truncate
from engine.timetable.template import write_template
from engine.timetable.validate import build_dataset


def ref_result():
    groups = {f"G{i:02d}": f"กลุ่มตัวอย่าง {i}" for i in range(1, 12)}
    teachers = {f"T{i:02d}": f"ครูตัวอย่าง {i}" for i in range(1, 24)}
    rooms = {f"R{i:02d}": f"ห้อง {i}" for i in range(1, 26)}
    return {
        "college_name": "วิทยาลัยการอาชีพแพร่", "semester": "2", "year": "2569",
        "days": ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์"],
        "periods": [], "groups": groups, "teachers": teachers, "rooms": rooms,
        "courses": {"C1": "ภาษาไทย"},
        "entries": [{"day": "จันทร์", "start_period": 1, "length": 2, "group_id": "G01",
                     "course_key": "C1", "teacher_id": "T01", "room_id": "R01", "is_activity": False}],
    }


def test_pdf_pages(tmp_path):
    result = ref_result()
    assert render_pdf(result, "group", None, str(tmp_path / "g.pdf")) == 11
    assert render_pdf(result, "teacher", None, str(tmp_path / "t.pdf")) == 23
    assert render_pdf(result, "group", "G01", str(tmp_path / "one.pdf")) == 1
    assert render_pdf(result, "all", None, str(tmp_path / "all.pdf")) == 59
    assert (tmp_path / "g.pdf").read_bytes()[:4] == b"%PDF"


def test_pdf_all_limited_to_filtered_groups(tmp_path):
    result = ref_result()
    result["entries"].append({**result["entries"][0], "group_id": "G02", "teacher_id": "T02", "room_id": "R02"})
    # G01 → its teacher T01 and room R01 only: 3 pages, groups first.
    assert render_pdf(result, "all", None, str(tmp_path / "f.pdf"), group_ids={"G01"}) == 3
    assert render_pdf(result, "all", None, str(tmp_path / "f2.pdf"), group_ids={"G01", "G02"}) == 6
    assert render_pdf(result, "teacher", None, str(tmp_path / "f3.pdf"), group_ids={"G02"}) == 1
    import pytest
    with pytest.raises(ValueError, match="ไม่มีรายการตรงกับตัวกรอง"):
        render_pdf(result, "all", None, str(tmp_path / "none.pdf"), group_ids=set())


def test_filtered_group_ids_by_dept_and_level():
    from types import SimpleNamespace
    from engine.cli import filtered_group_ids

    ds = SimpleNamespace(groups={
        "A1": SimpleNamespace(major="ช่างยนต์", year=1), "A3": SimpleNamespace(major="ช่างยนต์", year=3),
        "B1": SimpleNamespace(major="บัญชี", year=1)})
    assert filtered_group_ids(ds, "ช่างยนต์", None) == {"A1", "A3"}
    assert filtered_group_ids(ds, None, "1") == {"A1", "B1"}
    assert filtered_group_ids(ds, "ช่างยนต์", "3") == {"A3"}
    assert filtered_group_ids(ds, "ไม่มี", None) == set()


def test_template_loads_clean(tmp_path):
    path = tmp_path / "template.xlsx"
    write_template(str(path))
    tables, load_issues = load_upload(str(path))
    dataset, validation_issues, _ = build_dataset(tables)
    assert dataset is not None
    assert not [issue for issue in load_issues + validation_issues if issue.level == "error"]


def test_cli_pdf_and_template(tmp_path):
    root = Path(__file__).resolve().parents[2]
    job = tmp_path / "job"
    job.mkdir()
    (job / "result.json").write_text(json.dumps(ref_result(), ensure_ascii=False), encoding="utf-8")
    pdf_path = tmp_path / "one.pdf"
    pdf = subprocess.run([sys.executable, "-m", "engine.cli", "pdf", "--job", str(job), "--view", "teacher",
                          "--id", "T01", "--out", str(pdf_path)], cwd=root, capture_output=True,
                         text=True, encoding="utf-8", timeout=30)
    assert pdf.returncode == 0 and pdf_path.read_bytes()[:4] == b"%PDF"
    template_path = tmp_path / "cli-template.xlsx"
    template = subprocess.run([sys.executable, "-m", "engine.cli", "template", "--out", str(template_path)],
                              cwd=root, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert template.returncode == 0 and template_path.is_file()


def test_pdf_wraps_course_names_without_ellipsis():
    from fpdf import FPDF
    pdf = FPDF(orientation="L", unit="mm", format="A4")
    pdf.add_font("Sarabun", "", str(Path(__file__).resolve().parents[1] / "fonts" / "Sarabun-Regular.ttf"))
    pdf.set_text_shaping(True)
    pdf.set_font("Sarabun", "", 7)
    text = "การเขียนโปรแกรมคอมพิวเตอร์สำหรับงานอาชีพ"
    lines = wrap_and_truncate(pdf, text, 28, 3)
    assert len(lines) > 1
    assert "".join(lines) == text


def test_empty_college_name_uses_default():
    from engine.timetable.pdf import _college_name, _term_label

    assert _college_name({"college_name": ""}) == "วิทยาลัยการอาชีพแพร่"
    assert _college_name({"college_name": "   "}) == "วิทยาลัยการอาชีพแพร่"
    assert _term_label({"semester": "2", "year": "2569"}) == "ภาคเรียนที่ 2/2569"
    assert _term_label({"semester": "2", "year": ""}) == "ภาคเรียนที่ 2"


def test_pdf_wraps_keep_codes_and_group_id_intact():
    from fpdf import FPDF
    from engine.timetable.pdf import DAY_WIDTH, LEFT, LUNCH_WIDTH, RIGHT

    pdf = FPDF(orientation="L", unit="mm", format="A4")
    pdf.add_font("Sarabun", "", str(Path(__file__).resolve().parents[1] / "fonts" / "Sarabun-Regular.ttf"))
    pdf.add_font("Sarabun", "B", str(Path(__file__).resolve().parents[1] / "fonts" / "Sarabun-Bold.ttf"))
    pdf.set_text_shaping(True)
    teach_w = (RIGHT - LEFT - DAY_WIDTH - LUNCH_WIDTH) / 8
    narrow_w = teach_w - 1.2 - 3
    double_w = teach_w * 2 - 1.2 - 3

    pdf.set_font("Sarabun", "B", 7)
    assert "(20001-1004)" in wrap_and_truncate(pdf, "กฎหมายแรงงาน (20001-1004)", narrow_w, 3)
    double_lines = wrap_and_truncate(pdf, "ภาษาอังกฤษโครงงานบูรณาการวิชาชีพ (20000-1202)", double_w, 3)
    assert ")" not in double_lines and "(20000-1202)" in double_lines[-1]

    pdf.set_font("Sarabun", "", 6.1)
    group_lines = wrap_and_truncate(pdf, "กลุ่ม: เทคโนโลยีธุรกิจดิจิทัล ปวช.2 (682191001)", narrow_w, 2)
    assert "(682191001)" in "".join(group_lines) and "…" not in "".join(group_lines)


def test_pdf_layout_header_lunch_and_footer_year():
    from fpdf import FPDF
    from engine.timetable.pdf import DAY_HEIGHT, DAY_WIDTH, HEADER_HEIGHT, LEFT, LUNCH_WIDTH, TABLE_TOP, _draw_page

    class SpyPDF(FPDF):
        def __init__(self):
            super().__init__(orientation="L", unit="mm", format="A4")
            self.drawn_lines = []
            self.drawn_texts = []
            self.drawn_rects = []

        def rect(self, x, y, w, h, style=None, *args, **kwargs):
            self.drawn_rects.append((x, y, w, h, style))
            super().rect(x, y, w, h, style, *args, **kwargs)

        def line(self, x1, y1, x2, y2):
            self.drawn_lines.append((x1, y1, x2, y2))
            super().line(x1, y1, x2, y2)

        def text(self, x=0, y=0, text=""):
            self.drawn_texts.append((x, y, text))
            super().text(x, y, text)

    pdf = SpyPDF()
    fonts = Path(__file__).resolve().parents[1] / "fonts"
    pdf.add_font("Sarabun", "", str(fonts / "Sarabun-Regular.ttf"))
    pdf.add_font("Sarabun", "B", str(fonts / "Sarabun-Bold.ttf"))
    pdf.set_text_shaping(True)
    pdf.add_page()
    result = ref_result()
    result["courses"]["C2"] = "กฎหมายแรงงาน"
    result["groups"]["G01"] = "เทคโนโลยีธุรกิจดิจิทัล ปวช.2 (682191001)"
    result["entries"] = [{"day": "จันทร์", "start_period": 1, "length": 1, "group_id": "G01",
                          "course_key": "C2", "teacher_id": "T01", "room_id": "R01", "is_activity": False}]
    _draw_page(pdf, result, "teacher", "T01", "ห้องปฏิบัติการ", 1, 1)

    title_y = next(y for _, y, t in pdf.drawn_texts if t == "ห้องปฏิบัติการ")
    term_y = next(y for _, y, t in pdf.drawn_texts if t == "ภาคเรียนที่ 2/2569")
    assert term_y - title_y >= 6.5
    assert any(t == "วิทยาลัยการอาชีพแพร่ · ภาคเรียนที่ 2/2569" for _, _, t in pdf.drawn_texts)
    assert any("(682191001)" in t for _, _, t in pdf.drawn_texts)
    # College name centred in the band; no top-right badge; lesson block fills its whole cell.
    from engine.timetable.pdf import RIGHT, TEACH_WIDTH
    college_x = next(x for x, y, t in pdf.drawn_texts if t == "วิทยาลัยการอาชีพแพร่" and y < 17)
    pdf.set_font("Sarabun", "B", 13)
    assert abs(college_x + pdf.get_string_width("วิทยาลัยการอาชีพแพร่") / 2 - (LEFT + RIGHT) / 2) < 1
    assert not any("ตารางสอนประจำครู" in t for _, _, t in pdf.drawn_texts)
    body_top = TABLE_TOP + HEADER_HEIGHT
    assert (LEFT + DAY_WIDTH, body_top, TEACH_WIDTH, DAY_HEIGHT, "DF") in pdf.drawn_rects

    lunch_left = LEFT + DAY_WIDTH + 4 * ((285 - LEFT - DAY_WIDTH - LUNCH_WIDTH) / 8)
    lunch_right = lunch_left + LUNCH_WIDTH
    body_top = TABLE_TOP + HEADER_HEIGHT
    body_bottom = body_top + 5 * DAY_HEIGHT
    for x1, y1, x2, y2 in pdf.drawn_lines:
        if y1 == y2 and body_top < y1 < body_bottom:
            assert x2 <= lunch_left + 1e-6 or x1 >= lunch_right - 1e-6

