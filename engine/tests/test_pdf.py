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
        "college_name": "วิทยาลัยตัวอย่าง", "semester": "2", "year": "2569",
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
    from engine.timetable.pdf import _college_name

    assert _college_name({"college_name": ""}) == "วิทยาลัย"

