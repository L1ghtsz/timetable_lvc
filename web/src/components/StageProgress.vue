<script setup>
import { computed } from 'vue';

const props = defineProps({
  status: { type: String, default: '' },
  stage: { type: String, default: '' },
  stages: { type: Array, default: () => [] },
});

const STEPS = [
  { key: 'heuristic', label: 'จัดร่างเริ่มต้น', hint: 'วางตารางคร่าว ๆ อย่างรวดเร็ว' },
  { key: 'cpsat', label: 'ตรวจกฎและจัดตาราง (CP-SAT)', hint: 'ตรวจกฎบังคับทุกข้อ' },
  { key: 'ga', label: 'ปรับให้ดีขึ้น (GA)', hint: 'เกลี่ยภาระครูและกระจายเวลาเรียน' },
];
const HEADING = { queued: 'กำลังรอคิว', running: 'กำลังจัดตาราง', optimal: 'จัดตารางเสร็จแล้ว', feasible: 'จัดตารางเสร็จแล้ว', infeasible: 'จัดตารางไม่ได้', error: 'เกิดข้อผิดพลาด' };
const STATE_TEXT = { done: 'เสร็จ', active: 'กำลังทำ', waiting: 'รอ' };

const rows = computed(() =>
  STEPS.map((step) => {
    const done = props.stages.find((s) => s.stage === step.key);
    let state = 'waiting';
    if (done) state = 'done';
    else if (props.stage === step.key && props.status === 'running') state = 'active';
    return { ...step, state, done };
  }),
);
const heading = computed(() => HEADING[props.status] || 'ยังไม่เริ่ม');
</script>

<template>
  <section class="rounded-xl border border-border bg-white p-4" aria-live="polite">
    <h3 class="font-bold">{{ heading }}</h3>
    <ol class="mt-3 space-y-2">
      <li v-for="r in rows" :key="r.key" class="flex justify-between gap-3 text-sm" :data-state="r.state">
        <span><strong>{{ r.label }}</strong> <span class="text-slate-500">{{ r.hint }}</span></span>
        <span class="whitespace-nowrap">
          {{ STATE_TEXT[r.state] }}<template v-if="r.done"> · {{ Number(r.done.seconds).toFixed(1) }} วินาที · ผิดกฎ {{ r.done.hard_violations }} ข้อ</template>
        </span>
      </li>
    </ol>
  </section>
</template>
