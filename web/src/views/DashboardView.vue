<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from 'chart.js';
import { Bar } from 'vue-chartjs';
import { useRouter } from 'vue-router';
import { pollResult, isMock, isLostJob, setLastJob, syncLastJob, forgetLastJob } from '../api.js';
import { goLost, pageHref } from '../nav.js';
import StageProgress from '../components/StageProgress.vue';
import IssueList from '../components/IssueList.vue';

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);
ChartJS.defaults.font.family = '"Sarabun", "Noto Sans Thai", "Leelawadee UI", sans-serif';

const props = defineProps({ id: { type: String, default: '' } });
const router = useRouter();
const activeId = ref('');
const result = ref(null);
const error = ref('');
const expiredNote = ref(false);
let poller = null;

const CARDS = [
  ['groups', 'กลุ่มเรียน', 'กลุ่ม ปวช.'], ['teachers', 'ครูผู้สอน', 'คน'], ['rooms', 'ห้อง / โรงฝึก', 'ห้องและพื้นที่'],
  ['courses', 'รายวิชา', 'วิชาที่เปิดสอน'], ['total_hours', 'ชั่วโมงรวม', 'ชม./สัปดาห์'],
];

// Hex values mirror the --color-dept-* and --color-room-* / --color-heat-* tokens in style.css.
const DEPT_COLOR = {
  'สามัญสัมพันธ์': '#2563EB',
  'ช่างยนต์': '#D97706',
  'ช่างไฟฟ้า': '#0284C7',
  'เทคนิคพื้นฐาน': '#6D28D9',
  'เทคโนโลยีธุรกิจดิจิทัล': '#0D9488',
};
const FALLBACK = ['#4F46E5', '#DB2777', '#059669', '#EA580C', '#475569'];
const DAY_SHORT = { 'จันทร์': 'จ.', 'อังคาร': 'อ.', 'พุธ': 'พ.', 'พฤหัสบดี': 'พฤ.', 'ศุกร์': 'ศ.' };

const dash = computed(() => result.value?.dashboard);
const names = (map, key) => map?.[key] ?? key;

// Grouped contiguously by department, hours descending within each department.
const sortedLoad = computed(() =>
  [...(dash.value?.teacher_load || [])].sort((a, b) =>
    a.department.localeCompare(b.department) || b.hours - a.hours),
);
const departments = computed(() => [...new Set(sortedLoad.value.map((t) => t.department))]);
const deptColor = (d) => DEPT_COLOR[d] ?? FALLBACK[departments.value.indexOf(d) % FALLBACK.length];

const shortLabel = (text, max = 18) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const teacherLabels = computed(() => sortedLoad.value.map((t) => names(result.value.teachers, t.teacher_id)));
const teacherChart = computed(() => ({
  labels: teacherLabels.value,
  datasets: departments.value.map((d) => ({
    label: d,
    data: sortedLoad.value.map((t) => (t.department === d ? t.hours : 0)),
    backgroundColor: deptColor(d),
    borderRadius: 6,
    maxBarThickness: 56,
  })),
}));
// Only scroll horizontally when there are many teachers; otherwise fit 100% of the card at 375px and 1280px.
const teacherChartMinWidth = computed(() => (sortedLoad.value.length > 10 ? sortedLoad.value.length * 44 : 0));
const teacherOptions = {
  responsive: true,
  maintainAspectRatio: false,
  layout: { padding: { top: 4, right: 8, bottom: 8, left: 4 } },
  scales: {
    x: {
      stacked: true,
      grid: { display: false },
      ticks: {
        autoSkip: false,
        minRotation: 0,
        maxRotation: 45,
        padding: 6,
        font: { size: 12 },
        callback(_val, idx) {
          return shortLabel(teacherLabels.value[idx] || '', 14);
        },
      },
    },
    y: {
      stacked: true,
      beginAtZero: true,
      grid: { color: '#F3F4F6' },
      title: { display: true, text: 'ชั่วโมง / สัปดาห์' },
    },
  },
  plugins: {
    legend: {
      position: 'bottom',
      labels: { boxWidth: 12, padding: 14, font: { size: 12 } },
    },
    tooltip: {
      callbacks: {
        title: (items) => teacherLabels.value[items[0].dataIndex] || '',
        afterBody: (items) => {
          const t = sortedLoad.value[items[0].dataIndex];
          const days = result.value.days.map((d, i) => `${DAY_SHORT[d] ?? d} ${t.per_day[i]}`);
          return [`รายวัน: ${days.join(' | ')} ชม.`];
        },
      },
    },
  },
};

