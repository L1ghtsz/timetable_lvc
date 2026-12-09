import { isMock, forgetLastJob } from './api.js';
import { filterEntries } from './dataRules.js';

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

// Narrows groups, teachers, and rooms by active f_dept / f_level filters with names-only labels.
export function filterTimetableItems(result, groupRows, filters = {}) {
  if (!result) return { groups: [], teachers: [], rooms: [] };
  const allGroups = formatPickerOptions(result.groups, 'group');
  const allTeachers = formatPickerOptions(result.teachers, 'teacher');
  const allRooms = formatPickerOptions(result.rooms, 'room');
  const dept = String(filters?.dept || '').trim();
  const level = String(filters?.level || '').trim();
  if (!dept && !level) {
    return { groups: allGroups, teachers: allTeachers, rooms: allRooms };
  }
  const rows = Array.isArray(groupRows) ? groupRows : [];
  const matchingGroupIds = new Set(
    rows
      .filter((row) =>
        (!dept || String(row?.['สาขาวิชา'] ?? '').trim() === dept) &&
        (!level || String(row?.['ชั้นปี ปวช.'] ?? '').trim() === level))
      .map((row) => row?.['รหัสกลุ่มเรียน']),
  );
  const entries = filterEntries(result.entries || [], rows, { dept, level });
  const allowedTeachers = new Set(entries.map((entry) => entry.teacher_id));
  const allowedRooms = new Set(entries.map((entry) => entry.room_id));
  return {
    groups: allGroups.filter((item) => matchingGroupIds.has(item.id)),
    teachers: allTeachers.filter((item) => allowedTeachers.has(item.id)),
    rooms: allRooms.filter((item) => allowedRooms.has(item.id)),
  };
}

export function exportAllPdfUrl(jobId, filters = {}) {
  const params = new URLSearchParams({ view: 'all' });
  if (filters?.dept) params.set('f_dept', filters.dept);
  if (filters?.level) params.set('f_level', filters.level);
  return `/api/export/${encodeURIComponent(jobId)}.pdf?${params.toString()}`;
}
