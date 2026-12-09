import { reactive, ref } from 'vue';
import mockResult from './mock/result.json';

export const LAST_JOB_KEY = 'lastJobId';
export const TERMINAL = ['optimal', 'feasible', 'infeasible', 'error'];
export const LOST_MESSAGE = 'งานนี้หมดอายุหรือเซิร์ฟเวอร์เริ่มใหม่ กรุณาอัปโหลดใหม่';

const FALLBACK = { 401: 'กรุณาใส่รหัสเข้าใช้งาน', 404: LOST_MESSAGE, 413: 'ไฟล์ใหญ่เกิน 5 MB' };

function readSavedJob() {
  try {
    return typeof localStorage?.getItem === 'function' ? localStorage.getItem(LAST_JOB_KEY) || '' : '';
  } catch {
    return '';
  }
}

export const lastJobId = ref(readSavedJob());

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const accessCodeState = reactive({ open: false });
let waiter = null;

export function isMock() {
  return new URLSearchParams(window.location.search).get('mock') === '1';
}

export function isLostJob(err) {
  return err instanceof ApiError && err.status === 404;
}

export function syncLastJob() {
  lastJobId.value = readSavedJob();
  return lastJobId.value;
}

export function setLastJob(id) {
  lastJobId.value = id || '';
  if (!isMock() && id && typeof localStorage?.setItem === 'function') localStorage.setItem(LAST_JOB_KEY, id);
}

export function forgetLastJob() {
  lastJobId.value = '';
  if (typeof localStorage?.removeItem === 'function') localStorage.removeItem(LAST_JOB_KEY);
}

// Shared by all callers: one pending prompt, resolved by the dialog.
function askAccessCode() {
  if (!waiter) {
    accessCodeState.open = true;
    waiter = {};
    waiter.promise = new Promise((resolve, reject) => {
      waiter.resolve = resolve;
      waiter.reject = reject;
    });
  }
  return waiter.promise;
}

export function submitAccessCode(code) {
  const value = String(code ?? '').trim();
  if (!value) return;
  sessionStorage.setItem('accessCode', value);
  accessCodeState.open = false;
  const w = waiter;
  waiter = null;
  w?.resolve(value);
}

export function cancelAccessCode() {
  accessCodeState.open = false;
  const w = waiter;
  waiter = null;
  w?.reject(new ApiError(401, FALLBACK[401]));
}

function mockUploadBody() {
  return {
    job_id: 'mock',
    validation: { ok: true, errors: [], warnings: mockResult.issues },
    summary: { groups: 3, teachers: 3, rooms: 3, courses: 5, sections: 13, total_hours: 39, locks: 0 },
  };
}

export function mockUpload() {
  return mockUploadBody();
}

function mockRequest(path) {
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (path === '/api/upload') return json(mockUploadBody());
  if (path.startsWith('/api/solve/')) return json({ status: 'queued' }, 202);
  if (path.startsWith('/api/result/')) return json(mockResult);
  return new Response(new Blob(['%PDF-1.4 mock']), { status: 200 });
}

async function failure(res) {
  let detail = '';
  try {
    const body = await res.json();
    detail = typeof body.detail === 'string' ? body.detail : '';
  } catch {
    // not JSON; use the fallback text
  }
  return new ApiError(res.status, detail || FALLBACK[res.status] || 'เกิดข้อผิดพลาด กรุณาลองใหม่');
}

async function request(path, init = {}, retried = false) {
  if (isMock()) return mockRequest(path);
  const headers = new Headers(init.headers || {});
  const code = sessionStorage.getItem('accessCode');
  if (code) headers.set('X-Access-Code', code);
  const res = await fetch(path, { ...init, headers });
  if (res.status === 401) {
    if (retried) {
      sessionStorage.removeItem('accessCode');
      throw new ApiError(401, 'รหัสเข้าใช้งานไม่ถูกต้อง');
    }
    await askAccessCode();
    return request(path, init, true);
  }
  if (!res.ok) throw await failure(res);
  return res;
}

export async function apiFetch(path, init) {
  const res = await request(path, init);
  return res.json();
}

export function uploadFile(file) {
  const body = new FormData();
  body.append('file', file);
  return apiFetch('/api/upload', { method: 'POST', body });
}

export function startSolve(jobId) {
  return apiFetch(`/api/solve/${encodeURIComponent(jobId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ time_limit_sec: 60 }),
  });
}

// Polls /api/result/:id every intervalMs until a terminal status. Retries transient 5xx/network errors.
export function pollResult(jobId, onUpdate, intervalMs = 1000, maxTransientErrors = 5) {
  let stopped = false;
  let timer = null;
  let transientCount = 0;
  const done = new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const r = await apiFetch(`/api/result/${encodeURIComponent(jobId)}`);
        if (stopped) return;
        transientCount = 0;
        onUpdate(r);
        if (TERMINAL.includes(r.status) || r.status === 'not_started') return resolve(r);
      } catch (err) {
        if (stopped) return;
        const isTransient = !(err instanceof ApiError) || err.status >= 500;
        if (isTransient && transientCount < maxTransientErrors) {
          transientCount += 1;
          timer = setTimeout(tick, intervalMs);
          return;
        }
        reject(err);
        return;
      }
      timer = setTimeout(tick, intervalMs);
    };
    tick();
  });
  return {
    done,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

export async function downloadFile(path, filename) {
  const res = await request(path);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
