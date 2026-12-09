import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import DataView from './DataView.vue';
import { createAppRouter } from '../router.js';
import { forgetLastJob } from '../api.js';
import { validateRow, findReferences } from '../dataRules.js';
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
  });

  it('finds referencing rows in other tables via schema refs', () => {
    const refs = findReferences('teachers', mockData.tables.teachers[0], mockData.schema, mockData.tables);
    expect(refs).toHaveLength(1);
    expect(refs[0].table).toBe('teacher_courses');
    expect(refs[0].rows).toEqual([3]);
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
});
