# Cloud & Docker Deployment Guide (คู่มือการนำขึ้นระบบคลาวด์)

**Primary cloud target: Render** (via `render.yaml` Blueprint + multi-stage `Dockerfile` at the project root).  
The Docker image builds the Vue 3 + Tailwind frontend (`node:26-bookworm-slim`) and runs the Express server (`server/index.js`, Node 26) + Python solver/PDF engine (`python:3.12-slim`, `engine.cli`) on `$PORT` (default `8000`).

> **Important before deploying:**
> - Never deploy or publish without explicit user approval.
> - Keep **1 instance** (`numInstances: 1`), because active timetable jobs live in `$JOBS_DIR` (`/tmp/jobs`). If the container restarts, users see `"กรุณาอัปโหลดใหม่"` and re-upload their `.zip` or `.xlsx` file.
> - **Docker build note:** Docker is not installed on this development machine (and should not be installed unasked). The `Dockerfile` was reviewed statically, and the **first real Docker build will happen on Render** after the user approves deployment.

---

## 1. Deploy to Render (Primary Target)

### Which Render Plan Should We Pick?
Checked live on `https://render.com/pricing` on **2026-12-09** (Web Services compute tiers; workspace Hobby plan is `$0/mo + compute`):

| Render Compute Plan ID | Label | Price | CPU | RAM | Idle Behavior | Fit for This App |
|---|---|---|---|---|---|---|
| `free` | Free | `$0/month` | Less than 1 CPU | `512 MB` | Spins down after 15 min idle (~1 min cold start; clears `/tmp/jobs`) | Good for free trials / testing; increase `SOLVER_TIME_LIMIT_SEC` if needed |
| `0.5c-512mb` | Starter | `$7/month` | Less than 1 CPU (`0.5 CPU`) | `512 MB` | **Always-on** (no spin-down) | **Recommended budget production plan** if peak solver RAM fits safely below 512 MB |
| `1c-2g` | Standard | `$25/month` | `1 CPU` | `2 GB` | **Always-on** (no spin-down) | **Recommended safe production plan** for full `1 CPU` speed and `2 GB` RAM headroom (> `1 vCPU / 1 GB` spec target) |

**Our recommendation:**
- **For testing / one-off term scheduling:** Start on **`free` (`$0/month`)** (`render.yaml` defaults to `plan: free` so nothing is billed unexpectedly). Note that 15 minutes of inactivity stops the container and clears `/tmp/jobs`, and the fractional CPU may require raising `SOLVER_TIME_LIMIT_SEC` (e.g. `90`–`120`).
- **For regular college use:** Use **`0.5c-512mb` (`$7/month`)** for always-on access if memory stays comfortably under 512 MB, or **`1c-2g` (`$25/month`)** for guaranteed `1 CPU / 2 GB RAM` speed and headroom.

### Step-by-Step Render Blueprint Deploy (`render.yaml`)
`webapp-team/render.yaml` is configured for:
- `runtime: docker` (`./Dockerfile`)
- `numInstances: 1`
- `healthCheckPath: /api/health`
- Environment variables (`MAX_UPLOAD_MB=5`, `SOLVER_TIME_LIMIT_SEC=60`, `JOB_TTL_HOURS=24`, `JOBS_DIR=/tmp/jobs`, `ENGINE_PYTHON=python3`)
- `APP_ACCESS_CODE` marked `sync: false` so you enter the passcode securely in the Render Dashboard (never committed to Git).

