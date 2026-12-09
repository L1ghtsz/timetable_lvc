import { reactive } from 'vue';
import { getJobData, apiFetch } from './api.js';
import { TABLE_ORDER } from './dataRules.js';

// Lightweight shared job metadata for the sidebar steps, data dropdown counts, and header title.
export const jobMeta = reactive({
  jobId: '',
  termLabel: '',
  status: '',
  hasErrors: false,
  hasResult: false,
  counts: null,
  errorsByTable: {},
  fetchedJobId: '',
});

export function updateJobCounts(jobId, tables, validation) {
  if (!jobId) return;
  jobMeta.jobId = jobId;
  jobMeta.fetchedJobId = jobId;
  const counts = {};
  const errorsByTable = {};
  for (const key of TABLE_ORDER) {
    counts[key] = Array.isArray(tables?.[key]) ? tables[key].length : 0;
    errorsByTable[key] = 0;
  }
  for (const err of validation?.errors || []) {
    if (err.table && errorsByTable[err.table] !== undefined) {
      errorsByTable[err.table] += 1;
    }
  }
  jobMeta.counts = counts;
  jobMeta.errorsByTable = errorsByTable;
  jobMeta.hasErrors = validation?.ok === false || (validation?.errors?.length || 0) > 0;
  const settings = tables?.settings || [];
  const sem = settings.find((r) => r?.key === 'semester')?.value;
  const year = settings.find((r) => r?.key === 'year')?.value;
  if (sem && year) jobMeta.termLabel = `ภาคเรียน ${sem}/${year}`;
}

export function updateJobResult(jobId, result) {
  if (!jobId || !result) return;
  jobMeta.jobId = jobId;
  jobMeta.status = result.status || '';
  jobMeta.hasResult = ['optimal', 'feasible'].includes(result.status);
  if (result.validation) {
    jobMeta.hasErrors = result.validation.ok === false || (result.validation.errors?.length || 0) > 0;
  }
  if (result.semester && result.year) {
    jobMeta.termLabel = `ภาคเรียน ${result.semester}/${result.year}`;
  }
}

export function clearJobMeta() {
  jobMeta.jobId = '';
  jobMeta.termLabel = '';
  jobMeta.status = '';
  jobMeta.hasErrors = false;
  jobMeta.hasResult = false;
  jobMeta.counts = null;
  jobMeta.errorsByTable = {};
  jobMeta.fetchedJobId = '';
}

export async function refreshJobMeta(jobId, force = false) {
  if (!jobId) {
    clearJobMeta();
    return;
  }
  if (!force && jobMeta.fetchedJobId === jobId && jobMeta.counts) return;
  jobMeta.jobId = jobId;
  try {
    const [data, result] = await Promise.all([
      getJobData(jobId).catch(() => null),
      apiFetch(`/api/result/${encodeURIComponent(jobId)}`).catch(() => null),
    ]);
    if (jobMeta.jobId !== jobId) return;
    if (data) {
      updateJobCounts(jobId, data.tables, data.validation);
      if (data.has_result) jobMeta.hasResult = true;
    }
    if (result) updateJobResult(jobId, result);
  } catch {
    // Menu still works without counts.
  }
}
