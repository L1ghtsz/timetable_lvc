<script setup>
import { ref, computed, watch, onUnmounted } from 'vue';
import { CircleCheck } from 'lucide-vue-next';

const props = defineProps({
  status: { type: String, default: '' },
  stage: { type: String, default: '' },
  stages: { type: Array, default: () => [] },
  elapsedSec: { type: Number, default: null },
  timeLimit: { type: Number, default: null },
});

const STEPS = [
  { key: 'heuristic', label: '1. ร่างตารางเบื้องต้น', hint: 'วางวิชาหลักอย่างรวดเร็ว' },
  { key: 'cpsat', label: '2. ตรวจและจัดไม่ให้ชน', hint: 'เช็กครู ห้อง และเวลาไม่ให้ซ้อนกัน' },
  { key: 'ga', label: '3. ปรับตารางให้สมดุล', hint: 'เกลี่ยชั่วโมงสอนครูและกระจายวันเรียน' },
];
const HEADING = {
  queued: 'กำลังรอคิว',
  running: 'กำลังจัดตาราง',
  optimal: 'เสร็จสมบูรณ์',
  feasible: 'เสร็จสมบูรณ์',
  infeasible: 'จัดตารางไม่ได้',
  error: 'เกิดข้อผิดพลาด',
};
const STATE_TEXT = { done: 'เสร็จ', active: 'กำลังทำ', waiting: 'รอ' };

const liveElapsed = ref(0);
let baseElapsed = 0;
let baseAt = 0;
let ticker = null;

