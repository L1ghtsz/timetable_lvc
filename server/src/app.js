import fs from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { requireAccessCode } from "./auth.js";
import { runEngine } from "./engine.js";
import { createJobDir, readJsonIfExists, resolveJobDir, writeJsonAtomic } from "./jobs.js";

const ALLOWED_VIEWS = new Set(["group", "teacher", "room", "all"]);
const JOB_NOT_FOUND = { detail: "ไม่พบงานนี้ กรุณาอัปโหลดใหม่" };

function formatValidation(validation) {
  const { summary, ...checks } = validation;
  return { validation: checks, summary };
}

export function createApp(config) {
  fs.mkdirSync(config.jobsDir, { recursive: true });

  const app = express();
  const runningJobs = new Set();
  let templatePromise = null;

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

  app.use(express.json());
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
      ? Math.min(300, Math.max(10, parsedLimit))
      : config.solverTimeLimitSec;

    const resultPath = path.join(jobDir, "result.json");
    if (fs.existsSync(resultPath)) fs.unlinkSync(resultPath);
    for (const entry of fs.readdirSync(jobDir)) {
      if (entry.startsWith("pdf-") && entry.endsWith(".pdf")) {
        fs.unlinkSync(path.join(jobDir, entry));
      }
    }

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

  app.get("/api/result/:id", async (req, res) => {
    const jobDir = resolveJobDir(config.jobsDir, req.params.id);
    if (!jobDir) return res.status(404).json(JOB_NOT_FOUND);

    const result = await readJsonIfExists(path.join(jobDir, "result.json"));
    if (result) return res.json(result);

    const progress = await readJsonIfExists(path.join(jobDir, "progress.json"));
    if (progress) return res.json(progress);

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
    const safeId = itemId ? itemId.replace(/[^a-zA-Z0-9_-]/g, "_") : "all";
    const pdfPath = path.join(jobDir, `pdf-${view}-${safeId}.pdf`);

    if (!fs.existsSync(pdfPath)) {
      const args = ["pdf", "--job", jobDir, "--view", view, "--out", pdfPath];
      if (itemId) args.push("--id", itemId);
      const out = await runEngine(args, engineOpts(60_000));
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
