import { spawn } from "node:child_process";

export function runEngine(args, { cwd, timeoutMs = 120_000, python = "python3", module = "engine.cli", env = process.env }) {
  return new Promise((resolve) => {
    const spawnArgs = module.endsWith(".py") ? [module, ...args] : ["-m", module, ...args];
    // Force UTF-8 so Thai messages don't crash Python on Windows code pages.
    const child = spawn(python, spawnArgs, { cwd, windowsHide: true, env: { ...env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" } });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: 1, stdout, stderr: err.message });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        resolve({ code: 1, stdout, stderr: "หมดเวลาประมวลผล" });
      } else {
        resolve({ code: code ?? 1, stdout, stderr });
      }
    });
  });
}
