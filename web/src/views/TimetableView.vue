<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { pollResult, downloadFile, isLostJob, setLastJob, forgetLastJob, TERMINAL } from '../api.js';
import { goLost, pageHref } from '../nav.js';
import TimetableGrid from '../components/TimetableGrid.vue';
import StageProgress from '../components/StageProgress.vue';
import IssueList from '../components/IssueList.vue';

const props = defineProps({ id: { type: String, required: true } });
const router = useRouter();

const VIEWS = [
  { key: 'group', label: 'รายกลุ่มเรียน', pdfLabel: 'ดาวน์โหลด PDF กลุ่มนี้' },
  { key: 'teacher', label: 'รายครู', pdfLabel: 'ดาวน์โหลด PDF ครูท่านนี้' },
  { key: 'room', label: 'รายห้อง', pdfLabel: 'ดาวน์โหลด PDF ห้องนี้' },
];
const result = ref(null);
const view = ref('group');
const selected = ref('');
const error = ref('');
let poller = null;

const isDone = computed(() => ['optimal', 'feasible'].includes(result.value?.status));
const currentViewMeta = computed(() => VIEWS.find((v) => v.key === view.value) || VIEWS[0]);
const pickerOptions = computed(() => {
  const r = result.value;
  if (!r) return [];
  const map = view.value === 'group' ? r.groups : view.value === 'teacher' ? r.teachers : r.rooms;
  return Object.entries(map || {}).map(([id, name]) => ({ id, name }));
});
watch(pickerOptions, (opts) => {
  if (!opts.some((o) => o.id === selected.value)) selected.value = opts[0]?.id || '';
});
const selectedIndex = computed(() => pickerOptions.value.findIndex((o) => o.id === selected.value));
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
  error.value = '';
  try {
    if (all) await downloadFile(`/api/export/${props.id}.pdf?view=all`, 'timetable-all.pdf');
    else await downloadFile(`/api/export/${props.id}.pdf?view=${view.value}&id=${encodeURIComponent(selected.value)}`, `timetable-${view.value}-${selected.value}.pdf`);
  } catch (err) {
    handle(err);
  }
}

onMounted(() => {
  setLastJob(props.id);
  poller = pollResult(props.id, (r) => (result.value = r));
  poller.done.catch(handle);
});
onUnmounted(() => poller?.stop());
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold leading-[1.35] text-text-primary">ตารางสอน</h1>
        <p v-if="result" class="text-sm text-text-secondary">ภาคเรียนที่ {{ result.semester }}/{{ result.year }} · {{ result.college_name }}</p>
      </div>
      <a
        v-if="isDone"
        :href="pageHref(`/jobs/${id}/dashboard`)"
        class="inline-flex min-h-[44px] items-center rounded-ctrl border border-border-strong bg-bg-surface px-4 py-2 text-sm font-semibold text-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >ดูแดชบอร์ด</a>
    </div>

    <p v-if="error" role="alert" class="rounded-ctrl border border-error-border bg-error-bg p-3 text-sm text-error">{{ error }}</p>

    <template v-if="result && !isDone">
      <div v-if="result.status === 'not_started'" class="space-y-2 rounded-card border border-border bg-bg-surface p-4 shadow-card">
        <p class="font-bold text-text-primary">ยังไม่ได้เริ่มจัดตารางสำหรับงานนี้</p>
        <a :href="pageHref('/upload')" class="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary underline">ไปหน้าอัปโหลดและจัดตาราง</a>
      </div>
      <StageProgress v-else-if="!TERMINAL.includes(result.status)" :status="result.status" :stage="result.stage" :stages="result.stages || []" />
      <div v-else class="space-y-2">
        <p class="font-bold text-error">{{ result.status === 'infeasible' ? 'จัดตารางไม่ได้ ตามสาเหตุด้านล่าง' : (result.detail || 'เกิดข้อผิดพลาดระหว่างจัดตาราง') }}</p>
        <IssueList :issues="result.issues || []" />
        <a :href="pageHref('/upload')" class="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary underline">กลับไปอัปโหลดข้อมูล</a>
      </div>
    </template>

    <template v-if="isDone">
      <div role="tablist" class="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
        <button
          v-for="v in VIEWS"
          :key="v.key"
          role="tab"
          type="button"
          :aria-selected="view === v.key"
          class="min-h-[44px] rounded-ctrl border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :class="view === v.key ? 'border-primary bg-primary text-white' : 'border-border-strong bg-bg-surface text-text-secondary hover:bg-bg-subtle'"
          @click="view = v.key"
        >
          {{ v.label }}
        </button>
      </div>

      <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <select
          v-model="selected"
          class="min-h-[44px] w-full rounded-ctrl border border-border-strong bg-bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:w-auto sm:min-w-[16rem]"
          aria-label="เลือกรายการ"
        >
          <option v-for="o in pickerOptions" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
        <div class="grid grid-cols-2 gap-2 sm:flex">
          <button
            type="button"
            class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 py-2 text-sm font-semibold text-text-secondary hover:bg-bg-subtle disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :disabled="selectedIndex <= 0"
            @click="step(-1)"
          >‹ ก่อนหน้า</button>
          <button
            type="button"
            class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 py-2 text-sm font-semibold text-text-secondary hover:bg-bg-subtle disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :disabled="selectedIndex < 0 || selectedIndex >= pickerOptions.length - 1"
            @click="step(1)"
          >ถัดไป ›</button>
        </div>
        <span v-if="view === 'teacher' && teacherHours !== undefined" class="rounded-pill bg-bg-subtle px-3 py-1.5 text-sm text-text-secondary tabular-nums">
          ชั่วโมงสอนรวม <strong class="text-text-primary">{{ teacherHours }}</strong> ชม./สัปดาห์
        </span>
      </div>

      <TimetableGrid :result="result" :view="view" :id="selected" />

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="min-h-[44px] rounded-ctrl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @click="pdf(true)"
        >ดาวน์โหลด PDF ทั้งหมด</button>
        <button
          type="button"
          class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-4 py-2 text-sm font-semibold text-text-primary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @click="pdf(false)"
        >{{ currentViewMeta.pdfLabel }}</button>
      </div>

      <IssueList :issues="result.issues || []" />
    </template>
  </div>
</template>
