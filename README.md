# ระบบจัดตารางสอนอัตโนมัติ (วิทยาลัยอาชีวะ) – Vocational Timetable v2

Team lead: **Hojun** (plans, assigns work, reviews, merges results)

| Folder | Owner | What goes here |
|---|---|---|
| `engine/` | JARVIS | Python 3.12 solver pipeline (Heuristic → CP-SAT → GA), validator, PDF & template exporter |
| `server/` | DUMe | Node.js 26 + Express 4 API server, job store, static `web/dist/` hosting |
| `web/` | FRIDAY | Vue 3 + Vite + Tailwind CSS v4 frontend & dashboard |
| `design/` | KAREN | UI design, dashboard spec, PDF layout, colors, fonts, screen text |
| `qa/` | EDITH | Independent v2 timetable checker, test datasets, test plans, e2e tests |
| `docs/` | DUMe | `setup.bat`, `start.bat`, `deploy.md`, specs/plans, user guide |
| `data/` | Everyone | Reference vocational dataset (`vocational_dataset_csv/` and `.zip`) |
| `archive/v1/` | Archive | Original v1 FastAPI + plain HTML implementation |

## Quick Start (Windows)
1. Run `docs\setup.bat` (sets up `.venv` + Python packages and `npm ci` in `server/` and `web/`).
2. Run `docs\start.bat` (builds `web/dist` if needed, starts Express + Python engine on `http://localhost:8000`).

See [docs/deploy.md](docs/deploy.md) for Render Blueprint (`render.yaml`) and Docker deployment details.
