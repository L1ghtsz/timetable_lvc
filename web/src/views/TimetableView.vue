<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { FileDown, Upload, ClipboardCheck, CalendarCog, House, X } from 'lucide-vue-next';
import { pollResult, downloadFile, isLostJob, setLastJob, forgetLastJob, TERMINAL, isMock, startSolve, getJobData } from '../api.js';
import { goLost, pageHref, filterTimetableItems, exportAllPdfUrl } from '../nav.js';
import { nextStep, deriveJobState } from '../nextStep.js';
import { updateJobResult } from '../jobStore.js';
import { useToast } from '../toast.js';
import TimetableGrid from '../components/TimetableGrid.vue';
import StageProgress from '../components/StageProgress.vue';
import IssueList from '../components/IssueList.vue';
import DownloadAllDialog from '../components/DownloadAllDialog.vue';

// No id = nothing uploaded yet: the page shows an empty grid.
const props = defineProps({ id: { type: String, default: '' } });
const router = useRouter();
const route = useRoute();
const toast = useToast();

const VIEWS = [
  { key: 'group', label: 'รายกลุ่มเรียน', pdfLabel: 'ดาวน์โหลด PDF กลุ่มนี้', pickerLabel: 'เลือกกลุ่มเรียน', gridTitlePrefix: 'ตารางเรียน' },
  { key: 'teacher', label: 'รายครู', pdfLabel: 'ดาวน์โหลด PDF ครูท่านนี้', pickerLabel: 'เลือกครู', gridTitlePrefix: 'ตารางสอน' },
  { key: 'room', label: 'รายห้อง', pdfLabel: 'ดาวน์โหลด PDF ห้องนี้', pickerLabel: 'เลือกห้อง', gridTitlePrefix: 'ตารางใช้ห้อง' },
];
const EMPTY_GRID = {
  days: ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'],
  periods: [
    ...[1, 2, 3, 4].map((n) => ({ period: n, start_time: `${String(n + 7).padStart(2, '0')}:00`, end_time: `${String(n + 8).padStart(2, '0')}:00`, type: 'teach' })),
    { period: null, start_time: '12:00', end_time: '13:00', type: 'lunch' },
    ...[5, 6, 7, 8].map((n) => ({ period: n, start_time: `${n + 8}:00`, end_time: `${n + 9}:00`, type: 'teach' })),
  ],
  entries: [],
};
const result = ref(null);
const groupRows = ref([]);
const validView = (value) => VIEWS.some((item) => item.key === value);
const view = ref(validView(route.query.view) ? String(route.query.view) : 'group');
const selected = ref(String(route.query.key || ''));
const error = ref('');
const confirmDownloadAll = ref(false);
let poller = null;

