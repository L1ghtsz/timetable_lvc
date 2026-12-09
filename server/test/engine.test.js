import { it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runEngine } from "../src/engine.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const VENV_PYTHON = path.join(ROOT, ".venv/Scripts/python.exe");
const PYTHON = fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : "python3";

// Windows pipes default to a legacy code page; Thai output must not crash the engine.
it("engine can print Thai to stdout", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-enc-"));
  const script = path.join(dir, "thai.py");
  fs.writeFileSync(script, 'print("ตรวจข้อมูลเสร็จแล้ว")\n', "utf8");
  const env = { ...process.env };
  delete env.PYTHONUTF8;
  delete env.PYTHONIOENCODING;
  const out = await runEngine([], { cwd: dir, python: PYTHON, module: script, env });
  assert.equal(out.code, 0, out.stderr);
  assert.equal(out.stdout.trim(), "ตรวจข้อมูลเสร็จแล้ว");
});
