# Test plan: home hub ("หน้าหลัก")

Contract: `docs/superpowers/specs/2026-12-09-home-hub.md` (80121ef). Frontend only; every number comes from `GET /api/jobs/:id/result`. Fictional or sample data only (`qa/datasets/`, `data/vocational_dataset_csv.zip`); never write real teacher names in reports, use ids. Own test port 8022 (never 8010/8011). The page is reviewed after JARVIS reports his commit.

## How to get test data
| Name | How | Used for |
|---|---|---|
| `ok` | solve `qa/datasets/02_reference.xlsx` or the real sample zip at 60 s, save `result.json` | H2, H3, H5, H7 |
| `ok-minus-teacher` | copy of `ok` with every entry of one teacher removed (keep the teacher in `result.teachers`) | H3 (not 100%) |
| `ok-minus-room`, `ok-minus-course`, `ok-minus-group` | same idea, one id removed from all entries | H3 per row |
| `infeasible` | `{"status":"infeasible","stages":[...],"issues":[...],"dashboard":{...}}` (shape from `qa/datasets/16_...`) | H1 |
| `error` | `{"status":"error","issues":[{"table":"solver",...}]}` (timeout shape) | H1 |
| `none` | no job id, empty store | H1 |
| `tiny` | 1 group, 1 teacher, 1 room, 1 course, 1 entry | H3, H5 edge |
| `evil` | `ok` with teacher name `<img src=x onerror=alert(1)>` and a 300-character room name | H8 |

Oracle (computed outside the page, stdlib only, from the same `result.json`): hours used = sum of `entry.length`; used groups/teachers/rooms/courses = number of distinct `group_id`/`teacher_id`/`room_id`/`course_key`; totals = `dashboard.cards.total_hours` and key counts of `result.groups|teachers|rooms|courses`. The page must show exactly these.

## H1 Status card (spec §2)
| # | Case | Expected |
|---|---|---|
| H1.1 | no job (`none`) | 4 steps all grey, one button "นำเข้าไฟล์" to `/upload`; coverage card says "ยังไม่มีผลการจัดตาราง" |
| H1.2 | job uploaded, not solved | step 1-2 green, 3-4 grey |
| H1.3 | running | done steps green, current step shows StageProgress, page updates when it finishes (no reload) |
| H1.4 | `optimal` and `feasible` | all green, text "จัดตารางสำเร็จ · ชนกัน 0 รายการ · ใช้เวลา N วินาที"; N equals `stats.solve_seconds`, clashes equals `dashboard.cards.clashes` |
| H1.5 | `infeasible` | step "จัดตาราง" red, IssueList shown, link "ไปแก้ข้อมูล" opens `/jobs/:id/data` |
| H1.6 | `error` (timeout) | same as H1.5, message is the engine's Thai text, no raw traceback |
| H1.7 | clashes greater than 0 in a success result | shown honestly, not "0" and not green-only |
| H1.8 | 375 px | steps wrap, no horizontal page scroll, step names readable |

## H2 Data-usage card (spec §3)
| # | Case | Expected |
|---|---|---|
| H2.1 | `ok` where all rows are 100% | headline "ใช้ข้อมูลครบ 100%" (green), five rows each "n / n", bar full, 100% |
| H2.2 | `ok-minus-teacher` | headline is NOT 100% and is amber "ใช้ข้อมูล N%"; teacher row `n-1 / n`; other rows unchanged |
| H2.3 | boundary: hours used 99.96% of total | shows "99.9%", never "100%" (rounding down, spec: "never rounded up to 100"); 1 hour missing from 342 → 99.7% |
| H2.4 | hours all used but one teacher unused | headline follows the spec literally ("100% only when every row is 100%"), so it is not 100%; record what the page does and report if it shows 100% |
| H2.5 | hours used greater than total (should not happen) | no percent above 100, no crash |
| H2.6 | a row with total 0 (e.g. no rooms) | shows "—", no NaN, no "100%", no division by zero |
| H2.7 | numbers equal the oracle for `ok` | exact match on all five rows |
| H2.8 | activity entries | counted in hours, teachers and rooms like any other entry (same as the oracle) |
| H2.9 | `infeasible` / `error` / `none` | card replaced by "ยังไม่มีผลการจัดตาราง", no numbers |
| H2.10 | "รายการที่ยังไม่ได้ใช้" | collapsed by default; below 100% it lists the unused names per row; at 100% it is absent |
| H2.11 | unused list for `ok-minus-teacher` | holds exactly that teacher (by name on screen); count equals total minus used |
| H2.12 | the browser console and the server log during H2 | no teacher names, no file content |

## H3 Clickable cards and links (spec §4-5)
| # | Click | Expected URL / result |
|---|---|---|
| H3.1 | card กลุ่มเรียน / ครูผู้สอน / ห้อง / รายวิชา (and the matching coverage rows) | `/jobs/:id/data?table=student_groups`, `teachers`, `rooms`, `courses`; the data page opens that tab |
| H3.2 | card ชั่วโมงสอน | `/jobs/:id` (timetable view) |
| H3.3 | an unused name in the list | same data tab with `&row=<index>`; the row is highlighted (check that the index means the same row the data page expects: 0-based array index vs Excel row = index + 2; the highlighted row must be the unused item) |
| H3.4 | before a successful solve | cards still link to the data page |
| H3.5 | quick links: ดู/แก้ข้อมูล, ตารางสอน, ดาวน์โหลด PDF | correct targets; no job → disabled with a short reason, and keyboard focus skips or announces it |
| H3.6 | `?table=` with an unknown value (`teacher`, `__proto__`, empty) | data page falls back to its first tab, no error |
| H3.7 | `&row=999` (out of range) or `row=-1`, `row=abc` | no crash, nothing highlighted |
| H3.8 | back button after each link | returns to the home page with the same state |
| H3.9 | keyboard | every card is reachable by Tab, opens with Enter, visible focus ring |