function stopTicker() {
  if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

function syncTicker() {
  stopTicker();
  if (props.status !== 'running') return;
  baseElapsed = typeof props.elapsedSec === 'number' && Number.isFinite(props.elapsedSec) && props.elapsedSec >= 0
    ? props.elapsedSec
    : 0;
  baseAt = Date.now();
  liveElapsed.value = baseElapsed;
  ticker = setInterval(() => {
    liveElapsed.value = baseElapsed + (Date.now() - baseAt) / 1000;
  }, 250);
}

watch(() => [props.status, props.elapsedSec], syncTicker, { immediate: true });
onUnmounted(stopTicker);

const isQueued = computed(() => props.status === 'queued');
const isRunning = computed(() => props.status === 'running');
const isDone = computed(() => props.status === 'optimal' || props.status === 'feasible');
const showProgressBar = computed(() => isQueued.value || isRunning.value || isDone.value);

const validTimeLimit = computed(() => (
  typeof props.timeLimit === 'number' && Number.isFinite(props.timeLimit) && props.timeLimit > 0
    ? props.timeLimit
    : 0
));

const percent = computed(() => {
  if (isDone.value) return 100;
  if (isQueued.value) return null;
  if (isRunning.value && validTimeLimit.value > 0) {
    return Math.min(95, Math.max(0, Math.round((liveElapsed.value / validTimeLimit.value) * 100)));
  }
  return null;
});

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  if (s < 60) return `${s} วินาที`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m} นาที ${rem} วินาที` : `${m} นาที`;
}

const timeSummary = computed(() => {
  if (isQueued.value) return 'กำลังรอคิวจัดตาราง…';
  if (isDone.value) return 'จัดตารางเสร็จแล้ว';
  if (!isRunning.value) return '';
  if (validTimeLimit.value > 0) {
    return `ผ่านไปแล้ว ${formatDuration(liveElapsed.value)} / สูงสุดประมาณ ${formatDuration(validTimeLimit.value)}`;
  }
  return `ผ่านไปแล้ว ${formatDuration(liveElapsed.value)}`;
});

const rows = computed(() => {
  const doneKeys = new Set(props.stages.map((s) => s.stage));
  // engine/cli.py records the last finished stage in `stage`, so fall back to the first unfinished step while running.
  const firstPending = STEPS.find((s) => !doneKeys.has(s.key))?.key;
  const activeKey = props.status === 'running'
    ? (props.stage && !doneKeys.has(props.stage) ? props.stage : firstPending)
    : '';
  return STEPS.map((step) => {
    const done = props.stages.find((s) => s.stage === step.key);
    let state = 'waiting';
    if (done) state = 'done';
    else if (activeKey === step.key) state = 'active';
    return { ...step, state, done };
  });
});

const statusLabel = computed(() => HEADING[props.status] || 'ยังไม่เริ่ม');
const badgeClass = computed(() => {
  if (props.status === 'optimal' || props.status === 'feasible') {
    return 'border-success-border bg-success-bg text-success';
  }
  if (props.status === 'infeasible' || props.status === 'error') {
    return 'border-error-border bg-error-bg text-error';
  }
  if (props.status === 'running' || props.status === 'queued') {
    return 'border-primary-border bg-primary-soft text-primary';
  }
  return 'border-border bg-bg-surface text-text-secondary';
});
</script>

<template>
  <section class="rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5" aria-live="polite">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-base font-bold text-text-primary">ขั้นตอนการจัดตาราง</h3>
      <span
        class="inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-xs font-semibold"
        :class="badgeClass"
      >
        <CircleCheck v-if="status === 'optimal' || status === 'feasible'" class="size-3.5" :stroke-width="2" aria-hidden="true" />
        <span>{{ statusLabel }}</span>
      </span>
    </div>

    <div v-if="showProgressBar" data-testid="solve-progress" class="mb-4 space-y-1.5">
      <div class="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span data-testid="solve-progress-time" class="font-medium text-text-secondary">{{ timeSummary }}</span>
        <span data-testid="solve-progress-pct" class="font-bold tabular-nums text-text-primary">
          {{ isQueued ? 'รอคิว' : percent !== null ? `${percent}%` : 'กำลังประมวลผล' }}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="ความคืบหน้าการจัดตาราง"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="percent !== null ? percent : undefined"
        :aria-valuetext="isQueued ? 'รอคิว' : percent !== null ? `${percent}%` : 'กำลังจัดตาราง'"
        class="progress-track h-2.5 w-full overflow-hidden rounded-pill bg-bg-subtle"
      >
        <div
          v-if="percent !== null"
          data-testid="solve-progress-fill"
          class="progress-fill h-full rounded-pill"
          :class="isDone ? 'bg-success' : 'bg-ink'"
          :style="{ width: `${percent}%` }"
        />
        <div
          v-else
          data-testid="solve-progress-indeterminate"
          class="progress-indeterminate h-full w-1/3 rounded-pill bg-ink/70"
        />
      </div>
    </div>

    <ol class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
      <li
        v-for="r in rows"
        :key="r.key"
        class="flex flex-col justify-between gap-2 rounded-tile border p-3 text-sm"
        :class="r.state === 'active' ? 'border-primary-border bg-primary-soft/50' : 'border-border/70 bg-bg-page'"
        :data-state="r.state"
      >
        <div>
          <strong class="block text-text-primary">{{ r.label }}</strong>
          <span class="mt-0.5 block text-xs text-text-secondary">{{ r.hint }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
          <span
            class="inline-flex rounded-pill px-2 py-0.5 font-semibold"
            :class="r.state === 'done' ? 'bg-success-bg text-success' : r.state === 'active' ? 'bg-primary text-white' : 'bg-bg-subtle text-text-muted'"
          >
            {{ STATE_TEXT[r.state] }}
          </span>
          <span v-if="r.done" class="text-text-secondary">{{ Number(r.done.seconds).toFixed(1) }} วินาที</span>
          <span
            v-if="r.done && r.key === 'cpsat'"
            class="font-semibold"
            :class="r.done.hard_violations === 0 && status !== 'infeasible' ? 'text-success' : 'text-error'"
          >
            · {{ status === 'infeasible' ? 'จัดตารางไม่ได้' : (r.done.hard_violations === 0 ? 'ไม่พบคาบชน' : `ผิดกฎ ${r.done.hard_violations} ข้อ`) }}
          </span>
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.progress-fill {
  transition: width 250ms linear;
}
.progress-indeterminate {
  animation: progress-slide 1.4s ease-in-out infinite;
}
@keyframes progress-slide {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(300%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .progress-fill {
    transition: none;
  }
  .progress-indeterminate {
    animation: none;
    width: 100%;
    opacity: 0.45;
  }
}
</style>
