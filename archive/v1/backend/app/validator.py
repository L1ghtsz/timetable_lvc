from __future__ import annotations
from collections import Counter, defaultdict
from typing import Any

def validate(data: dict[str, Any]) -> dict[str, Any]:
    errors: list[dict] = []; warnings: list[dict] = []
    def issue(level, sheet, row, message):
        (errors if level == "error" else warnings).append({"level": level, "sheet": sheet, "row": row, "message": message})
    def ids(sheet, key):
        seen = {}
        for r in data.get(sheet, []):
            value = str(r.get(key) or "").strip()
            if not value: issue("error", sheet, r["_row"], f"กรุณากรอก {key}")
            elif value in seen: issue("error", sheet, r["_row"], f"รหัส {value} ซ้ำกับแถว {seen[value]}")
            else: seen[value] = r["_row"]
        return set(seen)
    teacher_ids=ids("teachers","teacher_id"); class_ids=ids("classes","class_id")
    room_ids=ids("rooms","room_id"); subject_ids=ids("subjects","subject_id")
    periods=data.get("periods", []); teach_periods=set(); period_ids=set()
    for r in periods:
        try: p=int(r.get("period")); period_ids.add(p)
        except (ValueError,TypeError): issue("error","periods",r["_row"],"เลขคาบต้องเป็นจำนวนเต็ม"); continue
        typ=str(r.get("type") or "").strip().lower()
        if typ not in ("teach","break","lunch"): issue("error","periods",r["_row"],"ประเภทคาบต้องเป็น teach, break หรือ lunch")
        elif typ=="teach": teach_periods.add(p)
    settings={str(r.get("key")):str(r.get("value") or "") for r in data.get("settings", [])}
    days=[d.strip() for d in settings.get("days","จันทร์,อังคาร,พุธ,พฤหัสบดี,ศุกร์").split(",") if d.strip()]
    rooms={str(r.get("room_id")):str(r.get("room_type") or "normal").strip().lower() for r in data.get("rooms",[])}
    subjects={str(r.get("subject_id")):str(r.get("room_type") or "normal").strip().lower() for r in data.get("subjects",[])}
    for r in data.get("classes",[]):
        rid=r.get("homeroom_room_id")
        if rid and str(rid) not in room_ids: issue("error","classes",r["_row"],f"ไม่พบห้องประจำ {rid}")
    assignment_totals=Counter(); teacher_totals=Counter(); class_totals=Counter()
    for r in data.get("assignments",[]):
        row=r["_row"]; c=str(r.get("class_id") or ""); s=str(r.get("subject_id") or ""); t=str(r.get("teacher_id") or "")
        for val, valid, name in [(c,class_ids,"ชั้นเรียน"),(s,subject_ids,"วิชา"),(t,teacher_ids,"ครู")]:
            if val not in valid: issue("error","assignments",row,f"ไม่พบ{name}รหัส {val or '-'}")
        try: n=int(r.get("periods_per_week"));
        except (ValueError,TypeError): issue("error","assignments",row,"จำนวนคาบต่อสัปดาห์ต้องเป็นจำนวนเต็ม"); continue
        if n<=0: issue("error","assignments",row,"จำนวนคาบต่อสัปดาห์ต้องมากกว่า 0")
        try: b=int(r.get("block_size") or 1); md=int(r.get("max_per_day") or 2)
        except (ValueError,TypeError): issue("error","assignments",row,"ค่า block_size หรือ max_per_day ไม่ถูกต้อง"); continue
        if b not in (1,2): issue("error","assignments",row,"block_size ต้องเป็น 1 หรือ 2")
        if md<1: issue("error","assignments",row,"max_per_day ต้องมากกว่า 0")
        rid=str(r.get("room_id") or "")
        if rid and rid not in room_ids: issue("error","assignments",row,f"ไม่พบห้องรหัส {rid}")
        elif rid and s in subjects and rooms.get(rid)!=subjects[s]: issue("error","assignments",row,"ประเภทห้องที่กำหนดไม่ตรงกับวิชา")
        assignment_totals[(c,s,t)]+=max(0,n); teacher_totals[t]+=max(0,n); class_totals[c]+=max(0,n)
    # Availability capacities and room supply are necessary (but not sufficient) feasibility checks.
    teacher_rows={str(r.get("teacher_id")):r for r in data.get("teachers",[])}
    unavailable=defaultdict(set)
    for tid,r in teacher_rows.items():
        raw=str(r.get("unavailable") or "")
        try:
            for part in raw.split(";"):
                if not part.strip(): continue
                day, nums=part.split(":",1)
                if day.strip() not in days: raise ValueError
                for rg in nums.split(","):
                    ends=rg.strip().split("-"); lo=int(ends[0]); hi=int(ends[-1])
                    if lo>hi: raise ValueError
                    unavailable[tid].update((day.strip(),p) for p in range(lo,hi+1))
        except (ValueError,TypeError): issue("error","teachers",r["_row"],"รูปแบบช่วงเวลาที่ครูไม่ว่างไม่ถูกต้อง")
    if not days: issue("error","settings",2,"กรุณาระบุวันเรียนอย่างน้อย 1 วัน")
    for tid,total in teacher_totals.items():
        row=teacher_rows.get(tid,{})
        try: daily=int(row.get("max_periods_per_day") or len(teach_periods))
        except (ValueError,TypeError): daily=len(teach_periods)
        available=sum(1 for d in days for p in teach_periods if (d,p) not in unavailable[tid])
        cap=min(available, daily*len(days))
        if total>cap: issue("error","assignments",row.get("_row",2),f"ครู {row.get('name',tid)} มีคาบสอน {total} คาบ แต่มีช่องว่างได้แค่ {cap} คาบ")
    for cid,total in class_totals.items():
        classrow=next((r for r in data.get("classes",[]) if str(r.get("class_id"))==cid),{})
        room_id=str(classrow.get("homeroom_room_id") or "")
        room_capacity=sum(1 for r in data.get("rooms",[]) if (not room_id or str(r.get("room_id"))==room_id) and str(r.get("room_type") or "normal").lower()=="normal")
        capacity=len(days)*len(teach_periods)
        if total>capacity: issue("error","assignments",classrow.get("_row",2),f"ชั้น {classrow.get('name',cid)} มีคาบ {total} คาบ แต่มีช่องสอนได้ {capacity} คาบ")
        if room_capacity==0 and total: issue("error","classes",classrow.get("_row",2),f"ชั้น {classrow.get('name',cid)} ไม่มีห้องปกติสำหรับวิชาทั่วไป")
    required=Counter()
    for r in data.get("assignments",[]):
        s=str(r.get("subject_id") or ""); typ=subjects.get(s,"normal"); rid=str(r.get("room_id") or "")
        if not rid: required[typ]+=int(r.get("periods_per_week") or 0)
    for typ,n in required.items():
        supply=sum(1 for rt in rooms.values() if rt==typ)*len(days)*len(teach_periods)
        if n>supply: issue("error","rooms",2,f"ห้องประเภท {typ} รองรับได้ {supply} คาบ แต่ต้องใช้ {n} คาบ")
    if not periods: issue("error","periods",1,"กรุณาระบุคาบเรียน")
    if not data.get("assignments"): issue("warning","assignments",1,"ยังไม่มีรายการสอน")
    return {"ok":not errors,"errors":errors,"warnings":warnings,"days":days,"teach_periods":sorted(teach_periods),"settings":settings}
