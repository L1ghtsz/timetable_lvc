import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { apiFetch, pollResult, submitAccessCode, accessCodeState, ApiError } from './api.js';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('apiFetch', () => {
  it('apiFetch sends access code header', async () => {
    sessionStorage.setItem('accessCode', 'abc123');
    const fetchMock = vi.fn(async () => json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    await apiFetch('/api/result/j1');
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get('X-Access-Code')).toBe('abc123');
  });

  it('apiFetch on 401 asks for code and retries once', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ detail: 'กรุณาใส่รหัสเข้าใช้งาน' }, 401))
      .mockResolvedValueOnce(json({ status: 'optimal' }));
    vi.stubGlobal('fetch', fetchMock);
    const p = apiFetch('/api/result/j1');
    await vi.waitFor(() => expect(accessCodeState.open).toBe(true));
    submitAccessCode('xyz');
    await expect(p).resolves.toEqual({ status: 'optimal' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get('X-Access-Code')).toBe('xyz');
  });

  it('apiFetch gives up after a second 401', async () => {
    const fetchMock = vi.fn(async () => json({ detail: 'x' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    const p = apiFetch('/api/result/j1');
    await vi.waitFor(() => expect(accessCodeState.open).toBe(true));
    submitAccessCode('wrong');
    await expect(p).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('apiFetch on 404 throws ApiError with status 404', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'ไม่พบงานนี้ กรุณาอัปโหลดใหม่' }, 404)));
    const err = await apiFetch('/api/result/nope').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(404);
    expect(err.message).toBe('ไม่พบงานนี้ กรุณาอัปโหลดใหม่');
  });

  it('pollResult retries transient 500 errors and finishes when job completes', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ status: 'queued', stage: 'heuristic', stages: [] }))
      .mockResolvedValueOnce(new Response('oops', { status: 500 }))
      .mockResolvedValueOnce(json({ status: 'optimal', stage: 'done', stages: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const updates = [];
    const p = pollResult('j1', (r) => updates.push(r.status), 1);
    const final = await p.done;
    expect(final.status).toBe('optimal');
    expect(updates).toEqual(['queued', 'optimal']);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('pollResult stops immediately on 404 without retrying', async () => {
    const fetchMock = vi.fn(async () => json({ detail: 'ไม่พบงานนี้ กรุณาอัปโหลดใหม่' }, 404));
    vi.stubGlobal('fetch', fetchMock);
    const p = pollResult('missing', () => {}, 1);
    await expect(p.done).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