// Tiers from the spec: >= 75% dense, 40-74.9% balanced, < 40% mostly free.
const roomColor = (p) => (p >= 75 ? '#B45309' : p >= 40 ? '#1D4ED8' : '#64748B');
const roomSorted = computed(() => [...(dash.value?.room_use || [])].sort((a, b) => b.percent - a.percent));
const roomLabels = computed(() => roomSorted.value.map((r) => names(result.value.rooms, r.room_id)));
const roomChart = computed(() => ({
  labels: roomLabels.value,
  datasets: [{ label: '% การใช้ห้อง', data: roomSorted.value.map((r) => r.percent), backgroundColor: roomSorted.value.map((r) => roomColor(r.percent)) }],
}));
const roomOptions = {
  responsive: true,
  maintainAspectRatio: false,
  indexAxis: 'y',
  scales: {
    x: { beginAtZero: true, max: 100 },
    y: {
      ticks: {
        autoSkip: false,
        font: { size: 11 },
        callback(_val, idx) {
          return shortLabel(roomLabels.value[idx] || '');
        },
      },
    },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        title: (items) => roomLabels.value[items[0].dataIndex] || '',
      },
    },
  },
};
const roomAvg = computed(() => {
  const use = roomSorted.value;
  return use.length ? (use.reduce((s, r) => s + r.percent, 0) / use.length).toFixed(1) : '0.0';
});

const roomTiers = computed(() => {
  const use = roomSorted.value;
  const total = use.length || 1;
  const high = use.filter((r) => r.percent >= 75).length;
  const mid = use.filter((r) => r.percent >= 40 && r.percent < 75).length;
  const low = use.filter((r) => r.percent < 40).length;
  return [
    { key: 'high', label: 'หนาแน่น (≥ 75%)', count: high, pct: (high / total) * 100, dot: 'bg-room-high' },
    { key: 'mid', label: 'สมดุล (40–74%)', count: mid, pct: (mid / total) * 100, dot: 'bg-room-mid' },
    { key: 'low', label: 'ว่างมาก (< 40%)', count: low, pct: (low / total) * 100, dot: 'bg-room-low' },
  ];
});

const roomChartHeight = computed(() => Math.max(340, roomSorted.value.length * 28));

const heat = computed(() =>
  Object.entries(dash.value?.group_day_hours || {}).map(([id, hours]) => ({
    id,
    name: names(result.value.groups, id),
    hours,
    total: hours.reduce((s, h) => s + h, 0),
    spread: Math.max(...hours) - Math.min(...hours),
  })),
);
// Spec's 5-step heat scale: 0, 1-3, 4-5, 6-7, 8 hours.
const heatClass = (h) => {
  if (h === 0) return 'bg-heat-0 text-text-muted border border-border';
  if (h <= 3) return 'bg-heat-1 text-[#1E3A8A]';
  if (h <= 5) return 'bg-heat-2 text-text-primary';
  if (h <= 7) return 'bg-heat-3 text-white';
  return 'bg-heat-4 text-white';
};
const balanceLabel = (spread) => (spread <= 1 ? 'สม่ำเสมอ' : spread <= 2 ? 'ใกล้เคียง' : `ต่าง ${spread}`);
const balanceClass = (spread) => (spread <= 2 ? 'text-success' : 'text-warning bg-warning-bg rounded px-1');

const isSuccess = computed(() => ['optimal', 'feasible'].includes(result.value?.status));
const isCannotSchedule = computed(() => result.value?.status === 'infeasible' || result.value?.status === 'error');
const isNotStarted = computed(() => result.value?.status === 'not_started');

