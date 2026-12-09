from __future__ import annotations
from collections import defaultdict
import os, time
from ortools.sat.python import cp_model

def solve(data, job_id="", time_limit_sec=None):
    start=time.perf_counter()
    try:
        from .validator import validate
        report=validate(data)
        if not report["ok"]:
            return {"job_id":job_id,"status":"error","issues":report["errors"],"entries":[],"stats":{"solve_seconds":round(time.perf_counter()-start,3),"lessons":0}}
        days=report["days"]; periods=sorted(data["periods"],key=lambda r:int(r["period"]))
        teach=[int(p["period"]) for p in periods if str(p["type"]).lower()=="teach"]
        pmap={int(p["period"]):p for p in periods}; slots=[(d,p) for d in days for p in teach]
        slot_index={s:i for i,s in enumerate(slots)}
        rooms={str(r["room_id"]):r for r in data["rooms"]}; roomtype={rid:str(r.get("room_type") or "normal").lower() for rid,r in rooms.items()}
        subjects={str(r["subject_id"]):r for r in data["subjects"]}; classes={str(r["class_id"]):r for r in data["classes"]}; teachers={str(r["teacher_id"]):r for r in data["teachers"]}
        settings=report["settings"]
        model=cp_model.CpModel(); choices={}; occ_teacher=defaultdict(list); occ_class=defaultdict(list); occ_room=defaultdict(list); ass_daily=defaultdict(list); t_daily=defaultdict(list); t_slot=defaultdict(list); soft=[]
        def unavailable(teacher):
            out=set()
            for part in str(teacher.get("unavailable") or "").split(";"):
                if not part.strip() or ":" not in part: continue
                day, nums=part.split(":",1)
                for nr in nums.split(","):
                    try:
                        ends=[int(x) for x in nr.strip().split("-")]; out.update((day.strip(),x) for x in range(ends[0],ends[-1]+1))
                    except ValueError: pass
            return out
        av={tid:unavailable(t) for tid,t in teachers.items()}
        units=[]
        for ai,a in enumerate(data["assignments"]):
            n=int(a["periods_per_week"]); block=int(a.get("block_size") or 1)
            unit_sizes=([2]*(n//2)+([1] if n%2 else [])) if block==2 else [1]*n
            for u,size in enumerate(unit_sizes): units.append((ai,a,u,size))
        for ai,a,u,block in units:
            cid=str(a["class_id"]); sid=str(a["subject_id"]); tid=str(a["teacher_id"]); typ=str(subjects[sid].get("room_type") or "normal").lower()
            desired=str(a.get("room_id") or "")
            if not desired and typ=="normal": desired=str(classes[cid].get("homeroom_room_id") or "")
            validrooms=[rid for rid,rt in roomtype.items() if rt==typ and (not desired or rid==desired)]
            if not validrooms: return _infeasible(job_id,data,start,"ไม่มีห้องที่ตรงกับประเภทวิชา")
            candidates=[]
            for d in days:
                for ix,p in enumerate(teach):
                    ps=teach[ix:ix+block]
                    if len(ps)!=block: continue
                    if block==2 and ps[1]!=ps[0]+1: continue
                    if any((d,p) in av[tid] for p in ps): continue
                    for rid in validrooms:
                        key=(ai,u,d,p,rid)
                        var=model.NewBoolVar(f"x_{ai}_{u}_{days.index(d)}_{p}_{rid}"); choices[key]=var; candidates.append(var)
                        for p0 in ps:
                            occ_teacher[(tid,d,p0)].append(var); occ_class[(cid,d,p0)].append(var); occ_room[(rid,d,p0)].append(var)
                            ass_daily[(cid,sid,ai,d)].append(var); t_daily[(tid,d)].append(var); t_slot[(tid,d,p0)].append(var)
            if not candidates: return _infeasible(job_id,data,start,"ครูไม่ว่างหรือไม่มีช่วงคาบ/ห้องที่รองรับ")
            model.AddExactlyOne(candidates)
        for table in (occ_teacher,occ_class,occ_room):
            for vars_ in table.values():
                if len(vars_)>1: model.AddAtMostOne(vars_)
        # Day caps are on class + subject across assignment rows.
        subj_daily=defaultdict(list)
        for (cid,sid,ai,d), vs in ass_daily.items(): subj_daily[(cid,sid,d)].extend(vs)
        maxcaps=defaultdict(lambda: 2)
        for a in data["assignments"]:
            key=(str(a["class_id"]),str(a["subject_id"])); maxcaps[key]=min(maxcaps[key],int(a.get("max_per_day") or 2))
        for (cid,sid,d),vs in subj_daily.items(): model.Add(sum(vs)<=maxcaps[(cid,sid)])
        for (tid,d),vs in t_daily.items():
            lim=int(teachers[tid].get("max_periods_per_day") or len(teach)); model.Add(sum(vs)<=lim)
        # Spread subjects across days and balance teacher totals with a convex, integer penalty.
        for (cid,sid,d),vs in subj_daily.items():
            used=model.NewBoolVar(f"subjday_{cid}_{sid}_{days.index(d)}"); model.Add(sum(vs)>=used); model.Add(sum(vs)<=len(teach)*used); soft.append(used*8)
        for tid in teachers:
            for d in days:
                load=sum(t_daily.get((tid,d),[]))
                # Penalize pairwise same-day loads, which favors a balanced distribution.
                square=model.NewIntVar(0, len(teach)**2, f"balance_{tid}_{days.index(d)}")
                model.AddMultiplicationEquality(square,[load,load]); soft.append(-square)
            # Interior empty periods between a teacher's first and last class add a small penalty.
            for d in days:
                active=[]
                for p in teach:
                    v=model.NewBoolVar(f"active_{tid}_{days.index(d)}_{p}"); vars_=t_slot.get((tid,d,p),[])
                    if vars_: model.Add(sum(vars_)>=v); model.Add(sum(vars_)<=len(data['assignments'])*v)
                    else: model.Add(v==0)
                    active.append(v)
                for j in range(1,len(teach)-1):
                    gap=model.NewBoolVar(f"gap_{tid}_{days.index(d)}_{j}")
                    model.Add(gap<=sum(active[:j])); model.Add(gap<=sum(active[j+1:])); model.Add(gap<=1-active[j]); soft.append(-gap)
        model.Maximize(sum(soft))
        solver=cp_model.CpSolver(); limit=float(time_limit_sec or os.getenv("SOLVER_TIME_LIMIT_SEC",60)); solver.parameters.max_time_in_seconds=max(0.1,min(limit,3600)); solver.parameters.num_search_workers=max(1,os.cpu_count() or 1); solver.parameters.max_memory_in_mb=0
        status=solver.Solve(model)
        if status not in (cp_model.OPTIMAL,cp_model.FEASIBLE): return _infeasible(job_id,data,start,"ข้อจำกัดเรื่องครู ห้องเรียน หรือคาบคู่ทำให้จัดตารางไม่ได้")
        entries=[]
        for (ai,u,d,p,rid),var in choices.items():
            if solver.Value(var):
                a=data["assignments"][ai]; block=int(a.get("block_size") or 1); idx=teach.index(p)
                for p0 in teach[idx:idx+block]: entries.append({"day":d,"period":p0,"class_id":str(a["class_id"]),"subject_id":str(a["subject_id"]),"teacher_id":str(a["teacher_id"]),"room_id":rid})
        return {"job_id":job_id,"status":"optimal" if status==cp_model.OPTIMAL else "feasible","school_name":settings.get("school_name","โรงเรียน"),"semester":settings.get("semester",""),"days":days,"periods":[{"period":int(p["period"]),"start_time":str(p.get("start_time") or ""),"end_time":str(p.get("end_time") or ""),"type":str(p["type"])} for p in periods],"teachers":{k:str(v.get("name",k)) for k,v in teachers.items()},"classes":{k:str(v.get("name",k)) for k,v in classes.items()},"subjects":{k:str(v.get("name",k)) for k,v in subjects.items()},"rooms":{k:str(v.get("name",k)) for k,v in rooms.items()},"entries":entries,"issues":[],"stats":{"solve_seconds":round(time.perf_counter()-start,3),"lessons":len(entries)}}
    except Exception as exc:
        return {"job_id":job_id,"status":"error","entries":[],"issues":[{"level":"error","sheet":"solver","row":1,"message":"เกิดข้อผิดพลาดระหว่างจัดตาราง กรุณาตรวจข้อมูลแล้วลองใหม่"}],"stats":{"solve_seconds":round(time.perf_counter()-start,3),"lessons":0}}

def _infeasible(job_id,data,start,message):
    settings={str(r.get("key")):str(r.get("value") or "") for r in data.get("settings",[])}
    return {"job_id":job_id,"status":"infeasible","school_name":settings.get("school_name","โรงเรียน"),"semester":settings.get("semester",""),"days":[],"periods":[],"teachers":{},"classes":{},"subjects":{},"rooms":{},"entries":[],"issues":[{"level":"warning","sheet":"assignments","row":1,"message":f"ไม่สามารถจัดตารางได้: {message}"}],"stats":{"solve_seconds":round(time.perf_counter()-start,3),"lessons":0}}
