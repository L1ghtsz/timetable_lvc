/*
 * Mock data for frontend development (used only with ?mock=1).
 * Shape follows spec §7: validation, summary, Result.
 * Modes: ?mock=1 (ok with warnings), ?mock=errors (blocked), ?mock=infeasible (solver fails).
 * Labels are sample data, not real school records.
 */
(function () {
  'use strict';

  var DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'];

  var PERIODS = [
    { period: 1, start_time: '08:30', end_time: '09:20', type: 'teach' },
    { period: 2, start_time: '09:20', end_time: '10:10', type: 'teach' },
    { period: 3, start_time: '10:10', end_time: '11:00', type: 'teach' },
    { period: 4, start_time: '11:00', end_time: '11:20', type: 'break' },
    { period: 5, start_time: '11:20', end_time: '12:10', type: 'teach' },
    { period: 6, start_time: '12:10', end_time: '13:00', type: 'lunch' },
    { period: 7, start_time: '13:00', end_time: '13:50', type: 'teach' },
    { period: 8, start_time: '13:50', end_time: '14:40', type: 'teach' }
  ];

  var TEACH_PERIODS = PERIODS.filter(function (p) { return p.type === 'teach'; })
    .map(function (p) { return p.period; });

  var TEACHERS = {
    T01: 'ครูสมชาย',
    T02: 'ครูสุดา',
    T03: 'ครูวิไล',
    T04: 'ครูประเสริฐ',
    T05: 'ครูนภา',
    T06: 'ครูอนันต์'
  };

  var CLASSES = { 'M1-1': 'ม.1/1', 'M1-2': 'ม.1/2', 'M2-1': 'ม.2/1' };
  var CLASS_ROOM = { 'M1-1': 'R101', 'M1-2': 'R102', 'M2-1': 'R201' };

  var ROOMS = {
    R101: 'ห้อง 101',
    R102: 'ห้อง 102',
    R201: 'ห้อง 201',
    SCI1: 'ห้องแล็บวิทยาศาสตร์',
    GYM1: 'โรงยิม'
  };

  var SUBJECTS = [
    { id: 'TH101', name: 'ภาษาไทย', teacher: 'T01', room: null },
    { id: 'MA101', name: 'คณิตศาสตร์', teacher: 'T02', room: null },
    { id: 'EN101', name: 'ภาษาอังกฤษ', teacher: 'T03', room: null },
    { id: 'SC101', name: 'วิทยาศาสตร์', teacher: 'T04', room: 'SCI1' },
    { id: 'SO101', name: 'สังคมศึกษา', teacher: 'T05', room: null },
    { id: 'PE101', name: 'พลศึกษา', teacher: 'T06', room: 'GYM1' }
  ];
  var SUBJECT_NAMES = {};
  SUBJECTS.forEach(function (s) { SUBJECT_NAMES[s.id] = s.name; });

  // Build a clash-free timetable: each class has all 6 subjects once per day,
  // and classes are offset so no teacher or room is used twice in one slot.
  function buildEntries() {
    var entries = [];
    var classIds = Object.keys(CLASSES);
    DAYS.forEach(function (day, di) {
      TEACH_PERIODS.forEach(function (period, ti) {
        var t = di * TEACH_PERIODS.length + ti;
        classIds.forEach(function (cid, ci) {
          var subj = SUBJECTS[(t + 2 * ci) % SUBJECTS.length];
          entries.push({
            day: day,
            period: period,
            class_id: cid,
            subject_id: subj.id,
            teacher_id: subj.teacher,
            room_id: subj.room || CLASS_ROOM[cid]
          });
        });
      });
    });
    return entries;
  }

  var ENTRIES = buildEntries();

  var SUMMARY = {
    teachers: 6,
    classes: 3,
    rooms: 5,
    subjects: 6,
    assignments: 18,
    total_periods: 90,
    teach_slots_per_week: 30,
    available_slots: 90
  };

  var VALIDATION_OK = {
    ok: true,
    errors: [],
    warnings: [
      { level: 'warning', sheet: 'teachers', row: 4, message: 'ครูประเสริฐ ไม่ได้กรอกจำนวนคาบสูงสุดต่อวัน ระบบใช้ค่าเริ่มต้น 6 คาบ' }
    ]
  };

  var VALIDATION_ERRORS = {
    ok: false,
    errors: [
      { level: 'error', sheet: 'assignments', row: 12, message: 'รหัสวิชา "SC999" ไม่มีอยู่ในชีต subjects' },
      { level: 'error', sheet: 'teachers', row: 7, message: 'รหัสครู "T01" ซ้ำกันสองแถว' }
    ],
    warnings: [
      { level: 'warning', sheet: 'periods', row: 6, message: 'คาบที่ 6 ไม่มีเวลาสิ้นสุด ระบบจะไม่ใช้คาบนี้' }
    ]
  };

  var RESULT_OK = {
    job_id: 'mock-job',
    status: 'optimal',
    school_name: 'โรงเรียนตัวอย่างวิทยา',
    semester: '1/2569',
    days: DAYS,
    periods: PERIODS,
    teachers: TEACHERS,
    classes: CLASSES,
    subjects: SUBJECT_NAMES,
    rooms: ROOMS,
    entries: ENTRIES,
    issues: VALIDATION_OK.warnings,
    stats: { solve_seconds: 4.2, lessons: ENTRIES.length }
  };

  var RESULT_INFEASIBLE = {
    job_id: 'mock-job',
    status: 'infeasible',
    school_name: 'โรงเรียนตัวอย่างวิทยา',
    semester: '1/2569',
    days: DAYS,
    periods: PERIODS,
    teachers: TEACHERS,
    classes: CLASSES,
    subjects: SUBJECT_NAMES,
    rooms: ROOMS,
    entries: [],
    issues: [
      { level: 'error', sheet: 'assignments', row: null, message: 'ครูประเสริฐ มีคาบสอน 32 คาบ แต่มีช่องว่างได้แค่ 30 คาบ' },
      { level: 'error', sheet: 'rooms', row: 5, message: 'วิชาประเภท science_lab ต้องการห้องรวม 20 คาบต่อสัปดาห์ แต่มีห้องประเภทนี้เพียง 1 ห้อง' },
      { level: 'error', sheet: 'teachers', row: 9, message: 'ครูนภา ช่วงที่ไม่ว่าง (ศุกร์:1-3) ทับคาบส่วนใหญ่ ทำให้จัดคาบสอนไม่ได้' }
    ],
    stats: { solve_seconds: 12.8, lessons: 0 }
  };

  window.MOCK_DATA = {
    summary: SUMMARY,
    validation: VALIDATION_OK,
    validationErrors: VALIDATION_ERRORS,
    result: RESULT_OK,
    infeasible: RESULT_INFEASIBLE
  };
})();
