import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const VENV_PYTHON = path.join(ROOT, ".venv/Scripts/python.exe");
const FAKE_ENGINE = path.join(ROOT, "server/test/fake-engine.py");

function makeApp(overrides = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "timetable-srv-test-"));
  const jobsDir = path.join(tmpDir, "jobs");
  const webDist = path.join(tmpDir, "dist");
  fs.mkdirSync(jobsDir, { recursive: true });
  fs.mkdirSync(webDist, { recursive: true });
  fs.writeFileSync(path.join(webDist, "index.html"), "<!doctype html><html><body>SPA</body></html>");

  const config = {
    port: 0,
    accessCode: "",
    maxUploadMb: 5,
    solverTimeLimitSec: 60,
    jobTtlHours: 24,
    jobsDir,
    enginePython: fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : "python",
    engineModule: FAKE_ENGINE,
    engineCwd: ROOT,
    webDist,
    ...overrides,
  };
  return { app: createApp(config), tmpDir, jobsDir };
}

describe("Express timetable server (fake engine)", () => {
  let ctx;

  before(() => {
    ctx = makeApp();
  });

  after(() => {
    fs.rmSync(ctx.tmpDir, { recursive: true, force: true });
  });

  it("health works without code", async () => {
    const guarded = makeApp({ accessCode: "secret123" });
    try {
      const res = await request(guarded.app).get("/api/health");
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { status: "ok", version: "2.0.0" });
    } finally {
      fs.rmSync(guarded.tmpDir, { recursive: true, force: true });
    }
  });

  it("api needs access code when set", async () => {
    const guarded = makeApp({ accessCode: "secret123" });
    try {
      const unauth = await request(guarded.app).get("/api/template");
      assert.equal(unauth.status, 401);
      assert.equal(unauth.body.detail, "กรุณาใส่รหัสเข้าใช้งาน");

      const auth = await request(guarded.app)
        .get("/api/template")
        .set("X-Access-Code", "secret123");
      assert.equal(auth.status, 200);
    } finally {
      fs.rmSync(guarded.tmpDir, { recursive: true, force: true });
    }
  });

  it("upload rejects txt", async () => {
    const res = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("not a zip"), "bad.txt");
    assert.equal(res.status, 400);
    assert.equal(res.body.detail, "รองรับเฉพาะไฟล์ .zip หรือ .xlsx");
  });

  it("upload rejects oversize", async () => {
    const small = makeApp({ maxUploadMb: 0.001 });
    try {
      const res = await request(small.app)
        .post("/api/upload")
        .attach("file", Buffer.alloc(4096, 1), "big.zip");
      assert.equal(res.status, 413);
      assert.ok(res.body.detail.includes("ไฟล์ใหญ่เกิน"));
    } finally {
      fs.rmSync(small.tmpDir, { recursive: true, force: true });
    }
  });

  it("upload returns job and validation", async () => {
    const res = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    assert.equal(res.status, 200);
    assert.match(res.body.job_id, /^[0-9a-f-]{36}$/i);
    assert.equal(res.body.validation.ok, true);
    assert.deepEqual(res.body.validation.errors, []);
    assert.equal(res.body.ok, undefined);
    assert.equal(res.body.summary.total_hours, 342);
  });

  it("solve twice returns 409", async () => {
    const up = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    const jobId = up.body.job_id;

    const first = await request(ctx.app).post(`/api/solve/${jobId}`).send({});
    assert.equal(first.status, 202);
    assert.equal(first.body.status, "queued");

    const second = await request(ctx.app).post(`/api/solve/${jobId}`).send({});
    assert.equal(second.status, 409);
    assert.equal(second.body.detail, "กำลังจัดตารางอยู่ กรุณารอสักครู่");

    // Let background solve finish before cleanup
    for (let i = 0; i < 30; i++) {
      const r = await request(ctx.app).get(`/api/result/${jobId}`);
      if (r.body.status === "optimal") break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
  });

  it("unknown job 404 thai and job id with ../ 404", async () => {
    const missing = await request(ctx.app).get("/api/result/00000000-0000-4000-8000-000000000000");
    assert.equal(missing.status, 404);
    assert.equal(missing.body.detail, "ไม่พบงานนี้ กรุณาอัปโหลดใหม่");

    const traversal = await request(ctx.app).get("/api/result/..%2F..%2Fetc%2Fpasswd");
    assert.equal(traversal.status, 404);
    assert.equal(traversal.body.detail, "ไม่พบงานนี้ กรุณาอัปโหลดใหม่");
  });

  it("result returns not_started with validation before solve", async () => {
    const up = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    const jobId = up.body.job_id;

    const res = await request(ctx.app).get(`/api/result/${jobId}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "not_started");
    assert.deepEqual(res.body.stages, []);
    assert.deepEqual(res.body.validation, { ok: true, errors: [], warnings: [] });
    assert.equal(res.body.summary.total_hours, 342);
  });

  it("result returns progress then result", async () => {
    const up = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    const jobId = up.body.job_id;

    await request(ctx.app).post(`/api/solve/${jobId}`).send({});
    const initial = await request(ctx.app).get(`/api/result/${jobId}`);
    assert.equal(initial.status, 200);
    assert.ok(["queued", "running", "optimal"].includes(initial.body.status));

    let finalBody = initial.body;
    for (let i = 0; i < 40 && finalBody.status !== "optimal"; i++) {
      await new Promise((ok) => setTimeout(ok, 50));
      const r = await request(ctx.app).get(`/api/result/${jobId}`);
      finalBody = r.body;
    }
    assert.equal(finalBody.status, "optimal");
    assert.equal(finalBody.dashboard.cards.clashes, 0);

    const pdf = await request(ctx.app).get(`/api/export/${jobId}.pdf?view=group`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers["content-type"], "application/pdf");
    assert.equal(pdf.body.subarray(0, 4).toString("utf8"), "%PDF");
  });

  it("re-solve clears cached pdf", async () => {
    const up = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    const jobId = up.body.job_id;

    const waitOptimal = async () => {
      for (let i = 0; i < 40; i++) {
        const r = await request(ctx.app).get(`/api/result/${jobId}`);
        if (r.body.status === "optimal") return;
        await new Promise((ok) => setTimeout(ok, 50));
      }
      assert.fail("solve did not finish in time");
    };

    await request(ctx.app).post(`/api/solve/${jobId}`).send({});
    await waitOptimal();
    const pdf1 = await request(ctx.app).get(`/api/export/${jobId}.pdf?view=group`);
    const pdf2 = await request(ctx.app).get(`/api/export/${jobId}.pdf?view=group`);
    assert.deepEqual(pdf2.body, pdf1.body);

    await request(ctx.app).post(`/api/solve/${jobId}`).send({});
    await waitOptimal();
    const pdf3 = await request(ctx.app).get(`/api/export/${jobId}.pdf?view=group`);
    assert.notDeepEqual(pdf3.body, pdf1.body);
  });

  it("solve clamps time limit", async () => {
    const waitOptimal = async (jobId) => {
      for (let i = 0; i < 40; i++) {
        const r = await request(ctx.app).get(`/api/result/${jobId}`);
        if (r.body.status === "optimal") return;
        await new Promise((ok) => setTimeout(ok, 50));
      }
      assert.fail("solve did not finish in time");
    };

    const up1 = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    await request(ctx.app).post(`/api/solve/${up1.body.job_id}`).send({ time_limit_sec: 1e9 });
    await waitOptimal(up1.body.job_id);
    const high = JSON.parse(fs.readFileSync(path.join(ctx.jobsDir, up1.body.job_id, "solve_args.json"), "utf8"));
    assert.equal(high.time_limit, 300);

    const up2 = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    await request(ctx.app).post(`/api/solve/${up2.body.job_id}`).send({ time_limit_sec: 1 });
    await waitOptimal(up2.body.job_id);
    const low = JSON.parse(fs.readFileSync(path.join(ctx.jobsDir, up2.body.job_id, "solve_args.json"), "utf8"));
    assert.equal(low.time_limit, 10);
  });

  it("spa fallback serves index.html", async () => {
    const res = await request(ctx.app).get("/jobs/some-id/dashboard");
    assert.equal(res.status, 200);
    assert.ok(res.text.includes("SPA"));

    const nope = await request(ctx.app).get("/nope");
    assert.equal(nope.status, 200);
    assert.ok(nope.text.includes("SPA"));
  });
});

describe("Express timetable server (real engine)", () => {
  const hasRealEngine =
    fs.existsSync(VENV_PYTHON) &&
    fs.existsSync(path.join(ROOT, "engine/cli.py")) &&
    fs.existsSync(path.join(ROOT, "data/vocational_dataset_csv.zip"));

  it("full flow with real engine", { skip: !hasRealEngine }, async () => {
    const real = makeApp({ enginePython: VENV_PYTHON, engineModule: "engine.cli" });
    try {
      const zipBuf = fs.readFileSync(path.join(ROOT, "data/vocational_dataset_csv.zip"));
      const up = await request(real.app)
        .post("/api/upload")
        .attach("file", zipBuf, "vocational_dataset_csv.zip");
      assert.equal(up.status, 200);
      assert.equal(up.body.validation.ok, true);

      const jobId = up.body.job_id;
      const start = await request(real.app).post(`/api/solve/${jobId}`).send({ time_limit_sec: 60 });
      assert.equal(start.status, 202);

      let body = {};
      for (let i = 0; i < 150; i++) {
        const res = await request(real.app).get(`/api/result/${jobId}`);
        body = res.body;
        if (["optimal", "feasible", "infeasible", "error"].includes(body.status)) break;
        await new Promise((ok) => setTimeout(ok, 500));
      }
      assert.ok(["optimal", "feasible"].includes(body.status));
      assert.equal(body.dashboard.cards.clashes, 0);

      const pdf = await request(real.app).get(`/api/export/${jobId}.pdf?view=group`);
      assert.equal(pdf.status, 200);
      assert.equal(pdf.body.subarray(0, 4).toString("utf8"), "%PDF");
    } finally {
      fs.rmSync(real.tmpDir, { recursive: true, force: true });
    }
  });
});
