import { describe, it, expect, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import App from '../App.vue';
import { createAppRouter } from '../router.js';
import { forgetLastJob } from '../api.js';

vi.mock('vue-chartjs', async () => {
  const { defineComponent, h } = await import('vue');
  return { Bar: defineComponent({ props: ['data', 'options'], setup: () => () => h('div', { class: 'chart-stub' }) }) };
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}

afterEach(() => vi.unstubAllGlobals());

describe('AppDrawer', () => {
  it('opens with menu button and closes with backdrop, close button, and Escape', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    forgetLastJob();
    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();

    const menuBtn = w.get('[data-testid="menu-btn"]');
    const aside = w.get('#app-drawer');
    expect(menuBtn.attributes('aria-expanded')).toBe('false');
    expect(aside.attributes('data-open')).toBe('false');
    expect(aside.classes()).toContain('max-lg:invisible');
    expect(w.find('[data-testid="nav-timetable-disabled"]').exists()).toBe(true);
    const dataNav = w.get('[data-testid="nav-data"]');
    expect(dataNav.text()).toBe('ข้อมูล');
    expect(dataNav.attributes('href')).toBe('/data');
    expect(w.get('#app-drawer nav a[aria-current="page"]').text()).toContain('หน้าหลัก');
    expect(w.get('#app-drawer nav a[aria-current="page"]').text()).toBe('หน้าหลัก');

    // Open and close via backdrop
    await menuBtn.trigger('click');
    expect(menuBtn.attributes('aria-expanded')).toBe('true');
    expect(aside.attributes('data-open')).toBe('true');
    expect(aside.classes()).not.toContain('max-lg:invisible');
    await w.get('[data-testid="drawer-backdrop"]').trigger('click');
    expect(aside.attributes('data-open')).toBe('false');
    expect(aside.classes()).toContain('max-lg:invisible');

    // Open and close via close button
    await menuBtn.trigger('click');
    expect(aside.attributes('data-open')).toBe('true');
    await w.get('[data-testid="drawer-close"]').trigger('click');
    expect(aside.attributes('data-open')).toBe('false');

    // Open and close via Escape key
    await menuBtn.trigger('click');
    expect(aside.attributes('data-open')).toBe('true');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(aside.attributes('data-open')).toBe('false');

    w.unmount();
  });
});
