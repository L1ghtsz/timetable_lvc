<script setup>
defineProps({ issues: { type: Array, default: () => [] } });

const TABLES = {
  courses: 'รายวิชา',
  course_rooms: 'ห้องที่วิชาใช้ได้',
  rooms: 'ห้องเรียน',
  student_groups: 'กลุ่มเรียน',
  study_plans: 'แผนการเรียน',
  teachers: 'ครู',
  teacher_courses: 'ครูกับวิชาที่สอนได้',
  teacher_locks: 'การล็อกครู',
  settings: 'การตั้งค่า',
};
const LEVEL = { error: 'ต้องแก้ก่อน', warning: 'คำเตือน' };

function where(i) {
  const table = TABLES[i.table] || 'ข้อมูล';
  return i.row ? `${table} แถวที่ ${i.row}` : table;
}
</script>

<template>
  <ul v-if="issues.length" class="space-y-2">
    <li
      v-for="(i, n) in issues"
      :key="n"
      class="rounded-ctrl border border-l-4 p-3 text-sm"
      :class="i.level === 'error' ? 'border-error-border border-l-error bg-error-bg text-text-primary' : 'border-warning-border border-l-warning bg-warning-bg text-text-primary'"
    >
      <strong :class="i.level === 'error' ? 'text-error' : 'text-warning'">{{ LEVEL[i.level] || 'แจ้งเตือน' }}</strong>
      <span class="text-text-secondary"> · {{ where(i) }}</span><br />{{ i.message }}
    </li>
  </ul>
</template>
