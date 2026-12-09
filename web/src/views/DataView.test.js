import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import DataView from './DataView.vue';
import { createAppRouter } from '../router.js';
import { forgetLastJob } from '../api.js';
import { validateRow, findReferences, refOptions } from '../dataRules.js';
import mockData from '../mock/data.json';

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}

function makeDataFetch(initialData = mockData, opts = {}) {
  const state = structuredClone(initialData);
  return vi.fn(async (url, init = {}) => {
    if (url === '/api/data/schema') {
      return new Response(JSON.stringify(state.schema), { status: 200 });
    }
    if (url === '/api/jobs' && init.method === 'POST') {
      return new Response(JSON.stringify({ job_id: 'empty-job-1' }), { status: 201 });
    }
    if (url.endsWith('/export.xlsx')) {
      return new Response(new Blob(['PK\x03\x04test']), { status: 200 });
    }
    if (url.startsWith('/api/data/') && init.method === 'PUT') {
      if (opts.putStatus === 409) {
        return new Response(JSON.stringify({ detail: 'กำลังจัดตารางอยู่ กรุณารอสักครู่' }), { status: 409 });
      }
      const table = decodeURIComponent(url.split('/').pop());
      const body = JSON.parse(init.body);
      state.tables[table] = body.rows;
      return new Response(JSON.stringify({ tables: state.tables, validation: state.validation, summary: state.summary }), { status: 200 });
    }
    if (url.startsWith('/api/data/')) {
      if (opts.getStatus === 404) {
        return new Response(JSON.stringify({ detail: 'ไม่พบงานนี้ กรุณาอัปโหลดใหม่' }), { status: 404 });
      }
      return new Response(JSON.stringify({
        tables: state.tables,
        validation: state.validation,
        summary: state.summary,
        has_result: state.has_result,
      }), { status: 200 });
    }
    if (url.startsWith('/api/solve/')) {
      return new Response(JSON.stringify({ status: 'queued' }), { status: 202 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('dataRules', () => {
  it('validates required fields, integer types, and duplicate keys', () => {
    const schema = mockData.schema.rooms;
    const rows = mockData.tables.rooms;

    const missing = validateRow({ 'รหัสห้อง': '', 'ชื่อห้องหรือพื้นที่': 'ห้องใหม่', 'ประเภทห้อง': 'ห้องเรียนทฤษฎี', 'ความจุ (คน)': '30' }, schema, rows, -1);
    expect(missing.ok).toBe(false);
    expect(missing.fieldErrors['รหัสห้อง']).toContain('กรุณากรอก');

    const badInt = validateRow({ 'รหัสห้อง': 'R999', 'ชื่อห้องหรือพื้นที่': 'ห้องใหม่', 'ประเภทห้อง': 'ห้องเรียนทฤษฎี', 'ความจุ (คน)': 'abc' }, schema, rows, -1);
    expect(badInt.ok).toBe(false);
    expect(badInt.fieldErrors['ความจุ (คน)']).toContain('จำนวนเต็ม');

    const dup = validateRow({ 'รหัสห้อง': 'R101', 'ชื่อห้องหรือพื้นที่': 'ซ้ำ', 'ประเภทห้อง': 'ห้องเรียนทฤษฎี', 'ความจุ (คน)': '30' }, schema, rows, -1);
    expect(dup.ok).toBe(false);
    expect(dup.fieldErrors['รหัสห้อง']).toContain('ซ้ำกับแถวที่ 2');

    // Editing the same row with its own key is allowed
    const selfEdit = validateRow(rows[0], schema, rows, 0);
    expect(selfEdit.ok).toBe(true);

    // Custom enum values are allowed (engine treats enum options as suggestions)
    const customEnum = validateRow({ 'รหัสห้อง': 'R888', 'ชื่อห้องหรือพื้นที่': 'ห้องใหม่', 'ประเภทห้อง': 'ห้องเชื่อมพิเศษ', 'ความจุ (คน)': '25' }, schema, rows, -1);
    expect(customEnum.ok).toBe(true);

    // Composite key with optional blank column still catches duplicates (e.g. teacher_courses.แผนที่สอนได้)
    const tcSchema = {
      columns: [
        { name: 'รหัสครู', required: true, type: 'text' },
        { name: 'คีย์รายวิชา', required: true, type: 'text' },
        { name: 'แผนที่สอนได้', required: false, type: 'text' },
      ],
      key: ['รหัสครู', 'คีย์รายวิชา', 'แผนที่สอนได้'],
      refs: [],
    };
    const tcRows = [{ 'รหัสครู': 'T001', 'คีย์รายวิชา': '20000-1101', 'แผนที่สอนได้': '' }];
    const tcDup = validateRow({ 'รหัสครู': 'T001', 'คีย์รายวิชา': '20000-1101', 'แผนที่สอนได้': '' }, tcSchema, tcRows, -1);
    expect(tcDup.ok).toBe(false);
    expect(tcDup.fieldErrors['รหัสครู']).toContain('ซ้ำกับแถวที่ 2');
  });

  it('omits extra row column from dropdown labels when ref target is non-unique', () => {
    const nonUnique = refOptions(
      { column: 'แผ่นงานแผนการเรียน', table: 'study_plans', to: 'แผ่นงานแผนการเรียน', unique: false },
      mockData.tables,
      mockData.schema,
    );
    expect(nonUnique.options[0]).toEqual({ value: 'แผน_ชย_1', name: '', label: 'แผน_ชย_1' });
  });

  it('finds referencing rows in other tables via schema refs and allows deleting non-unique copies until the last one', () => {
    const refs = findReferences('teachers', mockData.tables.teachers[0], mockData.schema, mockData.tables, 0);
    expect(refs).toHaveLength(1);
    expect(refs[0].table).toBe('teacher_courses');
    expect(refs[0].rows).toEqual([3]);

    // When a referenced column can repeat (e.g. study_plans.แผ่นงานแผนการเรียน), deleting one of multiple rows is allowed
    const multiSchema = structuredClone(mockData.schema);
    multiSchema.student_groups.refs.push({ column: 'แผ่นงานแผนการเรียน', table: 'study_plans', to: 'แผ่นงานแผนการเรียน' });
    expect(findReferences('study_plans', mockData.tables.study_plans[0], multiSchema, mockData.tables, 0)).toEqual([]);

    // Removing the last remaining row with that plan name is blocked
    const singleTables = structuredClone(mockData.tables);
    singleTables.study_plans = [mockData.tables.study_plans[0]];
    const blocked = findReferences('study_plans', singleTables.study_plans[0], multiSchema, singleTables, 0);
    expect(blocked).toHaveLength(1);
    expect(blocked[0].table).toBe('student_groups');
    expect(blocked[0].rows).toEqual([2]);
  });
});

describe('DataView', () => {
  it('shows empty state with upload and create-empty actions when no job exists, and creates an empty job', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    forgetLastJob();
    const fetchMock = makeDataFetch();
    vi.stubGlobal('fetch', fetchMock);

    const router = createAppRouter(createMemoryHistory());
    await router.push('/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: '' }, global: { plugins: [router] } });
    await flushPromises();

    const empty = w.get('[data-testid="data-empty"]');
    expect(empty.text()).toContain('ยังไม่มีข้อมูลสำหรับจัดตารางในระบบ');
    expect(empty.text()).toContain('อัปโหลดไฟล์');
    expect(empty.text()).toContain('เริ่มจากข้อมูลว่าง');

    await w.get('[data-testid="create-empty-btn"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/jobs/empty-job-1/data');
    w.unmount();
  });

  it('renders 10 tabs, rules box, read-only rules tab, and inline row validation issues', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    expect(w.findAll('[role="tab"]')).toHaveLength(10);
    expect(w.get('[data-testid="table-rules-box"]').text()).toContain('รหัสกลุ่มเรียนต้องไม่ซ้ำกัน');

    // Switch to rooms tab where row 3 has a warning
    await w.get('[data-testid="tab-rooms"]').trigger('click');
    await flushPromises();
    expect(w.get('[data-testid="row-issues-3"]').text()).toContain('W201');
    expect(w.find('[data-testid="filter-problems-btn"]').exists()).toBe(true);

    // Switch to read-only rules tab
    await w.get('[data-testid="tab-rules"]').trigger('click');
    await flushPromises();
    const rulesPanel = w.get('[data-testid="rules-panel"]');
    expect(rulesPanel.text()).toContain('วันพุธ 14:00–16:00');
    expect(rulesPanel.text()).toContain('กฎบังคับ 6 ข้อ');
    expect(rulesPanel.text()).toContain('เป้าหมายรอง 3 ข้อ');
    expect(w.find('[data-testid="add-row-btn"]').exists()).toBe(false);
    w.unmount();
  });

  it('blocks deletion when referenced by another table and allows jumping to that tab', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    // T001 (row 2 in teachers) is referenced by teacher_courses row 3
    await w.get('[data-testid="tab-teachers"]').trigger('click');
    await w.get('[data-testid="delete-row-2"]').trigger('click');
    await flushPromises();

    const dlg = w.get('[data-testid="delete-dialog"]');
    expect(dlg.text()).toContain('ยังลบแถวนี้ไม่ได้');
    expect(dlg.text()).toContain('วิชาที่ครูสอนได้');
    expect(dlg.text()).toContain('แถวที่ 3');
    expect(w.find('[data-testid="delete-dialog-confirm"]').exists()).toBe(false);

    // Jump to referencing tab
    await w.get('[data-testid="jump-teacher_courses"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-testid="delete-dialog"]').exists()).toBe(false);
    expect(w.get('[data-testid="tab-teacher_courses"]').attributes('aria-selected')).toBe('true');
    w.unmount();
  });

  it('adds a row via dialog with ref dropdown, saves via PUT, and shows stale-result notice when has_result was true', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const fetchMock = makeDataFetch();
    vi.stubGlobal('fetch', fetchMock);
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    expect(w.find('[data-testid="stale-result-banner"]').exists()).toBe(false);

    // Open add dialog on teacher_locks (has 3 ref dropdowns)
    await w.get('[data-testid="tab-teacher_locks"]').trigger('click');
    await w.get('[data-testid="add-row-btn"]').trigger('click');
    await flushPromises();

    const selects = w.get('[data-testid="row-dialog"]').findAll('select');
    expect(selects).toHaveLength(3);
    await selects[0].setValue('682010101');
    await selects[1].setValue('20000-1101');
    await selects[2].setValue('T002');
    await w.get('[data-testid="row-dialog"] form').trigger('submit');
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/data/job-1/teacher_locks',
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(w.find('[data-testid="row-dialog"]').exists()).toBe(false);
    expect(w.get('[data-testid="stale-result-banner"]').text()).toContain('ข้อมูลเปลี่ยนแล้ว กรุณาจัดตารางใหม่');
    w.unmount();
  });

  it('keeps dialog open with Thai 409 error when server is currently solving', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch(mockData, { putStatus: 409 }));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    await w.get('[data-testid="tab-settings"]').trigger('click');
    await w.get('[data-testid="edit-row-2"]').trigger('click');
    await flushPromises();
    await w.get('[data-testid="row-dialog"] form').trigger('submit');
    await flushPromises();

    expect(w.find('[data-testid="row-dialog"]').exists()).toBe(true);
    expect(w.get('[data-testid="row-dialog-error"]').text()).toContain('ระบบกำลังจัดตารางอยู่');
    w.unmount();
  });

  it('deletes an unreferenced row and shows stale-result notice', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const fetchMock = makeDataFetch();
    vi.stubGlobal('fetch', fetchMock);
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    // T003 (row 4 in teachers) is not referenced anywhere
    await w.get('[data-testid="tab-teachers"]').trigger('click');
    await w.get('[data-testid="delete-row-4"]').trigger('click');
    await flushPromises();

    expect(w.get('[data-testid="delete-dialog"]').text()).toContain('ยืนยันการลบข้อมูล');
    await w.get('[data-testid="delete-dialog-confirm"]').trigger('click');
    await flushPromises();

    expect(w.find('[data-testid="delete-dialog"]').exists()).toBe(false);
    expect(w.get('[data-testid="stale-result-banner"]').text()).toContain('ข้อมูลเปลี่ยนแล้ว กรุณาจัดตารางใหม่');
    w.unmount();
  });

  it('keeps exactly one active tab matching the displayed table with high-contrast classes and aria-selected', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    const checkActive = (expectedKey, expectedHeading) => {
      const tabs = w.findAll('[role="tab"]');
      const selected = tabs.filter((t) => t.attributes('aria-selected') === 'true');
      expect(selected).toHaveLength(1);
      expect(selected[0].attributes('data-testid')).toBe(`tab-${expectedKey}`);
      expect(selected[0].classes()).toContain('bg-primary');
      expect(selected[0].classes()).toContain('text-white');
      for (const other of tabs.filter((t) => t.attributes('data-testid') !== `tab-${expectedKey}`)) {
        expect(other.classes()).not.toContain('bg-primary');
        expect(other.classes()).not.toContain('text-white');
      }
      if (expectedHeading) expect(w.text()).toContain(expectedHeading);
    };

    checkActive('student_groups', 'เงื่อนไขของตารางกลุ่มเรียน');
    await w.get('[data-testid="tab-rooms"]').trigger('click');
    await flushPromises();
    checkActive('rooms', 'เงื่อนไขของตารางห้อง');
    await w.get('[data-testid="tab-teachers"]').trigger('click');
    await flushPromises();
    checkActive('teachers', 'เงื่อนไขของตารางครู');
    await w.get('[data-testid="tab-rules"]').trigger('click');
    await flushPromises();
    checkActive('rules', 'กฎบังคับ 6 ข้อ');
    w.unmount();
  });

  it('filters by room type and paginates 20 rows per page preserving Excel row numbers', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const bigData = structuredClone(mockData);
    bigData.tables.rooms = Array.from({ length: 25 }, (_, i) => ({
      'รหัสห้อง': `R${100 + i}`,
      'ชื่อห้องหรือพื้นที่': `ห้องตัวอย่าง ${i + 1}`,
      'ประเภทห้อง': i % 2 === 0 ? 'ห้องเรียนทฤษฎี' : 'โรงฝึกงาน',
      'ความจุ (คน)': '40',
    }));
    vi.stubGlobal('fetch', makeDataFetch(bigData));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    await w.get('[data-testid="tab-rooms"]').trigger('click');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('แสดง 1–20 จาก 25 รายการ');
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('หน้า 1 จาก 2');
    expect(w.find('[data-testid="data-row-2"]').exists()).toBe(true);
    expect(w.find('[data-testid="data-row-22"]').exists()).toBe(false);

    // Next page shows rows 21-25 (Excel rows 22-26)
    await w.get('[data-testid="page-next"]').trigger('click');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('แสดง 21–25 จาก 25 รายการ');
    expect(w.find('[data-testid="data-row-22"]').exists()).toBe(true);

    // Filter by category resets to page 1
    await w.get('[data-testid="filter-roomtype"]').setValue('โรงฝึกงาน');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('แสดง 1–12 จาก 12 รายการ (ทั้งหมด 25)');
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('หน้า 1 จาก 1');
    w.unmount();
  });

  it('clears previous job tables, hides green status, and disables solve when switching to a job that returns 500', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const okFetch = makeDataFetch();
    vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
      if (url === '/api/data/job-b') {
        return new Response(JSON.stringify({ detail: 'เกิดข้อผิดพลาดจากเซิร์ฟเวอร์' }), { status: 500 });
      }
      return okFetch(url, init);
    }));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-a/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-a' }, global: { plugins: [router] } });
    await flushPromises();
    expect(w.find('[data-testid="data-row-2"]').exists()).toBe(true);
    expect(w.find('[data-testid="data-status-pill"]').exists()).toBe(true);

    // Switch to job-b whose GET fails with 500 — job-a's rows must vanish and solve must be disabled
    await w.setProps({ id: 'job-b' });
    await flushPromises();
    expect(w.find('[data-testid="data-row-2"]').exists()).toBe(false);
    expect(w.find('[data-testid="data-status-pill"]').exists()).toBe(false);
    expect(w.get('[data-testid="data-solve-btn"]').attributes('disabled')).toBeDefined();
    expect(w.text()).toContain('เกิดข้อผิดพลาดจากเซิร์ฟเวอร์');
    w.unmount();
  });

  it('jumps to the last page after adding a row on a >20-row table when unfiltered', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const bigData = structuredClone(mockData);
    bigData.tables.rooms = Array.from({ length: 20 }, (_, i) => ({
      'รหัสห้อง': `R${100 + i}`,
      'ชื่อห้องหรือพื้นที่': `ห้องตัวอย่าง ${i + 1}`,
      'ประเภทห้อง': 'ห้องเรียนทฤษฎี',
      'ความจุ (คน)': '40',
    }));
    vi.stubGlobal('fetch', makeDataFetch(bigData));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    await w.get('[data-testid="tab-rooms"]').trigger('click');
    await w.get('[data-testid="add-row-btn"]').trigger('click');
    await flushPromises();

    const dlg = w.get('[data-testid="row-dialog"]');
    await dlg.get('#field-รหัสห้อง').setValue('R999');
    await dlg.get('#field-ชื่อห้องหรือพื้นที่').setValue('ห้องใหม่หน้าสอง');
    await dlg.get('#field-ประเภทห้อง').setValue('ประเภทกำหนดเอง');
    await dlg.get('#field-ความจุ\\ \\(คน\\)').setValue('35');
    await dlg.get('form').trigger('submit');
    await flushPromises();

    expect(w.get('[data-testid="table-pagination"]').text()).toContain('หน้า 2 จาก 2');
    expect(w.find('[data-testid="data-row-22"]').text()).toContain('R999');
    expect(w.find('[data-testid="data-row-22"]').text()).toContain('ประเภทกำหนดเอง');
    w.unmount();
  });

  it('drops a stale PUT response when switching jobs while a save is still pending', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    let resolvePut;
    const jobAData = structuredClone(mockData);
    const jobBData = structuredClone(mockData);
    jobBData.tables.settings = [{ key: 'college_name', value: 'วิทยาลัย B' }];

    vi.stubGlobal('fetch', vi.fn((url, init = {}) => {
      if (url === '/api/data/schema') return Promise.resolve(new Response(JSON.stringify(mockData.schema), { status: 200 }));
      if (url === '/api/data/job-a' && !init.method) {
        return Promise.resolve(new Response(JSON.stringify({ tables: jobAData.tables, validation: jobAData.validation, has_result: false }), { status: 200 }));
      }
      if (url === '/api/data/job-b' && !init.method) {
        return Promise.resolve(new Response(JSON.stringify({ tables: jobBData.tables, validation: jobBData.validation, has_result: false }), { status: 200 }));
      }
      if (url === '/api/data/job-a/settings' && init.method === 'PUT') {
        return new Promise((resolve) => {
          resolvePut = () => resolve(new Response(JSON.stringify({
            tables: { ...jobAData.tables, settings: [{ key: 'college_name', value: 'วิทยาลัย A (แก้ไขเก่า)' }] },
            validation: jobAData.validation,
          }), { status: 200 }));
        });
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    }));

    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-a/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-a' }, global: { plugins: [router] } });
    await flushPromises();

    await w.get('[data-testid="tab-settings"]').trigger('click');
    await w.get('[data-testid="edit-row-2"]').trigger('click');
    await flushPromises();
    await w.get('[data-testid="row-dialog"] form').trigger('submit');

    // Switch to job-b before job-a's PUT finishes
    await w.setProps({ id: 'job-b' });
    await flushPromises();
    expect(w.text()).toContain('วิทยาลัย B');

    // Now resolve the stale job-a PUT — job-b's table must stay intact
    resolvePut();
    await flushPromises();
    expect(w.text()).toContain('วิทยาลัย B');
    expect(w.text()).not.toContain('วิทยาลัย A (แก้ไขเก่า)');
    w.unmount();
  });

  it('reads the selected table and row from the URL, and updates the table query on selection', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data?table=teachers&row=0');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    expect(w.get('[data-testid="tab-teachers"]').attributes('aria-selected')).toBe('true');
    expect(w.get('[data-testid="data-row-2"]').classes().join(' ')).toContain('border-l-ink');
    expect(w.get('table').classes()).toContain('zebra');
    expect(w.findAll('tbody tr').some((tr) => tr.classes().includes('hover:bg-row-hover'))).toBe(true);
    await w.get('[data-testid="tab-rooms"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.table).toBe('rooms');
    w.unmount();
  });

  it('keeps target page when deep-linking via URL query to a row on page 2+', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const bigData = structuredClone(mockData);
    bigData.tables.rooms = Array.from({ length: 25 }, (_, i) => ({
      'รหัสห้อง': `R${100 + i}`,
      'ชื่อห้องหรือพื้นที่': `ห้องตัวอย่าง ${i + 1}`,
      'ประเภทห้อง': 'ห้องเรียนทฤษฎี',
      'ความจุ (คน)': '40',
    }));
    vi.stubGlobal('fetch', makeDataFetch(bigData));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data?table=teachers');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    await router.push('/jobs/job-1/data?table=rooms&row=23');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('หน้า 2 จาก 2');
    expect(w.get('[data-testid="data-row-25"]').classes().join(' ')).toContain('border-l-ink');
    w.unmount();
  });

  it('shows course and room names instead of bare codes, and finds rows by name', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data?table=course_rooms');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    const row = w.get('[data-testid="data-row-2"]').text();
    expect(row).toContain('ภาษาไทยเพื่ออาชีพ');
    expect(row).toContain('20000-1101');
    expect(row).toContain('ห้องเรียน 101');
    expect(row).toContain('R101');

    await w.get('[aria-label="ค้นหาในตารางนี้"]').setValue('ห้องเรียน 101');
    await flushPromises();
    expect(w.findAll('[data-testid^="data-row-"]').length).toBeGreaterThan(0);
    expect(w.get('[data-testid^="data-row-"]').text()).toContain('R101');
    w.unmount();
  });

  it('falls back safely for invalid table and row query values', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data?table=unknown&row=abc');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    expect(w.get('[data-testid="tab-student_groups"]').attributes('aria-selected')).toBe('true');
    expect(w.get('[data-testid="data-row-2"]').classes().join(' ')).not.toContain('ring-warning');
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('หน้า 1 จาก');
    w.unmount();
  });

  it('combines group department and level filters, shows option counts, clears them, and keeps the URL in sync', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    expect(w.get('[data-testid="filter-dept"] option[value=""]').text()).toBe('ทุกแผนก');
    expect(w.get('[data-testid="filter-level"] option[value=""]').text()).toBe('ทุกระดับชั้น');

    await w.get('[data-testid="filter-dept"]').setValue('ช่างยนต์');
    await flushPromises();
    await w.get('[data-testid="filter-level"]').setValue('1');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('แสดง 1–1 จาก 1 รายการ');
    expect(w.get('[data-testid="data-row-2"]').text()).toContain('682010101');
    expect(router.currentRoute.value.query.f_dept).toBe('ช่างยนต์');
    expect(router.currentRoute.value.query.f_level).toBe('1');
    expect(w.get('[data-testid="filter-dept"] option[value="ช่างยนต์"]').text()).toContain('(1)');

    await w.get('[data-testid="clear-table-filters"]').trigger('click');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('จาก 3 รายการ');
    expect(router.currentRoute.value.query.f_dept).toBeUndefined();
    expect(router.currentRoute.value.query.f_level).toBeUndefined();
    w.unmount();
  });

  it('filters teachers by department', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();
    await w.get('[data-testid="tab-teachers"]').trigger('click');
    await w.get('[data-testid="filter-dept"]').setValue('ช่างยนต์');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('จาก 1 รายการ');
    expect(w.get('[data-testid="data-row-2"]').text()).toContain('T001');
    w.unmount();
  });

  it('groups room kinds and puts unrecognized or empty types in other', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const roomTypes = ['ทั่วไป', 'ห้องปฏิบัติการ', 'โรงฝึกงาน', 'ห้องคอมพิวเตอร์', 'ลานฝึก', 'ประเภทใหม่', ''];
    const data = structuredClone(mockData);
    data.tables.rooms = roomTypes.map((type, i) => ({
      'รหัสห้อง': `R${i + 1}`, 'ชื่อห้องหรือพื้นที่': `ห้อง ${i + 1}`, 'ประเภทห้อง': type, 'ความจุ (คน)': '30',
    }));
    vi.stubGlobal('fetch', makeDataFetch(data));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data?table=rooms');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    await w.get('[data-testid="filter-roomkind"]').setValue('ปฏิบัติ');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('จาก 4 รายการ');
    await w.get('[data-testid="filter-roomkind"]').setValue('อื่น ๆ');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('จาก 2 รายการ');
    expect(w.get('[data-testid="filter-roomkind"] option[value="อื่น ๆ"]').text()).toContain('(2)');
    w.unmount();
  });

  it('filters course kinds using both hour columns and treats blank hours as zero', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const data = structuredClone(mockData);
    data.tables.courses = [
      { ...mockData.tables.courses[0], 'คีย์รายวิชา': 'BOTH', 'ทฤษฎี (ชม./สัปดาห์)': '2', 'ปฏิบัติ (ชม./สัปดาห์)': '2' },
      { ...mockData.tables.courses[0], 'คีย์รายวิชา': 'PRACTICE', 'ทฤษฎี (ชม./สัปดาห์)': '', 'ปฏิบัติ (ชม./สัปดาห์)': '2' },
      { ...mockData.tables.courses[0], 'คีย์รายวิชา': 'THEORY', 'ทฤษฎี (ชม./สัปดาห์)': '2', 'ปฏิบัติ (ชม./สัปดาห์)': '' },
      { ...mockData.tables.courses[0], 'คีย์รายวิชา': 'EMPTY', 'ทฤษฎี (ชม./สัปดาห์)': '', 'ปฏิบัติ (ชม./สัปดาห์)': '' },
    ];
    vi.stubGlobal('fetch', makeDataFetch(data));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data?table=courses');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    await w.get('[data-testid="filter-coursekind"]').setValue('ปฏิบัติอย่างเดียว');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('จาก 1 รายการ');
    expect(w.get('[data-testid="data-row-3"]').text()).toContain('PRACTICE');
    expect(w.get('[data-testid="filter-coursekind"] option[value="มีปฏิบัติ"]').text()).toContain('(2)');
    w.unmount();
  });

  it('combines search with a filter, resets pagination, and restores valid URL filters while ignoring unknown values', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const data = structuredClone(mockData);
    data.tables.student_groups = Array.from({ length: 25 }, (_, i) => ({
      'รหัสกลุ่มเรียน': `G-${String(i + 1).padStart(2, '0')}`,
      'สาขาวิชา': i < 13 ? 'A' : 'B', 'ชั้นปี ปวช.': '1', 'จำนวนผู้เรียน (คน)': '30',
      'แผ่นงานแผนการเรียน': 'PLAN', 'รหัสพื้นที่กิจกรรม': '',
    }));
    data.tables.rooms = ['ห้องปฏิบัติการ', 'ห้องเรียนทฤษฎี', 'โรงฝึกงาน'].map((type, i) => ({
      'รหัสห้อง': `R${i + 1}`, 'ชื่อห้องหรือพื้นที่': `ห้อง ${i + 1}`, 'ประเภทห้อง': type, 'ความจุ (คน)': '30',
    }));
    vi.stubGlobal('fetch', makeDataFetch(data));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();

    await w.get('[data-testid="page-next"]').trigger('click');
    await w.get('[data-testid="filter-dept"]').setValue('A');
    await flushPromises();
    expect(w.get('[data-testid="filter-dept"] option[value="A"]').text()).toContain('(13)');
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('หน้า 1 จาก 1');
    await w.get('[data-testid="table-search"]').setValue('G-12');
    await flushPromises();
    expect(w.get('[data-testid="table-pagination"]').text()).toContain('แสดง 1–1 จาก 1 รายการ');
    expect(w.find('[data-testid="data-row-13"]').exists()).toBe(true);
    w.unmount();

    vi.stubGlobal('fetch', makeDataFetch(data));
    const roomRouter = createAppRouter(createMemoryHistory());
    await roomRouter.push('/jobs/job-1/data?table=rooms&f_roomkind=ปฏิบัติ');
    await roomRouter.isReady();
    const roomView = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [roomRouter] } });
    await flushPromises();
    expect(roomView.get('[data-testid="filter-roomkind"]').element.value).toBe('ปฏิบัติ');
    expect(roomView.get('[data-testid="table-pagination"]').text()).toContain('จาก 2 รายการ');
    await roomRouter.push('/jobs/job-1/data?table=rooms&f_roomkind=bogus');
    await flushPromises();
    expect(roomView.get('[data-testid="filter-roomkind"]').element.value).toBe('');
    expect(roomView.get('[data-testid="table-pagination"]').text()).toContain('จาก 3 รายการ');
    roomView.unmount();
  });

  it('shows no filter controls for tables without configured filters', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', makeDataFetch());
    const router = createAppRouter(createMemoryHistory());
    await router.push('/jobs/job-1/data');
    await router.isReady();
    const w = mount(DataView, { props: { id: 'job-1' }, global: { plugins: [router] } });
    await flushPromises();
    await w.get('[data-testid="tab-teacher_courses"]').trigger('click');
    expect(w.findAll('select[data-testid^="filter-"]')).toHaveLength(0);
    w.unmount();
  });
});
