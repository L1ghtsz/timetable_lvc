"""Immutable data objects used by all timetable engine stages."""

from dataclasses import asdict, dataclass
import json

from engine.timetable.grid import DAYS


@dataclass(frozen=True)
class Course:
    key: str
    name: str
    category: str
    theory: int
    practice: int


@dataclass(frozen=True)
class Room:
    id: str
    name: str
    type: str
    capacity: int


@dataclass(frozen=True)
class Group:
    id: str
    major: str
    year: int
    size: int
    plan: str
    activity_room: str


@dataclass(frozen=True)
class Teacher:
    id: str
    name: str
    department: str


@dataclass(frozen=True)
class Section:
    id: str
    group_id: str
    course_key: str
    hours: int
    is_activity: bool
    teachers: tuple[str, ...]
    rooms: tuple[str, ...]
    locked_teacher: str | None


@dataclass(frozen=True)
class Block:
    id: str
    section_id: str
    length: int
    index: int


DEFAULT_COLLEGE_NAME = "วิทยาลัยการอาชีพแพร่"  # used when the upload has no settings.college_name (user, 2026-12-09)


@dataclass(frozen=True)
class Dataset:
    college_name: str
    semester: str
    year: str
    courses: dict[str, Course]
    rooms: dict[str, Room]
    groups: dict[str, Group]
    teachers: dict[str, Teacher]
    sections: dict[str, Section]
    blocks: dict[str, Block]

    def to_json(self) -> str:
        return json.dumps(asdict(self), ensure_ascii=False, separators=(",", ":"))

    @classmethod
    def from_json(cls, value: str | dict) -> "Dataset":
        raw = json.loads(value) if isinstance(value, str) else dict(value)
        convert = {
            "courses": Course,
            "rooms": Room,
            "groups": Group,
            "teachers": Teacher,
            "sections": Section,
            "blocks": Block,
        }
        for key, record_type in convert.items():
            records = {}
            for record_id, record in raw[key].items():
                record = dict(record)
                if record_type is Section:
                    record["teachers"] = tuple(record["teachers"])
                    record["rooms"] = tuple(record["rooms"])
                records[record_id] = record_type(**record)
            raw[key] = records
        return cls(**raw)


@dataclass(frozen=True)
class Entry:
    day: int
    start_period: int
    length: int
    group_id: str
    course_key: str
    teacher_id: str
    room_id: str
    is_activity: bool
    section_id: str
    block_id: str

    def to_json(self) -> dict:
        return {**asdict(self), "day": DAYS[self.day]}


@dataclass(frozen=True)
class Issue:
    level: str
    table: str
    row: int | str
    message: str

