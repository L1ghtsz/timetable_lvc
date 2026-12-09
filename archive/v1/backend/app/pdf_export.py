from __future__ import annotations
from collections import defaultdict
from datetime import date
from pathlib import Path
from fpdf import FPDF

FONT_DIR=Path(__file__).resolve().parents[1]/"fonts"

def build_pdf(result: dict, view="class", item_id=None) -> bytes:
    if view not in ("class","teacher","all"): raise ValueError("ประเภทตารางไม่ถูกต้อง")
    if view=="all": view="class"
    font=FONT_DIR/"Sarabun-Regular.ttf"; bold=FONT_DIR/"Sarabun-Bold.ttf"
    if not font.exists() or not bold.exists(): raise RuntimeError("ไม่พบแบบอักษร Sarabun")
    pdf=FPDF(orientation="L",unit="mm",format="A4"); pdf.set_auto_page_break(False); pdf.add_font("Sarabun","",str(font)); pdf.add_font("Sarabun","B",str(bold)); pdf.set_text_shaping(True)
    days=result.get("days",[]); periods=result.get("periods",[]); entries=defaultdict(list)
    for e in result.get("entries",[]): entries[(e["day"],int(e["period"]))].append(e)
    ids=result.get("classes",{}) if view=="class" else result.get("teachers",{})
    selected=[item_id] if item_id else list(ids)
    if not selected: selected=[""]
    pcount=max(1,len(periods)); left=12; top=34; label_w=30; usable=273-left-label_w; col=usable/pcount; row_h=min(25, (180-top-12)/max(1,len(days)))
    for uid in selected:
        pdf.add_page(); pdf.set_font("Sarabun","B",16); pdf.cell(0,9,result.get("school_name","โรงเรียน"),new_x="LMARGIN",new_y="NEXT",align="C")
        title=("ตารางสอนชั้น " if view=="class" else "ตารางสอนครู ")+str(ids.get(uid,uid or "ทั้งหมด"))
        pdf.set_font("Sarabun","",12); pdf.cell(0,7,f"{title}    ภาคเรียน {result.get('semester','')}",new_x="LMARGIN",new_y="NEXT",align="C"); pdf.ln(3)
        pdf.set_font("Sarabun","B",8); pdf.set_fill_color(225,235,245); pdf.cell(label_w,12,"วัน / คาบ",border=1,align="C",fill=True)
        for p in periods:
            typ=str(p.get("type","teach")); pdf.set_fill_color(215,215,215) if typ!="teach" else pdf.set_fill_color(225,235,245)
            pdf.cell(col,12,f"{p.get('period')}\n{p.get('start_time','')}-{p.get('end_time','')}",border=1,align="C",fill=True)
        pdf.ln()
        for day in days:
            pdf.set_font("Sarabun","B",9); pdf.cell(label_w,row_h,str(day),border=1,align="C")
            for p in periods:
                matches=[e for e in entries[(day,int(p["period"]))] if (e["class_id"] if view=="class" else e["teacher_id"])==uid]
                typ=str(p.get("type","teach")); pdf.set_fill_color(235,235,235) if typ!="teach" else pdf.set_fill_color(255,255,255)
                if matches:
                    e=matches[0]; other=result.get("teachers",{}).get(e["teacher_id"],"") if view=="class" else result.get("classes",{}).get(e["class_id"],"")
                    sub=result.get("subjects",{}).get(e["subject_id"],e["subject_id"]); room=result.get("rooms",{}).get(e["room_id"],e["room_id"])
                    txt=f"{sub}\n{other}\n{room}"
                else: txt="พัก" if typ in ("break","lunch") else ""
                pdf.set_font("Sarabun","",7); pdf.multi_cell(col,row_h/3,txt,border=1,align="C",fill=(typ!="teach")); pdf.set_xy(pdf.get_x()+col,pdf.get_y()-row_h)
            pdf.ln(row_h)
        pdf.set_y(190); pdf.set_font("Sarabun","",8); pdf.cell(0,5,f"จัดทำเมื่อ {date.today().day}/{date.today().month}/{date.today().year+543}    หน้า {pdf.page_no()}",align="R")
    return bytes(pdf.output())
