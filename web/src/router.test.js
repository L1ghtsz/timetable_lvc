import { describe, it, expect, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import App from './App.vue';
import { createAppRouter } from './router.js';
import { forgetLastJob } from './api.js';
import mockResult from './mock/result.json';
import mockData from './mock/data.json';

vi.mock('vue-chartjs', async () => {
  const { defineComponent, h } = await import('vue');
  return { Bar: defineComponent({ props: ['data', 'options'], setup: () => () => h('div', { class: 'chart-stub' }) }) };
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}

afterEach(() => vi.unstubAllGlobals());

describe('router home dashboard', () => {
  it('shows the home status with CTA to /upload when "/" has no saved job', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    forgetLastJob();
    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    const empty = w.get('[data-testid="home-status"]');
    expect(empty.text()).toContain('นำเข้าไฟล์ข้อมูลเพื่อเริ่มจัดตาราง');
    const cta = empty.get('a');
    expect(cta.text()).toContain('นำเข้าไฟล์');
    expect(cta.attributes('href')).toBe('/upload');
    w.unmount();
  });

  it('shows empty state on "/" when saved job has expired (404)', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    localStorage.setItem('lastJobId', 'expired-job');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ detail: 'ไม่พบงานนี้' }), { status: 404 })));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    expect(w.find('[data-testid="home-status"]').exists()).toBe(true);
    expect(localStorage.getItem('lastJobId')).toBeNull();
    w.unmount();
  });

  it('opens the teachers data tab when its home summary card is clicked', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    localStorage.setItem('lastJobId', 'job-1');
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url.startsWith('/api/result/')) return new Response(JSON.stringify(mockResult), { status: 200 });
      if (url === '/api/data/schema') return new Response(JSON.stringify(mockData.schema), { status: 200 });
      if (url === '/api/data/job-1') return new Response(JSON.stringify({ tables: mockData.tables, validation: mockData.validation, has_result: true }), { status: 200 });
      return new Response(JSON.stringify({}), { status: 200 });
    }));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();

    await w.get('[data-testid="card-teachers"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/jobs/job-1/data');
    expect(router.currentRoute.value.query.table).toBe('teachers');
    expect(w.get('[data-testid="tab-teachers"]').attributes('aria-selected')).toBe('true');
    w.unmount();
  });

  it('B9: renders Thai 404 page with button back to home for unknown paths', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    forgetLastJob();
    const router = createAppRouter(createMemoryHistory());
    await router.push('/nope');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    const nf = w.get('[data-testid="not-found"]');
    expect(nf.text()).toContain('ไม่พบหน้าที่ต้องการ');
    expect(nf.text()).toContain('กลับไปหน้าหลัก');
    expect(nf.get('a').attributes('href')).toBe('/');
    w.unmount();
  });

  it('routes /data to DataView empty state when no job exists', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    forgetLastJob();
    const router = createAppRouter(createMemoryHistory());
    await router.push('/data');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    expect(w.find('[data-testid="data-empty"]').exists()).toBe(true);
    w.unmount();
  });
});
