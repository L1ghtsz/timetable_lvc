<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from 'chart.js';
import { Bar } from 'vue-chartjs';
import { useRouter } from 'vue-router';
import { pollResult, isLostJob, forgetLastJob } from '../api.js';
import { goLost, pageHref } from '../nav.js';
import StageProgress from '../components/StageProgress.vue';
import IssueList from '../components/IssueList.vue';

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const props = defineProps({ id: { type: String, required: true } });
const router = useRouter();
const result = ref(null);
const error = ref('');
let poller = null;

const CARDS = [
  ['groups', 'กลุ่มเรียน'], ['teachers', 'ครู'], ['rooms', 'ห้อง'],
  ['courses', 'วิชา'], ['total_hours', 'ชั่วโมงเรียนรวม'], ['clashes', 'คาบชน (ต้องเป็น 0)'],
];
const PALETTE = ['#1D4ED8', '#0EA5E9', '#14B8A6', '#F59E0B', '#EF4444', '#8B5CF6'];

const dash = computed(() => result.value?.dashboard);
const names = (map, key) => map?.[key] ?? key;

const teacherChart = computed(() => {
  const load = dash.value?.teacher_load || [];
  const depts = [...new Set(load.map((t) => t.department))];
  return {
    labels: load.map((t) => names(result.value.teachers, t.teacher_id)),
    datasets: depts.map((d, i) => ({
      label: d,
      data: load.map((t) => (t.department === d ? t.hours : 0)),
      backgroundColor: PALETTE[i % PALETTE.length],
    })),
  };
});
const teacherOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } },
  plugins: { legend: { position: 'bottom' } },
};

const roomChart = computed(() => {
  const use = dash.value?.room_use || [];
  return {
    labels: use.map((r) => names(result.value.rooms, r.room_id)),
    datasets: [{ label: '% การใช้ห้อง', data: use.map((r) => r.percent), backgroundColor: PALETTE[0] }],
  };
});
const roomOptions = { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 } } };

const heat = computed(() =>
  Object.entries(dash.value?.group_day_hours || {}).map(([id, hours]) => ({ id, name: names(result.value.groups, id), hours })),
);
// Darker cell = more hours in that day (8 hours is full).
const heatStyle = (h) => {
  const a = Math.min(1, h / 8);
  return { background: `rgba(29, 78, 216, ${a})`, color: a > 0.5 ? '#fff' : '#0f172a' };
};

function handle(err) {
  if (isLostJob(err)) {
    forgetLastJob();
    goLost(router);
    return;
  }
  error.value = err.message;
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
      <h1 class="text-2xl font-bold">แดชบอร์ด</h1>
      <a :href="pageHref(`/jobs/${id}`)" class="rounded-md border border-border px-4 py-2 text-sm">กลับไปดูตาราง</a>
    </div>

    <p v-if="error" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-3 text-sm">{{ error }}</p>

    <template v-if="result">
      <StageProgress :status="result.status" :stage="result.stage" :stages="result.stages || []" />

      <template v-if="dash">
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div v-for="[key, label] in CARDS" :key="key" :data-testid="`card-${key}`" class="rounded-xl border border-border bg-white p-4">
            <div class="text-sm text-slate-500">{{ label }}</div>
            <div class="text-2xl font-bold">{{ dash.cards[key] }}</div>
          </div>
        </div>

        <div class="grid gap-4 lg:grid-cols-2">
          <section class="rounded-xl border border-border bg-white p-4">
            <h2 class="mb-2 font-bold">ภาระสอนรายสัปดาห์ของครู (ชม.)</h2>
            <div class="h-72"><Bar :data="teacherChart" :options="teacherOptions" /></div>
          </section>
          <section class="rounded-xl border border-border bg-white p-4">
            <h2 class="mb-2 font-bold">การใช้ห้อง (%)</h2>
            <div class="h-72"><Bar :data="roomChart" :options="roomOptions" /></div>
          </section>
        </div>

        <section class="rounded-xl border border-border bg-white p-4 overflow-x-auto">
          <h2 class="mb-2 font-bold">ชั่วโมงเรียนรายวันของแต่ละกลุ่ม</h2>
          <div class="min-w-[36rem] space-y-1 text-sm">
            <div class="grid gap-1" style="grid-template-columns: 14rem repeat(5, minmax(0, 1fr))">
              <div></div>
              <div v-for="d in result.days" :key="d" class="text-center font-bold">{{ d }}</div>
            </div>
            <div v-for="g in heat" :key="g.id" class="grid gap-1" style="grid-template-columns: 14rem repeat(5, minmax(0, 1fr))">
              <div class="truncate py-2">{{ g.name }}</div>
              <div v-for="(h, i) in g.hours" :key="i" class="rounded py-2 text-center" :style="heatStyle(h)">{{ h }}</div>
            </div>
          </div>
        </section>
      </template>

      <p v-else-if="result.status === 'infeasible' || result.status === 'error'" class="font-bold text-red-700">จัดตารางไม่ได้ ไม่มีข้อมูลแดชบอร์ด</p>
      <IssueList :issues="result.issues || []" />
    </template>
  </div>
</template>
