import { isMock, forgetLastJob } from './api.js';

// Keeps ?mock=1 when moving between pages.
export function pageHref(path) {
  return isMock() ? `${path}?mock=1` : path;
}

export function goTo(router, path) {
  return router.push({ path, query: isMock() ? { mock: '1' } : {} });
}

export function goLost(router) {
  forgetLastJob();
  return router.replace({ path: '/upload', query: isMock() ? { mock: '1', lost: '1' } : { lost: '1' } });
}

// Formats timetable picker options: names only (strip trailing "(code)" on groups),
// disambiguate duplicate group names by id order, and fall back to id when empty.
export function formatPickerOptions(map, view) {
  const entries = Object.entries(map || {});
  if (view !== 'group') {
    return entries.map(([id, raw]) => ({ id, name: String(raw ?? '').trim() || id }));
  }
  const base = entries.map(([id, raw]) => {
    const stripped = String(raw ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    return { id, label: stripped || id };
  });
  const counts = new Map();
  for (const item of base) counts.set(item.label, (counts.get(item.label) || 0) + 1);
  const dupOrder = new Map();
  for (const item of [...base].sort((a, b) => a.id.localeCompare(b.id))) {
    if (counts.get(item.label) > 1) {
      const list = dupOrder.get(item.label) || [];
      list.push(item.id);
      dupOrder.set(item.label, list);
    }
  }
  return base.map((item) => {
    const list = dupOrder.get(item.label);
    const name = list ? `${item.label} กลุ่ม ${list.indexOf(item.id) + 1}` : item.label;
    return { id: item.id, name };
  });
}
