"""Weekly teaching grid shared by the loader, solvers, and exports."""

DAYS = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์"]
ACTIVITY_DAY = 2
ACTIVITY_PERIODS = (6, 7)
PERIODS = [
    {"period": p, "start_time": f"{h:02d}:00", "end_time": f"{h + 1:02d}:00", "type": "teach"}
    for p, h in [(1, 8), (2, 9), (3, 10), (4, 11), (5, 13), (6, 14), (7, 15), (8, 16)]
]
PERIODS.insert(4, {"period": None, "start_time": "12:00", "end_time": "13:00", "type": "lunch"})


def split_hours(h: int) -> list[int]:
    if h < 1 or h > 8:
        raise ValueError("hours must be between 1 and 8")
    if h <= 4:
        return [h]
    return {5: [3, 2], 6: [3, 3], 7: [4, 3], 8: [4, 4]}[h]


def valid_starts(length: int) -> list[int]:
    if length < 1 or length > 4:
        return []
    return [start for base in (1, 5) for start in range(base, base + 5 - length)]

