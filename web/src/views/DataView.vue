<script setup>
import { ref, computed, watch, nextTick, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import {
  CalendarCog, CircleCheck, ClipboardCheck, Search, Upload, FileSpreadsheet,
  Plus, Pencil, Trash2, X, Loader2,
} from 'lucide-vue-next';
import {
  isMock, isLostJob, setLastJob, syncLastJob, forgetLastJob,
  getDataSchema, getJobData, saveJobTable, createEmptyJob, exportJobExcel, startSolve,
} from '../api.js';
import { goTo } from '../nav.js';
import { TABLE_ORDER, TABLE_FILTERS, tableLabel, findReferences, rowSummary, refNames } from '../dataRules.js';
import { updateJobCounts, clearJobMeta } from '../jobStore.js';
import { useToast } from '../toast.js';
import IssueList from '../components/IssueList.vue';
import DataRowDialog from '../components/DataRowDialog.vue';
import DataDeleteDialog from '../components/DataDeleteDialog.vue';

const props = defineProps({ id: { type: String, default: '' } });
const router = useRouter();
const route = useRoute();
const toast = useToast();
const solveBtnRef = ref(null);

const RULES_TAB = 'rules';
const PAGE_SIZE = 20;
const BUSY_SOLVE_MSG = 'ระบบกำลังจัดตารางอยู่ กรุณารอให้จัดตารางเสร็จก่อนแก้ไขข้อมูล';

const activeId = ref('');
const schema = ref(null);
const tables = ref({});
const validation = ref(null);
const hadResult = ref(false);
const staleResult = ref(false);
let loadSeq = 0;
const validTab = (tab) => TABLE_ORDER.includes(tab) || tab === RULES_TAB;
const rowIndexFromQuery = (row) => typeof row === 'string' && /^\d+$/.test(row) ? Number(row) : -1;
const activeTab = ref(validTab(route.query.table) ? String(route.query.table) : TABLE_ORDER[0]);
const search = ref('');
const onlyProblems = ref(false);
const requestedRow = rowIndexFromQuery(route.query.row);
const page = ref(requestedRow >= 0 ? Math.floor(requestedRow / PAGE_SIZE) + 1 : 1);

const loading = ref(false);
const creating = ref(false);
const exporting = ref(false);
const solving = ref(false);
const saving = ref(false);
const expiredNote = ref(false);
const pageError = ref('');

// Dialog states
const rowDialogOpen = ref(false);
const editIndex = ref(-1);
const editInitial = ref(null);
const rowDialogError = ref('');

const deleteDialogOpen = ref(false);
const deleteIndex = ref(-1);
const deleteRefs = ref([]);
const deleteError = ref('');

const uploadTo = computed(() => ({ path: '/upload', query: isMock() ? { mock: '1' } : {} }));
const allIssues = computed(() => [...(validation.value?.errors || []), ...(validation.value?.warnings || [])]);
const errorCount = computed(() => validation.value?.errors?.length || 0);
const warningCount = computed(() => validation.value?.warnings?.length || 0);
const generalIssues = computed(() =>
  allIssues.value.filter((i) => !TABLE_ORDER.includes(i.table)),
);

const issuesByTable = computed(() => {
  const map = {};
  for (const t of TABLE_ORDER) map[t] = { errors: 0, warnings: 0, tableIssues: [], byRow: {} };
  for (const issue of allIssues.value) {
    const bucket = map[issue.table];
    if (!bucket) continue;
    if (issue.level === 'error') bucket.errors += 1;
    else bucket.warnings += 1;
    const rowCount = tables.value?.[issue.table]?.length || 0;
    if (issue.row && issue.row >= 2 && issue.row <= rowCount + 1) {
      if (!bucket.byRow[issue.row]) bucket.byRow[issue.row] = [];
      bucket.byRow[issue.row].push(issue);
    } else {
      bucket.tableIssues.push(issue);
    }
  }
  return map;
});

const currentSchema = computed(() => (activeTab.value === RULES_TAB ? null : schema.value?.[activeTab.value] || null));
const currentLabel = computed(() => tableLabel(activeTab.value, schema.value));
const currentRows = computed(() => (activeTab.value === RULES_TAB ? [] : tables.value?.[activeTab.value] || []));
const currentBucket = computed(() => issuesByTable.value[activeTab.value] || { errors: 0, warnings: 0, tableIssues: [], byRow: {} });
const problemRowCount = computed(() => Object.keys(currentBucket.value.byRow).length);
const currentRefNames = computed(() => refNames(currentSchema.value, tables.value, schema.value));
const refName = (col, row) => currentRefNames.value[col]?.get(String(row?.[col] ?? '').trim()) || '';

const activeFilterDefs = computed(() => TABLE_FILTERS[activeTab.value] || []);

function roomKind(def, value) {
  return def.options.find((option) => option.values?.includes(value))?.value || 'อื่น ๆ';
}

function filterMatches(row, def, value) {
  if (def.type === 'room-kind') return roomKind(def, String(row?.[def.column] ?? '').trim()) === value;
  if (def.type === 'course-kind') {
    const theory = Number(row?.[def.theoryColumn]) || 0;
    const practice = Number(row?.[def.practiceColumn]) || 0;
    if (value === 'มีทฤษฎี') return theory > 0;
    if (value === 'มีปฏิบัติ') return practice > 0;
    if (value === 'ทฤษฎีอย่างเดียว') return theory > 0 && practice === 0;
    if (value === 'ปฏิบัติอย่างเดียว') return practice > 0 && theory === 0;
    return false;
  }
  return String(row?.[def.column] ?? '').trim() === value;
}

function optionsForFilter(def) {
  if (def.type === 'distinct' || def.type === 'level') {
    const counts = new Map();
    for (const row of currentRows.value) {
      const value = String(row?.[def.column] ?? '').trim();
      if (value) counts.set(value, (counts.get(value) || 0) + 1);
    }
    return [...counts].sort(([a], [b]) => def.type === 'level' ? Number(a) - Number(b) : a.localeCompare(b, 'th'))
      .map(([value, count]) => ({ value, label: def.type === 'level' ? `ปวช.${value}` : value, count }));
  }
  const values = def.type === 'room-kind' ? def.options.map((option) => option.value) : def.options;
  return values.map((value) => ({
    value,
    label: value,
    count: currentRows.value.filter((row) => filterMatches(row, def, value)).length,
  }));
}

const filterControls = computed(() => activeFilterDefs.value.map((def) => ({ ...def, options: optionsForFilter(def) })));

function filterValue(def) {
  const value = route.query[`f_${def.key}`];
  return typeof value === 'string' && optionsForFilter(def).some((option) => option.value === value) ? value : '';
}

const selectedFilters = computed(() => activeFilterDefs.value
  .map((def) => ({ def, value: filterValue(def) }))
  .filter((filter) => filter.value));
const isFiltered = computed(() => Boolean(search.value.trim() || selectedFilters.value.length || onlyProblems.value));

const filteredRows = computed(() => {
  const q = search.value.trim().toLowerCase();
  const cols = currentSchema.value?.columns || [];
  const byRow = currentBucket.value.byRow;
  const out = [];
  currentRows.value.forEach((row, index) => {
    const rowNum = index + 2;
    const rowIssues = byRow[rowNum] || [];
    if (onlyProblems.value && rowIssues.length === 0) return;
    if (selectedFilters.value.some(({ def, value }) => !filterMatches(row, def, value))) return;
    if (q) {
      const hay = cols.map((c) => `${row?.[c.name] ?? ''} ${refName(c.name, row)}`).join(' ').toLowerCase();
      if (!hay.includes(q)) return;
    }
    const level = rowIssues.some((i) => i.level === 'error') ? 'error' : rowIssues.length ? 'warning' : '';
    out.push({ row, index, rowNum, issues: rowIssues, level });
  });
  return out;
});

const totalPages = computed(() => Math.max(1, Math.ceil(filteredRows.value.length / PAGE_SIZE)));
const pagedRows = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE;
  return filteredRows.value.slice(start, start + PAGE_SIZE);
});
const pageRangeText = computed(() => {
  const total = filteredRows.value.length;
  if (!total) return 'แสดง 0 รายการ';
  const start = (page.value - 1) * PAGE_SIZE + 1;
  const end = Math.min(page.value * PAGE_SIZE, total);
  const suffix = isFiltered.value ? ` (ทั้งหมด ${currentRows.value.length})` : '';
  return `แสดง ${start}–${end} จาก ${total} รายการ${suffix}`;
});

