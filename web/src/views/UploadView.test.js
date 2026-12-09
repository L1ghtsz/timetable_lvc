import { describe, it, expect, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import UploadView from './UploadView.vue';

// Node 26 ships its own localStorage global that shadows jsdom's, so use an in-memory one.
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}

afterEach(() => vi.unstubAllGlobals());

describe('UploadView', () => {
  it('solve button disabled while running', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    localStorage.setItem('lastJobId', 'job-1');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'running', stage: 'cpsat', stages: [] }), { status: 200 })));
    const w = mount(UploadView, { props: { lost: false } });
    await flushPromises();
    expect(w.get('[data-testid="solve-btn"]').attributes('disabled')).toBeDefined();
    w.unmount();
  });
});
