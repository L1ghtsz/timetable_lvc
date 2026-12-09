import { describe, it, expect, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import App from '../App.vue';
import { createAppRouter } from '../router.js';
import { forgetLastJob, setLastJob } from '../api.js';
import { clearJobMeta, updateJobCounts } from '../jobStore.js';
import { TABLE_ORDER } from '../dataRules.js';
import mockData from '../mock/data.json';
import mockResult from '../mock/result.json';

vi.mock('vue-chartjs', async () => {
  const { defineComponent, h } = await import('vue');
  return { Bar: defineComponent({ props: ['data', 'options'], setup: () => () => h('div', { class: 'chart-stub' }) }) };
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}

afterEach(() => {
  vi.unstubAllGlobals();
  forgetLastJob();
  clearJobMeta();
});

describe('AppDrawer', () => {
  it('opens with menu button and closes with backdrop, close button, and Escape; disables step 2 and keeps the timetable open without a job', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    forgetLastJob();
    clearJobMeta();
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

    // Order of items in the sidebar
    const navText = w.get('#app-drawer nav').text();
    const idxHome = navText.indexOf('หน้าหลัก');
    const idx1 = navText.indexOf('นำเข้าไฟล์');
    const idx2 = navText.indexOf('ตรวจข้อมูล');
    const idx3 = navText.indexOf('ตารางเรียนและ PDF');
    const idxTpl = navText.indexOf('ดาวน์โหลดแม่แบบ .xlsx');
    expect(idxHome).toBeGreaterThanOrEqual(0);
    expect(idx1).toBeGreaterThan(idxHome);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);
    expect(idxTpl).toBeGreaterThan(idx3);
    // The separate "จัดตาราง" menu is gone; solving lives under step 2 and needs a job.
    expect(navText).not.toContain('3จัดตาราง');
    expect(w.find('[data-testid="nav-solve-btn"]').exists()).toBe(false);

    // Disabled step 2 is focusable with aria-disabled and aria-describedby
    const el = w.get('[data-testid="nav-data-disabled"]');
    expect(el.attributes('tabindex')).toBe('0');
    expect(el.attributes('aria-disabled')).toBe('true');
    expect(el.attributes('aria-describedby')).toBe('step-2-reason');
    expect(w.get('#step-2-reason').text()).toContain('นำเข้าไฟล์ก่อน');

    // The timetable menu stays open and leads to the empty grid page
    expect(w.get('[data-testid="nav-timetable"]').attributes('href')).toBe('/timetable');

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

  it('shows data dropdown with all 9 types + rules, keyboard toggles, navigates to ?table=teachers, and updates counts on save', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const tables = structuredClone(mockData.tables);
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url === '/api/data/schema') return new Response(JSON.stringify(mockData.schema), { status: 200 });
      if (url.startsWith('/api/data/')) return new Response(JSON.stringify({ tables, validation: mockData.validation, has_result: true }), { status: 200 });
      if (url.startsWith('/api/result/')) return new Response(JSON.stringify(mockResult), { status: 200 });
      return new Response('{}', { status: 200 });
    }));
    setLastJob('job-1');

    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();

    // Done marks appear for completed job
    expect(w.find('[data-testid="step-1-done"]').text()).toContain('เสร็จแล้ว');
    expect(w.find('[data-testid="step-3-done"]').text()).toContain('เสร็จแล้ว');

    // Closed on non-data page
    const toggle = w.get('[data-testid="data-dropdown-toggle"]');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(w.find('[data-testid="data-dropdown-list"]').exists()).toBe(false);

    // Enter toggles open, Escape closes, Space toggles open
    await toggle.trigger('keydown', { key: 'Enter' });
    expect(toggle.attributes('aria-expanded')).toBe('true');
    const items = w.findAll('[data-testid="data-dropdown-list"] li');
    expect(items).toHaveLength(TABLE_ORDER.length + 1);
    expect(w.get('[data-testid="sidebar-table-rules"]').text()).toContain('ช่วงเวลาและกฎการจัด');

    await toggle.trigger('keydown', { key: 'Escape' });
    expect(toggle.attributes('aria-expanded')).toBe('false');

    await toggle.trigger('keydown', { key: ' ' });
    expect(toggle.attributes('aria-expanded')).toBe('true');

    // Click "ครู" -> opens ?table=teachers with ครู tab active
    const teachersLink = w.get('[data-testid="sidebar-table-teachers"]');
    expect(teachersLink.text()).toContain(String(tables.teachers.length));
    await teachersLink.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.table).toBe('teachers');
    expect(w.get('[data-testid="tab-teachers"]').attributes('aria-selected')).toBe('true');
    // Dropdown stays open on data page
    expect(w.get('[data-testid="data-dropdown-toggle"]').attributes('aria-expanded')).toBe('true');

    // Counts update after save
    const updatedTables = structuredClone(tables);
    updatedTables.teachers.push({ 'รหัสครู': 'T99', 'ชื่อครู': 'ครูใหม่' });
    updateJobCounts('job-1', updatedTables, mockData.validation);
    await flushPromises();
    expect(w.get('[data-testid="sidebar-table-teachers"]').text()).toContain(String(updatedTables.teachers.length));

    w.unmount();
  });

  it('starts solving from the step-2 button and opens the dashboard', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/data/schema') return new Response(JSON.stringify(mockData.schema), { status: 200 });
      if (url.startsWith('/api/data/')) return new Response(JSON.stringify({ tables: mockData.tables, validation: mockData.validation, has_result: false }), { status: 200 });
      if (url.startsWith('/api/result/')) return new Response(JSON.stringify({ status: 'not_started' }), { status: 200 });
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    setLastJob('job-1');

    const router = createAppRouter(createMemoryHistory());
    await router.push('/upload');
    await router.isReady();
    const w = mount(App, { global: { plugins: [router] } });
    await flushPromises();

    const btn = w.get('[data-testid="nav-solve-btn"]');
    expect(btn.text()).toContain('จัดตาราง');
    await btn.trigger('click');
    await flushPromises();
    expect(fetchMock.mock.calls.some(([url, init]) => url.startsWith('/api/solve') && init?.method === 'POST')).toBe(true);
    expect(router.currentRoute.value.path).toBe('/jobs/job-1/dashboard');

    w.unmount();
  });
});
