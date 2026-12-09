import pytest

from engine.timetable.grid import split_hours, valid_starts
from engine.timetable.model import Dataset


def test_split_hours():
    assert [split_hours(h) for h in range(1, 9)] == [[1], [2], [3], [4], [3, 2], [3, 3], [4, 3], [4, 4]]
    with pytest.raises(ValueError):
        split_hours(9)


def test_valid_starts():
    assert valid_starts(4) == [1, 5]
    assert valid_starts(2) == [1, 2, 3, 5, 6, 7]


def test_dataset_roundtrip(tiny_dataset):
    assert Dataset.from_json(tiny_dataset.to_json()) == tiny_dataset

