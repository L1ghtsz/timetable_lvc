import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import DashboardView from './DashboardView.vue';
import TimetableView from './TimetableView.vue';
import mock from '../mock/result.json';

vi.mock('vue-chartjs', async () => {
  const { defineComponent, h } = await import('vue');
  return { Bar: defineComponent({ name: 'BarStub', props: ['data', 'options'], setup: () => () => h('div', { class: 'chart-stub' }) }) };
});

afterEach(() => vi.unstubAllGlobals());

describe('DashboardView', () => {
  it('DashboardView shows clashes card 0 from mock', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(mock), { status: 200 })));
    const w = mount(DashboardView, { props: { id: 'mock' } });
    await flushPromises();
    expect(w.get('[data-testid="card-clashes"]').text()).toContain('0');
    expect(w.findAll('.chart-stub').length).toBeGreaterThanOrEqual(2);
    w.unmount();
  });

  it('clash card uses the success seal at 0 and the error seal above 0', async () => {
    const bad = structuredClone(mock);
    bad.dashboard.cards.clashes = 2;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(mock), { status: 200 })));
    const ok = mount(DashboardView, { props: { id: 'mock' } });
    await flushPromises();
    expect(ok.get('[data-testid="card-clashes"]').classes()).toContain('bg-success-bg');
    ok.unmount();

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(bad), { status: 200 })));
    const err = mount(DashboardView, { props: { id: 'mock' } });
    await flushPromises();
    expect(err.get('[data-testid="card-clashes"]').classes()).toContain('bg-error-bg');
    err.unmount();
  });

  it('heatmap shows a row per group with a weekly total', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(mock), { status: 200 })));
    const w = mount(DashboardView, { props: { id: 'mock' } });
    await flushPromises();
    expect(w.text()).toContain('682010101');
    expect(w.text()).toContain('15 ชม.');
    w.unmount();
  });

  it('B3: shows infeasible panel and issues instead of charts or clash card even when dashboard object exists', async () => {
    const inf = structuredClone(mock);
    inf.status = 'infeasible';
    inf.entries = [];
    inf.dashboard.cards.clashes = 212;
    inf.issues = [{ level: 'error', table: 'teacher_locks', row: 2, message: 'ครูล็อกชนเวลาเดียวกัน' }];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(inf), { status: 200 })));
    const w = mount(DashboardView, { props: { id: 'inf-job' } });
    await flushPromises();
    expect(w.find('[data-testid="dashboard-infeasible"]').exists()).toBe(true);
    expect(w.text()).toContain('ไม่สามารถจัดตารางให้ตรงตามเงื่อนไขทั้งหมดได้');
    expect(w.text()).toContain('ครูล็อกชนเวลาเดียวกัน');
    expect(w.find('[data-testid="card-clashes"]').exists()).toBe(false);
    expect(w.findAll('.chart-stub')).toHaveLength(0);
    w.unmount();
  });

  it('shows generic error heading and issues without leaking raw detail/traceback on DashboardView and TimetableView', async () => {
    const errResult = {
      status: 'error',
      stage: 'cpsat',
      stages: [],
      detail: 'Traceback (most recent call last):\nRuntimeError: secret stack',
      issues: [{ level: 'error', message: 'หมดเวลาจัดตาราง กรุณาลองใหม่' }],
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(errResult), { status: 200 })));

    const dash = mount(DashboardView, { props: { id: 'err-job' } });
    await flushPromises();
    expect(dash.get('[data-testid="dashboard-infeasible"] h2').text()).toBe('เกิดข้อผิดพลาด');
    expect(dash.text()).toContain('หมดเวลาจัดตาราง กรุณาลองใหม่');
    expect(dash.text()).not.toContain('Traceback');
    expect(dash.text()).not.toContain('secret stack');
    dash.unmount();

    const tt = mount(TimetableView, { props: { id: 'err-job' } });
    await flushPromises();
    expect(tt.text()).toContain('เกิดข้อผิดพลาดระหว่างจัดตาราง');
    expect(tt.text()).toContain('หมดเวลาจัดตาราง กรุณาลองใหม่');
    expect(tt.text()).not.toContain('Traceback');
    tt.unmount();
  });

  it('fits teacher bar chart inside its card without forced min-width or cramped rotated labels', async () => {
    const sample = structuredClone(mock);
    const firstTeacherId = Object.keys(sample.teachers)[0];
    sample.teachers[firstTeacherId] = 'ครูชื่อยาวมากๆเกินสิบสี่ตัวอักษร';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(sample), { status: 200 })));
    const w = mount(DashboardView, { props: { id: 'mock' } });
    await flushPromises();

    const wrap = w.get('[data-testid="teacher-chart-wrap"]');
    expect(wrap.classes()).toContain('relative');
    expect(wrap.classes()).toContain('w-full');
    expect(wrap.attributes('style')).toBeUndefined();

    const teacherBar = w.findAllComponents({ name: 'BarStub' })[0];
    const opts = teacherBar.props('options');
    expect(opts.responsive).toBe(true);
    expect(opts.maintainAspectRatio).toBe(false);
    expect(opts.scales.x.ticks.minRotation).toBe(0);
    const longIdx = teacherBar.props('data').labels.indexOf('ครูชื่อยาวมากๆเกินสิบสี่ตัวอักษร');
    expect(longIdx).toBeGreaterThanOrEqual(0);
    expect(opts.scales.x.ticks.callback(null, longIdx).length).toBeLessThanOrEqual(14);
    expect(opts.plugins.tooltip.callbacks.title([{ dataIndex: longIdx }])).toBe('ครูชื่อยาวมากๆเกินสิบสี่ตัวอักษร');
    w.unmount();
  });
});
