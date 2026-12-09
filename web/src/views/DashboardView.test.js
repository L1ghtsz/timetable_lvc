import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import DashboardView from './DashboardView.vue';
import mock from '../mock/result.json';

vi.mock('vue-chartjs', async () => {
  const { defineComponent, h } = await import('vue');
  return { Bar: defineComponent({ props: ['data', 'options'], setup: () => () => h('div', { class: 'chart-stub' }) }) };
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
});
