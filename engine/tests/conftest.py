import pytest

from engine.timetable.model import Course, Dataset, Group, Room, Section, Teacher
from engine.timetable.model import Entry


@pytest.fixture
def tiny_dataset():
    return Dataset(
        college_name="วิทยาลัย",
        semester="1",
        year="2569",
        courses={
            "C1": Course("C1", "วิชาทั่วไป", "ทั่วไป", 2, 0),
            "C2": Course("C2", "ปฏิบัติ", "ปกติ", 0, 2),
            "ACT": Course("ACT", "กิจกรรม", "กิจกรรมเสริมหลักสูตร", 2, 0),
        },
        rooms={"R1": Room("R1", "ห้อง 1", "ทั่วไป", 30), "R2": Room("R2", "พื้นที่กิจกรรม", "กิจกรรม", 30)},
        groups={
            "G1": Group("G1", "ช่างยนต์", 1, 20, "P1", "R2"),
            "G2": Group("G2", "ช่างไฟ", 1, 18, "P1", "R2"),
        },
        teachers={"T1": Teacher("T1", "ครูหนึ่ง", "ช่างยนต์"), "T2": Teacher("T2", "ครูสอง", "ช่างไฟ")},
        sections={
            "G1-C1": Section("G1-C1", "G1", "C1", 2, False, ("T1",), ("R1",), None),
            "G1-ACT": Section("G1-ACT", "G1", "ACT", 2, True, ("T1",), ("R2",), None),
            "G2-C2": Section("G2-C2", "G2", "C2", 2, False, ("T2",), ("R1",), None),
        },
        blocks={},
    )


@pytest.fixture
def tiny_valid_entries():
    return [
        Entry(0, 1, 2, "G1", "C1", "T1", "R1", False, "G1-C1", "G1-C1-1"),
        Entry(2, 6, 2, "G1", "ACT", "T1", "R2", True, "G1-ACT", "G1-ACT-1"),
        Entry(1, 1, 2, "G2", "C2", "T2", "R1", False, "G2-C2", "G2-C2-1"),
    ]

