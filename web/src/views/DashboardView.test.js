import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import DashboardView from './DashboardView.vue';
import { createAppRouter } from '../router.js';
import { filterEntries } from '../dataRules.js';
import mock from '../mock/result.json';
import mockData from '../mock/data.json';

vi.mock('vue-chartjs', async () => {
  const { defineComponent, h } = await import('vue');
  return { Bar: defineComponent({ name: 'BarStub', props: ['data', 'options'], setup: () => () => h('div', { class: 'chart-stub' }) }) };
});

afterEach(() => vi.unstubAllGlobals());

async function mountDashboard(data = mock, query = '', tables = mockData.tables) {
  const fetchSpy = vi.fn(async (url) => {
    if (url.startsWith('/api/export/')) return new Response(new Blob(['%PDF-1.4']), { status: 200 });
    return new Response(JSON.stringify(
      url.startsWith('/api/data/') ? { tables, validation: { ok: true, errors: [], warnings: [] } } : data,
    ), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchSpy);
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  const router = createAppRouter(createMemoryHistory());
  await router.push(`/jobs/mock/dashboard${query}`);
  await router.isReady();
  const wrapper = mount(DashboardView, { props: { id: 'mock' }, global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router, fetchSpy };
}

describe('DashboardView home hub', () => {
  it('shows the home title, success status, full coverage, and summary links', async () => {
    const { wrapper } = await mountDashboard();
    expect(wrapper.get('h1').text()).toBe('หน้าหลัก');
    expect(wrapper.get('[data-testid="home-status"]').text()).toContain('ชนกันทั้งตาราง 0 รายการ');
    expect(wrapper.get('[data-testid="coverage-headline"]').text()).toBe('ใช้ข้อมูลครบ 100%');
    expect(wrapper.findAll('a[data-testid^="coverage-"]')).toHaveLength(5);
    expect(wrapper.get('[data-testid="card-teachers"]').attributes('href')).toContain('table=teachers');
    expect(wrapper.findAll('.chart-stub').length).toBeGreaterThanOrEqual(2);
    wrapper.unmount();
  });

  it('shows partial coverage and the unused teacher when that teacher has no entries', async () => {
    const partial = structuredClone(mock);
    const removed = Object.keys(partial.teachers)[0];
    partial.entries = partial.entries.filter((entry) => entry.teacher_id !== removed);
    partial.dashboard.cards.total_hours = partial.entries.reduce((sum, entry) => sum + entry.length, 0);
    const tables = structuredClone(mockData.tables);
    tables.teachers = Object.keys(partial.teachers).reverse().map((id) => ({ 'รหัสครู': id }));
    const { wrapper } = await mountDashboard(partial, '', tables);
    expect(wrapper.get('[data-testid="coverage-headline"]').text()).not.toContain('ครบ 100%');
    expect(wrapper.get('[data-testid="coverage-headline"]').text()).toContain('66.6%');
    expect(wrapper.get('[data-testid="coverage-teachers"]').text()).toContain(`${Object.keys(partial.teachers).length - 1} / ${Object.keys(partial.teachers).length}`);
    expect(wrapper.get('[data-testid="coverage-teachers"]').text()).toContain('66.6%');
    await wrapper.get('details summary').trigger('click');
    await flushPromises();
    expect(wrapper.get('details').text()).toContain(partial.teachers[removed]);
    expect(wrapper.get('details a').attributes('href')).toContain('row=2');
    wrapper.unmount();
  });

  it('floors a 99.96 percent row to 99.9 percent', async () => {
    const nearComplete = structuredClone(mock);
    const entry = { ...nearComplete.entries[0], length: 1 };
    nearComplete.entries = Array.from({ length: 2499 }, () => ({ ...entry }));
    nearComplete.groups = { [entry.group_id]: mock.groups[entry.group_id] };
    nearComplete.teachers = { [entry.teacher_id]: mock.teachers[entry.teacher_id] };
    nearComplete.rooms = { [entry.room_id]: mock.rooms[entry.room_id] };
    nearComplete.courses = { [entry.course_key]: mock.courses[entry.course_key] };
    nearComplete.dashboard.cards.total_hours = 2500;
    const { wrapper } = await mountDashboard(nearComplete);
    expect(wrapper.get('[data-testid="coverage-hours"]').text()).toContain('99.9%');
    expect(wrapper.get('[data-testid="coverage-headline"]').text()).toContain('99.9%');
    wrapper.unmount();
  });

  it('keeps integer coverage percentages exact for 29 of 100', async () => {
    const sample = structuredClone(mock);
    const entry = sample.entries[0];
    sample.teachers = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`T${i}`, `ครู ${i}`]));
    sample.entries = Array.from({ length: 29 }, (_, i) => ({ ...entry, teacher_id: `T${i}` }));
    const { wrapper } = await mountDashboard(sample);
    expect(wrapper.get('[data-testid="coverage-teachers"]').text()).toContain('29.0%');
    wrapper.unmount();
  });

  it('shows a dash for zero-total rows and ignores them when checking full coverage', async () => {
    const sample = structuredClone(mock);
    sample.rooms = {};
    const { wrapper } = await mountDashboard(sample);
    expect(wrapper.get('[data-testid="coverage-rooms"]').text()).toContain('—');
    expect(wrapper.get('[data-testid="coverage-headline"]').text()).toBe('ใช้ข้อมูลครบ 100%');
    wrapper.unmount();
  });

  it('switches lookup to a teacher, filters the mini grid, and persists the choice in the URL', async () => {
    const tables = structuredClone(mockData.tables);
    tables.teachers = Object.keys(mock.teachers).reverse().map((id) => ({ 'รหัสครู': id }));
    const { wrapper, router } = await mountDashboard(mock, '', tables);
    const teacherId = Object.keys(mock.teachers)[0];
    await wrapper.get('[aria-label="ประเภทข้อมูล"] button:nth-child(3)').trigger('click');
    await wrapper.get('[aria-label="เลือกรายการดูข้อมูล"]').setValue(teacherId);
    await flushPromises();
    const teacherEntries = mock.entries.filter((entry) => entry.teacher_id === teacherId);
    expect(wrapper.get('[data-testid="lookup-panel"]').text()).toContain(`${teacherEntries.reduce((sum, entry) => sum + entry.length, 0)}`);
    expect(wrapper.findAll('[data-testid="lookup-panel"] td[title]')).toHaveLength(teacherEntries.length);
    expect(router.currentRoute.value.query.view).toBe('teacher');
    expect(router.currentRoute.value.query.key).toBe(teacherId);
    expect(wrapper.get('[data-testid="lookup-data-link"]').attributes('href')).toContain('row=2');
    wrapper.unmount();
  });

  it('restores the lookup from the view and key query', async () => {
    const teacherId = Object.keys(mock.teachers)[1];
    const { wrapper, router } = await mountDashboard(mock, `?view=teacher&key=${teacherId}`);
    expect(wrapper.get('[aria-label="ประเภทข้อมูล"] button:nth-child(3)').attributes('aria-pressed')).toBe('true');
    expect(wrapper.get('[aria-label="เลือกรายการดูข้อมูล"]').element.value).toBe(teacherId);
    expect(router.currentRoute.value.query.key).toBe(teacherId);
    wrapper.unmount();
  });

  it('falls back to the first group for invalid view and key query values', async () => {
    const { wrapper } = await mountDashboard(mock, '?view=other&key=missing');
    expect(wrapper.get('[aria-label="ประเภทข้อมูล"] button:nth-child(1)').attributes('aria-pressed')).toBe('true');
    expect(wrapper.get('[aria-label="เลือกรายการดูข้อมูล"]').element.value).toBe(Object.keys(mock.groups)[0]);
    wrapper.unmount();
  });

  it('disables the timetable shortcut until scheduling succeeds', async () => {
    const pending = structuredClone(mock);
    pending.status = 'not_started';
    const { wrapper } = await mountDashboard(pending);
    expect(wrapper.get('[data-testid="quick-timetable-disabled"]').attributes('aria-disabled')).toBe('true');
    expect(wrapper.get('[data-testid="quick-timetable-disabled"]').text()).toContain('จัดตารางให้สำเร็จก่อน');
    wrapper.unmount();
  });

  it('shows the selected room utilization from the dashboard', async () => {
    const { wrapper } = await mountDashboard();
    await wrapper.get('[aria-label="ประเภทข้อมูล"] button:nth-child(2)').trigger('click');
    await flushPromises();
    const roomId = wrapper.get('[aria-label="เลือกรายการดูข้อมูล"]').element.value;
    const expected = mock.dashboard.room_use.find((room) => room.room_id === roomId).percent;
    expect(wrapper.get('[data-testid="lookup-panel"]').text()).toContain(`${expected}%`);
    wrapper.unmount();
  });

  it('marks infeasible scheduling in red and links to data instead of showing fake clashes', async () => {
    const inf = structuredClone(mock);
    inf.status = 'infeasible';
    inf.entries = [];
    inf.dashboard.cards.clashes = 212;
    inf.issues = [{ level: 'error', table: 'teacher_locks', row: 2, message: 'เงื่อนไขล็อกขัดแย้งกัน' }];
    const { wrapper } = await mountDashboard(inf);
    expect(wrapper.find('[data-testid="coverage-card"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="dashboard-infeasible"]').text()).toContain('เงื่อนไขล็อกขัดแย้งกัน');
    expect(wrapper.get('[data-testid="dashboard-infeasible"] a').attributes('href')).toContain('/data?');
    expect(wrapper.get('[data-testid="dashboard-infeasible"] a').attributes('href')).toContain('table=teacher_locks');
    expect(wrapper.get('[data-testid="status-steps"] [data-state="error"]').text()).toContain('ตรวจข้อมูล');
    expect(wrapper.findAll('.chart-stub')).toHaveLength(0);
    wrapper.unmount();
  });

  it('shows safe errors without exposing internal details', async () => {
    const errResult = {
      status: 'error',
      detail: 'Traceback: internal details',
      issues: [{ level: 'error', message: 'หมดเวลาจัดตาราง กรุณาลองใหม่' }],
    };
    const { wrapper } = await mountDashboard(errResult);
    expect(wrapper.get('[data-testid="dashboard-infeasible"] h3').text()).toBe('เกิดข้อผิดพลาด');
    expect(wrapper.text()).toContain('หมดเวลาจัดตาราง กรุณาลองใหม่');
    expect(wrapper.text()).not.toContain('Traceback');
    wrapper.unmount();
  });

  it('shows all gray steps and an upload button when there is no job', async () => {
    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    await router.isReady();
    const wrapper = mount(DashboardView, { props: { id: '' }, global: { plugins: [router] } });
    expect(wrapper.findAll('[data-testid="status-steps"] [data-state="waiting"]')).toHaveLength(4);
    expect(wrapper.get('[data-testid="home-status"] a').attributes('href')).toBe('/upload');
    wrapper.unmount();
  });

  it('keeps the existing chart sizing behavior', async () => {
    const sample = structuredClone(mock);
    const firstTeacherId = Object.keys(sample.teachers)[0];
    sample.teachers[firstTeacherId] = 'ครูชื่อยาวมากๆเกินสิบสี่ตัวอักษร';
    const { wrapper } = await mountDashboard(sample);
    const wrap = wrapper.get('[data-testid="teacher-chart-wrap"]');
    expect(wrap.classes()).toContain('w-full');
    const teacherBar = wrapper.findAllComponents({ name: 'BarStub' })[0];
    expect(teacherBar.props('options').responsive).toBe(true);
    wrapper.unmount();
  });

  it('filters entries by department and combines department with level using AND', () => {
    const groups = [
      { 'รหัสกลุ่มเรียน': 'G1', 'สาขาวิชา': 'ช่างยนต์', 'ชั้นปี ปวช.': '1' },
      { 'รหัสกลุ่มเรียน': 'G2', 'สาขาวิชา': 'ช่างยนต์', 'ชั้นปี ปวช.': '2' },
      { 'รหัสกลุ่มเรียน': 'G3', 'สาขาวิชา': 'ช่างไฟฟ้า', 'ชั้นปี ปวช.': '1' },
    ];
    const entries = [{ group_id: 'G1' }, { group_id: 'G2' }, { group_id: 'G3' }];
    expect(filterEntries(entries, groups, { dept: 'ช่างยนต์' })).toEqual(entries.slice(0, 2));
    expect(filterEntries(entries, groups, { dept: 'ช่างยนต์', level: '1' })).toEqual(entries.slice(0, 1));
    expect(filterEntries(entries, groups, { dept: 'bogus' })).toEqual(entries);
  });

  it('recomputes the home summary and teacher-load totals from selected groups and restores URL filters', async () => {
    const groups = Object.keys(mock.groups).map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i < 2 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': i === 1 ? '2' : '1',
    }));
    const tables = { ...mockData.tables, student_groups: groups };
    const { wrapper, router } = await mountDashboard(mock, '?f_dept=ช่างยนต์&f_level=1', tables);
    const selected = mock.entries.filter((entry) => entry.group_id === groups[0]['รหัสกลุ่มเรียน']);
    expect(wrapper.get('[data-testid="home-filter-dept"]').element.value).toBe('ช่างยนต์');
    expect(wrapper.get('[data-testid="home-filter-level"]').element.value).toBe('1');
    expect(wrapper.get('[data-testid="card-groups"]').text()).toContain('1');
    expect(wrapper.get('[data-testid="card-total_hours"]').text()).toContain(String(selected.reduce((sum, entry) => sum + entry.length, 0)));
    expect(wrapper.get('[data-testid="teacher-load-caption"]').text()).toBe('ชั่วโมงที่สอนกลุ่มเรียนที่เลือก');
    const chart = wrapper.findAllComponents({ name: 'BarStub' })[0].props('data');
    expect(chart.datasets.flatMap((dataset) => dataset.data).reduce((sum, hours) => sum + hours, 0))
      .toBe(selected.reduce((sum, entry) => sum + entry.length, 0));
    const roomChart = wrapper.findAllComponents({ name: 'BarStub' })[1].props('data');
    expect(roomChart.datasets[0].data.reduce((sum, percent) => sum + percent, 0))
      .toBeCloseTo(selected.reduce((sum, entry) => sum + entry.length, 0) / 40 * 100);
    expect(wrapper.find(`[data-testid="group-day-${groups[0]['รหัสกลุ่มเรียน']}"]`).exists()).toBe(true);
    expect(wrapper.find(`[data-testid="group-day-${groups[1]['รหัสกลุ่มเรียน']}"]`).exists()).toBe(false);
    expect(wrapper.get('[data-testid="whole-job-note"]').exists()).toBe(true);
    expect(router.currentRoute.value.query.f_dept).toBe('ช่างยนต์');
    wrapper.unmount();
  });

  it('shows a clear empty state when valid filters select no groups', async () => {
    const groups = Object.keys(mock.groups).map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i === 0 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': i === 0 ? '1' : '3',
    }));
    const { wrapper } = await mountDashboard(mock, '?f_dept=ช่างยนต์&f_level=3', { ...mockData.tables, student_groups: groups });
    expect(wrapper.get('[data-testid="home-filter-empty"]').text()).toContain('ไม่มีกลุ่มเรียนตรงกับตัวกรอง');
    expect(wrapper.findAll('.chart-stub')).toHaveLength(0);
    await wrapper.get('[data-testid="clear-home-filters"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="home-filter-empty"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('ignores an unknown department query and shows the whole timetable', async () => {
    const { wrapper } = await mountDashboard(mock, '?f_dept=bogus');
    expect(wrapper.get('[data-testid="home-filter-dept"]').element.value).toBe('');
    expect(wrapper.get('[data-testid="card-total_hours"]').text()).toContain(String(mock.dashboard.cards.total_hours));
    expect(wrapper.findAll('[data-testid="card-icon"]')).toHaveLength(5);
    expect(wrapper.get('[data-testid="card-groups"]').text()).not.toContain('ดูและแก้ข้อมูล');
    expect(wrapper.get('[data-testid="coverage-headline"]').text()).toBe('ใช้ข้อมูลครบ 100%');
    expect(wrapper.find('[data-testid="whole-job-note"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('limits lookup groups, teachers, and rooms to the active home filter and resets out-of-filter keys', async () => {
    const groupIds = Object.keys(mock.groups);
    const groups = groupIds.map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i === 0 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': i === 0 ? '1' : '3',
    }));
    const tables = { ...mockData.tables, student_groups: groups };
    const { wrapper } = await mountDashboard(mock, `?f_dept=ช่างยนต์&f_level=1&view=group&key=${groupIds[1]}`, tables);
    const groupSelect = wrapper.get('[aria-label="เลือกรายการดูข้อมูล"]');
    expect(groupSelect.findAll('option').map((opt) => opt.element.value)).toEqual([groupIds[0]]);
    expect(groupSelect.element.value).toBe(groupIds[0]);

    const filtered = mock.entries.filter((entry) => entry.group_id === groupIds[0]);
    const expectedTeachers = new Set(filtered.map((entry) => entry.teacher_id));
    await wrapper.get('[aria-label="ประเภทข้อมูล"] button:nth-child(3)').trigger('click');
    await flushPromises();
    expect(new Set(groupSelect.findAll('option').map((opt) => opt.element.value))).toEqual(expectedTeachers);

    const expectedRooms = new Set(filtered.map((entry) => entry.room_id));
    await wrapper.get('[aria-label="ประเภทข้อมูล"] button:nth-child(2)').trigger('click');
    await flushPromises();
    expect(new Set(groupSelect.findAll('option').map((opt) => opt.element.value))).toEqual(expectedRooms);
    wrapper.unmount();
  });

  it('shows the empty filter state when matching groups have no scheduled entries', async () => {
    const sample = structuredClone(mock);
    const groupIds = Object.keys(sample.groups);
    sample.entries = sample.entries.filter((entry) => entry.group_id !== groupIds[0]);
    const groups = groupIds.map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i === 0 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': '1',
    }));
    const { wrapper } = await mountDashboard(sample, '?f_dept=ช่างยนต์&f_level=1', { ...mockData.tables, student_groups: groups });
    expect(wrapper.get('[data-testid="home-filter-empty"]').text()).toContain('ไม่มีกลุ่มเรียนตรงกับตัวกรอง');
    expect(wrapper.findAll('.chart-stub')).toHaveLength(0);
    wrapper.unmount();
  });

  it('uses red clear button last in home filters and confirms dashboard PDF downloads with active filters', async () => {
    const groupIds = Object.keys(mock.groups);
    const groups = groupIds.map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i === 0 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': '1',
    }));
    const { wrapper, fetchSpy } = await mountDashboard(mock, '?f_dept=ช่างยนต์', { ...mockData.tables, student_groups: groups });

    const clearBtn = wrapper.get('[data-testid="clear-home-filters"]');
    const filterChildren = Array.from(wrapper.get('[data-testid="home-filters"]').element.children);
    expect(filterChildren[filterChildren.length - 1]).toBe(clearBtn.element);
    expect(clearBtn.classes()).toContain('btn-danger');
    expect(clearBtn.classes()).toContain('border-error');
    expect(clearBtn.classes()).toContain('text-error');

    expect(wrapper.get('[data-testid="next-step-btn"]').classes()).toContain('btn-download');

    // Quick PDF card opens confirm dialog and sends f_dept on confirm
    await wrapper.get('[data-testid="quick-pdf-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="download-all-filter-summary"]').text()).toBe('ตามตัวกรอง: แผนก ช่างยนต์');
    await wrapper.get('[data-testid="download-all-confirm"]').trigger('click');
    await flushPromises();

    const exportCalls = fetchSpy.mock.calls.filter(([url]) => String(url).startsWith('/api/export/'));
    expect(exportCalls).toHaveLength(1);
    const url = new URL(exportCalls[0][0], 'http://localhost');
    expect(url.searchParams.get('f_dept')).toBe('ช่างยนต์');
    expect(url.searchParams.get('f_level')).toBeNull();
    wrapper.unmount();
  });
});
