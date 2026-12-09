<script setup>
import { computed } from 'vue';

const props = defineProps({
  status: { type: String, default: '' },
  stage: { type: String, default: '' },
  stages: { type: Array, default: () => [] },
});

const STEPS = [
  { key: 'heuristic', label: '1. ร่างตารางเบื้องต้น', hint: 'วางวิชาหลักอย่างรวดเร็ว' },
  { key: 'cpsat', label: '2. ตรวจและจัดไม่ให้ชน', hint: 'เช็กครู ห้อง และเวลาไม่ให้ซ้อนกัน' },
  { key: 'ga', label: '3. ปรับตารางให้สมดุล', hint: 'เกลี่ยชั่วโมงสอนครูและกระจายวันเรียน' },
];
const HEADING = {
  queued: 'กำลังรอคิว',
  running: 'กำลังจัดตาราง',
  optimal: 'จัดตารางเสร็จแล้ว',
  feasible: 'จัดตารางเสร็จแล้ว',
  infeasible: 'จัดตารางไม่ได้',
  error: 'เกิดข้อผิดพลาด',
};
const STATE_TEXT = { done: 'เสร็จ', active: 'กำลังทำ', waiting: 'รอ' };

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
const heading = computed(() => HEADING[props.status] || 'ยังไม่เริ่ม');
</script>

<template>
  <section class="rounded-card border border-border bg-bg-surface p-4 shadow-card" aria-live="polite">
    <h3 class="font-bold text-text-primary">{{ heading }}</h3>
    <ol class="mt-3 space-y-2.5">
      <li
        v-for="r in rows"
        :key="r.key"
        class="flex flex-col gap-1 border-b border-border/60 pb-2 text-sm last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
        :data-state="r.state"
      >
        <div>
          <strong class="text-text-primary">{{ r.label }}</strong>
          <span class="ml-1.5 text-text-secondary">{{ r.hint }}</span>
        </div>
        <span class="whitespace-nowrap tabular-nums" :class="r.state === 'active' ? 'font-semibold text-primary' : 'text-text-secondary'">
          {{ STATE_TEXT[r.state] }}<template v-if="r.done"> · {{ Number(r.done.seconds).toFixed(1) }} วินาที</template><template v-if="r.done && r.key === 'cpsat'">
            · <span :class="r.done.hard_violations === 0 && status !== 'infeasible' ? 'font-semibold text-success' : 'font-semibold text-error'">{{ status === 'infeasible' ? 'จัดตารางไม่ได้' : (r.done.hard_violations === 0 ? 'ไม่พบคาบชน' : `ผิดกฎ ${r.done.hard_violations} ข้อ`) }}</span>
          </template>
        </span>
      </li>
    </ol>
  </section>
</template>