Steps:
1. *(After user approves)* Push the repository to GitHub or GitLab.
2. Sign in to the [Render Dashboard](https://dashboard.render.com/), click **New + → Blueprint**, and select the repository.
3. Render reads `render.yaml`:
   - Choose a region (for Thailand, **Singapore** gives the lowest latency; you can uncomment `region: singapore` in `render.yaml` or choose it in the UI).
   - When prompted for **`APP_ACCESS_CODE`**, enter a private passcode for staff (or leave blank to disable passcode protection).
4. Click **Apply / Create Web Service**. Render builds the `Dockerfile` and checks `GET /api/health`.
5. Once status is **Live**, open `https://<your-service>.onrender.com`:
   - Verify `GET /api/health` returns `{"status":"ok","version":"2.0.0"}`.
   - Test uploading `data/vocational_dataset_csv.zip` and downloading a Thai PDF.
6. *(Optional)* Switch between `free`, `0.5c-512mb`, and `1c-2g` in `render.yaml` or Render **Settings → Instance Type**.

---

## 2. Environment Variables Reference

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8000` | Port Express listens on (Render/Cloud Run inject this automatically) |
| `APP_ACCESS_CODE` | *(empty)* | Optional passcode. If set, the UI prompts once and sends header `X-Access-Code` |
| `MAX_UPLOAD_MB` | `5` | Max `.zip` or `.xlsx` upload size in MB |
| `SOLVER_TIME_LIMIT_SEC` | `60` | Total solver pipeline budget in seconds |
| `JOB_TTL_HOURS` | `24` | Hours before old jobs in `JOBS_DIR` are deleted |
| `JOBS_DIR` | `/tmp/jobs` | Ephemeral directory for job folders (`%TEMP%\timetable-jobs` on Windows) |
| `ENGINE_PYTHON` | `python3` | Python executable for `engine.cli` (`.venv\Scripts\python.exe` in `docs\start.bat`) |

Health check endpoint: `GET /api/health` → `{"status":"ok","version":"2.0.0"}`.

---

## 3. Local Setup & Docker Testing

### Running Locally on Windows
- Run `docs\setup.bat` once to set up `.venv`, Python packages, and `npm ci` in `server/` and `web/`.
- Run `docs\start.bat` to build `web/dist` (if missing) and launch Express + Python engine at `http://localhost:8000`.
- **PowerShell tip:** On Windows machines where PowerShell execution policy is `Restricted`, running `npm` in PowerShell hits `npm.ps1` and fails with `UnauthorizedAccess`. Use `npm.cmd` (for example `npm.cmd install`, `npm.cmd test`, `npm.cmd run build`) in PowerShell, or run `docs\setup.bat` / `docs\start.bat` in `cmd.exe`.

### Testing with Docker (If Installed Later)
Run from the `webapp-team/` project root:

```bash
docker build -t timetable .
docker run -p 8000:8000 timetable
```

Or with Docker Compose and an optional access code:

```bash
APP_ACCESS_CODE=my-school-code docker compose up --build
```

Then verify `http://localhost:8000/api/health` returns `{"status":"ok","version":"2.0.0"}`.

---

## 4. Alternative Target: Google Cloud Run

Requires the [Google Cloud CLI (`gcloud`)](https://cloud.google.com/sdk/docs/install) signed in to a billing-enabled project.

Run from the `webapp-team/` project root:

```bash
gcloud run deploy timetable-app \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --cpu 1 \
  --memory 1Gi \
  --min-instances 0 \
  --max-instances 1 \
  --set-env-vars "MAX_UPLOAD_MB=5,SOLVER_TIME_LIMIT_SEC=60,JOB_TTL_HOURS=24,JOBS_DIR=/tmp/jobs,ENGINE_PYTHON=python3,APP_ACCESS_CODE=YOUR_CODE_HERE"
```

- `--max-instances 1` keeps all requests for a job on the same instance.
- `--memory 1Gi --cpu 1` matches the `1 vCPU / 1 GB` spec target.
- Cloud Run injects `PORT` automatically (usually `8080`), which `server/index.js` uses via `${PORT:-8000}`.

---

## 5. Alternative Target: Hugging Face Spaces (Docker)

1. Create a new Space at [huggingface.co/new-space](https://huggingface.co/new-space) with **Space SDK: Docker → Blank** and **Hardware: CPU basic (2 vCPU · 16 GB)**.
2. In the Space's `README.md` frontmatter on Hugging Face, set `app_port: 8000`:
   ```yaml
   ---
   title: Auto Teaching Timetable
   sdk: docker
   app_port: 8000
   ---
   ```
3. Under **Settings → Variables and secrets**, add Secret `APP_ACCESS_CODE` (recommended for public Spaces) and optional variables (`MAX_UPLOAD_MB`, `SOLVER_TIME_LIMIT_SEC`, `JOB_TTL_HOURS`, `JOBS_DIR`).
4. Push `Dockerfile`, `.dockerignore`, `engine/`, `server/`, `web/`, `data/`, and the Space `README.md` to the Space repo.
