<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { pollResult, downloadFile, isLostJob, forgetLastJob, TERMINAL } from '../api.js';
import { goLost, pageHref } from '../nav.js';
import TimetableGrid from '../components/TimetableGrid.vue';
import StageProgress from '../components/StageProgress.vue';
import IssueList from '../components/IssueList.vue';

const props = defineProps({ id: { type: String, required: true } });
const router = useRouter();

const VIEWS = [
  { key: 'group', label: 'รายกลุ่มเรียน' },
  { key: 'teacher', label: 'รายครู' },
  { key: 'room', label: 'รายห้อง' },
];
const result = ref(null);
const view = ref('group');
const selected = ref('');
const error = ref('');
let poller = null;

const isDone = computed(() => ['optimal', 'feasible'].includes(result.value?.status));
const pickerOptions = computed(() => {
  const r = result.value;
  if (!r) return [];
  const map = view.value === 'group' ? r.groups : view.value === 'teacher' ? r.teachers : r.rooms;
  return Object.entries(map || {}).map(([id, name]) => ({ id, name }));
});
watch(pickerOptions, (opts) => {
  if (!opts.some((o) => o.id === selected.value)) selected.value = opts[0]?.id || '';
});
const teacherHours = computed(() => result.value?.teacher_load?.[selected.value]);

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
  poller = pollResult(props.id, (r) => (result.value = r));
  poller.done.catch(handle);
});
onUnmounted(() => poller?.stop());
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold">ตารางสอน</h1>
        <p v-if="result" class="text-sm text-slate-600">ภาคเรียนที่ {{ result.semester }}/{{ result.year }} · {{ result.college_name }}</p>
      </div>
      <a v-if="isDone" :href="pageHref(`/jobs/${id}/dashboard`)" class="rounded-md border border-border px-4 py-2 text-sm">ดูแดชบอร์ด</a>
    </div>

    <p v-if="error" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-3 text-sm">{{ error }}</p>

    <template v-if="result && !isDone">
      <StageProgress v-if="!TERMINAL.includes(result.status)" :status="result.status" :stage="result.stage" :stages="result.stages || []" />
      <div v-else class="space-y-2">
        <p class="font-bold text-red-700">{{ result.status === 'infeasible' ? 'จัดตารางไม่ได้ ตามสาเหตุด้านล่าง' : 'เกิดข้อผิดพลาดระหว่างจัดตาราง' }}</p>
        <IssueList :issues="result.issues || []" />
        <a :href="pageHref('/')" class="text-sm text-primary underline">กลับไปอัปโหลดข้อมูล</a>
      </div>
    </template>

    <template v-if="isDone">
      <div role="tablist" class="flex flex-wrap gap-2">
        <button v-for="v in VIEWS" :key="v.key" role="tab" type="button" :aria-selected="view === v.key" class="rounded-md border px-3 py-2 text-sm" :class="view === v.key ? 'border-primary bg-primary text-white' : 'border-border bg-white'" @click="view = v.key">
          {{ v.label }}
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <select v-model="selected" class="rounded-md border border-border bg-white px-3 py-2" :aria-label="'เลือกรายการ'">
          <option v-for="o in pickerOptions" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
        <span v-if="view === 'teacher' && teacherHours !== undefined" class="text-sm">ชั่วโมงสอนรวม {{ teacherHours }} ชม./สัปดาห์</span>
      </div>

      <TimetableGrid :result="result" :view="view" :id="selected" />

      <div class="flex flex-wrap gap-2">
        <button type="button" class="rounded-md bg-primary px-4 py-2 text-white" @click="pdf(true)">ดาวน์โหลด PDF ทั้งหมด</button>
        <button type="button" class="rounded-md border border-border px-4 py-2" @click="pdf(false)">ดาวน์โหลด PDF มุมมองนี้</button>
      </div>

      <IssueList :issues="result.issues || []" />
    </template>
  </div>
</template>