const isDone = computed(() => ['optimal', 'feasible'].includes(result.value?.status));
const deptOptions = computed(() => [...new Set(groupRows.value.map((row) => String(row?.['สาขาวิชา'] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')));
const levelOptions = computed(() => [...new Set(groupRows.value.map((row) => String(row?.['ชั้นปี ปวช.'] ?? '').trim()).filter(Boolean))].sort((a, b) => Number(a) - Number(b)));
const activeFilters = computed(() => ({
  dept: typeof route.query.f_dept === 'string' && deptOptions.value.includes(route.query.f_dept) ? route.query.f_dept : '',
  level: typeof route.query.f_level === 'string' && levelOptions.value.includes(route.query.f_level) ? route.query.f_level : '',
}));
const filterActive = computed(() => Boolean(activeFilters.value.dept || activeFilters.value.level));
const filteredItems = computed(() => filterTimetableItems(result.value, groupRows.value, activeFilters.value));

function setFilter(key, value) {
  const query = { ...route.query };
  if (value) query[`f_${key}`] = value;
  else delete query[`f_${key}`];
  router.replace({ query });
}

function clearFilters() {
  const query = { ...route.query };
  delete query.f_dept;
  delete query.f_level;
  router.replace({ query });
}
const primaryStep = computed(() => nextStep(deriveJobState({
  jobId: props.id,
  fetchError: Boolean(error.value && !result.value),
  result: result.value,
}), 'timetable'));
const currentViewMeta = computed(() => VIEWS.find((v) => v.key === view.value) || VIEWS[0]);
const pickerOptions = computed(() => {
  if (view.value === 'group') return filteredItems.value.groups;
  if (view.value === 'teacher') return filteredItems.value.teachers;
  return filteredItems.value.rooms;
});
watch(pickerOptions, (opts) => {
  if (!opts.some((o) => o.id === selected.value)) selected.value = opts[0]?.id || '';
});
watch([view, selected], ([nextView, nextKey]) => {
  if (!nextKey || (route.query.view === nextView && route.query.key === nextKey)) return;
  router.replace({ query: { ...route.query, view: nextView, key: nextKey } });
});
watch(() => [route.query.view, route.query.key], ([nextView, nextKey]) => {
  if (validView(nextView)) view.value = String(nextView);
  if (nextKey !== undefined) selected.value = String(nextKey);
});
const selectedIndex = computed(() => pickerOptions.value.findIndex((o) => o.id === selected.value));
const selectedOption = computed(() => pickerOptions.value.find((o) => o.id === selected.value) || null);
const teacherHours = computed(() => result.value?.teacher_load?.[selected.value]);

function step(delta) {
  const opts = pickerOptions.value;
  if (!opts.length) return;
  const next = selectedIndex.value + delta;
  if (next >= 0 && next < opts.length) selected.value = opts[next].id;
}

function handle(err) {
  if (isLostJob(err)) {
    forgetLastJob();
    goLost(router);
    return;
  }
  error.value = err.message;
}

async function pdf(all) {
  if (!all && !selected.value) return;
  error.value = '';
  try {
    if (all) await downloadFile(exportAllPdfUrl(props.id, activeFilters.value), 'timetable-all.pdf');
    else await downloadFile(`/api/export/${props.id}.pdf?view=${view.value}&id=${encodeURIComponent(selected.value)}`, `timetable-${view.value}-${selected.value}.pdf`);
    toast.success('ดาวน์โหลดแล้ว');
  } catch (err) {
    toast.error('ดาวน์โหลดไม่สำเร็จ');
    handle(err);
  }
}

function confirmPdfAll() {
  confirmDownloadAll.value = false;
  return pdf(true);
}

async function runNextStep() {
  const step = primaryStep.value;
  if (!step) return;
  if (step.action === 'pdf') {
    confirmDownloadAll.value = true;
    return;
  }
  if (step.action === 'upload') return router.push({ path: '/upload', query: isMock() ? { mock: '1' } : {} });
  if (step.action === 'data') return router.push({ path: `/jobs/${props.id}/data`, query: { ...(isMock() ? { mock: '1' } : {}), table: step.table } });
  if (step.action === 'retry') {
    error.value = '';
    poller?.stop();
    poller = pollResult(props.id, (r) => {
      result.value = r;
      updateJobResult(props.id, r);
    });
    poller.done.catch(handle);
    return;
  }
  if (step.action === 'solve') {
    try {
      await startSolve(props.id);
      toast.info('เริ่มจัดตารางแล้ว');
      poller?.stop();
      poller = pollResult(props.id, (r) => {
        result.value = r;
        updateJobResult(props.id, r);
      });
      poller.done.catch(handle);
    } catch (err) {
      toast.error(`จัดตารางไม่สำเร็จ: ${err.message}`);
      handle(err);
    }
  }
}

onMounted(() => {
  if (!props.id) return;
  setLastJob(props.id);
  getJobData(props.id).then((data) => {
    groupRows.value = Array.isArray(data?.tables?.student_groups) ? data.tables.student_groups : [];
  }).catch(() => {
    groupRows.value = [];
  });
  poller = pollResult(props.id, (r) => {
    result.value = r;
    updateJobResult(props.id, r);
  });
  poller.done.catch(handle);
});
onUnmounted(() => poller?.stop());
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold leading-[1.35] text-text-primary">ตารางเรียน</h1>
        <p v-if="result" class="text-sm text-text-secondary">ภาคเรียนที่ {{ result.semester }}/{{ result.year }} · {{ result.college_name }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <a
          v-if="isDone"
          :href="pageHref(`/jobs/${id}/dashboard`)"
          class="btn-secondary"
        ><House class="size-[18px]" :stroke-width="2" aria-hidden="true" /><span>กลับหน้าหลัก</span></a>
        <button
          v-if="primaryStep"
          type="button"
          data-testid="next-step-btn"
          :class="primaryStep.action === 'pdf' ? 'btn-download' : 'btn-primary'"
          @click="runNextStep"
        >
          <FileDown v-if="primaryStep.action === 'pdf'" class="size-[18px]" :stroke-width="2" aria-hidden="true" />
          <Upload v-else-if="primaryStep.action === 'upload'" class="size-[18px]" :stroke-width="2" aria-hidden="true" />
          <ClipboardCheck v-else-if="primaryStep.action === 'data'" class="size-[18px]" :stroke-width="2" aria-hidden="true" />
          <CalendarCog v-else class="size-[18px]" :stroke-width="2" aria-hidden="true" />
          <span>{{ primaryStep.label }}</span>
        </button>
      </div>
    </div>

    <p v-if="error" role="alert" class="rounded-ctrl border border-error-border bg-error-bg p-3 text-sm text-error">{{ error }}</p>

    <section v-if="!id || result?.status === 'not_started'" data-testid="timetable-empty" class="space-y-4">
      <div class="space-y-2 rounded-card border border-border bg-surface p-4">
        <p class="font-bold text-text-primary">{{ id ? 'ยังไม่ได้จัดตาราง เริ่มจัดตารางจากข้อมูลที่นำเข้าไว้ได้เลย' : 'ยังไม่มีข้อมูล นำเข้าไฟล์ก่อน แล้วระบบจะจัดตารางเรียนลงในตารางนี้' }}</p>
        <a :href="pageHref('/upload')" class="inline-flex min-h-[44px] items-center text-sm font-semibold text-ink underline">ไปหน้านำเข้าไฟล์</a>
      </div>
      <TimetableGrid :result="EMPTY_GRID" />
    </section>

    <template v-if="result && !isDone && result.status !== 'not_started'">
      <StageProgress
        v-if="!TERMINAL.includes(result.status)"
        :status="result.status"
        :stage="result.stage"
        :stages="result.stages || []"
        :elapsed-sec="result.elapsed_sec"
        :time-limit="result.time_limit"
      />
      <div v-else class="space-y-2">
        <p class="font-bold text-error">{{ result.status === 'infeasible' ? 'จัดตารางไม่ได้ ตามสาเหตุด้านล่าง' : 'เกิดข้อผิดพลาดระหว่างจัดตาราง' }}</p>
        <IssueList :issues="result.issues || []" />
        <a :href="pageHref('/upload')" class="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary underline">กลับไปอัปโหลดข้อมูล</a>
      </div>
    </template>

    <template v-if="isDone">
      <section class="overflow-hidden rounded-card border border-border bg-bg-surface shadow-card">
        <div class="flex flex-col gap-3 border-b border-border p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div role="tablist" class="inline-grid grid-cols-3 gap-1 rounded-ctrl bg-bg-subtle p-1 sm:inline-flex">
            <button
              v-for="v in VIEWS"
              :key="v.key"
              role="tab"
              type="button"
              :aria-selected="view === v.key"
              class="min-h-[40px] rounded-[6px] px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:min-h-[34px]"
              :class="view === v.key ? 'bg-ink font-semibold text-white' : 'font-medium text-text-secondary hover:bg-ink-soft hover:text-text'"
              @click="view = v.key"
            >
              {{ v.label }}
            </button>
          </div>

          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="single-pdf-btn"
              class="btn-download-outline"
              :disabled="!selected"
              @click="pdf(false)"
            ><FileDown class="size-[18px]" :stroke-width="2" aria-hidden="true" /><span>{{ currentViewMeta.pdfLabel }}</span></button>
          </div>
        </div>

        <div data-testid="timetable-filter-row" class="flex flex-col gap-3 border-b border-border bg-bg-page/60 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-3 sm:px-5">
          <template v-if="groupRows.length">
            <div class="flex w-full flex-col gap-1 sm:w-auto">
              <label for="timetable-filter-dept" class="text-xs font-semibold text-text-secondary">แผนก</label>
              <select
                id="timetable-filter-dept"
                data-testid="timetable-filter-dept"
                :value="activeFilters.dept"
                class="min-h-[44px] w-full rounded-ctrl border border-border-field bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:min-h-[38px] sm:w-auto"
                @change="setFilter('dept', $event.target.value)"
              >
                <option value="">ทุกแผนก</option>
                <option v-for="dept in deptOptions" :key="dept" :value="dept">{{ dept }}</option>
              </select>
            </div>
            <div class="flex w-full flex-col gap-1 sm:w-auto">
              <label for="timetable-filter-level" class="text-xs font-semibold text-text-secondary">ระดับชั้น</label>
              <select
                id="timetable-filter-level"
                data-testid="timetable-filter-level"
                :value="activeFilters.level"
                class="min-h-[44px] w-full rounded-ctrl border border-border-field bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:min-h-[38px] sm:w-auto"
                @change="setFilter('level', $event.target.value)"
              >
                <option value="">ทุกระดับชั้น</option>
                <option v-for="level in levelOptions" :key="level" :value="level">ปวช.{{ level }}</option>
              </select>
            </div>
          </template>
          <div class="flex w-full flex-col gap-1 sm:w-auto">
            <label for="timetable-picker" class="text-xs font-semibold text-text-secondary">{{ currentViewMeta.pickerLabel }}</label>
            <select
              id="timetable-picker"
              v-model="selected"
              data-testid="timetable-picker"
              class="min-h-[44px] w-full rounded-ctrl border border-border-field bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:min-h-[38px] sm:w-auto sm:min-w-[16rem]"
            >
              <option v-for="o in pickerOptions" :key="o.id" :value="o.id">{{ o.name }}</option>
            </select>
          </div>
          <div class="grid grid-cols-2 gap-2 sm:flex">
            <button
              type="button"
              class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 py-1.5 text-sm font-medium text-text-secondary hover:bg-bg-subtle disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[38px]"
              :disabled="selectedIndex <= 0"
              @click="step(-1)"
            >‹ ก่อนหน้า</button>
            <button
              type="button"
              class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 py-1.5 text-sm font-medium text-text-secondary hover:bg-bg-subtle disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[38px]"
              :disabled="selectedIndex < 0 || selectedIndex >= pickerOptions.length - 1"
              @click="step(1)"
            >ถัดไป ›</button>
          </div>
          <span v-if="view === 'teacher' && teacherHours !== undefined" class="inline-flex min-h-[38px] items-center rounded-pill border border-border bg-bg-surface px-3 py-1 text-xs font-medium text-text-secondary tabular-nums">
            ชั่วโมงสอนรวม <strong class="ml-1 text-text-primary">{{ teacherHours }}</strong> ชม./สัปดาห์
          </span>
          <button
            v-if="groupRows.length && filterActive"
            type="button"
            data-testid="clear-timetable-filters"
            class="btn-danger border-error text-error !min-h-[38px] w-full sm:ml-auto sm:w-auto"
            @click="clearFilters"
          ><X class="size-4" :stroke-width="2" aria-hidden="true" /><span>ล้างตัวกรอง</span></button>
        </div>

        <div class="p-4 sm:p-5">
          <div v-if="filterActive && !pickerOptions.length" data-testid="timetable-filter-empty" class="py-8 text-center text-sm text-text-secondary">
            <p>ไม่มีรายการตรงกับตัวกรอง</p>
            <button type="button" class="btn-danger border-error text-error mt-3" @click="clearFilters">
              <X class="size-4" :stroke-width="2" aria-hidden="true" />
              <span>ล้างตัวกรอง</span>
            </button>
          </div>
          <template v-else>
            <h2 v-if="selectedOption" data-testid="timetable-grid-title" class="mb-3 text-base font-bold text-text-primary">
              {{ currentViewMeta.gridTitlePrefix }} · {{ selectedOption.name }}
            </h2>
            <TimetableGrid :result="result" :view="view" :id="selected" />
          </template>
        </div>
      </section>

      <IssueList :issues="result.issues || []" />
    </template>

    <DownloadAllDialog
      :open="confirmDownloadAll"
      :items="filteredItems"
      :filters="activeFilters"
      @close="confirmDownloadAll = false"
      @confirm="confirmPdfAll"
    />
  </div>
</template>
