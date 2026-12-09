import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createJobDir(jobsDir) {
  const id = crypto.randomUUID();
  const dir = path.join(jobsDir, id);
  fs.mkdirSync(dir, { recursive: true });
  return { id, dir };
}

export function resolveJobDir(jobsDir, id) {
  if (!UUID_RE.test(id)) return null;
  const dir = path.join(jobsDir, id);
  return fs.existsSync(dir) ? dir : null;
}

export async function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    // Brief retry in case engine.cli is finishing a write
    if (err instanceof SyntaxError) {
      await new Promise((r) => setTimeout(r, 25));
      return JSON.parse(fs.readFileSync(filePath, "utf8"));
    }
    throw err;
  }
}

export function writeJsonAtomic(filePath, data) {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), "utf8");
  fs.renameSync(tmp, filePath);
}

export function cleanupExpiredJobs(jobsDir, ttlHours) {
  if (!fs.existsSync(jobsDir)) return;
  const cutoff = Date.now() - ttlHours * 3600 * 1000;
  for (const entry of fs.readdirSync(jobsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !UUID_RE.test(entry.name)) continue;
    const full = path.join(jobsDir, entry.name);
    try {
      if (fs.statSync(full).mtimeMs < cutoff) {
        fs.rmSync(full, { recursive: true, force: true });
      }
    } catch {
      // Ignore concurrent deletion
    }
  }
}