## H4 Look-up panel (spec §6)
| # | Case | Expected |
|---|---|---|
| H4.1 | switch กลุ่มเรียน / ห้อง / ครู | select list changes to `result.groups|rooms|teachers` names; first item chosen or a clear "เลือก…" prompt |
| H4.2 | choose a teacher X | hours/week equals the sum of X's `entry.length`; 5 per-day numbers (จ.-ศ.) add up to it; department shown; mini grid shows ONLY X's entries |
| H4.3 | URL | after choosing, the URL holds `?view=teacher&key=<id>`; reload restores the same choice; a copied link in a new tab shows the same |
| H4.4 | `?view=room&key=<id>` | shows use % equal to `dashboard.room_use` for that room (same number as the dashboard bar); no department line |
| H4.5 | `?view=group&key=<id>` | groups: teachers list; teacher: groups list; room: groups list; subjects with hours |
| H4.6 | bad URL: `view=foo`, unknown `key`, `key` of another view (a teacher id with `view=room`) | falls back to a sensible default, no blank panel, no exception |
| H4.7 | searchable select | typing narrows the list; Thai text, a partial id; no match shows "ไม่พบ" |
| H4.8 | links "เปิดตารางเต็ม" and "ดู/แก้ข้อมูล" | timetable view for this item; data tab with this row |
| H4.9 | an item with no entries (unused teacher) | hours 0, empty grid with a clear message, not a crash |
| H4.10 | bar or heat-map row click in "รายละเอียด" (spec §7) | opens the panel on that item and updates the URL |
| H4.11 | before a successful solve | panel says "ยังไม่มีผลการจัดตาราง" |
| H4.12 | grid reuse | the mini grid is the same `TimetableGrid` component (equal columns, tooltip), not a copy; Wednesday activity cell looks the same as the full view |
| H4.13 | changing the item quickly many times | no stale data from the earlier choice, no console error |

## H5 Empty, missing and odd jobs
| # | Case | Expected |
|---|---|---|
| H5.1 | `/jobs/<unknown id>/dashboard` and `/jobs/..%2f` | Thai "ไม่พบงาน" style message with a way to upload, no blank page |
| H5.2 | result fetch fails (network off, 500) | error state with retry, not an endless spinner |
| H5.3 | result with 0 entries but status success | coverage rows 0 / total, headline 0%, no NaN |
| H5.4 | `tiny` | works, bars full, look-up works for the only item |
| H5.5 | stale result: the data was edited after the solve (`has_result` false) | page does not show the old numbers as current; follows the data-page stale rule |
| H5.6 | job TTL expired while the page is open | clear message on the next refresh |
| H5.7 | old route `/jobs/:id/dashboard` | still works (spec §1) |

## H6 Renames (spec §1)
| # | Case | Expected |
|---|---|---|
| H6.1 | drawer menu | item text is exactly "หน้าหลัก"; route titles for `home` and `dashboard` too (document.title) |
| H6.2 | text search over `web/src` and the built `dist` | no "แดชบอร์ด" left, except the route path/name |
| H6.3 | TimetableView button | "กลับหน้าหลัก"; NotFoundView "กลับไปหน้าหลัก" |
| H6.4 | `/` and `/jobs/:id/dashboard` | same page |

## H7 Charts below (spec §7)
| # | Case | Expected |
|---|---|---|
| H7.1 | heading "รายละเอียด" with teacher-load chart, room-use chart, group heat map | all present, values equal the oracle and the earlier dashboard |
| H7.2 | 375 px | charts do not overflow the page |

## H8 Safety and layout
| # | Case | Expected |
|---|---|---|
| H8.1 | `evil` names | shown as text, no alert, no broken layout; 300-char name is cut with a tooltip, not stretching the card |
| H8.2 | access code set | the page and its API calls follow the existing access-code flow |
| H8.3 | 375 px full pass (home, look-up, unused list, mini grid) | no horizontal page scroll; the mini grid scrolls inside its card; switch and select stack; touch targets at least 40 px |
| H8.4 | 1280 px | no empty giant gaps; cards align |
| H8.5 | accessibility | headings in order, progress bars have a text value, colour is never the only signal (green/amber/red also have text) |

## Automation
- Vitest (JARVIS writes, spec §8): card routing, look-up numbers and URL, room use %, menu text, 100% and not-100% cases, infeasible, no job. I check that each spec §8 line has a test that fails when the feature breaks.
- My Playwright e2e (`qa/home_hub_e2e.py`, port 8022, route stubs from the `ok`, `ok-minus-*`, `infeasible`, `error`, `evil` fixtures): H1, H2.1-2.3, H2.6, H3.1-3.3, H3.6-3.7, H4.2-4.4, H4.6, H5.1, H6.2, H8.3 at 375 and 1280 px.
- Manual by eye: H2.10 wording, H4.12, H8.4, H8.5.

## Review rule
After JARVIS's commit: run vitest and the build in a clean copy (not in `web/dist`), run my e2e, then report PASS or NEEDS FIXES with file:line, using ids not teacher names.
