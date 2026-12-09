import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { requireAccessCode } from "./auth.js";
import { runEngine } from "./engine.js";
import { createJobDir, readJsonIfExists, resolveJobDir, writeJsonAtomic } from "./jobs.js";

const ALLOWED_VIEWS = new Set(["group", "teacher", "room", "all"]);
const DATA_TABLES = [
  "courses",
  "course_rooms",
  "rooms",
  "student_groups",
  "study_plans",
  "teachers",
  "teacher_courses",
  "teacher_locks",
  "settings",
];
const DATA_TABLE_SET = new Set(DATA_TABLES);
const MAX_DATA_ROWS = 5000;
const JOB_NOT_FOUND = { detail: "ไม่พบงานนี้ กรุณาอัปโหลดใหม่" };

function formatValidation(validation) {
  const { summary, ...checks } = validation;
  return { validation: checks, summary };
}

function normalizeTables(raw) {
  const out = {};
  for (const table of DATA_TABLES) {
    out[table] = Array.isArray(raw?.[table]) ? raw[table] : [];
  }
  return out;
}

function isStringRowArray(rows) {
  return (
    Array.isArray(rows) &&
    rows.every(
      (row) =>
        typeof row === "object" &&
        row !== null &&
        !Array.isArray(row) &&
        Object.values(row).every((val) => typeof val === "string"),
    )
  );
}

