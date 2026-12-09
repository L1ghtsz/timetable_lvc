// Single source of truth for the primary next-step button on every page
// (docs/superpowers/specs/2026-12-09-look-and-flow.md §3).

export function nextStep(jobState, page) {
  const state = typeof jobState === 'string' ? { status: jobState } : (jobState || { status: 'none' });
  const status = state.status || 'none';
  const errorCount = Number(state.errorCount || 0);
  const table = state.firstErrorTable || 'student_groups';

  if (status === 'fetch_error') {
    return { label: 'ลองใหม่', action: 'retry', icon: 'retry' };
  }

  if (status === 'none' || status === 'expired') {
    if (page === 'upload') return null;
    return { label: 'นำเข้าไฟล์', action: 'upload', to: '/upload', icon: 'upload' };
  }

  if (status === 'queued' || status === 'running') {
    return null;
  }

  if (status === 'errors') {
    if (page === 'data') return null;
    const label = page === 'timetable'
      ? 'แก้ข้อมูลที่ผิด'
      : `แก้ข้อมูลที่ผิด (${errorCount} รายการ)`;
    return { label, action: 'data', table, icon: 'data' };
  }

  if (status === 'not_started' || status === 'ready_to_solve' || status === 'warnings') {
    return { label: 'เริ่มจัดตาราง', action: 'solve', icon: 'solve' };
  }

  if (status === 'infeasible') {
    if (page === 'data') return { label: 'จัดตารางใหม่', action: 'solve', icon: 'solve' };
    return { label: 'แก้ข้อมูล', action: 'data', table, icon: 'data' };
  }

  if (status === 'error' || status === 'timeout') {
    return { label: 'จัดตารางใหม่ (เพิ่มเวลา)', action: 'solve', moreTime: true, icon: 'solve' };
  }

  if (status === 'stale') {
    return { label: 'จัดตารางใหม่', action: 'solve', icon: 'solve' };
  }

  if (status === 'ready' || status === 'optimal' || status === 'feasible') {
    if (page === 'home' || page === 'timetable') {
      return { label: 'ดาวน์โหลด PDF ทั้งหมด', action: 'pdf', icon: 'pdf' };
    }
    return { label: 'ดูตารางเรียน', action: 'timetable', icon: 'timetable' };
  }

  return null;
}

export function deriveJobState({ jobId, expired, fetchError, result, validation, stale }) {
  if (fetchError) return { status: 'fetch_error' };
  if (expired) return { status: 'expired' };
  if (!jobId) return { status: 'none' };

  const status = result?.status || '';
  if (status === 'queued' || status === 'running') return { status };

  const val = validation || result?.validation || null;
  const errors = val?.errors || [];
  const firstErrorTable = errors.find((i) => i.table)?.table
    || result?.issues?.find((i) => i.table)?.table
    || 'student_groups';

  if (val?.ok === false || errors.length > 0) {
    return { status: 'errors', errorCount: errors.length, firstErrorTable };
  }
  if (stale) return { status: 'stale' };
  if (status === 'optimal' || status === 'feasible') return { status: 'ready' };
  if (status === 'infeasible') return { status: 'infeasible', firstErrorTable };
  if (status === 'error') {
    const timedOut = (result?.issues || []).some((i) => String(i.message || '').includes('หมดเวลา'));
    return { status: timedOut ? 'timeout' : 'error' };
  }
  if (status === 'not_started' || val) return { status: 'ready_to_solve' };
  return { status: 'ready_to_solve' };
}
