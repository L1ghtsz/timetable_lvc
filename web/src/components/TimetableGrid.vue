<script setup>
import { computed } from 'vue';

const props = defineProps({
  result: { type: Object, required: true },
  view: { type: String, default: 'group' },
  id: { type: String, default: '' },
});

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
  <div class="overflow-x-auto">
    <table class="timetable w-full min-w-[56rem] border-collapse text-sm">
      <thead>
        <tr>
          <th class="day-head">วัน</th>
          <template v-for="p in result.periods" :key="p.period ?? 'lunch'">
            <th v-if="p.type === 'lunch'" class="lunch-head">พักเที่ยง<br /><small>{{ p.start_time }}–{{ p.end_time }}</small></th>
            <th v-else>คาบ {{ p.period }}<br /><small>{{ p.start_time }}–{{ p.end_time }}</small></th>
          </template>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.day">
          <th class="day-head">{{ row.day }}</th>
          <template v-for="(c, i) in row.cells" :key="i">
            <td v-if="c.kind === 'lunch'" class="cell-lunch"></td>
            <td v-else-if="c.kind === 'empty'" class="cell-empty">—</td>
            <td v-else :colspan="c.span" :data-span="c.span" class="cell-block" :class="{ 'cell-activity': c.activity }">
              <div class="font-bold">{{ c.title }}</div>
              <div>{{ c.sub }}</div>
              <div class="text-slate-500">{{ c.room }}</div>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>