function clearSolvedArtifacts(jobDir) {
  for (const name of ["result.json", "progress.json"]) {
    const file = path.join(jobDir, name);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  for (const entry of fs.readdirSync(jobDir)) {
    if (entry.startsWith("pdf-") && entry.endsWith(".pdf")) {
      fs.unlinkSync(path.join(jobDir, entry));
    }
  }
}

export function createApp(config) {
  fs.mkdirSync(config.jobsDir, { recursive: true });

  const app = express();
  const runningJobs = new Set();
  const jobQueues = new Map();
  let templatePromise = null;
  let schemaCache = null;
  let schemaPromise = null;

  const withJobLock = (id, fn) => {
    const prev = jobQueues.get(id) || Promise.resolve();
    const next = prev.then(fn, fn);
    jobQueues.set(id, next);
    next.finally(() => {
      if (jobQueues.get(id) === next) jobQueues.delete(id);
    });
    return next;
  };

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: Math.max(1, Math.floor(config.maxUploadMb * 1024 * 1024)) },
  }).single("file");

  const engineOpts = (timeoutMs) => ({
    cwd: config.engineCwd,
    timeoutMs,
    python: config.enginePython,
    module: config.engineModule || "engine.cli",
  });

  app.use(express.json({ limit: config.maxDataBodyLimit || "2mb" }));
  app.use((err, _req, res, next) => {
    if (err?.type === "entity.too.large" || err?.status === 413) {
      return res.status(413).json({ detail: "ข้อมูลมีขนาดใหญ่เกิน 2 MB" });
    }
    if (err?.type === "entity.parse.failed" || err?.status === 400) {
      return res.status(400).json({ detail: "รูปแบบ JSON ไม่ถูกต้อง" });
    }
    return next(err);
  });
  app.use("/api", requireAccessCode(config));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", version: "2.0.0" });
  });

  app.get("/api/template", async (_req, res) => {
    const templatePath = path.join(config.jobsDir, "template.xlsx");
    if (!fs.existsSync(templatePath)) {
      if (!templatePromise) {
        templatePromise = runEngine(
          ["template", "--out", templatePath],
          engineOpts(30_000),
        ).finally(() => {
          templatePromise = null;
        });
      }
      const out = await templatePromise;
      if (out.code !== 0 || !fs.existsSync(templatePath)) {
        return res.status(500).json({ detail: out.stderr.trim() || "สร้างไฟล์แม่แบบไม่สำเร็จ" });
      }
    }
    return res.download(templatePath, "template.xlsx");
  });

  app.get("/api/data/schema", async (_req, res) => {
    if (schemaCache) return res.json(schemaCache);
    if (!schemaPromise) {
      schemaPromise = runEngine(["schema"], engineOpts(30_000))
        .then((out) => {
          if (out.code !== 0) throw new Error(out.stderr.trim() || "โหลดโครงสร้างข้อมูลไม่สำเร็จ");
          schemaCache = JSON.parse(out.stdout);
          return schemaCache;
        })
        .finally(() => {
          schemaPromise = null;
        });
    }
    try {
      return res.json(await schemaPromise);
    } catch (err) {
      return res.status(500).json({ detail: err.message || "โหลดโครงสร้างข้อมูลไม่สำเร็จ" });
    }
  });

  app.post("/api/jobs", async (_req, res) => {
    const { id, dir } = createJobDir(config.jobsDir);
    const tablesPath = path.join(dir, "tables.json");
    writeJsonAtomic(tablesPath, normalizeTables());
    const out = await runEngine(["validate", "--tables", tablesPath, "--out", dir], engineOpts(60_000));
    const validation = await readJsonIfExists(path.join(dir, "validation.json"));
    if (out.code !== 0 || !validation) {
      return res.status(500).json({ detail: out.stderr.trim() || "สร้างงานใหม่ไม่สำเร็จ" });
    }
    return res.status(201).json({ job_id: id });
  });

  app.get("/api/data/:id", async (req, res) => {
    const jobDir = resolveJobDir(config.jobsDir, req.params.id);
    if (!jobDir) return res.status(404).json(JOB_NOT_FOUND);

    const tables = await readJsonIfExists(path.join(jobDir, "tables.json"));
    const validation = await readJsonIfExists(path.join(jobDir, "validation.json"));
    if (!tables && !validation) return res.status(404).json(JOB_NOT_FOUND);

    const has_result = fs.existsSync(path.join(jobDir, "result.json"));
    const formatted = validation
      ? formatValidation(validation)
      : { validation: { ok: false, errors: [], warnings: [] }, summary: {} };
    return res.json({ tables: normalizeTables(tables), ...formatted, has_result });
  });

  app.put("/api/data/:id/:table", async (req, res) => {
    const { id, table } = req.params;
    const jobDir = resolveJobDir(config.jobsDir, id);
    if (!jobDir) return res.status(404).json(JOB_NOT_FOUND);

    if (!DATA_TABLE_SET.has(table)) {
      return res.status(400).json({ detail: "ไม่พบชื่อตารางที่ระบุ" });
    }
    const rows = req.body?.rows;
    if (!isStringRowArray(rows)) {
      return res.status(400).json({ detail: "ข้อมูลตารางต้องเป็นรายการของข้อความ" });
    }
    if (rows.length > MAX_DATA_ROWS) {
      return res.status(400).json({ detail: `จำนวนแถวต่อตารางต้องไม่เกิน ${MAX_DATA_ROWS} แถว` });
    }
    if (runningJobs.has(id)) {
      return res.status(409).json({ detail: "กำลังจัดตารางอยู่ กรุณารอสักครู่" });
    }

    return withJobLock(id, async () => {
      if (runningJobs.has(id)) {
        return res.status(409).json({ detail: "กำลังจัดตารางอยู่ กรุณารอสักครู่" });
      }
      const tablesPath = path.join(jobDir, "tables.json");
      const current = normalizeTables(await readJsonIfExists(tablesPath));
      const nextTables = { ...current, [table]: rows };
      writeJsonAtomic(tablesPath, nextTables);
      clearSolvedArtifacts(jobDir);
      const exportPath = path.join(jobDir, "export.xlsx");
      if (fs.existsSync(exportPath)) fs.unlinkSync(exportPath);

      const out = await runEngine(["validate", "--tables", tablesPath, "--out", jobDir], engineOpts(60_000));
      const validation = await readJsonIfExists(path.join(jobDir, "validation.json"));
      if (out.code !== 0 || !validation) {
        return res.status(500).json({ detail: out.stderr.trim() || "ตรวจข้อมูลไม่สำเร็จ" });
      }
      return res.json({ tables: nextTables, ...formatValidation(validation) });
    });
  });

  app.get("/api/data/:id/export.xlsx", async (req, res) => {
    const { id } = req.params;
    const jobDir = resolveJobDir(config.jobsDir, id);
    if (!jobDir) return res.status(404).json(JOB_NOT_FOUND);

    const tablesPath = path.join(jobDir, "tables.json");
    if (!fs.existsSync(tablesPath)) return res.status(404).json(JOB_NOT_FOUND);

    return withJobLock(id, async () => {
      const exportPath = path.join(jobDir, "export.xlsx");
      if (!fs.existsSync(exportPath)) {
        const out = await runEngine(["export", "--tables", tablesPath, "--out", exportPath], engineOpts(60_000));
        if (out.code !== 0 || !fs.existsSync(exportPath)) {
          return res.status(500).json({ detail: out.stderr.trim() || "สร้างไฟล์ Excel ไม่สำเร็จ" });
        }
      }
      return res.download(exportPath, "timetable-data.xlsx");
    });
  });

  app.post("/api/upload", (req, res) => {
    upload(req, res, async (err) => {
      if (err) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({ detail: `ไฟล์ใหญ่เกิน ${config.maxUploadMb} MB` });
        }
        return res.status(400).json({ detail: "อัปโหลดไฟล์ไม่สำเร็จ" });
      }
      if (!req.file) {
        return res.status(400).json({ detail: "กรุณาเลือกไฟล์ .zip หรือ .xlsx" });
      }

      const ext = path.extname(req.file.originalname || "").toLowerCase();
      if (ext !== ".zip" && ext !== ".xlsx") {
        return res.status(400).json({ detail: "รองรับเฉพาะไฟล์ .zip หรือ .xlsx" });
      }

      const { id, dir } = createJobDir(config.jobsDir);
      const uploadPath = path.join(dir, `upload${ext}`);
      fs.writeFileSync(uploadPath, req.file.buffer);

      const out = await runEngine(["validate", "--upload", uploadPath, "--job", dir], engineOpts(60_000));
      const validation = await readJsonIfExists(path.join(dir, "validation.json"));
      if (out.code !== 0 || !validation) {
        return res.status(500).json({ detail: out.stderr.trim() || "ตรวจข้อมูลไม่สำเร็จ" });
      }
      return res.json({ job_id: id, ...formatValidation(validation) });
    });
  });

  app.post("/api/solve/:id", async (req, res) => {
    const { id } = req.params;
    const jobDir = resolveJobDir(config.jobsDir, id);
    if (!jobDir) return res.status(404).json(JOB_NOT_FOUND);

    return withJobLock(id, async () => {
      const validation = await readJsonIfExists(path.join(jobDir, "validation.json"));
      if (!validation?.ok) {
        return res.status(400).json({ detail: "ข้อมูลยังมีข้อผิดพลาด กรุณาแก้ไขก่อนจัดตาราง" });
      }
      if (runningJobs.has(id)) {
        return res.status(409).json({ detail: "กำลังจัดตารางอยู่ กรุณารอสักครู่" });
      }

      const rawLimit = req.body?.time_limit_sec;
      const parsedLimit = rawLimit == null ? NaN : Number(rawLimit);
      const timeLimit = Number.isFinite(parsedLimit)
        ? Math.min(300, Math.max(20, parsedLimit)) // under 20 s a slow host may find no timetable (EDITH, 055a631)
        : config.solverTimeLimitSec;

      clearSolvedArtifacts(jobDir);

      const resultPath = path.join(jobDir, "result.json");
      const progressPath = path.join(jobDir, "progress.json");
      writeJsonAtomic(progressPath, { status: "queued", stage: "heuristic", stages: [] });
      runningJobs.add(id);

      res.status(202).json({ status: "queued" });

      (async () => {
        try {
          const out = await runEngine(
            ["solve", "--job", jobDir, "--time-limit", String(timeLimit), "--workers", "0", "--seed", "1"],
            engineOpts((timeLimit + 30) * 1000),
          );
          if ((out.code !== 0 || !fs.existsSync(resultPath)) && fs.existsSync(jobDir)) {
            const errObj = {
              status: "error",
              stage: "done",
              stages: [],
              detail: out.stderr.trim() || "จัดตารางไม่สำเร็จ",
            };
            writeJsonAtomic(progressPath, errObj);
            writeJsonAtomic(resultPath, errObj);
          }
        } catch (err) {
          if (fs.existsSync(jobDir)) {
            const errObj = { status: "error", stage: "done", stages: [], detail: err.message };
            writeJsonAtomic(progressPath, errObj);
            writeJsonAtomic(resultPath, errObj);
          }
        } finally {
          runningJobs.delete(id);
        }
      })();
    });
  });

  app.get("/api/result/:id", async (req, res) => {
    const jobDir = resolveJobDir(config.jobsDir, req.params.id);
    if (!jobDir) return res.status(404).json(JOB_NOT_FOUND);

    const result = await readJsonIfExists(path.join(jobDir, "result.json"));
    if (result) return res.json(result);

    const progress = await readJsonIfExists(path.join(jobDir, "progress.json"));
    if (progress) {
      // Server clock, not the browser's, so the progress bar is right even if the user's clock is off.
      if (progress.status === "running" && Number.isFinite(progress.started_at)) {
        progress.elapsed_sec = Math.max(0, Date.now() / 1000 - progress.started_at);
      }
      return res.json(progress);
    }

    const validation = await readJsonIfExists(path.join(jobDir, "validation.json"));
    if (validation) {
      return res.json({ status: "not_started", stages: [], ...formatValidation(validation) });
    }

    return res.status(404).json(JOB_NOT_FOUND);
  });

  app.get("/api/export/:id.pdf", async (req, res) => {
    const jobDir = resolveJobDir(config.jobsDir, req.params.id);
    if (!jobDir) return res.status(404).json(JOB_NOT_FOUND);

    const result = await readJsonIfExists(path.join(jobDir, "result.json"));
    if (!result) return res.status(409).json({ detail: "กรุณาจัดตารางก่อนดาวน์โหลด PDF" });

    const view = String(req.query.view || "group");
    if (!ALLOWED_VIEWS.has(view)) {
      return res.status(400).json({ detail: "มุมมอง PDF ไม่ถูกต้อง" });
    }

    const itemId = typeof req.query.id === "string" && req.query.id.trim() ? req.query.id.trim() : null;
    // Filters only narrow multi-page downloads; a single item ignores them.
    const filter = (name) => (!itemId && typeof req.query[name] === "string" ? req.query[name].trim() : "");
    const dept = filter("f_dept");
    const level = filter("f_level");
    const filterKey = dept || level
      ? `-f${createHash("sha1").update(`${dept}\n${level}`).digest("hex").slice(0, 12)}`
      : "";
    const safeId = itemId ? itemId.replace(/[^a-zA-Z0-9_-]/g, "_") : "all";
    const pdfPath = path.join(jobDir, `pdf-${view}-${safeId}${filterKey}.pdf`);

    if (!fs.existsSync(pdfPath)) {
      const args = ["pdf", "--job", jobDir, "--view", view, "--out", pdfPath];
      if (itemId) args.push("--id", itemId);
      // "--opt=value" keeps a value that starts with "-" from being read as an option.
      if (dept) args.push(`--dept=${dept}`);
      if (level) args.push(`--level=${level}`);
      const out = await runEngine(args, engineOpts(60_000));
      if (out.code === 3) {
        return res.status(404).json({ detail: "ไม่มีรายการตรงกับตัวกรอง" });
      }
      if (out.code !== 0 || !fs.existsSync(pdfPath)) {
        return res.status(500).json({ detail: out.stderr.trim() || "สร้าง PDF ไม่สำเร็จ" });
      }
    }

    res.type("application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="timetable-${view}.pdf"`);
    return res.sendFile(pdfPath);
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ detail: "ไม่พบเส้นทาง API" });
  });

  if (fs.existsSync(config.webDist)) {
    app.use(express.static(config.webDist));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(config.webDist, "index.html"));
    });
  }

  return app;
}
