from __future__ import annotations
import json, os, time, uuid
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, UploadFile, File, Header, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from .parser import parse_workbook
from .validator import validate
from .solver import solve as solve_data
from .pdf_export import build_pdf

ROOT=Path(__file__).resolve().parents[2]; PROJECT=ROOT; DATA=PROJECT/"data"; FRONTEND=PROJECT/"frontend"
MAX_UPLOAD_MB=float(os.getenv("MAX_UPLOAD_MB","5")); MAX_BYTES=int(MAX_UPLOAD_MB*1024*1024); TTL=float(os.getenv("JOB_TTL_HOURS","24"))*3600
JOBS_DIR=Path(os.getenv("JOBS_DIR",str(ROOT/"jobs"))); JOBS_DIR.mkdir(parents=True,exist_ok=True)
APP_ACCESS_CODE=os.getenv("APP_ACCESS_CODE",""); DEFAULT_LIMIT=float(os.getenv("SOLVER_TIME_LIMIT_SEC","60"))
JOBS={}
app=FastAPI(title="Auto Teaching Timetable",version="1.0.0")

def cleanup_jobs():
    cutoff=time.time()-TTL
    for f in JOBS_DIR.glob("*.json"):
        try:
            if f.stat().st_mtime<cutoff: f.unlink()
        except OSError: pass
    for jid,j in list(JOBS.items()):
        if j.get("created",0)<cutoff: JOBS.pop(jid,None)

@app.middleware("http")
async def protect_api(request: Request, call_next):
    if request.url.path.startswith("/api/") and request.url.path!="/api/health" and APP_ACCESS_CODE and request.headers.get("X-Access-Code","")!=APP_ACCESS_CODE:
        return Response(content=json.dumps({"detail":"รหัสเข้าใช้งานไม่ถูกต้อง"},ensure_ascii=False),status_code=401,media_type="application/json")
    cleanup_jobs()
    return await call_next(request)

class SolveRequest(BaseModel):
    time_limit_sec: Optional[float]=Field(default=None,gt=0,le=3600)

def _load_job(jid):
    cleanup_jobs()
    if jid in JOBS: return JOBS[jid]
    raise HTTPException(404,"ไม่พบงานหรือหมดอายุแล้ว กรุณาอัปโหลดใหม่")

def _save(jid,obj):
    JOBS[jid]=obj
    tmp=JOBS_DIR/f"{jid}.json.tmp"; tmp.write_text(json.dumps(obj,ensure_ascii=False),encoding="utf-8"); tmp.replace(JOBS_DIR/f"{jid}.json")

@app.get("/api/health")
def health(): return {"status":"ok","version":"1.0.0"}

@app.get("/api/template")
def template():
    path=DATA/"template.xlsx"
    if not path.exists(): raise HTTPException(404,"ไม่พบไฟล์แม่แบบ")
    return FileResponse(path,filename="template.xlsx",media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

@app.post("/api/upload")
async def upload(request: Request, file: UploadFile=File(...)):
    if not file.filename or not file.filename.lower().endswith(".xlsx"): raise HTTPException(400,"กรุณาเลือกไฟล์ .xlsx")
    if request.headers.get("content-length") and int(request.headers["content-length"])>MAX_BYTES+65536: raise HTTPException(413,f"ไฟล์มีขนาดเกิน {MAX_UPLOAD_MB:g} MB")
    chunks=[]; size=0
    while True:
        chunk=await file.read(65536)
        if not chunk: break
        size+=len(chunk)
        if size>MAX_BYTES: raise HTTPException(413,f"ไฟล์มีขนาดเกิน {MAX_UPLOAD_MB:g} MB")
        chunks.append(chunk)
    try: data=parse_workbook(b"".join(chunks))
    except Exception as exc: raise HTTPException(400,str(exc) if isinstance(exc,ValueError) else "อ่านไฟล์ไม่ได้ กรุณาตรวจว่าเป็นไฟล์ Excel .xlsx ที่ถูกต้อง")
    limits=(("classes",200),("teachers",500),("assignments",5000))
    for key,lim in limits:
        if len(data[key])>lim: raise HTTPException(400,f"จำนวน{ {'classes':'ชั้นเรียน','teachers':'ครู','assignments':'รายการสอน'}[key] }เกินกำหนด {lim} รายการ")
    val=validate(data); settings=val["settings"]; teach_slots=len(val["days"])*len(val["teach_periods"]); total=sum(int(r.get("periods_per_week") or 0) for r in data["assignments"] if str(r.get("periods_per_week") or "").isdigit())
    summary={"teachers":len(data["teachers"]),"classes":len(data["classes"]),"rooms":len(data["rooms"]),"subjects":len(data["subjects"]),"assignments":len(data["assignments"]),"total_periods":total,"teach_slots_per_week":teach_slots,"available_slots":teach_slots*len(data["classes"])}
    jid=uuid.uuid4().hex[:12]; _save(jid,{"created":time.time(),"data":data,"validation":val,"summary":summary,"result":None})
    return {"job_id":jid,"validation":{"ok":val["ok"],"errors":val["errors"],"warnings":val["warnings"]},"summary":summary}

@app.post("/api/solve/{job_id}")
def solve_job(job_id: str, payload: SolveRequest|None=None):
    job=_load_job(job_id)
    if not job["validation"]["ok"]: raise HTTPException(422,"กรุณาแก้ไขข้อมูลที่ผิดก่อนจัดตาราง")
    if job.get("solving"): raise HTTPException(409,"งานนี้กำลังจัดตารางอยู่")
    job["solving"]=True; _save(job_id,job)
    result=solve_data(job["data"],job_id,(payload.time_limit_sec if payload and payload.time_limit_sec else DEFAULT_LIMIT))
    job["solving"]=False; job["result"]=result; _save(job_id,job)
    return result

@app.get("/api/result/{job_id}")
def get_result(job_id: str):
    result=_load_job(job_id).get("result")
    if result is None: raise HTTPException(409,"กรุณาจัดตารางก่อนดูผลลัพธ์")
    return result

@app.get("/api/export/{job_id}.pdf")
def export(job_id: str, view: str="class", id: str|None=None):
    job=_load_job(job_id); result=job.get("result")
    if not result: raise HTTPException(409,"กรุณาจัดตารางก่อนดาวน์โหลด PDF")
    try: content=build_pdf(result,view,id)
    except ValueError as e: raise HTTPException(400,str(e))
    except Exception: raise HTTPException(500,"สร้าง PDF ไม่สำเร็จ")
    return Response(content,media_type="application/pdf",headers={"Content-Disposition":f'attachment; filename="timetable-{view}.pdf"'})

if FRONTEND.exists(): app.mount("/",StaticFiles(directory=FRONTEND,html=True),name="frontend")
