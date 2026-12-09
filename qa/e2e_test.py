"""Browser e2e run against a running app. Needs: pip install playwright (uses installed Edge).

usage: python qa/e2e_test.py upload|solve|pages [--base URL] [--out DIR]
Writes screenshots to qa/screenshots/, observations (JSON + result.json) to --out.
"""
import argparse
import json
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

QA =Path(__file__).parent
SHOTS = QA / "screenshots"
BAD = ["10_", "11_", "12_", "13_", "14_", "15_", "16_", "17_", "18_", "19_", "20_"]
SOLVE = ["01_", "02_", "03_", "04_", "16_", "15_"]
TERMINAL = {"optimal", "feasible", "infeasible", "error"}


def dataset(prefix):
    return next(p for p in (QA / "datasets").iterdir() if p.name.startswith(prefix))


def api(base, path, method="GET"):
    req = urllib.request.Request(base + path, method=method, data=b"{}" if method == "POST" else None,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def solver_processes(job):
    """Command lines of running solve processes for this job (Windows; venv shim + child = 2 per run)."""
    cmd = ("Get-CimInstance Win32_Process -Filter \"name='python.exe'\" | "
           f"Where-Object {{ $_.CommandLine -like '*engine.cli solve*{job}*' }} | "
           "ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId)\" }")
    out = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True).stdout.split("\n")
    pairs = [line.split() for line in out if line.strip()]
    pids = {p for p, _ in pairs}
    return len([1 for _, parent in pairs if parent not in pids])  # roots only


def state(page):
    btn = page.get_by_test_id("solve-btn")
    return {
        "url": page.url,
        "alerts": page.locator("[role=alert]").all_inner_texts(),
        "solve_btn": None if not btn.count() else {"enabled": btn.is_enabled(), "text": btn.inner_text()},
        "job": page.evaluate("localStorage.getItem('lastJobId')"),
        "main": page.locator("main").inner_text(),
    }


def shot(page, name):
    """Full-page screenshot at both widths; returns the widths that scroll sideways."""
    over = []
    for width, height in ((375, 812), (1280, 900)):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(300)
        extra = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if extra > 0:
            over.append(f"{width}px: +{extra}px")
        page.screenshot(path=str(SHOTS / f"{name}-{width}.png"), full_page=True)
    return over


def new_page(browser, log):
    page = browser.new_context(viewport={"width": 1280, "height": 900}).new_page()
    page.set_default_timeout(20000)
    page.on("console", lambda m: m.type == "error" and log.append(m.text))
    page.on("pageerror", lambda e: log.append(f"pageerror: {e}"))
    return page


def upload(page, base, path):
    page.goto(base + "/")
    page.get_by_label("ไฟล์ข้อมูล").set_input_files(str(path))
    button = page.get_by_role("button", name="อัปโหลดและตรวจข้อมูล")
    if button.is_enabled():
        with_response = []
        page.on("response", lambda r: "/api/upload" in r.url and with_response.append(r.status))
        button.click()
        page.get_by_text("2. ผลการตรวจข้อมูล").or_(page.locator("[role=alert]")).first.wait_for(timeout=60000)
        page.wait_for_timeout(500)
        return with_response
    page.wait_for_timeout(500)
    return "upload button disabled"


def run_upload(browser, base, out):
    seen = {}
    for prefix in ["01_", "02_", "03_", "04_"] + BAD:
        path, log = dataset(prefix), []
        page = new_page(browser, log)
        http = upload(page, base, path)
        seen[path.name] = {"http": http, **state(page), "overflow": shot(page, f"upload-{path.stem}"), "console": log}
        print(path.name, http, seen[path.name]["solve_btn"], flush=True)
        page.context.close()
    return seen


