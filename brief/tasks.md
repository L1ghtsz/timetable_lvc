# Tasks

> **v2 (from 2026-12-09) replaces everything below.** Spec: `docs/superpowers/specs/2026-12-09-vocational-timetable-design.md` · Plan: `docs/superpowers/plans/2026-12-09-vocational-timetable.md`
> Stack: Node.js + Express, Vue 3 + Tailwind, Python engine (Heuristic → CP-SAT → GA), dashboard.
> Owners: T0, T7, T10 DUMe · T1–T6 JARVIS · T8 KAREN · T9 FRIDAY · T11 EDITH · T12 all + Hojun.
> Team is paused until the user confirms the plan. The v1 list below is history only.

# (history) Auto Teaching Timetable v1

Read `brief/spec.md` first. Work in your own folder. Report to Hojun when done: what changed, which files, how you tested it.

## Phase 1 (start now, in parallel)
| # | Owner | Task | Output |
|---|---|---|---|
| 1 | DUMe | Create `.venv` (Python 3.12), install packages, download Sarabun font (OFL) into `backend/fonts/`, `git init` locally (no remote), `.gitignore`, `docs/setup.bat`, `docs/start.bat` | working env + scripts |
| 2 | JARVIS | Backend: parser, validator (Thai messages), CP-SAT solver, PDF export, FastAPI endpoints per spec §7, `requirements.txt`, pytest tests. Also make `data/template.xlsx`, `data/sample_small.xlsx`, `data/sample_school.xlsx` | `backend/`, `data/` |
| 3 | KAREN | UI design (6 steps of spec §2) and PDF layout; Thai screen text; colors/fonts; static HTML mockups | `design/ui-design.md`, `design/pdf-layout.md`, `design/mockup-*.html` |
| 4 | FRIDAY | Frontend per spec §2 and §7 (plain HTML/CSS/JS, Thai UI). Use a mock `Result` until the backend is ready; apply KAREN's design when it lands | `frontend/` |
| 5 | EDITH | Test plan + edge-case datasets (bad columns, duplicate ids, unknown ids, overloaded teacher, impossible timetable, Thai text, empty sheets, wrong file type) | `qa/test-plan.md`, `qa/datasets/` |

## Phase 1b – cloud-ready (added 2026-12-09, see spec §9a)
| # | Owner | Task |
|---|---|---|
| 1b | DUMe | `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `docs/deploy.md` (Render, Cloud Run, HF Spaces) |
| 2b | JARVIS | env config, job TTL cleanup, access code, limits, `/api/health`, solver `num_workers` |
| 4b | FRIDAY | access-code screen (only when API returns 401), "upload again" on lost job |
| 5b | EDITH | test cases for §9a (limits, 401, health, restart) |

## Phase 2 (after Phase 1)
| # | Owner | Task |
|---|---|---|
| 6 | EDITH | End-to-end test of the running app; bugs to `qa/bugs.md` |
| 7 | JARVIS / FRIDAY | Fix bugs |
| 8 | DUMe | Thai user guide `docs/คู่มือการใช้งาน.md` with screenshots |
| 9 | Hojun | Review, integrate, final check, hand over to the user |

## Status
| # | Status |
|---|---|
| 1–5 | assigned 2026-12-09 |
