<script setup>
import { computed } from 'vue';

const props = defineProps({
  result: { type: Object, required: true },
  view: { type: String, default: 'group' },
  id: { type: String, default: '' },
});

const DAY_STRIPE = {
  'จันทร์': 'var(--color-day-mon)',
  'อังคาร': 'var(--color-day-tue)',
  'พุธ': 'var(--color-day-wed)',
  'พฤหัสบดี': 'var(--color-day-thu)',
  'ศุกร์': 'var(--color-day-fri)',
};

const matches = (e) =>
  props.view === 'teacher' ? e.teacher_id === props.id : props.view === 'room' ? e.room_id === props.id : e.group_id === props.id;

function describe(e) {
  const r = props.result;
  const name = (map, key) => map?.[key] ?? key;
  const group = name(r.groups, e.group_id);
  const teacher = name(r.teachers, e.teacher_id);
  const sub = props.view === 'teacher' ? group : props.view === 'room' ? `${group} · ${teacher}` : teacher;
  return {
    title: `${name(r.courses, e.course_key)} (${e.course_key})`,
    sub,
    room: name(r.rooms, e.room_id),
    activity: !!e.is_activity,
  };
}

// One row per day. A block covers `length` teaching columns via colspan; lunch is its own column.
const rows = computed(() =>
  props.result.days.map((day) => {
    const starts = new Map(
      (props.result.entries || []).filter((e) => e.day === day && matches(e)).map((e) => [e.start_period, e]),
    );
    const cells = [];
    const covered = new Set();
    for (const p of props.result.periods) {
      if (p.type === 'lunch') {
        cells.push({ kind: 'lunch', key: 'lunch' });
        continue;
      }
      if (covered.has(p.period)) continue;
      const e = starts.get(p.period);
      if (e) {
        for (let i = 0; i < e.length; i++) covered.add(p.period + i);
        cells.push({ kind: 'block', key: p.period, span: e.length, ...describe(e) });
      } else {
        cells.push({ kind: 'empty', key: p.period });
      }
    }
    return { day, cells };
  }),
);
</script>

<template>
  <div class="space-y-2">
    <p class="inline-block rounded-pill bg-bg-subtle px-3 py-1 text-xs font-semibold text-text-secondary md:hidden">
      เลื่อนซ้าย–ขวาเพื่อดูคาบ 1–8
    </p>
    <div class="overflow-x-auto rounded-card border border-border bg-bg-surface shadow-card">
      <table class="timetable w-full min-w-[58rem] border-separate border-spacing-0 text-sm">
        <colgroup>
          <col class="w-[5.5rem]" />
          <col v-for="p in result.periods" :key="p.period ?? 'lunch'" :class="p.type === 'lunch' ? 'w-[3.5rem]' : ''" />
        </colgroup>
        <thead>
          <tr>
            <th class="corner-head sticky left-0 z-20 min-w-[5rem] shadow-[2px_0_4px_rgba(15,23,54,0.12)]">วัน</th>
            <template v-for="p in result.periods" :key="p.period ?? 'lunch'">
              <th v-if="p.type === 'lunch'" class="lunch-head whitespace-nowrap">
                <span class="block font-bold">พักเที่ยง</span>
                <small class="block text-xs font-normal text-white/80 tabular-nums">12–13</small>
              </th>
              <th v-else class="period-head whitespace-nowrap">
                <span class="block text-[16px] font-bold">คาบ {{ p.period }}</span>
                <small class="block text-[12px] font-normal text-white/80 tabular-nums">{{ p.start_time }}–{{ p.end_time }}</small>
              </th>
            </template>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.day">
            <th
              class="day-head sticky left-0 z-10 min-w-[5rem] whitespace-nowrap shadow-[2px_0_4px_rgba(15,23,54,0.08)]"
              :style="DAY_STRIPE[row.day] ? { boxShadow: `inset 6px 0 0 ${DAY_STRIPE[row.day]}, 2px 0 4px rgba(15,23,54,0.08)` } : undefined"
            >
              {{ row.day }}
            </th>
            <template v-for="(c, i) in row.cells" :key="i">
              <td v-if="c.kind === 'lunch'" class="cell-lunch">พักเที่ยง</td>
              <td v-else-if="c.kind === 'empty'" class="cell-empty">—</td>
              <td
                v-else
                :colspan="c.span"
                :data-span="c.span"
                class="cell-block"
                :class="{ 'cell-activity': c.activity }"
                :title="[c.title, c.sub, view !== 'room' ? c.room : ''].filter(Boolean).join('\n')"
              >
                <div v-if="c.activity" class="mb-1 inline-block rounded-pill bg-activity-badge-bg px-2 py-0.5 text-[11px] font-semibold text-activity-text">
                  กิจกรรม
                </div>
                <div class="line-clamp-2 font-bold leading-[1.35]" :class="c.activity ? 'text-activity-text' : 'text-text-primary'">{{ c.title }}</div>
                <div class="truncate text-xs leading-[1.4] text-text-secondary">{{ c.sub }}</div>
                <div v-if="view !== 'room'" class="truncate text-xs leading-[1.4] text-text-muted">{{ c.room }}</div>
              </td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
