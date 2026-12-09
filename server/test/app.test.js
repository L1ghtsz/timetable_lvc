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

  it("result adds elapsed_sec while the engine is running", async () => {
    const up = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    const jobDir = path.join(ctx.jobsDir, up.body.job_id);
    fs.writeFileSync(path.join(jobDir, "progress.json"), JSON.stringify({
      status: "running", stages: [], started_at: Date.now() / 1000 - 5, time_limit: 60,
    }));
    const res = await request(ctx.app).get(`/api/result/${up.body.job_id}`);
    assert.equal(res.body.time_limit, 60);
    assert.ok(res.body.elapsed_sec >= 5 && res.body.elapsed_sec < 15, String(res.body.elapsed_sec));

    fs.writeFileSync(path.join(jobDir, "progress.json"), JSON.stringify({ status: "queued", stages: [] }));
    const queued = await request(ctx.app).get(`/api/result/${up.body.job_id}`);
    assert.equal(queued.body.elapsed_sec, undefined);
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

  it("download-all passes department and level filters and caches per filter", async () => {
    const up = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    const jobId = up.body.job_id;
    await request(ctx.app).post(`/api/solve/${jobId}`).send({});
    for (let i = 0; i < 40; i++) {
      const r = await request(ctx.app).get(`/api/result/${jobId}`);
      if (r.body.status === "optimal") break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    const get = (query) => request(ctx.app).get(`/api/export/${jobId}.pdf?${query}`)
      .buffer(true).parse((res, cb) => { const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    const dept = encodeURIComponent("ช่างยนต์");

    const filtered = await get(`view=all&f_dept=${dept}&f_level=1`);
    assert.equal(filtered.status, 200);
    assert.match(filtered.body.toString("utf8"), /%filter=ช่างยนต์\|1/);
    assert.deepEqual((await get(`view=all&f_dept=${dept}&f_level=1`)).body, filtered.body);

    const other = await get(`view=all&f_level=2`);
    assert.match(other.body.toString("utf8"), /%filter=\|2/);
    const unfiltered = await get("view=all");
    assert.match(unfiltered.body.toString("utf8"), /%filter=\|\n/);

    const none = await request(ctx.app).get(`/api/export/${jobId}.pdf?view=all&f_dept=${encodeURIComponent("ไม่มี")}`);
    assert.equal(none.status, 404);
    assert.equal(none.body.detail, "ไม่มีรายการตรงกับตัวกรอง");
    const dash = await get("view=all&f_dept=-x");
    assert.match(dash.body.toString("utf8"), /%filter=-x\|/);

    // A single item ignores the filters.
    const single = await get(`view=group&id=G01&f_dept=${dept}`);
    assert.match(single.body.toString("utf8"), /%filter=\|\n/);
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
    assert.equal(low.time_limit, 20);
  });

  it("spa fallback serves index.html", async () => {
    const res = await request(ctx.app).get("/jobs/some-id/dashboard");
    assert.equal(res.status, 200);
    assert.ok(res.text.includes("SPA"));

    const nope = await request(ctx.app).get("/nope");
    assert.equal(nope.status, 200);
    assert.ok(nope.text.includes("SPA"));
  });

  it("data endpoints require access code when set", async () => {
    const guarded = makeApp({ accessCode: "secret123" });
    try {
      const fakeId = "00000000-0000-4000-8000-000000000000";
      for (const [method, url] of [
        ["get", "/api/data/schema"],
        ["post", "/api/jobs"],
        ["get", `/api/data/${fakeId}`],
        ["put", `/api/data/${fakeId}/teachers`],
        ["get", `/api/data/${fakeId}/export.xlsx`],
      ]) {
        const unauth = await request(guarded.app)[method](url);
        assert.equal(unauth.status, 401, `${method.toUpperCase()} ${url} should require access code`);
      }

      const okSchema = await request(guarded.app).get("/api/data/schema").set("X-Access-Code", "secret123");
      assert.equal(okSchema.status, 200);
      const okJob = await request(guarded.app).post("/api/jobs").set("X-Access-Code", "secret123");
      assert.equal(okJob.status, 201);
    } finally {
      fs.rmSync(guarded.tmpDir, { recursive: true, force: true });
    }
  });

  it("schema endpoint caches engine output in memory", async () => {
    const counted = makeApp();
    const countFile = path.join(counted.tmpDir, "schema-calls.txt");
    const spyScript = path.join(counted.tmpDir, "spy_engine.py");
    fs.writeFileSync(
      spyScript,
      [
        "import json, sys, pathlib",
        "if len(sys.argv) > 1 and sys.argv[1] == 'schema':",
        `    p = pathlib.Path(${JSON.stringify(countFile)})`,
        "    n = int(p.read_text()) + 1 if p.exists() else 1",
        "    p.write_text(str(n))",
        "    print(json.dumps({'courses': {'label': 'รายวิชา', 'columns': [], 'key': [], 'refs': [], 'rules': []}}))",
        "    raise SystemExit(0)",
      ].join("\n"),
      "utf8",
    );
    const spyApp = createApp({
      port: 0,
      accessCode: "",
      maxUploadMb: 5,
      solverTimeLimitSec: 60,
      jobTtlHours: 24,
      jobsDir: counted.jobsDir,
      enginePython: fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : "python",
      engineModule: spyScript,
      engineCwd: ROOT,
      webDist: path.join(counted.tmpDir, "dist"),
    });
    try {
      const r1 = await request(spyApp).get("/api/data/schema");
      const r2 = await request(spyApp).get("/api/data/schema");
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r1.body.courses.label, "รายวิชา");
      assert.equal(fs.readFileSync(countFile, "utf8"), "1");
    } finally {
      fs.rmSync(counted.tmpDir, { recursive: true, force: true });
    }
  });

  it("POST /api/jobs creates empty 9-table job", async () => {
    const created = await request(ctx.app).post("/api/jobs");
    assert.equal(created.status, 201);
    assert.match(created.body.job_id, /^[0-9a-f-]{36}$/i);

    const data = await request(ctx.app).get(`/api/data/${created.body.job_id}`);
    assert.equal(data.status, 200);
    assert.equal(data.body.has_result, false);
    assert.equal(data.body.validation.ok, false);
    for (const table of [
      "courses",
      "course_rooms",
      "rooms",
      "student_groups",
      "study_plans",
      "teachers",
      "teacher_courses",
      "teacher_locks",
      "settings",
    ]) {
      assert.deepEqual(data.body.tables[table], []);
    }
  });

  it("PUT /api/data/:id/:table updates table, re-validates, and clears old results", async () => {
    const up = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    const jobId = up.body.job_id;

    await request(ctx.app).post(`/api/solve/${jobId}`).send({});
    for (let i = 0; i < 40; i++) {
      const r = await request(ctx.app).get(`/api/result/${jobId}`);
      if (r.body.status === "optimal") break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    const pdfRes = await request(ctx.app).get(`/api/export/${jobId}.pdf?view=group`);
    assert.equal(pdfRes.status, 200);

    const beforeEdit = await request(ctx.app).get(`/api/data/${jobId}`);
    assert.equal(beforeEdit.status, 200);
    assert.equal(beforeEdit.body.has_result, true);

    const edited = await request(ctx.app)
      .put(`/api/data/${jobId}/teachers`)
      .send({ rows: [{ "รหัสครู": "BAD", "ชื่อ–นามสกุลครู (สมมติ)": "ครูเอ" }] });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.validation.ok, false);
    assert.equal(edited.body.validation.errors[0].table, "teachers");
    assert.equal(edited.body.tables.teachers.length, 1);

    const afterData = await request(ctx.app).get(`/api/data/${jobId}`);
    assert.equal(afterData.body.has_result, false);
    const afterResult = await request(ctx.app).get(`/api/result/${jobId}`);
    assert.equal(afterResult.body.status, "not_started");
    const pdfAfter = await request(ctx.app).get(`/api/export/${jobId}.pdf?view=group`);
    assert.equal(pdfAfter.status, 409);
    assert.equal(fs.existsSync(path.join(ctx.jobsDir, jobId, "pdf-group-all.pdf")), false);
  });

  it("PUT /api/data rejects 404, bad table/rows/row-limit 400, and oversize 413", async () => {
    const created = await request(ctx.app).post("/api/jobs");
    const jobId = created.body.job_id;

    const missing = await request(ctx.app)
      .put("/api/data/00000000-0000-4000-8000-000000000000/teachers")
      .send({ rows: [] });
    assert.equal(missing.status, 404);

    const badTable = await request(ctx.app)
      .put(`/api/data/${jobId}/unknown_table`)
      .send({ rows: [] });
    assert.equal(badTable.status, 400);

    const badRowsType = await request(ctx.app)
      .put(`/api/data/${jobId}/teachers`)
      .send({ rows: "not-an-array" });
    assert.equal(badRowsType.status, 400);

    const badCellType = await request(ctx.app)
      .put(`/api/data/${jobId}/teachers`)
      .send({ rows: [{ "รหัสครู": 123 }] });
    assert.equal(badCellType.status, 400);

    const tooMany = Array.from({ length: 5001 }, (_, i) => ({ "รหัสครู": `T${i}` }));
    const overRows = await request(ctx.app)
      .put(`/api/data/${jobId}/teachers`)
      .send({ rows: tooMany });
    assert.equal(overRows.status, 400);

    const tinyBodyApp = makeApp({ maxDataBodyLimit: "200b" });
    try {
      const tinyJob = await request(tinyBodyApp.app).post("/api/jobs");
      const overBody = await request(tinyBodyApp.app)
        .put(`/api/data/${tinyJob.body.job_id}/teachers`)
        .send({ rows: [{ "รหัสครู": "x".repeat(400) }] });
      assert.equal(overBody.status, 413);
    } finally {
      fs.rmSync(tinyBodyApp.tmpDir, { recursive: true, force: true });
    }
  });

  it("PUT /api/data returns 409 while solve is running", async () => {
    const up = await request(ctx.app)
      .post("/api/upload")
      .attach("file", Buffer.from("PK\x03\x04dummy"), "school.zip");
    const jobId = up.body.job_id;

    const start = await request(ctx.app).post(`/api/solve/${jobId}`).send({});
    assert.equal(start.status, 202);

    const conflict = await request(ctx.app)
      .put(`/api/data/${jobId}/teachers`)
      .send({ rows: [] });
    assert.equal(conflict.status, 409);

    for (let i = 0; i < 40; i++) {
      const r = await request(ctx.app).get(`/api/result/${jobId}`);
      if (r.body.status === "optimal") break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
  });

  it("concurrent PUTs on same job serialize cleanly", async () => {
    const created = await request(ctx.app).post("/api/jobs");
    const jobId = created.body.job_id;

    const [p1, p2] = await Promise.all([
      request(ctx.app)
        .put(`/api/data/${jobId}/teachers`)
        .send({ rows: [{ "รหัสครู": "T01", "ชื่อ–นามสกุลครู (สมมติ)": "ครูเอ" }] }),
      request(ctx.app)
        .put(`/api/data/${jobId}/rooms`)
        .send({ rows: [{ "รหัสห้อง": "R101" }] }),
    ]);
    assert.equal(p1.status, 200);
    assert.equal(p2.status, 200);

    const data = await request(ctx.app).get(`/api/data/${jobId}`);
    assert.equal(data.body.tables.teachers.length, 1);
    assert.equal(data.body.tables.rooms.length, 1);
  });

  it("GET /api/data/:id/export.xlsx downloads updated workbook", async () => {
    const parseBinary = (res, fn) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => fn(null, Buffer.concat(chunks)));
    };

    const missing = await request(ctx.app).get("/api/data/00000000-0000-4000-8000-000000000000/export.xlsx");
    assert.equal(missing.status, 404);

    const created = await request(ctx.app).post("/api/jobs");
    const jobId = created.body.job_id;
    const exp1 = await request(ctx.app).get(`/api/data/${jobId}/export.xlsx`).buffer(true).parse(parseBinary);
    assert.equal(exp1.status, 200);
    assert.ok(exp1.body.subarray(0, 4).equals(Buffer.from("PK\x03\x04")));

    await request(ctx.app)
      .put(`/api/data/${jobId}/teachers`)
      .send({ rows: [{ "รหัสครู": "T01", "ชื่อ–นามสกุลครู (สมมติ)": "ครูเอ" }] });
    const exp2 = await request(ctx.app).get(`/api/data/${jobId}/export.xlsx`).buffer(true).parse(parseBinary);
    assert.equal(exp2.status, 200);
    assert.notDeepEqual(exp2.body, exp1.body);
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
