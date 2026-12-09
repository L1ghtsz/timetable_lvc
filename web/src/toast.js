import { ref } from 'vue';

const MAX_TOASTS = 3;
const AUTO_CLOSE_MS = 4000;

const toasts = ref([]);
const timers = new Map();
let seq = 0;

function clearTimer(id) {
  const entry = timers.get(id);
  if (entry) {
    clearTimeout(entry.handle);
    timers.delete(id);
  }
}

function startTimer(id, ms) {
  clearTimer(id);
  const startedAt = Date.now();
  const handle = setTimeout(() => {
    dismiss(id);
  }, ms);
  timers.set(id, { handle, startedAt, remaining: ms });
}

export function dismiss(id) {
  clearTimer(id);
  toasts.value = toasts.value.filter((t) => t.id !== id);
}

export function pause(id) {
  const entry = timers.get(id);
  if (!entry) return;
  clearTimeout(entry.handle);
  const elapsed = Date.now() - entry.startedAt;
  timers.set(id, { handle: null, startedAt: 0, remaining: Math.max(200, entry.remaining - elapsed) });
}

export function resume(id) {
  const entry = timers.get(id);
  if (!entry || entry.handle) return;
  startTimer(id, entry.remaining);
}

export function clearToasts() {
  for (const id of [...timers.keys()]) clearTimer(id);
  toasts.value = [];
}

function show(type, message, detail = '') {
  const id = ++seq;
  const item = { id, type, message: String(message || ''), detail: String(detail || '') };
  const next = [item, ...toasts.value];
  while (next.length > MAX_TOASTS) {
    // Drop the oldest non-error toast first so errors stay visible until dismissed.
    let dropIdx = -1;
    for (let i = next.length - 1; i >= 0; i -= 1) {
      if (next[i].type !== 'error') {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx === -1) dropIdx = next.length - 1;
    const [dropped] = next.splice(dropIdx, 1);
    clearTimer(dropped.id);
  }
  toasts.value = next;
  if (type === 'success' || type === 'info') startTimer(id, AUTO_CLOSE_MS);
  return id;
}

export function useToast() {
  return {
    toasts,
    show,
    success: (message, detail = '') => show('success', message, detail),
    error: (message, detail = '') => show('error', message, detail),
    info: (message, detail = '') => show('info', message, detail),
    warning: (message, detail = '') => show('warning', message, detail),
    dismiss,
    pause,
    resume,
    clear: clearToasts,
  };
}