const focusRow = computed(() => rowIndexFromQuery(route.query.row));

watch([search, onlyProblems], () => {
  page.value = 1;
});
watch(() => Object.entries(route.query).filter(([key]) => key.startsWith('f_')).sort(([a], [b]) => a.localeCompare(b)), () => {
  page.value = 1;
});
watch(totalPages, (tp) => {
  if (page.value > tp) page.value = tp;
});
watch(() => [route.query.table, route.query.row], ([tab, row]) => {
  const rowIndex = rowIndexFromQuery(row);
  const targetPage = rowIndex >= 0 ? Math.floor(rowIndex / PAGE_SIZE) + 1 : 1;
  if (validTab(tab) && tab !== activeTab.value) selectTab(String(tab), false, targetPage);
  else page.value = targetPage;
});

const canSolve = computed(() => !!activeId.value && validation.value !== null && validation.value.ok !== false && !saving.value && !solving.value && !loading.value);

async function load(targetId) {
  const seq = ++loadSeq;
  pageError.value = '';
  expiredNote.value = false;
  staleResult.value = false;
  hadResult.value = false;
  saving.value = false;
  tables.value = {};
  validation.value = null;
  rowDialogOpen.value = false;
  deleteDialogOpen.value = false;
  activeId.value = targetId || '';
  if (!activeId.value) return;

  loading.value = true;
  try {
    const [sc, data] = await Promise.all([
      schema.value ? Promise.resolve(schema.value) : getDataSchema(),
      getJobData(activeId.value),
    ]);
    if (seq !== loadSeq) return;
    schema.value = sc;
    tables.value = data.tables || {};
    validation.value = data.validation || { ok: true, errors: [], warnings: [] };
    hadResult.value = Boolean(data.has_result);
    if (focusRow.value >= 0) {
      page.value = Math.min(totalPages.value, Math.floor(focusRow.value / PAGE_SIZE) + 1);
    }
    setLastJob(activeId.value);
    updateJobCounts(activeId.value, tables.value, validation.value);
    if (route.query.focus === 'solve') {
      await nextTick();
      solveBtnRef.value?.focus();
    }
  } catch (err) {
    if (seq !== loadSeq) return;
    if (isLostJob(err)) {
      forgetLastJob();
      clearJobMeta();
      activeId.value = '';
      expiredNote.value = true;
    } else {
      pageError.value = err.message;
    }
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

function selectTab(tab, updateRoute = true, targetPage = 1) {
  if (!validTab(tab)) return;
  activeTab.value = tab;
  search.value = '';
  onlyProblems.value = false;
  page.value = targetPage;
  if (updateRoute && route.query.table !== tab) {
    const query = { ...route.query };
    delete query.row;
    for (const key of Object.keys(query)) if (key.startsWith('f_')) delete query[key];
    router.replace({ query: { ...query, table: tab } });
  }
}

function setFilter(key, value) {
  const def = activeFilterDefs.value.find((filter) => filter.key === key);
  if (!def) return;
  const query = { ...route.query };
  delete query[`f_${key}`];
  if (value && optionsForFilter(def).some((option) => option.value === value)) query[`f_${key}`] = value;
  page.value = 1;
  router.replace({ query });
}

function clearFilters() {
  search.value = '';
  onlyProblems.value = false;
  const query = { ...route.query };
  for (const key of Object.keys(query)) if (key.startsWith('f_')) delete query[key];
  if (Object.keys(query).length !== Object.keys(route.query).length) router.replace({ query });
}

function openAdd() {
  editIndex.value = -1;
  editInitial.value = null;
  rowDialogError.value = '';
  rowDialogOpen.value = true;
}

function openEdit(index) {
  editIndex.value = index;
  editInitial.value = currentRows.value[index];
  rowDialogError.value = '';
  rowDialogOpen.value = true;
}

function openDelete(index) {
  deleteIndex.value = index;
  deleteError.value = '';
  deleteRefs.value = findReferences(activeTab.value, currentRows.value[index], schema.value, tables.value, index);
  deleteDialogOpen.value = true;
}

async function persistRows(table, nextRows) {
  const seq = loadSeq;
  saving.value = true;
  try {
    const res = await saveJobTable(activeId.value, table, nextRows);
    if (seq !== loadSeq) return false;
    tables.value = res.tables || { ...tables.value, [table]: nextRows };
    validation.value = res.validation || { ok: true, errors: [], warnings: [] };
    if (hadResult.value) staleResult.value = true;
    updateJobCounts(activeId.value, tables.value, validation.value);
    return true;
  } catch (err) {
    if (seq !== loadSeq) return false;
    if (isLostJob(err)) {
      forgetLastJob();
      activeId.value = '';
      expiredNote.value = true;
      rowDialogOpen.value = false;
      deleteDialogOpen.value = false;
      return false;
    }
    throw err;
  } finally {
    if (seq === loadSeq) saving.value = false;
  }
}

async function onSaveRow(normalizedRow) {
  rowDialogError.value = '';
  const isAdd = editIndex.value < 0;
  const next = [...currentRows.value];
  if (!isAdd) next[editIndex.value] = normalizedRow;
  else next.push(normalizedRow);
  try {
    const ok = await persistRows(activeTab.value, next);
    if (ok) {
      rowDialogOpen.value = false;
      if (isAdd && !isFiltered.value) page.value = totalPages.value;
      toast.success(isAdd ? `เพิ่ม${currentLabel.value}แล้ว` : 'บันทึกแล้ว');
    }
  } catch (err) {
    const msg = err.status === 409 ? BUSY_SOLVE_MSG : err.message;
    rowDialogError.value = msg;
    toast.error(`บันทึกไม่สำเร็จ: ${msg}`);
  }
}

async function onConfirmDelete() {
  deleteError.value = '';
  const next = currentRows.value.filter((_, idx) => idx !== deleteIndex.value);
  try {
    const ok = await persistRows(activeTab.value, next);
    if (ok) {
      deleteDialogOpen.value = false;
      toast.success('ลบแล้ว');
    }
  } catch (err) {
    const msg = err.status === 409 ? BUSY_SOLVE_MSG : err.message;
    deleteError.value = msg;
    toast.error(`บันทึกไม่สำเร็จ: ${msg}`);
  }
}

function onJumpTab(table) {
  deleteDialogOpen.value = false;
  selectTab(table);
}

async function onCreateEmpty() {
  creating.value = true;
  pageError.value = '';
  try {
    const res = await createEmptyJob();
    setLastJob(res.job_id);
    goTo(router, `/jobs/${res.job_id}/data`);
  } catch (err) {
    pageError.value = err.message;
  } finally {
    creating.value = false;
  }
}

async function onExportExcel() {
  exporting.value = true;
  pageError.value = '';
  try {
    await exportJobExcel(activeId.value);
    toast.success('ดาวน์โหลดแล้ว');
  } catch (err) {
    toast.error('ดาวน์โหลดไม่สำเร็จ');
    if (isLostJob(err)) {
      forgetLastJob();
      clearJobMeta();
      activeId.value = '';
      expiredNote.value = true;
    } else {
      pageError.value = err.message;
    }
  } finally {
    exporting.value = false;
  }
}

async function onSolve() {
  solving.value = true;
  pageError.value = '';
  try {
    await startSolve(activeId.value);
    toast.info('เริ่มจัดตารางแล้ว');
    goTo(router, `/jobs/${activeId.value}/dashboard`);
  } catch (err) {
    if (err.status === 409) {
      goTo(router, `/jobs/${activeId.value}/dashboard`);
      return;
    }
    if (isLostJob(err)) {
      forgetLastJob();
      clearJobMeta();
      activeId.value = '';
      expiredNote.value = true;
    } else {
      pageError.value = err.message;
      toast.error(`จัดตารางไม่สำเร็จ: ${err.message}`);
    }
  } finally {
    solving.value = false;
  }
}

onMounted(() => {
  const initial = props.id || syncLastJob() || (isMock() ? 'mock' : '');
  load(initial);
});
watch(
  () => props.id,
  (nextId) => {
    const target = nextId || syncLastJob() || (isMock() ? 'mock' : '');
    if (target !== activeId.value) load(target);
  },
);
watch(() => route.query.focus, async (focus) => {
  if (focus === 'solve') {
    await nextTick();
    solveBtnRef.value?.focus();
  }
});
</script>

<template>
  <div class="space-y-5">
    <header class="space-y-2">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2.5">
            <h1 class="text-2xl font-bold leading-[1.35] text-text-primary">ข้อมูลสำหรับจัดตาราง</h1>
            <span
              v-if="activeId && validation && !loading"
              data-testid="data-status-pill"
              class="inline-flex items-center rounded-pill border px-2.5 py-0.5 text-xs font-semibold"
              :class="errorCount ? 'border-error-border bg-error-bg text-error' : 'border-success-border bg-success-bg text-success'"
            >
              <template v-if="errorCount">
                พบข้อผิดพลาด {{ errorCount }} ข้อ<template v-if="warningCount"> · คำเตือน {{ warningCount }} ข้อ</template>
              </template>
              <template v-else-if="warningCount">
                <CircleCheck class="mr-1 size-3.5" :stroke-width="2" aria-hidden="true" />
                <span>ผ่านการตรวจทั้งหมด พร้อมจัดตาราง (คำเตือน {{ warningCount }} ข้อ)</span>
              </template>
              <template v-else>
                <CircleCheck class="mr-1 size-3.5" :stroke-width="2" aria-hidden="true" />
                <span>ผ่านการตรวจทั้งหมด พร้อมจัดตาราง</span>
              </template>
            </span>
          </div>
          <p v-if="activeId" class="text-xs text-text-muted">
            ข้อมูลในระบบเก็บชั่วคราว 24 ชั่วโมง แนะนำให้กด "ส่งออก Excel" เก็บไว้หลังแก้ไขเสร็จ
          </p>
        </div>

        <button
          v-if="activeId"
          ref="solveBtnRef"
          type="button"
          data-testid="data-solve-btn"
          class="btn-primary w-full shrink-0 sm:w-auto"
          :disabled="!canSolve"
          @click="onSolve"
        >
          <Loader2 v-if="solving" class="size-[18px] animate-spin" :stroke-width="2" aria-hidden="true" />
          <CalendarCog v-else class="size-[18px]" :stroke-width="2" aria-hidden="true" />
          <span>{{ solving ? 'กำลังเริ่มจัดตาราง…' : staleResult ? 'จัดตารางใหม่' : 'เริ่มจัดตาราง' }}</span>
        </button>
      </div>
    </header>

    <p v-if="pageError" role="alert" class="rounded-ctrl border border-error-border bg-error-bg p-3 text-sm text-error">
      {{ pageError }}
    </p>

    <div
      v-if="staleResult && activeId"
      role="status"
      data-testid="stale-result-banner"
      class="rounded-ctrl border border-warning-border border-l-4 border-l-warning bg-warning-bg px-4 py-3 text-sm"
    >
      <p class="font-bold text-warning">ข้อมูลเปลี่ยนแล้ว กรุณาจัดตารางใหม่</p>
      <p class="mt-0.5 text-text-secondary">
        ผลตารางสอนและไฟล์ PDF เดิมถูกล้างออกแล้ว เมื่อแก้ไขครบถ้วนให้กดปุ่ม "ตรวจและจัดตาราง"
      </p>
    </div>

    <section
      v-if="!activeId"
      data-testid="data-empty"
      class="flex flex-col items-center justify-center rounded-card border border-border bg-bg-surface px-6 py-10 text-center shadow-card sm:p-12"
    >
      <div class="mb-4 flex size-12 items-center justify-center rounded-full bg-bg-subtle text-ink" aria-hidden="true">
        <ClipboardCheck class="size-6" :stroke-width="2" aria-hidden="true" />
      </div>
      <p v-if="expiredNote" class="mb-3 rounded-ctrl border border-warning-border bg-warning-bg px-3 py-1.5 text-sm text-warning">
        งานเดิมหมดอายุแล้ว กรุณาอัปโหลดไฟล์ใหม่หรือเริ่มจากข้อมูลว่าง
      </p>
      <h2 class="text-xl font-bold text-text-primary">ยังไม่มีข้อมูลสำหรับจัดตารางในระบบ</h2>
      <p class="mt-2 max-w-md text-sm leading-relaxed text-text-secondary">
        อัปโหลดไฟล์ข้อมูลวิทยาลัย (.zip หรือ .xlsx) เพื่อดูและแก้ไขทีละตาราง หรือเริ่มกรอกข้อมูลใหม่ตั้งแต่ต้น
      </p>
      <div class="mt-6 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
        <RouterLink
          :to="uploadTo"
          class="btn-primary"
        >
          <Upload class="size-[18px]" :stroke-width="2" aria-hidden="true" />
          <span>นำเข้าไฟล์</span>
        </RouterLink>
        <button
          type="button"
          data-testid="create-empty-btn"
          class="btn-secondary"
          :disabled="creating"
          @click="onCreateEmpty"
        >
          <Plus class="size-[18px]" :stroke-width="2" aria-hidden="true" />
          <span>{{ creating ? 'กำลังสร้างงานใหม่…' : 'เริ่มจากข้อมูลว่าง' }}</span>
        </button>
      </div>
    </section>

    <p v-else-if="loading" class="rounded-card border border-border bg-bg-surface p-6 text-sm text-text-secondary shadow-card">
      กำลังโหลดข้อมูล…
    </p>

    <template v-else-if="schema && validation">
      <IssueList v-if="generalIssues.length" :issues="generalIssues" />

      <div class="space-y-1">
        <p class="text-xs text-text-muted lg:hidden">เลื่อนซ้าย–ขวาเพื่อเลือกประเภทข้อมูล</p>
        <div role="tablist" aria-label="ประเภทข้อมูล" class="flex gap-2 overflow-x-auto pb-1 lg:flex-wrap">
          <button
            v-for="key in TABLE_ORDER"
            :key="key"
            role="tab"
            type="button"
            :data-testid="`tab-${key}`"
            :aria-selected="activeTab === key"
            class="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-ctrl border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :class="activeTab === key ? 'border-primary bg-primary text-white' : 'border-border-strong bg-bg-surface text-text-secondary hover:bg-bg-subtle'"
            @click="selectTab(key)"
          >
            <span>{{ tableLabel(key, schema) }}</span>
            <span class="tabular-nums text-xs" :class="activeTab === key ? 'text-white/90' : 'text-text-muted'">({{ (tables[key] || []).length }})</span>
            <span
              v-if="issuesByTable[key]?.errors"
              class="rounded-pill bg-error px-1.5 py-0.5 text-[11px] font-bold leading-none text-white tabular-nums"
              :aria-label="`ข้อผิดพลาด ${issuesByTable[key].errors} ข้อ`"
            >
              {{ issuesByTable[key].errors }}
            </span>
            <span
              v-else-if="issuesByTable[key]?.warnings"
              class="rounded-pill border border-warning-border bg-warning-bg px-1.5 py-0.5 text-[11px] font-bold leading-none text-warning tabular-nums"
              :aria-label="`คำเตือน ${issuesByTable[key].warnings} ข้อ`"
            >
              {{ issuesByTable[key].warnings }}
            </span>
          </button>

          <button
            role="tab"
            type="button"
            data-testid="tab-rules"
            :aria-selected="activeTab === RULES_TAB"
            class="inline-flex min-h-[44px] shrink-0 items-center rounded-ctrl border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :class="activeTab === RULES_TAB ? 'border-primary bg-primary text-white' : 'border-border-strong bg-bg-surface text-text-secondary hover:bg-bg-subtle'"
            @click="selectTab(RULES_TAB)"
          >
            ช่วงเวลาและเงื่อนไข
          </button>
        </div>
      </div>

      <!-- Read-only tab: Time slots & scheduling rules -->
      <div v-if="activeTab === RULES_TAB" data-testid="rules-panel" class="space-y-4">
        <section class="rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
          <h2 class="text-base font-bold text-text-primary">ช่วงเวลาเรียนและก้อนคาบ</h2>
          <ul class="mt-2.5 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-text-secondary">
            <li>
              เรียนวันจันทร์–ศุกร์ วันละ 8 คาบ (คาบละ 1 ชม. รวม 40 คาบ/สัปดาห์): เช้า คาบ 1–4 (08:00–12:00),
              <strong class="text-text-primary">พักเที่ยง (12:00–13:00)</strong>, บ่าย คาบ 5–8 (13:00–17:00)
            </li>
            <li>
              <strong class="text-text-primary">กิจกรรมเสริมหลักสูตร:</strong> จัดเฉพาะ
              <strong class="text-text-primary">วันพุธ 14:00–16:00 (คาบ 6–7)</strong> เท่านั้น (ต้องมี 2 ชม.)
            </li>
            <li>
              <strong class="text-text-primary">ก้อนคาบต่อเนื่อง:</strong> ทฤษฎี+ปฏิบัติเรียนติดกันเป็นก้อนเดียว ห้ามข้ามพักเที่ยง
              (สูงสุด 4 ชม./ก้อน; ถ้า 5–8 ชม. ระบบแบ่งเป็น 5 เป็น 3+2, 6 เป็น 3+3, 7 เป็น 4+3, 8 เป็น 4+4 และวางคนละวัน; เกิน 8 ชม. ไม่รองรับ)
            </li>
          </ul>
        </section>

        <section class="rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
          <h2 class="text-base font-bold text-text-primary">กฎบังคับ 6 ข้อ (ห้ามผิดเด็ดขาด)</h2>
          <ol class="mt-2.5 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-text-secondary">
            <li>ทุกรายการสอนมีครูผู้สอน 1 คนตลอดสัปดาห์ (จากครูที่สอนวิชานั้นได้ หรือครูที่ล็อกไว้)</li>
            <li>ทุกก้อนคาบใช้ห้องที่วิชานั้นอนุญาตและจุผู้เรียนได้เพียงพอ</li>
            <li>ไม่มีคาบชน: ครู กลุ่มเรียน และห้อง ใช้ได้ไม่เกิน 1 คาบต่อช่วงเวลา</li>
            <li>ทุกรายการสอนได้ชั่วโมงเรียนครบตามแผนพอดี</li>
            <li>วิชากิจกรรมอยู่เฉพาะวันพุธ คาบ 6–7 ในพื้นที่กิจกรรมของกลุ่ม</li>
            <li>กลุ่มที่มีวิชากิจกรรมห้ามเรียนวิชาอื่นในวันพุธ คาบ 6–7 (กลุ่มที่ไม่มีกิจกรรมเรียนได้ปกติ)</li>
          </ol>
        </section>

        <section class="rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
          <h2 class="text-base font-bold text-text-primary">เป้าหมายรอง 3 ข้อ (ระบบพยายามจัดให้สมดุลที่สุด เรียงตามความสำคัญ)</h2>
          <ol class="mt-2.5 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-text-secondary">
            <li>เกลี่ยชั่วโมงสอนรายสัปดาห์ของครูในแต่ละแผนกให้ใกล้เคียงค่าเฉลี่ยแผนก</li>
            <li>กระจายชั่วโมงเรียนรายวันของแต่ละกลุ่มให้สม่ำเสมอตลอดสัปดาห์</li>
            <li>ลดช่วงว่างคั่นกลางวันของครูผู้สอน</li>
          </ol>
        </section>
      </div>

      <!-- Editable data table tab -->
      <div v-else-if="currentSchema" class="space-y-4">
        <details
          v-if="(currentSchema.rules && currentSchema.rules.length) || (currentSchema.key && currentSchema.key.length)"
          open
          data-testid="table-rules-box"
          class="rounded-card border border-info-border bg-info-bg/60 px-4 py-3 text-sm"
        >
          <summary class="cursor-pointer font-bold text-text-primary">
            เงื่อนไขของตาราง{{ currentLabel }}
            <span v-if="currentSchema.key?.length" class="font-normal text-text-secondary">
              · คีย์หลักห้ามซ้ำ: {{ currentSchema.key.join(' + ') }}
            </span>
          </summary>
          <ul v-if="currentSchema.rules?.length" class="mt-2 list-disc space-y-1 pl-5 text-text-secondary">
            <li v-for="(rule, i) in currentSchema.rules" :key="i">{{ rule }}</li>
          </ul>
        </details>

        <IssueList v-if="currentBucket.tableIssues.length" :issues="currentBucket.tableIssues" />

        <!-- Preline Data Table Card -->
        <section class="overflow-hidden rounded-card border border-border bg-bg-surface shadow-card">
          <div class="flex flex-col gap-3 border-b border-border p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
            <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div class="relative w-full sm:w-64">
                <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted" :stroke-width="2" aria-hidden="true" />
                <input
                  v-model="search"
                  type="search"
                  data-testid="table-search"
                  placeholder="ค้นหาในตารางนี้..."
                  aria-label="ค้นหาในตารางนี้"
                  class="min-h-[44px] w-full rounded-ctrl border border-border-field bg-surface py-2 pr-3 pl-9 text-sm text-text-primary placeholder:text-text-muted focus:border-ink focus:outline-none sm:min-h-[40px]"
                />
              </div>

              <select
                v-for="filter in filterControls"
                :key="filter.key"
                :data-testid="`filter-${filter.key}`"
                :aria-label="filter.label"
                :value="filterValue(filter)"
                class="min-h-[44px] w-full rounded-ctrl border border-border-field bg-surface px-3 py-2 text-sm text-text-primary focus:border-ink focus:outline-none sm:min-h-[40px] sm:w-auto"
                @change="setFilter(filter.key, $event.target.value)"
              >
                <option value="">ทุก{{ filter.label }}</option>
                <option v-for="option in filter.options" :key="option.value" :value="option.value">{{ option.label }} ({{ option.count }})</option>
              </select>

              <button
                v-if="isFiltered"
                type="button"
                data-testid="clear-table-filters"
                class="btn-secondary"
                @click="clearFilters"
              >
                <X class="size-[18px]" :stroke-width="2" aria-hidden="true" />
                <span>ล้างตัวกรอง</span>
              </button>

              <button
                v-if="problemRowCount > 0"
                type="button"
                data-testid="filter-problems-btn"
                :aria-pressed="onlyProblems ? 'true' : 'false'"
                class="min-h-[44px] rounded-ctrl border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[38px]"
                :class="onlyProblems ? 'border-error bg-error text-white' : 'border-error-border bg-error-bg text-error hover:bg-error-bg/80'"
                @click="onlyProblems = !onlyProblems"
              >
                เฉพาะแถวที่มีปัญหา ({{ problemRowCount }})
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <RouterLink
                :to="uploadTo"
                class="btn-secondary"
              >
                <Upload class="size-[18px]" :stroke-width="2" aria-hidden="true" />
                <span>นำเข้าไฟล์</span>
              </RouterLink>
              <button
                type="button"
                data-testid="export-excel-btn"
                class="btn-secondary"
                :disabled="exporting || loading"
                @click="onExportExcel"
              >
                <Loader2 v-if="exporting" class="size-[18px] animate-spin" :stroke-width="2" aria-hidden="true" />
                <FileSpreadsheet v-else class="size-[18px]" :stroke-width="2" aria-hidden="true" />
                <span>{{ exporting ? 'กำลังสร้างไฟล์…' : 'ส่งออก Excel' }}</span>
              </button>
              <button
                type="button"
                data-testid="add-row-btn"
                class="btn-secondary"
                @click="openAdd"
              >
                <Plus class="size-[18px]" :stroke-width="2" aria-hidden="true" />
                <span>เพิ่ม{{ currentLabel }}</span>
              </button>
            </div>
          </div>

          <p v-if="currentRows.length" class="px-4 pt-2 text-xs text-text-muted md:hidden">เลื่อนซ้าย–ขวาเพื่อดูคอลัมน์ทั้งหมด</p>

          <div class="overflow-x-auto">
            <div v-if="currentRows.length === 0" class="px-6 py-10 text-center">
              <p class="text-sm text-text-secondary">ยังไม่มีข้อมูลในตาราง "{{ currentLabel }}"</p>
              <button
                type="button"
                class="mt-3 min-h-[44px] rounded-ctrl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[38px]"
                @click="openAdd"
              >
                + เพิ่มรายการแรก
              </button>
            </div>

            <div v-else-if="filteredRows.length === 0" class="px-6 py-10 text-center">
              <p class="text-sm text-text-secondary">ไม่พบแถวที่ตรงกับเงื่อนไขที่เลือก</p>
              <button
                type="button"
                class="mt-3 min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-subtle sm:min-h-[38px]"
                @click="clearFilters"
              >
                ล้างตัวกรอง
              </button>
            </div>

            <table v-else class="w-full border-collapse text-left text-sm">
              <thead>
                <tr class="border-b border-border bg-bg-page text-xs font-semibold text-text-muted">
                  <th scope="col" class="whitespace-nowrap px-4 py-3">แถว</th>
                  <th
                    v-for="col in currentSchema.columns"
                    :key="col.name"
                    scope="col"
                    class="whitespace-nowrap px-4 py-3"
                  >
                    {{ col.name }}
                  </th>
                  <th scope="col" class="whitespace-nowrap px-4 py-3 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border">
                <template v-for="item in pagedRows" :key="item.index">
                  <tr
                    :data-testid="`data-row-${item.rowNum}`"
                    :class="focusRow === item.index ? 'border-l-4 border-l-ink bg-ink-soft/80' : item.level === 'error' ? 'border-l-4 border-l-error bg-error-bg/70 hover:bg-ink-soft/60' : item.level === 'warning' ? 'border-l-4 border-l-warning bg-warning-bg/70 hover:bg-ink-soft/60' : 'hover:bg-ink-soft/60'"
                  >
                    <td class="whitespace-nowrap px-4 py-3 align-top font-semibold tabular-nums text-text-muted">
                      <div class="flex items-center gap-1.5">
                        <span>{{ item.rowNum }}</span>
                        <span
                          v-if="item.level === 'error'"
                          class="rounded-pill bg-error px-1.5 py-0.5 text-[11px] font-bold text-white"
                        >
                          ต้องแก้
                        </span>
                        <span
                          v-else-if="item.level === 'warning'"
                          class="rounded-pill border border-warning-border bg-warning-bg px-1.5 py-0.5 text-[11px] font-bold text-warning"
                        >
                          คำเตือน
                        </span>
                      </div>
                    </td>
                    <td
                      v-for="col in currentSchema.columns"
                      :key="col.name"
                      class="px-4 py-3 align-top text-text-primary"
                      :class="col.type === 'int' ? 'tabular-nums' : ''"
                    >
                      <span
                        v-if="col.type === 'enum' && item.row[col.name]"
                        class="inline-flex rounded-pill bg-bg-subtle px-2.5 py-0.5 text-xs font-medium text-text-secondary"
                      >
                        {{ item.row[col.name] }}
                      </span>
                      <template v-else-if="refName(col.name, item.row)">
                        <span class="block">{{ refName(col.name, item.row) }}</span>
                        <span class="block text-xs text-text-muted">{{ item.row[col.name] }}</span>
                      </template>
                      <template v-else>{{ item.row[col.name] || '—' }}</template>
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right align-top">
                      <div class="inline-flex gap-1.5">
                        <button
                          type="button"
                          :data-testid="`edit-row-${item.rowNum}`"
                          class="btn-secondary !min-h-[34px] !px-2.5 !py-1 !text-xs"
                          @click="openEdit(item.index)"
                        >
                          <Pencil class="size-3.5" :stroke-width="2" aria-hidden="true" />
                          <span>แก้ไข</span>
                        </button>
                        <button
                          type="button"
                          :data-testid="`delete-row-${item.rowNum}`"
                          class="btn-danger !min-h-[34px] !px-2.5 !py-1 !text-xs"
                          @click="openDelete(item.index)"
                        >
                          <Trash2 class="size-3.5" :stroke-width="2" aria-hidden="true" />
                          <span>ลบ</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                  <tr
                    v-if="item.issues.length"
                    :data-testid="`row-issues-${item.rowNum}`"
                    :class="item.level === 'error' ? 'border-l-4 border-l-error bg-error-bg/40' : 'border-l-4 border-l-warning bg-warning-bg/40'"
                  >
                    <td :colspan="currentSchema.columns.length + 2" class="px-4 py-2 text-xs">
                      <ul class="space-y-1">
                        <li v-for="(iss, idx) in item.issues" :key="idx">
                          <strong :class="iss.level === 'error' ? 'text-error' : 'text-warning'">
                            {{ iss.level === 'error' ? 'ต้องแก้:' : 'คำเตือน:' }}
                          </strong>
                          <span class="ml-1 text-text-primary">{{ iss.message }}</span>
                        </li>
                      </ul>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>

          <div
            v-if="currentRows.length > 0"
            data-testid="table-pagination"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm sm:px-5"
          >
            <span class="tabular-nums text-text-muted">{{ pageRangeText }}</span>
            <div class="flex items-center gap-2">
              <button
                type="button"
                data-testid="page-prev"
                class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 py-1.5 text-sm font-medium text-text-primary hover:bg-bg-subtle disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[36px]"
                :disabled="page <= 1"
                @click="page -= 1"
              >
                ก่อนหน้า
              </button>
              <span class="px-2 font-medium tabular-nums text-text-primary">
                หน้า {{ page }} จาก {{ totalPages }}
              </span>
              <button
                type="button"
                data-testid="page-next"
                class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 py-1.5 text-sm font-medium text-text-primary hover:bg-bg-subtle disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[36px]"
                :disabled="page >= totalPages"
                @click="page += 1"
              >
                ถัดไป
              </button>
            </div>
          </div>
        </section>
      </div>
    </template>

    <DataRowDialog
      :open="rowDialogOpen"
      :table-label="currentLabel"
      :table-schema="currentSchema"
      :schema="schema || {}"
      :all-tables="tables"
      :existing-rows="currentRows"
      :edit-index="editIndex"
      :initial-row="editInitial"
      :saving="saving"
      :server-error="rowDialogError"
      @close="rowDialogOpen = false"
      @save="onSaveRow"
    />

    <DataDeleteDialog
      :open="deleteDialogOpen"
      :row-num="deleteIndex + 2"
      :summary="deleteIndex >= 0 ? rowSummary(currentRows[deleteIndex], currentSchema) : ''"
      :table-label="currentLabel"
      :references="deleteRefs"
      :saving="saving"
      :server-error="deleteError"
      @close="deleteDialogOpen = false"
      @confirm="onConfirmDelete"
      @jump="onJumpTab"
    />
  </div>
</template>
