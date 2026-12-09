# Test plan: data page ("ข้อมูล")

Contract: `docs/superpowers/specs/2026-12-09-data-page.md` (dc5fba5). Sample data only (`qa/datasets/`). Test server on its own port (8022), never 8010/8011. Tests are added after engine, server and web report done.

## Engine (pytest, qa/)
| # | Case | Expected |
|---|---|---|
| E1 | upload zip/xlsx → `tables.json` → `export` → validate the export | same `tables.json` (9 tables, same rows and order), same summary and issues |
| E2 | optional tables missing | `[]`, no error |
| E3 | `validate --tables` vs validate of the original file | same issues (table, Excel row), same `dataset.json` |
| E4 | values with leading zeros, Thai text, commas in `แผนที่สอนได้`, text starting with `=` | unchanged after round trip; `=...` stays text, not a formula |
| E5 | all tables empty (new blank job) | Thai issues, no crash |
| E6 | `schema`: each `required` column, `enum` option, `key` and `ref` broken once | validator reports it |

## Server (against the real engine)
| # | Request | Expected |
|---|---|---|
| S1 | GET schema / data, POST jobs, PUT, GET export | 200 (POST jobs: as documented in docs/api.md) |
| S2 | unknown job id on every data route; `..` in id | 404 |
| S3 | wrong table name (`teacher`, `__proto__`, `constructor`) | 400 |
| S4 | `rows` missing, not an array, row is null/array, value is number/object | 400, `tables.json` unchanged |
| S5 | body over 2 MB; 5,001 rows | 413 or 400, `tables.json` unchanged |
| S6 | PUT while solving | 409, `tables.json` and the running solve unchanged |
| S7 | PUT after a solve | `result.json` and `pdf-*.pdf` gone, `has_result` false, result is `not_started` |
| S8 | two PUTs at once on one job (different tables) | both changes kept |
| S9 | POST solve while validation has errors | refused |
| S10 | access code set: every data route without it | 401 |
| S11 | server log after S1–S9 | no teacher names or file content |

## Bad data (PUT, then check issues carry the right table and row)
| # | Input | Expected |
|---|---|---|
| D1 | completely empty row; row with only spaces | rejected or reported; later rows keep the right row number |
| D2 | duplicate key in teachers, rooms, courses, groups, locks | issue on the second row |
| D3 | study plan hours 9 (`h > 8`), `-1`, `1.5`, `abc`, blank, 0 | issue; the course never disappears silently |
| D4 | delete a teacher still in `teacher_courses` / `teacher_locks` | web blocks it and lists the rows; direct PUT gives an "unknown teacher" issue |
| D5 | same as D4 for room, course, group, study plan name | same |
| D6 | change a key that is referenced (rename) | same protection as delete, or issues on the referring rows |
| D7 | `<img src=x onerror=alert(1)>` as a name | shown as text |

## Web, end to end (Playwright, 375 px and 1280 px)
1. Upload sample file → open "ข้อมูล" → every tab shows the right row count.
2. Add, edit, delete a row; reload; the change is still there.
3. Make an issue (D3) → badge on that row → fix → badge gone.
4. Delete a referenced row → blocked, referring rows listed.
5. Solve → edit → "ข้อมูลเปลี่ยนแล้ว" shown → solve again → `check_timetable.py` passes on the exported Excel.
6. "Start from blank" → add rows → no crash.
7. Download Excel → upload it again → same counts.
8. Form checks: required field, int field, duplicate key; PUT error keeps what the user typed.
9. No sideways page scroll; keyboard can open, fill and close the dialog.
