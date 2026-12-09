import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import DashboardView from './DashboardView.vue';
import { createAppRouter } from '../router.js';
import mock from '../mock/result.json';

vi.mock('vue-chartjs', async () => {
  const { defineComponent, h } = await import('vue');
  return { Bar: defineComponent({ name: 'BarStub', props: ['data', 'options'], setup: () => () => h('div', { class: 'chart-stub' }) }) };
});

afterEach(() => vi.unstubAllGlobals());

async function mountDashboard(data = mock, query = '') {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data), { status: 200 })));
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
    const { wrapper } = await mountDashboard(partial);
    expect(wrapper.get('[data-testid="coverage-headline"]').text()).not.toContain('ครบ 100%');
    expect(wrapper.get('[data-testid="coverage-teachers"]').text()).toContain(`${Object.keys(partial.teachers).length - 1} / ${Object.keys(partial.teachers).length}`);
    await wrapper.get('details summary').trigger('click');
    await flushPromises();
    expect(wrapper.get('details').text()).toContain(partial.teachers[removed]);
    wrapper.unmount();
  });

  it('switches lookup to a teacher, filters the mini grid, and persists the choice in the URL', async () => {
    const { wrapper, router } = await mountDashboard();
    const teacherId = Object.keys(mock.teachers)[0];
    await wrapper.get('[aria-label="ประเภทข้อมูล"] button:nth-child(3)').trigger('click');
    await wrapper.get('[aria-label="เลือกรายการดูข้อมูล"]').setValue(teacherId);
    await flushPromises();
    const teacherEntries = mock.entries.filter((entry) => entry.teacher_id === teacherId);
    expect(wrapper.get('[data-testid="lookup-panel"]').text()).toContain(`${teacherEntries.reduce((sum, entry) => sum + entry.length, 0)}`);
    expect(wrapper.findAll('[data-testid="lookup-panel"] td[title]')).toHaveLength(teacherEntries.length);
    expect(router.currentRoute.value.query.view).toBe('teacher');
    expect(router.currentRoute.value.query.key).toBe(teacherId);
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
