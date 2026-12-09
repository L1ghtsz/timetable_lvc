/* Auto Teaching Timetable - frontend logic.
 * Plain JavaScript, no framework, no build step, no CDN.
 * Modes: normal (talks to /api) and mock (?mock=1 | errors | infeasible) for development.
 * Never logs uploaded file contents.
 */
(function () {
  'use strict';

  var API = 'api';                 // relative, so it works under any sub-path
  var MAX_BYTES = 5 * 1024 * 1024;
  var SOLVE_TIMEOUT_MS = 90 * 1000;
  var ACCESS_KEY = 'accessCode';   // sessionStorage key
  var MOCK_DATA = window.MOCK_DATA;

  var params = new URLSearchParams(window.location.search);
  var mockMode = params.get('mock');   // '1' = ok, 'errors', 'infeasible'
  var isMock = Boolean(mockMode);

  var state = {
    jobId: null,
    validation: null,
    result: null,
    view: 'class',     // 'class' | 'teacher'
    id: null,          // selected class or teacher id
    timer: null,
    startedAt: 0
  };

  // ---------- small helpers ----------

  function $(id) { return document.getElementById(id); }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'text') node.textContent = v;
        else if (k === 'class') node.className = v;
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, String(v));
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    });
    return node;
  }

  function setMsg(id, text, kind) {
    var node = $(id);
    node.textContent = text || '';
    node.className = 'msg' + (kind ? ' msg-' + kind : '');
    node.hidden = !text;
  }

  var toastTimer = null;
  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 4000);
  }

  function showSection(id, show) { $(id).hidden = !show; }

  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function issueText(issue) {
    var where = [];
    if (issue.sheet) where.push('ชีต ' + issue.sheet);
    if (issue.row !== null && issue.row !== undefined) where.push('แถว ' + issue.row);
    return where.length ? where.join(' ') + ': ' + issue.message : issue.message;
  }

  function issueList(items) {
    var ul = el('ul', { class: 'issue-list' });
    items.forEach(function (i) { ul.appendChild(el('li', { text: issueText(i) })); });
    return ul;
  }

  function breakLabel(type) { return type === 'lunch' ? 'พักกลางวัน' : 'พัก'; }

  var STEP_TITLES = ['ดาวน์โหลดแม่แบบ', 'อัปโหลดไฟล์', 'ตรวจข้อมูล', 'จัดตาราง', 'ดูตัวอย่าง', 'ดาวน์โหลด PDF'];
  // Weekday accent stripes (design/ui-design.md §2.1)
  var DAY_STRIPE = {
    'จันทร์': '#EAB308', 'อังคาร': '#EC4899', 'พุธ': '#16A34A', 'พฤหัสบดี': '#EA580C',
    'ศุกร์': '#0284C7', 'เสาร์': '#7C3AED', 'อาทิตย์': '#DC2626'
  };

  // current: 1..6 active step; errorStep: show the active step as an error
  function setStepper(current, isError) {
    var items = document.querySelectorAll('#stepper .step-item');
    items.forEach(function (item, i) {
      var n = i + 1;
      item.classList.remove('is-done', 'is-active', 'is-error');
      item.removeAttribute('aria-current');
      if (n < current) item.classList.add('is-done');
      if (n === current) {
        item.classList.add(isError ? 'is-error' : 'is-active');
        item.setAttribute('aria-current', 'step');
      }
    });
    $('step-compact').textContent = 'ขั้นตอนที่ ' + current + ' จาก 6: ' + STEP_TITLES[current - 1];
  }

  function setWide(on) { document.body.classList.toggle('wide', Boolean(on)); }

  function updateHeader() {
    var r = state.result;
    var badge = $('school-badge');
    if (r && r.school_name) {
      badge.textContent = r.school_name + ' · ภาคเรียนที่ ' + (r.semester || '-');
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
    $('btn-restart').hidden = !state.jobId;
  }

  // ---------- API layer (adds access code, handles 401 and 404) ----------

  function apiError(message, status) {
    var e = new Error(message);
    e.status = status;
    return e;
  }

  function errorFromResponse(res, data) {
    var detail = data && data.detail;
    if (typeof detail === 'string') return apiError(detail, res.status);
    if (res.status === 404) return apiError('กรุณาอัปโหลดใหม่', 404);
    return apiError('เกิดข้อผิดพลาด (รหัส ' + res.status + ') กรุณาลองใหม่', res.status);
  }

  function withAccessCode(opts) {
    var headers = Object.assign({}, opts && opts.headers);
    var code = sessionStorage.getItem(ACCESS_KEY);
    if (code) headers['X-Access-Code'] = code;
    return Object.assign({}, opts, { headers: headers });
  }

  async function rawFetch(path, opts) {
    try {
      return await fetch(API + '/' + path, withAccessCode(opts));
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      throw apiError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบว่าโปรแกรมทำงานอยู่', 0);
    }
  }

  async function apiJson(path, opts) {
    var res = await rawFetch(path, opts);
    var data = await res.json().catch(function () { return null; });
    if (!res.ok) throw errorFromResponse(res, data);
    return data;
  }

  // Ask for the access code (only when the server asks for it with 401).
  function askAccessCode(message) {
    return new Promise(function (resolve) {
      var gate = $('access-gate');
      var form = $('access-form');
      var input = $('access-code');
      var msg = $('access-msg');
      msg.textContent = message || '';
      msg.hidden = !message;
      msg.className = message ? 'msg msg-error' : 'msg';
      gate.hidden = false;
      input.value = '';
      input.focus();
      function onSubmit(ev) {
        ev.preventDefault();
        var code = input.value.trim();
        if (!code) return;
        sessionStorage.setItem(ACCESS_KEY, code);
        form.removeEventListener('submit', onSubmit);
        gate.hidden = true;
        resolve(code);
      }
      form.addEventListener('submit', onSubmit);
    });
  }

  // Calls the API; on 401 asks for the code once per attempt and retries.
  async function callApi(path, opts) {
    var attempts = 0;
    var message = '';
    for (;;) {
      try {
        return await apiJson(path, opts);
      } catch (e) {
        if (e.status !== 401 || attempts >= 3) throw e;
        attempts += 1;
        sessionStorage.removeItem(ACCESS_KEY);
        message = attempts > 1 ? 'รหัสเข้าใช้งานไม่ถูกต้อง กรุณาลองใหม่' : '';
        await askAccessCode(message);
      }
    }
  }

  // ---------- mock layer ----------

  var mock = {
    upload: function () {
      var validation = mockMode === 'errors' ? MOCK_DATA.validationErrors : MOCK_DATA.validation;
      return delay(700).then(function () {
        return { job_id: 'mock-job', validation: validation, summary: MOCK_DATA.summary };
      });
    },
    solve: function () {
      return delay(2000).then(function () {
        return mockMode === 'infeasible' ? MOCK_DATA.infeasible : MOCK_DATA.result;
      });
    }
  };

  // ---------- upload ----------

  async function checkFile(file) {
    if (!file) return 'ไม่พบไฟล์';
    if (!/\.xlsx$/i.test(file.name)) return 'รองรับเฉพาะไฟล์ .xlsx เท่านั้น กรุณาเลือกไฟล์ใหม่';
    if (file.size === 0) return 'ไฟล์นี้ว่างเปล่า';
    if (file.size > MAX_BYTES) {
      return 'ไฟล์ใหญ่เกิน 5 MB (ขนาดไฟล์ ' + (file.size / 1048576).toFixed(1) + ' MB)';
    }
    // .xlsx files are zip archives, which start with "PK"
    var head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (!(head[0] === 0x50 && head[1] === 0x4b)) return 'ไฟล์นี้ไม่ใช่ไฟล์ .xlsx ที่ถูกต้อง';
    return null;
  }

  function resetAfterUpload() {
    state.jobId = null;
    state.validation = null;
    state.result = null;
    showSection('step-validate', false);
    showSection('step-solve', false);
    showSection('step-preview', false);
    showSection('step-download', false);
    $('issues').replaceChildren();
    $('solve-issues').replaceChildren();
    setMsg('solve-msg', '');
    setMsg('pdf-msg', '');
    setWide(false);
    updateHeader();
  }

  async function handleFile(file) {
    var problem = await checkFile(file);
    if (problem) {
      setMsg('upload-msg', problem, 'error');
      return;
    }
    $('file-name').textContent = 'ไฟล์ที่เลือก: ' + file.name;
    $('file-name').hidden = false;
    resetAfterUpload();
    setMsg('upload-msg', 'กำลังส่งไฟล์และตรวจข้อมูล…', 'info');
    try {
      var data;
      if (isMock) {
        data = await mock.upload(file);
      } else {
        var fd = new FormData();
        fd.append('file', file, file.name);
        data = await callApi('upload', { method: 'POST', body: fd });
      }
      state.jobId = data.job_id;
      state.validation = data.validation;
      renderValidation(data);
      setMsg('upload-msg',
        data.validation.ok ? 'ตรวจข้อมูลเสร็จแล้ว' : 'ตรวจพบข้อผิดพลาด กรุณาแก้ไฟล์แล้วอัปโหลดใหม่',
        data.validation.ok ? 'success' : 'error');
    } catch (e) {
      setMsg('upload-msg', e.message, 'error');
    }
  }

  // ---------- validation view ----------

  function renderSummary(summary) {
    var labels = [
      ['teachers', 'ครู'],
      ['classes', 'ห้องเรียน'],
      ['rooms', 'ห้อง'],
      ['subjects', 'วิชา'],
      ['assignments', 'รายการสอน'],
      ['total_periods', 'คาบที่ต้องจัดรวม'],
      ['teach_slots_per_week', 'คาบสอนต่อสัปดาห์ต่อห้อง'],
      ['available_slots', 'ช่องเรียนที่มีในสัปดาห์']
    ];
    var dl = $('summary');
    dl.replaceChildren();
    labels.forEach(function (pair) {
      if (!summary || summary[pair[0]] === undefined || summary[pair[0]] === null) return;
      dl.appendChild(el('div', { class: 'stat' }, [
        el('dt', { text: pair[1] }),
        el('dd', { text: String(summary[pair[0]]) })
      ]));
    });
  }

  function renderValidation(data) {
    var v = data.validation;
    renderSummary(data.summary);
    var errors = v.errors || [];
    var warnings = v.warnings || [];
    var box = $('issues');
    box.replaceChildren();
    if (errors.length) {
      box.appendChild(el('h3', { class: 'issue-title-error', text: 'ข้อผิดพลาด ' + errors.length + ' รายการ (ต้องแก้ก่อนจัดตาราง)' }));
      box.appendChild(issueList(errors));
    }
    if (warnings.length) {
      box.appendChild(el('h3', { class: 'issue-title-warn', text: 'คำเตือน ' + warnings.length + ' รายการ (จัดตารางต่อได้)' }));
      box.appendChild(issueList(warnings));
    }
    if (!errors.length && !warnings.length) {
      box.appendChild(el('p', { class: 'msg msg-success', text: 'ข้อมูลครบถ้วน ไม่พบปัญหา' }));
    }
    var canSolve = Boolean(v.ok) && errors.length === 0;
    $('solve-hint').textContent = canSolve
      ? 'พร้อมจัดตารางแล้ว การจัดอาจใช้เวลาไม่เกิน 60 วินาที'
      : 'ต้องแก้ข้อผิดพลาดในไฟล์ก่อน จึงจะจัดตารางได้';
    $('btn-solve').disabled = !canSolve;
    showSection('step-validate', true);
    showSection('step-solve', true);
    setStepper(canSolve ? 4 : 3, !canSolve);
    updateHeader();
  }

  // ---------- solve ----------

  function startProgress() {
    state.startedAt = Date.now();
    $('solve-progress').hidden = false;
    $('btn-solve').setAttribute('aria-busy', 'true');
    updateProgress();
    state.timer = setInterval(updateProgress, 1000);
  }

  function updateProgress() {
    var sec = Math.floor((Date.now() - state.startedAt) / 1000);
    $('progress-text').textContent =
      'กำลังจัดตาราง… ผ่านไป ' + sec + ' วินาที (อาจใช้เวลาถึง 60 วินาที กรุณารอสักครู่)';
  }

  function stopProgress() {
    clearInterval(state.timer);
    state.timer = null;
    $('solve-progress').hidden = true;
    $('btn-solve').removeAttribute('aria-busy');
  }

  async function solveRemote() {
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, SOLVE_TIMEOUT_MS);
    try {
      return await callApi('solve/' + encodeURIComponent(state.jobId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ time_limit_sec: 60 }),
        signal: controller.signal
      });
    } catch (e) {
      if (e.name === 'AbortError') {
        throw apiError('การจัดตารางใช้เวลานานเกินกำหนด ลองลดจำนวนรายการสอนแล้วจัดใหม่', 0);
      }
      throw e;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function solve() {
    if (!state.jobId || !state.validation) return;
    var btn = $('btn-solve');
    btn.disabled = true;
    setMsg('solve-msg', '');
    $('solve-issues').replaceChildren();
    startProgress();
    try {
      var result = isMock ? await mock.solve() : await solveRemote();
      handleResult(result);
    } catch (e) {
      if (e.status === 404) {
        jobLost();
      } else {
        setMsg('solve-msg', e.message, 'error');
      }
    } finally {
      stopProgress();
      btn.disabled = !(state.validation && state.validation.ok);
    }
  }

  function handleResult(r) {
    if (r.status === 'optimal' || r.status === 'feasible') {
      state.result = r;
      var secs = r.stats && r.stats.solve_seconds !== undefined ? r.stats.solve_seconds : '-';
      setMsg('solve-msg', 'จัดตารางสำเร็จ (ใช้เวลา ' + secs + ' วินาที)', 'success');
      $('solve-issues').replaceChildren();
      renderPreview();
      showSection('step-preview', true);
      showSection('step-download', true);
      setStepper(5);
      setWide(true);
      updateHeader();
      $('step-preview').scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('h-preview').focus({ preventScroll: true });
      return;
    }
    state.result = null;
    showSection('step-preview', false);
    showSection('step-download', false);
    setWide(false);
    setStepper(4, true);
    updateHeader();
    var issues = r.issues && r.issues.length
      ? r.issues
      : [{ level: 'error', message: 'ไม่สามารถจัดตารางได้ กรุณาตรวจข้อมูลในไฟล์' }];
    setMsg('solve-msg',
      r.status === 'infeasible'
        ? 'จัดตารางไม่ได้ตามเงื่อนไขในไฟล์ ดูสาเหตุที่เป็นไปได้ด้านล่าง'
        : 'เกิดข้อผิดพลาดระหว่างจัดตาราง',
      'error');
    var box = $('solve-issues');
    box.replaceChildren(el('h3', { text: 'สาเหตุที่เป็นไปได้' }), issueList(issues));
  }

  // Job no longer exists on the server (restart or TTL): send the user back to step 2.
  function jobLost() {
    state.jobId = null;
    state.validation = null;
    state.result = null;
    showSection('step-validate', false);
    showSection('step-solve', false);
    showSection('step-preview', false);
    showSection('step-download', false);
    setWide(false);
    setStepper(2);
    updateHeader();
    setMsg('upload-msg', 'งานนี้หมดอายุหรือเซิร์ฟเวอร์เริ่มใหม่ กรุณาอัปโหลดใหม่', 'error');
    $('h-upload').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- preview ----------

  function renderPreview() {
    state.view = 'class';
    state.id = null;
    setTabs('class');
    fillPicker();
    renderGrid();
    updatePdfButtons();
  }

  function setTabs(view) {
    var isClass = view === 'class';
    var tabClass = $('tab-class');
    var tabTeacher = $('tab-teacher');
    tabClass.setAttribute('aria-selected', String(isClass));
    tabClass.tabIndex = isClass ? 0 : -1;
    tabTeacher.setAttribute('aria-selected', String(!isClass));
    tabTeacher.tabIndex = isClass ? -1 : 0;
    $('panel').setAttribute('aria-labelledby', isClass ? 'tab-class' : 'tab-teacher');
  }

  function setView(view) {
    if (!state.result || view === state.view) return;
    state.view = view;
    state.id = null;
    setTabs(view);
    fillPicker();
    renderGrid();
    updatePdfButtons();
  }

  function fillPicker() {
    var r = state.result;
    var map = state.view === 'class' ? r.classes : r.teachers;
    var ids = Object.keys(map);
    var sel = $('picker');
    sel.replaceChildren();
    ids.forEach(function (id) {
      sel.appendChild(el('option', { value: id, text: map[id] }));
    });
    $('picker-label').textContent = state.view === 'class' ? 'เลือกห้องเรียน' : 'เลือกครู';
    if (!state.id || !map[state.id]) state.id = ids[0] || null;
    if (state.id) sel.value = state.id;
  }

  function renderGrid() {
    var r = state.result;
    var wrap = $('grid-wrap');
    wrap.replaceChildren();
    var isClass = state.view === 'class';
    var map = isClass ? r.classes : r.teachers;
    var name = state.id ? map[state.id] : '';

    var rows = r.entries.filter(function (e) {
      return isClass ? e.class_id === state.id : e.teacher_id === state.id;
    });
    var lookup = {};
    rows.forEach(function (e) { lookup[e.day + '|' + e.period] = e; });

    var table = el('table', { class: 'timetable' });
    table.appendChild(el('caption', { text: (isClass ? 'ตารางเรียน ' : 'ตารางสอน ') + name }));

    var headRow = el('tr');
    headRow.appendChild(el('th', { scope: 'col', text: 'วัน' }));
    r.periods.forEach(function (p) {
      var isBreak = p.type !== 'teach';
      headRow.appendChild(el('th', { scope: 'col', class: isBreak ? 'col-break' : '' }, [
        el('span', { class: 'p-no', text: isBreak ? breakLabel(p.type) : 'คาบ ' + p.period }),
        el('span', { class: 'p-time', text: p.start_time + '–' + p.end_time })
      ]));
    });
    table.appendChild(el('thead', null, [headRow]));

    var tbody = el('tbody');
    r.days.forEach(function (day, dayIndex) {
      var tr = el('tr');
      var dayTh = el('th', { scope: 'row', text: day });
      if (DAY_STRIPE[day]) dayTh.style.setProperty('--stripe', DAY_STRIPE[day]);
      tr.appendChild(dayTh);
      r.periods.forEach(function (p) {
        if (p.type !== 'teach') {
          // break/lunch columns are merged vertically: only the first row draws the cell
          if (dayIndex === 0) {
            tr.appendChild(el('td', { class: 'cell-break', rowspan: r.days.length, text: breakLabel(p.type) }));
          }
          return;
        }
        var e = lookup[day + '|' + p.period];
        if (!e) {
          tr.appendChild(el('td', { class: 'cell-empty', 'aria-label': 'ว่าง' }, [el('span', { 'aria-hidden': 'true', text: '—' })]));
          return;
        }
        var meta = isClass
          ? el('span', { class: 'cell-meta', text: r.teachers[e.teacher_id] || e.teacher_id })
          : el('span', { class: 'cell-pill', text: r.classes[e.class_id] || e.class_id });
        tr.appendChild(el('td', { class: 'cell' }, [
          el('span', { class: 'cell-subject', text: r.subjects[e.subject_id] || e.subject_id }),
          meta,
          el('span', { class: 'cell-room', text: r.rooms[e.room_id] || e.room_id || '' })
        ]));
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);

    if (!rows.length) {
      wrap.appendChild(el('p', { class: 'msg', text: 'ยังไม่มีคาบสอนสำหรับรายการนี้' }));
    }
  }

  function updatePdfButtons() {
    var isClass = state.view === 'class';
    $('btn-pdf-current').textContent = isClass ? 'ดาวน์โหลด PDF ห้องที่เลือก' : 'ดาวน์โหลด PDF ครูที่เลือก';
  }

  // ---------- PDF download ----------

  // Fetches a file through the API (with the access header) and saves the blob.
  // Plain links to /api are never used, so the access code is always sent.
  async function fetchFile(path, filename) {
    var res = await rawFetch(path);
    if (res.status === 401) {
      // code was missing or wrong: ask (up to 3 tries) and retry this download
      var attempts = 0;
      var message = '';
      while (res.status === 401 && attempts < 3) {
        attempts += 1;
        sessionStorage.removeItem(ACCESS_KEY);
        await askAccessCode(message);
        message = 'รหัสเข้าใช้งานไม่ถูกต้อง กรุณาลองใหม่';
        res = await rawFetch(path);
      }
    }
    if (!res.ok) {
      var data = await res.json().catch(function () { return null; });
      throw errorFromResponse(res, data);
    }
    var blob = await res.blob();
    var url = URL.createObjectURL(blob);
    var a = el('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  async function downloadTemplate() {
    setMsg('upload-msg', '');
    if (isMock) {
      toast('โหมดทดสอบ: ยังไม่มีไฟล์แม่แบบจริง');
      return;
    }
    try {
      await fetchFile('template', 'template.xlsx');
    } catch (e) {
      setMsg('upload-msg', e.message, 'error');
    }
  }

  async function downloadPdf(view, id, filename) {
    setMsg('pdf-msg', '');
    if (isMock) {
      toast('โหมดทดสอบ: ยังไม่มีไฟล์ PDF จริง');
      return;
    }
    if (!state.jobId) return;
    var query = 'view=' + encodeURIComponent(view);
    if (id) query += '&id=' + encodeURIComponent(id);
    setMsg('pdf-msg', 'กำลังเตรียมไฟล์ PDF…', 'info');
    try {
      await fetchFile('export/' + encodeURIComponent(state.jobId) + '.pdf?' + query, filename);
      setMsg('pdf-msg', 'เริ่มดาวน์โหลดแล้ว', 'success');
    } catch (e) {
      if (e.status === 404) {
        jobLost();
      } else {
        setMsg('pdf-msg', e.message, 'error');
      }
    }
  }

  // ---------- wiring ----------

  function setupDropzone() {
    var zone = $('dropzone');
    ['dragenter', 'dragover'].forEach(function (type) {
      zone.addEventListener(type, function (ev) {
        ev.preventDefault();
        zone.classList.add('is-over');
      });
    });
    ['dragleave', 'drop'].forEach(function (type) {
      zone.addEventListener(type, function (ev) {
        ev.preventDefault();
        zone.classList.remove('is-over');
      });
    });
    zone.addEventListener('drop', function (ev) {
      var files = ev.dataTransfer && ev.dataTransfer.files;
      if (!files || !files.length) return;
      if (files.length > 1) {
        setMsg('upload-msg', 'กรุณาลากไฟล์เพียงไฟล์เดียว', 'error');
        return;
      }
      handleFile(files[0]);
    });
  }

  function setupTabs() {
    var tabs = [$('tab-class'), $('tab-teacher')];
    var views = ['class', 'teacher'];
    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { setView(views[i]); });
      tab.addEventListener('keydown', function (ev) {
        var next = null;
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') next = i === 0 ? 1 : 0;
        else if (ev.key === 'Home') next = 0;
        else if (ev.key === 'End') next = 1;
        if (next === null) return;
        ev.preventDefault();
        tabs[next].focus();
        setView(views[next]);
      });
    });
  }

  function init() {
    if (isMock) $('mock-badge').hidden = false;
    setStepper(2);
    updateHeader();

    $('btn-restart').addEventListener('click', function () {
      var msg = state.result
        ? 'ต้องการเริ่มจัดตารางใหม่หรือไม่? ตารางที่จัดไว้หน้านี้จะถูกแทนที่เมื่ออัปโหลดไฟล์ใหม่'
        : 'ต้องการเริ่มใหม่หรือไม่?';
      if (window.confirm(msg)) window.location.reload();
    });

    $('btn-template').addEventListener('click', function (ev) {
      ev.preventDefault();   // always go through fetch so the access code is sent
      downloadTemplate();
    });

    $('btn-pick').addEventListener('click', function () { $('file-input').click(); });
    $('file-input').addEventListener('change', function (ev) {
      var file = ev.target.files[0];
      ev.target.value = '';
      if (file) handleFile(file);
    });
    setupDropzone();

    $('btn-solve').addEventListener('click', solve);
    $('picker').addEventListener('change', function (ev) {
      state.id = ev.target.value;
      renderGrid();
      updatePdfButtons();
    });
    setupTabs();

    $('btn-pdf-all').addEventListener('click', function () {
      downloadPdf('all', null, 'timetable-all.pdf');
    });
    $('btn-pdf-current').addEventListener('click', function () {
      if (!state.id) return;
      downloadPdf(state.view, state.id, 'timetable-' + state.view + '-' + state.id + '.pdf');
    });
  }

  init();
})();
