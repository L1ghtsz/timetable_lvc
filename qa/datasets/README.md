# QA upload files (spec v2)

Rebuild: `.venv\Scripts\python.exe qa\make_datasets.py`. Each file is the reference data with one change.
Every REJECT must be plain Thai with no `Traceback` / `Error:` text. Teacher names are the dataset's fictional ones.

| File | Expected |
|---|---|
| `01_zip_subfolder.zip` | ACCEPT: ok=true; groups 11, teachers 23, rooms 25, courses 62, sections 106, total_hours 342; solves, checker PASS (files are inside a folder) |
| `02_reference.xlsx` | ACCEPT: ok=true; groups 11, teachers 23, rooms 25, courses 62, sections 106, total_hours 342; same summary as the zip |
| `03_locks_valid.zip` | ACCEPT: locks=2; in the result 692010101 activity = AUT-02, 692010102 = AUT-01 |
| `04_lock_unqualified.zip` | ACCEPT with 1 WARNING (GEN-01 not listed for this course); GEN-01 still teaches it |
| `10_missing_file.zip` | REJECT: Thai error naming teacher_courses.csv |
| `11_missing_column.zip` | REJECT: Thai error naming study_plans and column คีย์รายวิชา |
| `12_cp874_csv.zip` | REJECT: error names teachers.csv and says to save as CSV UTF-8; no garbled text |
| `13_group_over_38h.zip` | REJECT: Thai error: group 682191001 has 39 h but only 38 slots |
| `14_lock_unknown_teacher.zip` | REJECT: error table teacher_locks row 2, unknown teacher NOPE-99 |
| `15_activity_teacher_shortage.zip` | REJECT (or status infeasible): Thai reason: automotive needs 4 activity teachers on Wed afternoon, has 3 |
| `16_infeasible_same_activity_lock.zip` | AUT-01 locked to two activities at the same time: upload error, or status infeasible with Thai reason; no entries |
| `17_course_over_8h.zip` | REJECT: Thai error: course has 9 h/week, maximum is 8 |
| `18_not_a_zip.txt` | REJECT: HTTP 4xx Thai message: only .zip or .xlsx |
| `19_text_renamed.zip` | REJECT: Thai message, not a valid zip; no stack trace |
| `20_over_6mb.zip` | REJECT: HTTP 4xx Thai message about the 5 MB limit |
