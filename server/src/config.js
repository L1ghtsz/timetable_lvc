import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");

export function loadConfig(env = process.env) {
  const venvPython = path.join(ROOT, ".venv/Scripts/python.exe");
  const defaultPython =
    process.platform === "win32" && fs.existsSync(venvPython) ? venvPython : "python3";

  return {
    port: Number(env.PORT || 8000),
    accessCode: env.APP_ACCESS_CODE || "",
    maxUploadMb: Number(env.MAX_UPLOAD_MB || 5),
    solverTimeLimitSec: Number(env.SOLVER_TIME_LIMIT_SEC || 60),
    jobTtlHours: Number(env.JOB_TTL_HOURS || 24),
    jobsDir:
      env.JOBS_DIR ||
      (process.platform === "win32" ? path.join(os.tmpdir(), "timetable-jobs") : "/tmp/jobs"),
    enginePython: env.ENGINE_PYTHON || defaultPython,
    engineModule: env.ENGINE_MODULE || "engine.cli",
    engineCwd: ROOT,
    webDist: path.join(ROOT, "web/dist"),
  };
}
