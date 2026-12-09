from dataclasses import replace

from engine.timetable.model import Entry
from engine.timetable.score import dashboard_stats, hard_violations, soft_score


def test_valid_timetable_has_no_violations(tiny_dataset, tiny_valid_entries):
    assert hard_violations(tiny_dataset, tiny_valid_entries) == []


def test_teacher_clash_detected(tiny_dataset, tiny_valid_entries):
    entries = tiny_valid_entries + [replace(tiny_valid_entries[0], section_id="G2-C2", course_key="C2", group_id="G2", block_id="G2-C2-2")]
    assert sum("ครู" in message and "ชน" in message for message in hard_violations(tiny_dataset, entries)) == 1


def test_room_clash_detected(tiny_dataset, tiny_valid_entries):
    entries = tiny_valid_entries + [replace(tiny_valid_entries[0], section_id="G2-C2", course_key="C2", group_id="G2", teacher_id="T2", block_id="G2-C2-2")]
    assert sum("ห้อง" in message and "ชน" in message for message in hard_violations(tiny_dataset, entries)) == 1


def test_activity_outside_wed_detected(tiny_dataset, tiny_valid_entries):
    entries = [replace(entry, day=0) if entry.is_activity else entry for entry in tiny_valid_entries]
    assert any("กิจกรรม" in message for message in hard_violations(tiny_dataset, entries))


def test_block_crosses_lunch_detected(tiny_dataset, tiny_valid_entries):
    entries = [replace(entry, start_period=3, length=3) if entry.section_id == "G1-C1" else entry for entry in tiny_valid_entries]
    assert any("พักเที่ยง" in message for message in hard_violations(tiny_dataset, entries))


def test_same_section_same_day_detected(tiny_dataset, tiny_valid_entries):
    entries = tiny_valid_entries + [replace(tiny_valid_entries[0], start_period=5, block_id="G1-C1-2")]
    assert any("วิชาเดียวกัน" in message for message in hard_violations(tiny_dataset, entries))


def test_unqualified_teacher_detected(tiny_dataset, tiny_valid_entries):
    entries = [replace(entry, teacher_id="T2") if entry.section_id == "G1-C1" else entry for entry in tiny_valid_entries]
    assert any("สอนได้" in message for message in hard_violations(tiny_dataset, entries))


def test_soft_score_prefers_balanced(tiny_dataset, tiny_valid_entries):
    from engine.timetable.model import Teacher
    tiny_dataset.teachers["T2"] = Teacher("T2", "ครูสอง", "ช่างยนต์")
    balanced = tiny_valid_entries
    unbalanced = [replace(entry, teacher_id="T1") if entry.teacher_id == "T2" else entry for entry in tiny_valid_entries]
    assert soft_score(tiny_dataset, balanced) < soft_score(tiny_dataset, unbalanced)


def test_dashboard_room_percent(tiny_dataset, tiny_valid_entries):
    stats = dashboard_stats(tiny_dataset, tiny_valid_entries)
    assert next(item for item in stats["room_use"] if item["room_id"] == "R1")["percent"] == 10.0



def test_soft_score_penalizes_empty_period_between_group_classes(tiny_dataset, tiny_valid_entries):
    first = tiny_valid_entries[0]
    together = tiny_valid_entries + [replace(first, start_period=3, length=1, block_id="G1-C1-2")]
    apart = tiny_valid_entries + [replace(first, start_period=4, length=1, block_id="G1-C1-2")]
    assert soft_score(tiny_dataset, apart) - soft_score(tiny_dataset, together) >= 2000