function handle(err) {
  if (isLostJob(err)) {
    forgetLastJob();
    result.value = null;
    activeId.value = '';
    if (props.id) {
      goLost(router);
    } else {
      expiredNote.value = true;
    }
    return;
  }
  error.value = err.message;
}

function load(targetId) {
  poller?.stop();
  result.value = null;
  error.value = '';
  expiredNote.value = false;
  activeId.value = targetId || '';
  if (!activeId.value) return;
  setLastJob(activeId.value);
  poller = pollResult(activeId.value, (r) => (result.value = r));
  poller.done.catch(handle);
}

onMounted(() => {
  const initial = props.id || syncLastJob() || (isMock() ? 'mock' : '');
  load(initial);
});
watch(() => props.id, (nextId) => {
  load(nextId || syncLastJob() || (isMock() ? 'mock' : ''));
});
onUnmounted(() => poller?.stop());
</script>

<template>
  <div class="space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold leading-[1.35] text-text-primary">แดชบอร์ดสรุปผลการจัดตารางสอน</h1>
        <p v-if="result?.college_name" class="text-sm text-text-muted">
          {{ result.college_name }} · ภาคเรียนที่ {{ result.semester }}/{{ result.year }}
          <span v-if="result.stages">· ใช้เวลารวม <span class="tabular-nums">{{ result.stages.reduce((s, x) => s + x.seconds, 0).toFixed(1) }}</span> วินาที</span>
        </p>
      </div>
      <a v-if="activeId && isSuccess" :href="pageHref(`/jobs/${activeId}`)" class="inline-flex min-h-[44px] items-center rounded-ctrl border border-border-strong bg-bg-surface px-4 py-2 text-sm font-semibold text-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">ดูตารางสอน</a>
    </header>

    <p v-if="error" role="alert" class="rounded-ctrl border border-error-border bg-error-bg p-3 text-sm text-error">{{ error }}</p>

    <section
      v-if="!activeId || isNotStarted"
      data-testid="dashboard-empty"
      class="flex flex-col items-center justify-center rounded-card border border-border bg-bg-surface px-6 py-10 text-center shadow-card sm:p-12"
    >
      <div class="mb-4 flex size-12 items-center justify-center rounded-full bg-bg-subtle text-text-secondary" aria-hidden="true">
        <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </div>
      <p v-if="expiredNote" class="mb-3 rounded-ctrl border border-warning-border bg-warning-bg px-3 py-1.5 text-sm text-warning">
        งานจัดตารางเดิมหมดอายุแล้ว กรุณาอัปโหลดข้อมูลใหม่
      </p>
      <h2 class="text-xl font-bold text-text-primary">
        {{ isNotStarted ? 'อัปโหลดข้อมูลแล้ว แต่ยังไม่ได้เริ่มจัดตาราง' : 'ยังไม่มีตารางสอนในระบบ' }}
      </h2>
      <p class="mt-2 max-w-md text-sm leading-relaxed text-text-secondary">
        {{ isNotStarted
          ? 'กลับไปหน้าอัปโหลดเพื่อตรวจสรุปข้อมูลและกดปุ่มจัดตาราง'
          : 'อัปโหลดไฟล์ข้อมูลวิทยาลัย (.zip หรือ .xlsx) เพื่อตรวจสอบข้อมูลและจัดตารางสอนอัตโนมัติ' }}
      </p>
      <RouterLink
        :to="{ path: '/upload', query: isMock() ? { mock: '1' } : {} }"
        class="mt-6 inline-flex min-h-[44px] items-center rounded-ctrl bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {{ isNotStarted ? 'ไปหน้าจัดตาราง' : 'อัปโหลดข้อมูลเพื่อเริ่ม' }}
      </RouterLink>
    </section>

    <template v-else-if="result">
      <div v-if="isSuccess && dash" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div
          v-for="[key, label, sub] in CARDS"
          :key="key"
          :data-testid="`card-${key}`"
          class="rounded-card border border-border bg-bg-surface p-4 shadow-card"
        >
          <div class="text-xs font-medium text-text-secondary">{{ label }}</div>
          <div class="mt-1 text-3xl font-bold leading-tight tracking-tight tabular-nums text-text-primary">{{ dash.cards[key] }}</div>
          <div class="mt-1 text-xs text-text-muted">{{ sub }}</div>
        </div>
        <div
          data-testid="card-clashes"
          class="rounded-card border p-4 shadow-card"
          :class="dash.cards.clashes === 0 ? 'border-success-border bg-success-bg' : 'border-error-border bg-error-bg'"
        >
          <div class="flex flex-wrap items-center justify-between gap-1">
            <span class="whitespace-nowrap text-xs font-medium text-text-secondary">คาบชน</span>
            <span
              class="inline-flex items-center whitespace-nowrap rounded-pill border px-1.5 py-0.5 text-[10px] font-semibold"
              :class="dash.cards.clashes === 0 ? 'border-success-border bg-bg-surface text-success' : 'border-error-border bg-bg-surface text-error'"
            >
              {{ dash.cards.clashes === 0 ? '✓ ผ่านกฎครบ' : 'พบข้อขัดแย้ง' }}
            </span>
          </div>
          <div class="mt-1 text-3xl font-bold leading-tight tracking-tight tabular-nums" :class="dash.cards.clashes === 0 ? 'text-success' : 'text-error'">{{ dash.cards.clashes }}</div>
          <div class="mt-1 text-xs" :class="dash.cards.clashes === 0 ? 'text-success' : 'text-error'">
            {{ dash.cards.clashes === 0 ? 'ผ่านกฎบังคับครบ' : 'ต้องตรวจสอบ' }}
          </div>
        </div>
      </div>

      <StageProgress :status="result.status" :stage="result.stage" :stages="result.stages || []" />

      <section
        v-if="isCannotSchedule"
        data-testid="dashboard-infeasible"
        class="rounded-card border border-error-border bg-error-bg p-5 shadow-card"
      >
        <h2 class="text-lg font-bold text-error">
          {{ result.status === 'infeasible' ? 'ไม่สามารถจัดตารางให้ตรงตามเงื่อนไขทั้งหมดได้' : 'เกิดข้อผิดพลาด' }}
        </h2>
        <p class="mt-1 text-sm leading-relaxed text-text-secondary">
          {{ result.status === 'infeasible'
            ? 'ระบบตรวจสอบพบเงื่อนไขที่ขัดแย้งกันในข้อมูลนำเข้า จึงไม่สร้างตารางที่มีคาบชน กรุณาตรวจสอบและแก้ไขตามรายการด้านล่าง'
            : 'เกิดข้อผิดพลาดระหว่างจัดตาราง กรุณาตรวจสอบรายละเอียดด้านล่างหรือลองจัดตารางใหม่อีกครั้ง' }}
        </p>
        <a :href="pageHref('/upload')" class="mt-4 inline-flex min-h-[44px] items-center rounded-ctrl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover sm:min-h-[38px]">แก้ไขไฟล์และอัปโหลดใหม่</a>
      </section>

      <template v-else-if="isSuccess && dash">
        <section class="min-w-0 rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
          <div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 class="text-base font-bold text-text-primary">ภาระสอนรายสัปดาห์ของครู แยกตามแผนกวิชา</h2>
              <p class="mt-0.5 text-xs text-text-muted">เรียงตามแผนก แล้วตามชั่วโมงจากมากไปน้อย · ชี้แท่งกราฟเพื่อดูชั่วโมงรายวัน</p>
            </div>
            <span class="inline-flex items-center rounded-pill border border-border bg-bg-surface px-2.5 py-0.5 text-xs font-semibold text-text-secondary tabular-nums">
              {{ sortedLoad.length }} คน
            </span>
          </div>
          <div class="overflow-x-auto">
            <div
              data-testid="teacher-chart-wrap"
              class="relative h-[360px] w-full"
              :style="teacherChartMinWidth ? { minWidth: `${teacherChartMinWidth}px` } : undefined"
            ><Bar :data="teacherChart" :options="teacherOptions" /></div>
          </div>
        </section>

        <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section class="min-w-0 rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5 lg:col-span-5">
            <div class="mb-2 flex items-center justify-between gap-2">
              <h2 class="text-base font-bold text-text-primary">อัตราการใช้ห้องเรียนและโรงฝึกงาน (%)</h2>
              <span class="inline-flex shrink-0 items-center rounded-pill border border-border bg-bg-surface px-2.5 py-0.5 text-xs font-semibold text-text-secondary tabular-nums">
                เฉลี่ย {{ roomAvg }}%
              </span>
            </div>
            <p class="text-xs text-text-muted">คำนวณจากชั่วโมงใช้งานจริงเทียบกับ 40 คาบต่อสัปดาห์</p>

            <div class="my-3 flex h-2.5 w-full gap-1 overflow-hidden rounded-pill bg-bg-subtle" aria-hidden="true">
              <div
                v-for="t in roomTiers.filter((x) => x.count > 0)"
                :key="t.key"
                :class="t.dot"
                :style="{ width: `${t.pct}%` }"
                class="h-full rounded-pill"
              />
            </div>
            <ul class="mb-4 space-y-1.5 text-xs text-text-secondary">
              <li v-for="t in roomTiers" :key="t.key" class="flex items-center justify-between">
                <span class="flex items-center gap-1.5">
                  <span class="inline-block size-2.5 rounded-full" :class="t.dot" />
                  {{ t.label }}
                </span>
                <span class="font-semibold tabular-nums text-text-primary">{{ t.count }} ห้อง</span>
              </li>
            </ul>

            <div class="relative w-full" :style="{ height: `${roomChartHeight}px` }"><Bar :data="roomChart" :options="roomOptions" /></div>
          </section>

          <section class="min-w-0 overflow-x-auto rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5 lg:col-span-7">
            <div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 class="text-base font-bold text-text-primary">ชั่วโมงเรียนรายวันของแต่ละกลุ่มเรียน</h2>
                <p class="mt-0.5 text-xs text-text-muted">ตรวจความสม่ำเสมอตลอดสัปดาห์ · สีเข้ม = ชั่วโมงมาก</p>
              </div>
              <span class="inline-flex items-center rounded-pill border border-border bg-bg-surface px-2.5 py-0.5 text-xs font-semibold text-text-secondary tabular-nums">
                {{ heat.length }} กลุ่ม
              </span>
            </div>
            <div class="text-sm">
              <div class="grid items-center gap-1" style="grid-template-columns: minmax(84px,1.8fr) repeat(5, minmax(30px,1fr)) minmax(44px,0.9fr)">
                <div class="font-semibold text-text-secondary">กลุ่มเรียน</div>
                <div v-for="d in result.days" :key="d" class="text-center font-semibold text-text-secondary">{{ DAY_SHORT[d] ?? d }}</div>
                <div class="text-center font-semibold text-text-secondary">รวม</div>
              </div>
              <div
                v-for="g in heat"
                :key="g.id"
                class="mt-1.5 grid items-center gap-1 rounded-ctrl hover:bg-bg-subtle"
                style="grid-template-columns: minmax(84px,1.8fr) repeat(5, minmax(30px,1fr)) minmax(44px,0.9fr)"
              >
                <div class="py-1">
                  <div class="font-semibold text-text-primary">{{ g.name }}</div>
                  <div class="text-xs text-text-muted tabular-nums">{{ g.id }}</div>
                </div>
                <div
                  v-for="(h, i) in g.hours"
                  :key="i"
                  class="flex h-9 items-center justify-center rounded-md text-center font-semibold tabular-nums"
                  :class="heatClass(h)"
                >{{ h }}</div>
                <div class="text-center">
                  <div class="font-semibold tabular-nums">{{ g.total }} ชม.</div>
                  <div class="text-xs font-semibold" :class="balanceClass(g.spread)">{{ balanceLabel(g.spread) }}</div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </template>

      <IssueList :issues="result.issues || []" />
    </template>
  </div>
</template>
