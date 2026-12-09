import { describe, it, expect, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import UploadView from './UploadView.vue';
import { createAppRouter } from '../router.js';

// Node 26 ships its own localStorage global that shadows jsdom's, so use an in-memory one.
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}

afterEach(() => vi.unstubAllGlobals());

describe('UploadView', () => {
  it('solve button disabled while running and shows latest-job heading when resuming without validation', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    localStorage.setItem('lastJobId', 'job-1');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'running', stage: 'cpsat', stages: [] }), { status: 200 })));
    const w = mount(UploadView, { props: { lost: false } });
    await flushPromises();
    expect(w.get('[data-testid="solve-btn"]').attributes('disabled')).toBeDefined();
    expect(w.text()).toContain('งานจัดตารางล่าสุด');
    expect(w.text()).not.toContain('3. จัดตาราง');
    w.unmount();
  });

  it('B1: restores validation summary and stops polling when resumed job is not_started', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    localStorage.setItem('lastJobId', 'job-unsolved');
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      status: 'not_started',
      stages: [],
      validation: { ok: true, errors: [], warnings: [] },
      summary: { groups: 11, teachers: 23, rooms: 25, courses: 62, sections: 106, total_hours: 342, locks: 0 },
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const w = mount(UploadView, { props: { lost: false } });
    await flushPromises();
    expect(w.text()).toContain('ตรวจข้อมูลผ่านแล้ว พร้อมจัดตารางสอน');
    expect(w.text()).toContain('3. จัดตาราง');
    expect(w.text()).not.toContain('หมดอายุ');
    expect(w.get('[data-testid="solve-btn"]').attributes('disabled')).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  it('B2: uploading a new file stops the previous job poller and never navigates to the old job', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    let resolveOldPoll;
    const fetchMock = vi.fn((url) => {
      if (url === '/api/result/old-job') {
        return new Promise((r) => { resolveOldPoll = r; });
      }
      if (url === '/api/upload') {
        return Promise.resolve(new Response(JSON.stringify({
          job_id: 'new-job',
          validation: { ok: false, errors: [{ level: 'error', table: 'study_plans', row: 2, message: 'ชั่วโมงเกิน' }], warnings: [] },
          summary: { groups: 1, teachers: 1, rooms: 1, courses: 1, sections: 1, total_hours: 40, locks: 0 },
        }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ status: 'optimal' }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem('lastJobId', 'old-job');
    const router = createAppRouter(createMemoryHistory());
    await router.push('/upload');
    await router.isReady();
    const w = mount(UploadView, { props: { lost: false }, global: { plugins: [router] } });
    await flushPromises();

    // Trigger new upload while old-job's poll is still in flight
    const file = new File(['bad'], '13_group_over_38h.zip', { type: 'application/zip' });
    const input = w.get('input[type="file"]');
    Object.defineProperty(input.element, 'files', { value: [file] });
    await input.trigger('change');
    await w.get('[data-testid="upload-btn"]').trigger('click');
    await flushPromises();

    // Old job poll resolves late as optimal — must be ignored
    resolveOldPoll(new Response(JSON.stringify({ status: 'optimal', stage: 'done', stages: [] }), { status: 200 }));
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/upload');
    expect(w.text()).toContain('ชั่วโมงเกิน');
    expect(localStorage.getItem('lastJobId')).toBe('new-job');
    w.unmount();
  });

  it('B7: navigates to dashboard when a resumed running job finishes', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('localStorage', memoryStorage());
      localStorage.setItem('lastJobId', 'job-resume');
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'running', stage: 'cpsat', stages: [] }), { status: 200 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'optimal', stage: 'done', stages: [] }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      const router = createAppRouter(createMemoryHistory());
      await router.push('/upload');
      await router.isReady();
      const w = mount(UploadView, { props: { lost: false }, global: { plugins: [router] } });
      await flushPromises();
      await vi.advanceTimersByTimeAsync(1100);
      await flushPromises();
      expect(router.currentRoute.value.path).toBe('/jobs/job-resume/dashboard');
      w.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears queued progress when startSolve fails', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        job_id: 'job-2',
        validation: { ok: true, errors: [], warnings: [] },
        summary: { groups: 1, teachers: 1, rooms: 1, courses: 1, sections: 1, total_hours: 2, locks: 0 },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'เริ่มจัดตารางไม่สำเร็จ' }), { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    const w = mount(UploadView, { props: { lost: false } });
    const file = new File(['ok'], 'data.zip', { type: 'application/zip' });
    const input = w.get('input[type="file"]');
    Object.defineProperty(input.element, 'files', { value: [file] });
    await input.trigger('change');
    await w.get('[data-testid="upload-btn"]').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('ตรวจข้อมูลผ่านแล้ว พร้อมจัดตารางสอน');
    expect(w.text()).toContain('0 (เลือกอัตโนมัติ)');
    expect(w.text()).toContain('3. จัดตาราง');

    await w.get('[data-testid="solve-btn"]').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('เริ่มจัดตารางไม่สำเร็จ');
    expect(w.text()).not.toContain('กำลังรอคิว');
    w.unmount();
  });

  it('disables upload button until a valid file is selected and avoids conflicting errors', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const w = mount(UploadView, { props: { lost: false } });
    const uploadBtn = w.get('[data-testid="upload-btn"]');
    expect(uploadBtn.attributes('disabled')).toBeDefined();

    const bad = new File(['bad'], 'notes.txt', { type: 'text/plain' });
    await w.get('[data-testid="dropzone"]').trigger('drop', { dataTransfer: { files: [bad] } });
    await flushPromises();
    expect(uploadBtn.attributes('disabled')).toBeDefined();
    expect(w.text()).toContain('รองรับเฉพาะไฟล์ .zip หรือ .xlsx');
    expect(w.text()).not.toContain('กรุณาเลือกไฟล์ก่อน');
    w.unmount();
  });
});
