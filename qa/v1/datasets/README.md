# QA datasets

Regenerate with `python qa/make_datasets.py`. Row numbers are Excel row numbers.
Base layout: 5 days, teach periods 1,2,4,5,7,8 (3 = break, 6 = lunch).

| File | Expected result |
|---|---|
| `01_tiny_valid.xlsx` | VALID: ok=true, 0 errors; 3 teachers, 2 classes, 3 rooms, 3 subjects, 6 assignments, total_periods 24; solve optimal/feasible, checker PASS |
| `02_thai_long_names.xlsx` | VALID: solves; UI and PDF show every name with correct vowels/tone marks, long text wraps or shrinks, never overlaps or leaves its cell |
| `03_blank_rows.xlsx` | VALID: blank and space-only rows ignored; same summary as 01 (3 teachers, 2 classes, 6 assignments, 24 periods) |
| `04_blank_rows_then_error.xlsx` | upload: ok=false, Thai error at assignments row 8: unknown teacher T99 (reported row must be the real Excel row 8) |
| `05_odd_double_period.xlsx` | VALID by QA reading (spec silent): SC 3 periods with block_size 2 = one double + one single; if rejected, it needs a clear Thai message |
| `06_optional_blank.xlsx` | VALID: empty max_per_day/block_size/homeroom/subject room_type use defaults (2, 1, any normal room, normal) |
| `10_missing_sheet.xlsx` | upload: ok=false, Thai error at rooms: sheet 'rooms' is missing |
| `11_misspelled_column.xlsx` | upload: ok=false, Thai error at assignments row 1: column periods_per_week missing (found periods_per_weak) |
| `12_missing_column.xlsx` | upload: ok=false, Thai error at teachers row 1: column teacher_id missing |
| `13_missing_setting_days.xlsx` | upload: ok=false, Thai error at settings: key 'days' is missing |
| `14_header_only.xlsx` | upload: ok=false, Thai errors that the sheets have no data; no crash, no divide-by-zero |
| `15_empty_workbook.xlsx` | ok=false or HTTP 4xx: Thai message listing the missing sheets |
| `16_text_renamed.xlsx` | HTTP 4xx with Thai detail 'not a valid .xlsx'; no stack trace |
| `17_zero_bytes.xlsx` | HTTP 4xx with Thai detail; no stack trace |
| `18_over_5mb.xlsx` | HTTP 4xx (413 or 400) with Thai detail saying the limit is 5 MB |
| `20_duplicate_teacher_id.xlsx` | upload: ok=false, Thai error at teachers row 5: duplicate teacher_id T01 |
| `21_duplicate_class_id.xlsx` | upload: ok=false, Thai error at classes row 4: duplicate class_id M1-1 |
| `22_duplicate_room_id.xlsx` | upload: ok=false, Thai error at rooms row 5: duplicate room_id R101 |
| `23_duplicate_subject_id.xlsx` | upload: ok=false, Thai error at subjects row 5: duplicate subject_id TH |
| `24_unknown_teacher.xlsx` | upload: ok=false, Thai error at assignments row 2: unknown teacher_id T99 |
| `25_unknown_class.xlsx` | upload: ok=false, Thai error at assignments row 2: unknown class_id M9-9 |
| `26_unknown_subject.xlsx` | upload: ok=false, Thai error at assignments row 2: unknown subject_id XX |
| `27_unknown_room.xlsx` | upload: ok=false, Thai error at assignments row 4: unknown room_id LAB9 |
| `28_unknown_homeroom.xlsx` | upload: ok=false, Thai error at classes row 2: unknown homeroom_room_id R999 |
| `29_periods_not_number.xlsx` | upload: ok=false, Thai error at assignments row 2: periods_per_week 'สี่' is not a number |
| `30_periods_negative.xlsx` | upload: ok=false, Thai error at assignments row 2: periods_per_week must be a positive whole number (-2) |
| `31_periods_decimal.xlsx` | upload: ok=false, Thai error at assignments row 2: periods_per_week 2.5 is not a whole number |
| `32_bad_block_size.xlsx` | upload: ok=false, Thai error at assignments row 2: block_size must be 1 or 2 (got 3) |
| `33_bad_unavailable_format.xlsx` | upload: ok=false, Thai error at teachers row 2: unavailable 'จันทร์ 1-2' has the wrong format |
| `34_unavailable_unknown_day.xlsx` | upload: ok=false, Thai error at teachers row 2: day 'จันทรื' is not in settings.days (error or warning) |
| `35_unavailable_reversed_range.xlsx` | upload: ok=false, Thai error at teachers row 2: range 5-1 is reversed (error or warning, never silently ignored) |
| `36_bad_period_type.xlsx` | upload: ok=false, Thai error at periods row 2: type 'study' must be teach/break/lunch |
| `40_teacher_overloaded.xlsx` | T01 has 32 periods but only 30 slots (28 with unavailable). Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `41_teacher_daily_cap.xlsx` | T01 has 8 periods but max_periods_per_day 1 x 5 days = 5. Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `42_class_overloaded.xlsx` | Class M1-1 needs 31 periods, only 30 teach slots. Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `43_room_type_missing.xlsx` | Subject SC needs 'computer' rooms and no such room exists. Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `44_fixed_room_wrong_type.xlsx` | SC (science_lab) is fixed to normal room R101. Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `45_impossible_double.xlsx` | block_size 2 but no two teach periods are adjacent. Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `46_max_per_day_too_small.xlsx` | TH needs 6 periods but max_per_day 1 x 5 days = 5. Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `47_block_exceeds_max_per_day.xlsx` | block_size 2 with max_per_day 1. Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `48_lab_overbooked.xlsx` | One lab has 30 slots but SC needs 16+16=32 periods. Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `49_hidden_conflict.xlsx` | T01 and T02 are both free only Monday period 1 and both must teach M1-1 once (passes simple counting checks, the solver must detect it). Expect: Thai explanation, either an upload error or solve status=infeasible; no entries, no crash |
| `50_over_200_classes.xlsx` | ok=false or HTTP 4xx: Thai message, max 200 classes (file has 201) |
| `51_over_500_teachers.xlsx` | ok=false or HTTP 4xx: Thai message, max 500 teachers (file has 501) |
| `52_over_5000_assignments.xlsx` | ok=false or HTTP 4xx: Thai message, max 5000 assignment rows (file has 5001), answered quickly |
