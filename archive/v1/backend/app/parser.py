from __future__ import annotations

from io import BytesIO
from typing import Any

from openpyxl import load_workbook

SHEETS = {
    "settings": ["key", "value"],
    "periods": ["period", "start_time", "end_time", "type"],
    "teachers": ["teacher_id", "name", "max_periods_per_day", "unavailable"],
    "classes": ["class_id", "name", "homeroom_room_id"],
    "rooms": ["room_id", "name", "room_type"],
    "subjects": ["subject_id", "name", "room_type"],
    "assignments": ["class_id", "subject_id", "teacher_id", "periods_per_week", "max_per_day", "block_size", "room_id"],
}

def _clean(v: Any) -> Any:
    if isinstance(v, str):
        return v.strip()
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v

def parse_workbook(source: bytes | BytesIO) -> dict[str, Any]:
    """Read the seven fixed sheets into records while ignoring blank rows."""
    wb = load_workbook(source if isinstance(source, BytesIO) else BytesIO(source), data_only=True, read_only=True)
    missing = [s for s in SHEETS if s not in wb.sheetnames]
    if missing:
        raise ValueError("ไฟล์ขาดชีต: " + ", ".join(missing))
    out: dict[str, Any] = {}
    for sheet, expected in SHEETS.items():
        ws = wb[sheet]
        headers = [_clean(c.value) for c in next(ws.iter_rows(min_row=1, max_row=1), [])]
        headers = [h for h in headers if h is not None]
        if headers != expected:
            raise ValueError(f"ชีต {sheet} ต้องมีหัวตาราง: {', '.join(expected)}")
        rows = []
        for row_no, cells in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
            vals = [_clean(v) for v in cells[:len(expected)]]
            if not any(v not in (None, "") for v in vals):
                continue
            rows.append({"_row": row_no, **{k: (vals[i] if i < len(vals) else None) for i, k in enumerate(expected)}})
        out[sheet] = rows
    wb.close()
    return out
