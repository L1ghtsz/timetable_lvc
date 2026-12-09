import { describe, it, expect, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import App from './App.vue';
import { createAppRouter } from './router.js';
import { forgetLastJob } from './api.js';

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
  it('shows empty state with CTA to /upload when "/" has no saved job', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    forgetLastJob();
    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    const empty = w.get('[data-testid="dashboard-empty"]');
    expect(empty.text()).toContain('ยังไม่มีตารางสอน');
    const cta = empty.get('a');
    expect(cta.text()).toContain('อัปโหลดข้อมูลเพื่อเริ่ม');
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
    expect(w.find('[data-testid="dashboard-empty"]').exists()).toBe(true);
    expect(localStorage.getItem('lastJobId')).toBeNull();
    w.unmount();
  });

  it('B9: renders Thai 404 page with button back to dashboard for unknown paths', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    forgetLastJob();
    const router = createAppRouter(createMemoryHistory());
    await router.push('/nope');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    const nf = w.get('[data-testid="not-found"]');
    expect(nf.text()).toContain('ไม่พบหน้าที่ต้องการ');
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
