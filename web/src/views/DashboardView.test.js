import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import DashboardView from './DashboardView.vue';
import { createAppRouter } from '../router.js';
import mock from '../mock/result.json';
import mockData from '../mock/data.json';

vi.mock('vue-chartjs', async () => {
  const { defineComponent, h } = await import('vue');
  return { Bar: defineComponent({ name: 'BarStub', props: ['data', 'options'], setup: () => () => h('div', { class: 'chart-stub' }) }) };
});

afterEach(() => vi.unstubAllGlobals());

async function mountDashboard(data = mock, query = '', tables = mockData.tables) {
  vi.stubGlobal('fetch', vi.fn(async (url) => new Response(JSON.stringify(
    url.startsWith('/api/data/') ? { tables, validation: { ok: true, errors: [], warnings: [] } } : data,
  ), { status: 200 })));
  const router = createAppRouter(createMemoryHistory());
  await router.push(`/jobs/mock/dashboard${query}`);
  await router.isReady();
  const wrapper = mount(DashboardView, { props: { id: 'mock' }, global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

describe('DashboardView home hub', () => {
  it('shows the home title, success status, full coverage, and summary links', async () => {
    const { wrapper } = await mountDashboard();
    expect(wrapper.get('h1').text()).toBe('หน้าหลัก');
    expect(wrapper.get('[data-testid="home-status"]').text()).toContain('ชนกัน 0 รายการ');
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
});