def run_solve(browser, base, out):
    seen = {}
    for prefix in SOLVE:
        path, log, info = dataset(prefix), [], {}
        page = new_page(browser, log)
        upload(page, base, path)
        btn = page.get_by_test_id("solve-btn")
        if not btn.count() or not btn.is_enabled():
            seen[path.name] = {"skipped": "solve button not available", **state(page)}
            page.context.close()
            continue
        if prefix == "01_":  # refresh between upload and solve
            before = page.evaluate("localStorage.getItem('lastJobId')")
            page.reload()
            page.wait_for_timeout(2500)
            info["reload_before_solve"] = {**state(page), "job_before": before,
                                           "overflow": shot(page, "reload-before-solve")}
            upload(page, base, path)
        started = time.time()
        btn.dblclick() if prefix == "02_" else btn.click()
        page.wait_for_timeout(3000)
        job = page.evaluate("localStorage.getItem('lastJobId')")
        info.update(job=job, after_click=state(page), running_overflow=shot(page, f"running-{path.stem}"))
        info["solver_runs_after_click"] = solver_processes(job)
        if prefix in ("01_", "02_"):
            info["second_post"] = api(base, f"/api/solve/{job}", "POST")
        if prefix == "01_":  # refresh while solving, then try to start again
            page.reload()
            page.wait_for_timeout(2500)
            info["after_reload"] = {**state(page), "overflow": shot(page, "reload-during-solve")}
            if btn.count() and btn.is_enabled():
                btn.click()
                page.wait_for_timeout(1500)
                info["click_after_reload"] = state(page)
            info["solver_runs_after_reload"] = solver_processes(job)
        result = {}
        while time.time() - started < 180:
            result = api(base, f"/api/result/{job}")[1]
            if result.get("status") in TERMINAL:
                break
            time.sleep(2)
        info.update(seconds=round(time.time() - started), status=result.get("status"), issues=result.get("issues"),
                    detail=result.get("detail"), entries=len(result.get("entries", [])))
        (out / f"result-{path.stem}.json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
        page.wait_for_timeout(4000)
        info["finished"] = {**state(page), "overflow": shot(page, f"finished-{path.stem}")}
        info["console"] = log
        seen[path.name] = info
        print(path.name, info["status"], info["seconds"], "s", page.url, flush=True)
        (out / "solve.json").write_text(json.dumps(seen, ensure_ascii=False, indent=1), encoding="utf-8")
        page.context.close()
    return seen


def run_pages(browser, base, out):
    solved = json.loads((out / "solve.json").read_text(encoding="utf-8"))
    jobs = {name[:2]: v["job"] for name, v in solved.items() if "job" in v}
    seen, log = {}, []
    page = new_page(browser, log)

    def visit(name, url, wait=2500):
        log.clear()
        page.goto(base + url)
        page.wait_for_timeout(wait)
        seen[name] = {**state(page), "overflow": shot(page, name), "console": list(log)}
        print(name, seen[name]["overflow"], seen[name]["console"][:2], flush=True)

    visit("home", "/")
    visit("job", f"/jobs/{jobs['01']}")
    for key, label in (("group", "รายกลุ่มเรียน"), ("teacher", "รายครู"), ("room", "รายห้อง")):
        page.get_by_role("tab", name=label).click()
        options = page.get_by_label("เลือกรายการ").locator("option").count()
        seen[f"tab-{key}"] = {"options": options, "overflow": shot(page, f"job-tab-{key}"),
                              "main": page.locator("main").inner_text()[:1500]}
        print(key, options, seen[f"tab-{key}"]["overflow"], flush=True)
    for name in ("ดาวน์โหลด PDF ทั้งหมด", "ดาวน์โหลด PDF มุมมองนี้"):
        page.get_by_role("button", name=name).click()
        page.wait_for_timeout(3000)
        seen[name] = page.locator("[role=alert]").all_inner_texts()
    visit("dashboard", f"/jobs/{jobs['01']}/dashboard")
    if "16" in jobs:
        visit("job-infeasible", f"/jobs/{jobs['16']}")
        visit("dashboard-infeasible", f"/jobs/{jobs['16']}/dashboard")
    visit("job-unknown", "/jobs/00000000-0000-0000-0000-000000000000")
    visit("bad-route", "/nope")
    return seen


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    args = argparse.ArgumentParser()
    args.add_argument("phase", choices=["upload", "solve", "pages"])
    args.add_argument("--base", default="http://localhost:8011")
    args.add_argument("--out", default=str(Path(tempfile.gettempdir()) / "timetable-e2e"))
    a = args.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    SHOTS.mkdir(exist_ok=True)
    from playwright.sync_api import sync_playwright  # imported here so pytest can collect qa/ without Playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        seen = {"upload": run_upload, "solve": run_solve, "pages": run_pages}[a.phase](browser, a.base, out)
        (out / f"{a.phase}.json").write_text(json.dumps(seen, ensure_ascii=False, indent=1), encoding="utf-8")
        browser.close()
