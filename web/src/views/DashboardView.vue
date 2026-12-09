<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from 'chart.js';
import { Bar } from 'vue-chartjs';
import { useRouter, useRoute } from 'vue-router';
import {
  Upload, ClipboardCheck, CalendarCog, CalendarDays, FileDown, CircleCheck,
  CircleX, Info, X, Loader2, Users, GraduationCap, DoorOpen, BookOpen, Clock,
} from 'lucide-vue-next';
import { pollResult, isMock, isLostJob, setLastJob, syncLastJob, forgetLastJob, downloadFile, getJobData, startSolve } from '../api.js';
import { goLost, filterTimetableItems, exportAllPdfUrl } from '../nav.js';
import { TABLE_ORDER, filterEntries } from '../dataRules.js';
import { nextStep, deriveJobState } from '../nextStep.js';
import { updateJobCounts, updateJobResult, clearJobMeta } from '../jobStore.js';
import { useToast } from '../toast.js';
import StageProgress from '../components/StageProgress.vue';
import IssueList from '../components/IssueList.vue';
import TimetableGrid from '../components/TimetableGrid.vue';
import DownloadAllDialog from '../components/DownloadAllDialog.vue';

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);
ChartJS.defaults.font.family = '"IBM Plex Sans Thai", Sarabun, system-ui, sans-serif';

const props = defineProps({ id: { type: String, default: '' } });
const router = useRouter();
const route = useRoute();
const toast = useToast();
const activeId = ref('');
const result = ref(null);
const dataTables = ref({});
const error = ref('');
const expiredNote = ref(false);
const lookupView = ref(['group', 'room', 'teacher'].includes(route.query.view) ? route.query.view : 'group');
const lookupKey = ref(String(route.query.key || ''));
const confirmDownloadAll = ref(false);
let poller = null;

const LOOKUP_TABLES = { group: 'student_groups', teacher: 'teachers', room: 'rooms' };
const TABLE_ID_COLUMNS = { student_groups: 'รหัสกลุ่มเรียน', teachers: 'รหัสครู', rooms: 'รหัสห้อง', courses: 'คีย์รายวิชา' };
const SUMMARY_TOPICS = [
  { key: 'groups', label: 'กลุ่มเรียน', map: 'groups', table: 'student_groups', icon: Users },
  { key: 'teachers', label: 'ครูผู้สอน', map: 'teachers', table: 'teachers', icon: GraduationCap },
  { key: 'rooms', label: 'ห้อง / โรงฝึก', map: 'rooms', table: 'rooms', icon: DoorOpen },
  { key: 'courses', label: 'รายวิชา', map: 'courses', table: 'courses', icon: BookOpen },
  { key: 'total_hours', label: 'ชั่วโมงสอน', map: '', table: '', icon: Clock },
];

// Hex values mirror the --color-dept-* and --color-room-* / --color-heat-* tokens in style.css.
const DEPT_COLOR = {
  'สามัญสัมพันธ์': '#2563EB',
  'ช่างยนต์': '#6B7A3C',
  'ช่างไฟฟ้า': '#3A7CA5',
  'เทคนิคพื้นฐาน': '#6D28D9',
  'เทคโนโลยีธุรกิจดิจิทัล': '#0D9488',
};
const FALLBACK = ['#4F46E5', '#DB2777', '#059669', '#7C5CAA', '#475569'];
const DAY_SHORT = { 'จันทร์': 'จ.', 'อังคาร': 'อ.', 'พุธ': 'พ.', 'พฤหัสบดี': 'พฤ.', 'ศุกร์': 'ศ.' };

const dash = computed(() => result.value?.dashboard);
const names = (map, key) => map?.[key] ?? key;
const groupRows = computed(() => dataTables.value.student_groups || []);
const deptOptions = computed(() => [...new Set(groupRows.value.map((row) => String(row?.['สาขาวิชา'] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')));
const levelOptions = computed(() => [...new Set(groupRows.value.map((row) => String(row?.['ชั้นปี ปวช.'] ?? '').trim()).filter(Boolean))].sort((a, b) => Number(a) - Number(b)));
const homeFilters = computed(() => ({
  dept: typeof route.query.f_dept === 'string' && deptOptions.value.includes(route.query.f_dept) ? route.query.f_dept : '',
  level: typeof route.query.f_level === 'string' && levelOptions.value.includes(route.query.f_level) ? route.query.f_level : '',
}));
const homeFilterActive = computed(() => Boolean(homeFilters.value.dept || homeFilters.value.level));
const matchingGroups = computed(() => groupRows.value.filter((row) =>
  (!homeFilters.value.dept || String(row?.['สาขาวิชา'] ?? '').trim() === homeFilters.value.dept) &&
  (!homeFilters.value.level || String(row?.['ชั้นปี ปวช.'] ?? '').trim() === homeFilters.value.level)));
const filteredEntries = computed(() => filterEntries(result.value?.entries || [], groupRows.value, homeFilters.value));
const noFilteredGroups = computed(() => homeFilterActive.value && (matchingGroups.value.length === 0 || filteredEntries.value.length === 0));
const chartDash = computed(() => {
  if (!dash.value || !homeFilterActive.value) return dash.value;
  const entries = filteredEntries.value;
  const hoursBy = (field) => new Map(entries.reduce((map, entry) => {
    const id = entry[field];
    if (id) map.set(id, (map.get(id) || 0) + (Number(entry.length) || 0));
    return map;
  }, new Map()));
  const teacherRows = new Map((dataTables.value.teachers || []).map((row) => [row['รหัสครู'], row]));
  const teacherHours = hoursBy('teacher_id');
  const dayIndex = new Map((result.value.days || []).map((day, index) => [day, index]));
  const perDay = new Map();
  const groupDays = {};
  for (const entry of entries) {
    const idx = dayIndex.get(entry.day);
    if (idx === undefined) continue;
    const teacherDays = perDay.get(entry.teacher_id) || Array(dayIndex.size).fill(0);
    teacherDays[idx] += Number(entry.length) || 0;
    perDay.set(entry.teacher_id, teacherDays);
    const groupDaysForId = groupDays[entry.group_id] || Array(dayIndex.size).fill(0);
    groupDaysForId[idx] += Number(entry.length) || 0;
    groupDays[entry.group_id] = groupDaysForId;
  }
  const roomHours = hoursBy('room_id');
  const groupIds = new Set(entries.map((entry) => entry.group_id).filter(Boolean));
  const courseIds = new Set(entries.map((entry) => entry.course_key).filter(Boolean));
  const totalHours = entries.reduce((sum, entry) => sum + (Number(entry.length) || 0), 0);
  return {
    cards: { groups: groupIds.size, teachers: teacherHours.size, rooms: roomHours.size, courses: courseIds.size, total_hours: totalHours, clashes: dash.value.cards?.clashes ?? 0 },
    teacher_load: [...teacherHours].map(([teacher_id, hours]) => ({
      teacher_id,
      department: teacherRows.get(teacher_id)?.['แผนกวิชา'] || dash.value.teacher_load?.find((item) => item.teacher_id === teacher_id)?.department || '',
      hours,
      per_day: perDay.get(teacher_id) || Array(dayIndex.size).fill(0),
    })),
    room_use: [...roomHours].map(([room_id, hours]) => ({ room_id, hours, percent: hours / 40 * 100 })),
    group_day_hours: groupDays,
  };
});

// Grouped contiguously by department, hours descending within each department.
const sortedLoad = computed(() =>
  [...(chartDash.value?.teacher_load || [])].sort((a, b) =>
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
  onClick(_event, elements) {
    const index = elements?.[0]?.index;
    if (index !== undefined) selectLookup('teacher', sortedLoad.value[index]?.teacher_id);
  },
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
const roomSorted = computed(() => [...(chartDash.value?.room_use || [])].sort((a, b) => b.percent - a.percent));
const roomLabels = computed(() => roomSorted.value.map((r) => names(result.value.rooms, r.room_id)));
const roomChart = computed(() => ({
  labels: roomLabels.value,
  datasets: [{ label: '% การใช้ห้อง', data: roomSorted.value.map((r) => r.percent), backgroundColor: roomSorted.value.map((r) => roomColor(r.percent)) }],
}));
const roomOptions = {
  responsive: true,
  maintainAspectRatio: false,
  indexAxis: 'y',
  onClick(_event, elements) {
    const index = elements?.[0]?.index;
    if (index !== undefined) selectLookup('room', roomSorted.value[index]?.room_id);
  },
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
  Object.entries(chartDash.value?.group_day_hours || {}).map(([id, hours]) => ({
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
const firstIssueTable = computed(() => result.value?.issues?.find((issue) => TABLE_ORDER.includes(issue.table))?.table || 'student_groups');
const primaryStep = computed(() => nextStep(deriveJobState({
  jobId: activeId.value,
  expired: expiredNote.value,
  fetchError: Boolean(error.value && !result.value),
  result: result.value,
}), 'home'));
const coveragePercent = (used, total) => Math.floor(used * 1000 / total) / 10;

const summaryCards = computed(() => SUMMARY_TOPICS.map((topic) => ({
  ...topic,
  value: chartDash.value?.cards?.[topic.key] ?? result.value?.summary?.[topic.key] ?? 0,
})));

const coverageRows = computed(() => {
  if (!isSuccess.value || !result.value) return [];
  const entries = result.value.entries || [];
  const rows = [
    { key: 'hours', label: 'ชั่วโมงสอน', total: Number(dash.value?.cards?.total_hours) || 0,
      used: entries.reduce((sum, entry) => sum + (Number(entry.length) || 0), 0), table: '' },
    ...[
      ['groups', 'กลุ่มเรียน', 'group_id', 'groups', 'student_groups'],
      ['teachers', 'ครูผู้สอน', 'teacher_id', 'teachers', 'teachers'],
      ['rooms', 'ห้อง / โรงฝึก', 'room_id', 'rooms', 'rooms'],
      ['courses', 'รายวิชา', 'course_key', 'courses', 'courses'],
    ].map(([key, label, field, map, table]) => {
      const usedIds = new Set(entries.map((entry) => entry[field]));
      const keyColumn = TABLE_ID_COLUMNS[table];
      return { key, label, used: usedIds.size, total: Object.keys(result.value[map] || {}).length,
        table, unused: Object.entries(result.value[map] || {})
          .map(([id, name]) => ({ id, name, row: (dataTables.value[table] || []).findIndex((item) => item?.[keyColumn] === id) }))
          .filter((item) => !usedIds.has(item.id)) };
    }),
  ];
  return rows.map((row) => ({
    ...row,
    percent: row.total > 0
      ? row.used === row.total ? 100 : Math.min(99.9, coveragePercent(row.used, row.total))
      : null,
  }));
});

const coverageComplete = computed(() => coverageRows.value.length === 5 &&
  coverageRows.value.some((row) => row.percent !== null) &&
  coverageRows.value.filter((row) => row.percent !== null).every((row) => row.percent === 100));
const coverageHeadline = computed(() => {
  if (coverageComplete.value) return 'ใช้ข้อมูลครบ 100%';
  const percentages = coverageRows.value.map((row) => row.percent).filter((percent) => percent !== null);
  if (!percentages.length) return 'ใช้ข้อมูล —';
  const oneDecimal = Math.min(...percentages);
  return `ใช้ข้อมูล ${oneDecimal.toFixed(1)}%`;
});
const solveSeconds = computed(() => Number(result.value?.stats?.solve_seconds ??
  (result.value?.stages || []).reduce((sum, stage) => sum + (Number(stage.seconds) || 0), 0)).toFixed(1));

const lookupOptions = computed(() => {
  const mapName = lookupView.value === 'group' ? 'groups' : lookupView.value === 'teacher' ? 'teachers' : 'rooms';
  const all = Object.entries(result.value?.[mapName] || {}).map(([id, name]) => ({ id, name }));
  if (!homeFilterActive.value) return all;
  const allowed = lookupView.value === 'group'
    ? new Set(matchingGroups.value.map((row) => row?.['รหัสกลุ่มเรียน']))
    : new Set(filteredEntries.value.map((entry) => entry[lookupView.value === 'teacher' ? 'teacher_id' : 'room_id']));
  return all.filter((item) => allowed.has(item.id));
});
const selectedLookup = computed(() => lookupOptions.value.find((item) => item.id === lookupKey.value) || null);
const selectedEntries = computed(() => (result.value?.entries || []).filter((entry) =>
  lookupView.value === 'teacher' ? entry.teacher_id === lookupKey.value
    : lookupView.value === 'room' ? entry.room_id === lookupKey.value : entry.group_id === lookupKey.value));
const lookupHours = computed(() => selectedEntries.value.reduce((sum, entry) => sum + (Number(entry.length) || 0), 0));
const lookupDayHours = computed(() => (result.value?.days || []).map((day) => ({
  day,
  short: DAY_SHORT[day] || day,
  hours: selectedEntries.value.filter((entry) => entry.day === day)
    .reduce((sum, entry) => sum + (Number(entry.length) || 0), 0),
})));
const lookupDepartment = computed(() => dash.value?.teacher_load?.find((item) => item.teacher_id === lookupKey.value)?.department || '');
const lookupRoomPercent = computed(() => dash.value?.room_use?.find((item) => item.room_id === lookupKey.value)?.percent);
const lookupSubjects = computed(() => {
  const subjects = new Map();
  for (const entry of selectedEntries.value) {
    const subject = subjects.get(entry.course_key) || { key: entry.course_key, hours: 0, related: new Set() };
    subject.hours += Number(entry.length) || 0;
    if (lookupView.value === 'group') subject.related.add(names(result.value.teachers, entry.teacher_id));
    else subject.related.add(names(result.value.groups, entry.group_id));
    subjects.set(entry.course_key, subject);
  }
  return [...subjects.values()].map((subject) => ({
    ...subject,
    name: names(result.value.courses, subject.key),
    related: [...subject.related],
  }));
});

function dataLocation(table, row) {
  return {
    path: activeId.value ? `/jobs/${activeId.value}/data` : '/data',
    query: { ...(isMock() ? { mock: '1' } : {}), ...(table ? { table } : {}), ...(row !== undefined && row !== null ? { row: String(row) } : {}) },
  };
}

function tableRowIndex(table, id) {
  const keyColumn = TABLE_ID_COLUMNS[table];
  if (!keyColumn) return -1;
  return (dataTables.value[table] || []).findIndex((row) => row?.[keyColumn] === id);
}

function setHomeFilter(key, value) {
  router.replace({ query: { ...route.query, [`f_${key}`]: value || undefined } });
}

function clearHomeFilters() {
  const query = { ...route.query };
  delete query.f_dept;
  delete query.f_level;
  router.replace({ query });
}

function timetableLocation(view = lookupView.value, key = lookupKey.value) {
  return {
    path: `/jobs/${activeId.value}`,
    query: {
      ...(isMock() ? { mock: '1' } : {}),
      ...(homeFilters.value.dept ? { f_dept: homeFilters.value.dept } : {}),
      ...(homeFilters.value.level ? { f_level: homeFilters.value.level } : {}),
      view,
      ...(key ? { key } : {}),
    },
  };
}

function syncLookupFromQuery() {
  const view = ['group', 'room', 'teacher'].includes(route.query.view) ? route.query.view : 'group';
  lookupView.value = view;
  const options = lookupOptions.value.map((item) => item.id);
  const requestedKey = String(route.query.key || '');
  lookupKey.value = options.includes(requestedKey) ? requestedKey : (options[0] || '');
}

function selectLookup(view, key) {
  lookupView.value = view;
  const keys = lookupOptions.value.map((item) => item.id);
  const selectedKey = keys.includes(key) ? key : (keys[0] || '');
  lookupKey.value = selectedKey;
  if (activeId.value) {
    const query = { ...route.query, view };
    delete query.key;
    if (selectedKey) query.key = selectedKey;
    router.replace({ path: route.path, query });
  }
}

watch([lookupView, lookupKey], ([view, key]) => {
  if (!activeId.value || !key || route.name === 'not-found') return;
  if (route.query.view === view && route.query.key === key) return;
  router.replace({ path: route.path, query: { ...route.query, view, key } });
});
watch(() => [route.query.view, route.query.key], () => {
  if (isSuccess.value) syncLookupFromQuery();
});
watch(lookupOptions, (options) => {
  if (!options.some((item) => item.id === lookupKey.value)) lookupKey.value = options[0]?.id || '';
});

function handle(err) {
  if (isLostJob(err)) {
    forgetLastJob();
    clearJobMeta();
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
  dataTables.value = {};
  if (!activeId.value) return;
  setLastJob(activeId.value);
  const requestedId = activeId.value;
  getJobData(requestedId).then((data) => {
    if (activeId.value === requestedId) {
      dataTables.value = data.tables || {};
      updateJobCounts(requestedId, data.tables, data.validation);
    }
  }).catch(() => {});
  poller = pollResult(activeId.value, (r) => {
    result.value = r;
    updateJobResult(activeId.value, r);
    if (['optimal', 'feasible'].includes(r.status)) syncLookupFromQuery();
  });
  poller.done.catch(handle);
}

const downloadItems = computed(() => filterTimetableItems(result.value, groupRows.value, homeFilters.value));

async function downloadPdf() {
  error.value = '';
  try {
    await downloadFile(exportAllPdfUrl(activeId.value, homeFilters.value), 'timetable-all.pdf');
    toast.success('ดาวน์โหลดแล้ว');
  } catch (err) {
    toast.error('ดาวน์โหลดไม่สำเร็จ');
    handle(err);
  }
}

function confirmPdfAll() {
  confirmDownloadAll.value = false;
  return downloadPdf();
}

async function runNextStep() {
  const step = primaryStep.value;
  if (!step) return;
  if (step.action === 'upload') return router.push({ path: '/upload', query: isMock() ? { mock: '1' } : {} });
  if (step.action === 'data') return router.push(dataLocation(step.table));
  if (step.action === 'pdf') {
    confirmDownloadAll.value = true;
    return;
  }
  if (step.action === 'retry') return load(activeId.value);
  if (step.action === 'solve' && activeId.value) {
    try {
      await startSolve(activeId.value);
      toast.info('เริ่มจัดตารางแล้ว');
      load(activeId.value);
    } catch (err) {
      toast.error(`จัดตารางไม่สำเร็จ: ${err.message}`);
      handle(err);
    }
  }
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
        <h1 class="text-[22px] font-bold leading-[1.35] text-text-primary">หน้าหลัก</h1>
        <p v-if="result?.college_name" class="text-sm text-text-muted">
          {{ result.college_name }} · ภาคเรียนที่ {{ result.semester }}/{{ result.year }}
        </p>
      </div>
      <button
        v-if="primaryStep"
        type="button"
        data-testid="next-step-btn"
        :class="primaryStep.action === 'pdf' ? 'btn-download' : 'btn-primary'"
        @click="runNextStep"
      >
        <Upload v-if="primaryStep.action === 'upload'" class="size-[18px]" :stroke-width="2" aria-hidden="true" />
        <ClipboardCheck v-else-if="primaryStep.action === 'data'" class="size-[18px]" :stroke-width="2" aria-hidden="true" />
        <CalendarCog v-else-if="primaryStep.action === 'solve'" class="size-[18px]" :stroke-width="2" aria-hidden="true" />
        <FileDown v-else-if="primaryStep.action === 'pdf'" class="size-[18px]" :stroke-width="2" aria-hidden="true" />
        <CalendarDays v-else class="size-[18px]" :stroke-width="2" aria-hidden="true" />
        <span>{{ primaryStep.label }}</span>
      </button>
    </header>

    <p v-if="error" role="alert" class="rounded-ctrl border border-error-border bg-error-bg p-3 text-sm text-error">{{ error }}</p>

    <section data-testid="home-status" class="rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
      <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 class="text-base font-bold text-text-primary">สถานะการจัดตาราง</h2>
          <p v-if="expiredNote" class="mt-1 text-sm text-warning">งานเดิมหมดอายุแล้ว กรุณาอัปโหลดไฟล์ใหม่</p>
          <p v-else-if="!activeId" class="mt-1 text-sm text-text-secondary">นำเข้าไฟล์ข้อมูลเพื่อเริ่มจัดตาราง</p>
          <p v-else-if="isSuccess" class="mt-1 text-sm font-semibold text-success">
            จัดตารางสำเร็จ · ชนกันทั้งตาราง {{ dash?.cards?.clashes ?? 0 }} รายการ · ใช้เวลา {{ solveSeconds }} วินาที
          </p>
          <p v-else-if="isCannotSchedule" class="mt-1 text-sm font-semibold text-error">จัดตารางไม่สำเร็จ กรุณาตรวจปัญหาและแก้ข้อมูล</p>
          <p v-else-if="isNotStarted" class="mt-1 text-sm text-text-secondary">นำเข้าข้อมูลแล้ว · พร้อมตรวจและจัดตาราง</p>
          <p v-else class="mt-1 text-sm text-text-secondary">กำลังติดตามสถานะงานจัดตาราง</p>
        </div>
        <RouterLink
          v-if="!activeId"
          :to="{ path: '/upload', query: isMock() ? { mock: '1' } : {} }"
          class="btn-secondary"
        ><Upload class="size-[18px]" :stroke-width="2" aria-hidden="true" /><span>นำเข้าไฟล์</span></RouterLink>
      </div>
      <ol class="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="status-steps">
        <li v-for="step in [
          { key: 'import', label: 'นำเข้าไฟล์', state: activeId ? 'done' : 'waiting' },
          { key: 'validate', label: 'ตรวจข้อมูล', state: isCannotSchedule || (isNotStarted && result?.validation?.ok === false) ? 'error' : (isSuccess || ['running', 'queued'].includes(result?.status) || (isNotStarted && result?.validation?.ok)) ? 'done' : 'waiting' },
          { key: 'solve', label: 'จัดตาราง', state: isSuccess ? 'done' : isCannotSchedule ? 'error' : ['running', 'queued'].includes(result?.status) ? 'active' : 'waiting' },
          { key: 'pdf', label: 'พร้อมพิมพ์ PDF', state: isSuccess ? 'done' : 'waiting' },
        ]" :key="step.key" :data-state="step.state"
          class="flex items-center gap-1.5 rounded-tile border px-3 py-2.5 text-sm font-semibold"
          :class="step.state === 'done' ? 'border-success-border bg-success-bg text-success' : step.state === 'error' ? 'border-error-border bg-error-bg text-error' : step.state === 'active' ? 'border-ink bg-ink-soft text-ink' : 'border-border bg-bg-page text-text-muted'"
        >
          <CircleCheck v-if="step.state === 'done'" class="size-4 shrink-0" :stroke-width="2" aria-hidden="true" />
          <CircleX v-else-if="step.state === 'error'" class="size-4 shrink-0" :stroke-width="2" aria-hidden="true" />
          <Loader2 v-else-if="step.state === 'active'" class="size-4 shrink-0 animate-spin" :stroke-width="2" aria-hidden="true" />
          <Info v-else class="size-4 shrink-0 opacity-60" :stroke-width="2" aria-hidden="true" />
          <span>{{ step.label }}</span>
        </li>
      </ol>
      <StageProgress v-if="result && ['running', 'queued'].includes(result.status)" :status="result.status" :stage="result.stage" :stages="result.stages || []" :elapsed-sec="result.elapsed_sec ?? null" :time-limit="result.time_limit ?? null" />
      <section v-if="isCannotSchedule" data-testid="dashboard-infeasible" class="mt-4 rounded-card border border-error-border bg-error-bg p-4">
        <h3 class="font-bold text-error">{{ result.status === 'infeasible' ? 'ไม่สามารถจัดตารางให้ตรงตามเงื่อนไขทั้งหมดได้' : 'เกิดข้อผิดพลาด' }}</h3>
        <p class="mt-1 text-sm text-text-secondary">ตรวจสอบรายการด้านล่าง แล้วแก้ข้อมูลที่เกี่ยวข้อง</p>
        <RouterLink :to="dataLocation(firstIssueTable)" class="mt-3 inline-flex min-h-[40px] items-center font-semibold text-primary underline">ไปแก้ข้อมูล</RouterLink>
        <IssueList :issues="result.issues || []" />
      </section>
      <div v-if="isNotStarted && result.validation?.ok === false" class="mt-3">
        <IssueList :issues="result.validation.errors || []" />
      </div>
    </section>

    <section v-if="activeId && dataTables.student_groups" data-testid="home-filters" class="flex flex-col gap-2 rounded-card border border-border bg-bg-surface p-3 sm:flex-row sm:items-center">
      <label class="flex flex-col gap-1 text-xs font-semibold text-text-secondary sm:min-w-48">
        แผนก
        <select data-testid="home-filter-dept" :value="homeFilters.dept" class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 text-sm" @change="setHomeFilter('dept', $event.target.value)">
          <option value="">ทุกแผนก</option>
          <option v-for="dept in deptOptions" :key="dept" :value="dept">{{ dept }}</option>
        </select>
      </label>
      <label class="flex flex-col gap-1 text-xs font-semibold text-text-secondary sm:min-w-40">
        ระดับชั้น
        <select data-testid="home-filter-level" :value="homeFilters.level" class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 text-sm" @change="setHomeFilter('level', $event.target.value)">
          <option value="">ทุกระดับชั้น</option>
          <option v-for="level in levelOptions" :key="level" :value="level">ปวช.{{ level }}</option>
        </select>
      </label>
      <button v-if="homeFilterActive" data-testid="clear-home-filters" type="button" class="btn-danger border-error text-error w-full sm:ml-auto sm:w-auto sm:self-end" @click="clearHomeFilters"><X class="size-[18px]" :stroke-width="2" aria-hidden="true" /><span>ล้างตัวกรอง</span></button>
    </section>

    <section v-if="activeId" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="หัวข้อข้อมูล">
      <RouterLink v-for="(card, i) in summaryCards" :key="card.key" :to="card.key === 'total_hours' ? timetableLocation() : dataLocation(card.table)"
        :data-testid="`card-${card.key}`" class="card-interactive relative overflow-hidden rounded-card border p-4" :class="i % 2 ? 'border-pink-border bg-pink-soft/50' : 'border-border bg-ink-soft/60'">
        <component :is="card.icon" data-testid="card-icon" class="pointer-events-none absolute -bottom-3 -right-3 size-20 opacity-15" :class="i % 2 ? 'text-ink-active' : 'text-ink'" :stroke-width="1.75" aria-hidden="true" />
        <span class="relative text-xs font-medium text-text-secondary">{{ card.label }}</span>
        <span class="relative mt-1 block text-3xl font-bold tabular-nums text-text-primary">{{ card.value }}</span>
        <span v-if="card.key === 'total_hours'" class="relative mt-1 block text-xs text-text-muted">ชั่วโมง/สัปดาห์</span>
      </RouterLink>
    </section>

    <section class="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="ทางลัด">
      <RouterLink v-if="activeId" :to="dataLocation('student_groups')" class="card-interactive rounded-card border border-border bg-surface p-4">
        <span class="block font-semibold text-text-primary">ดู/แก้ข้อมูล</span><span class="text-xs text-text-muted">เปิดข้อมูลของงานนี้</span>
      </RouterLink>
      <div v-else aria-disabled="true" class="rounded-card border border-border bg-bg-page p-4 text-text-muted"><span class="block font-semibold">ดู/แก้ข้อมูล</span><span class="text-xs">นำเข้าไฟล์ก่อน</span></div>
      <RouterLink v-if="isSuccess" :to="timetableLocation()" class="card-interactive rounded-card border border-border bg-surface p-4">
        <span class="block font-semibold text-text-primary">ตารางเรียน</span><span class="text-xs text-text-muted">เปิดตารางของงานนี้</span>
      </RouterLink>
      <div v-else data-testid="quick-timetable-disabled" aria-disabled="true" class="rounded-card border border-border bg-bg-page p-4 text-text-muted"><span class="block font-semibold">ตารางเรียน</span><span class="text-xs">{{ activeId ? 'จัดตารางให้สำเร็จก่อน' : 'นำเข้าไฟล์ก่อน' }}</span></div>
      <button type="button" data-testid="quick-pdf-btn" :disabled="!activeId || !isSuccess" @click="confirmDownloadAll = true"
        class="rounded-card border border-border bg-surface p-4 text-left disabled:cursor-not-allowed disabled:bg-bg-page disabled:text-text-muted"
        :class="activeId && isSuccess ? 'card-interactive !border-download text-download hover:!bg-download-soft hover:!border-download-hover' : ''">
        <span class="block font-semibold">ดาวน์โหลด PDF</span><span class="text-xs" :class="activeId && isSuccess ? 'text-text-secondary' : ''">{{ !activeId ? 'นำเข้าไฟล์ก่อน' : isSuccess ? 'พิมพ์ตารางทั้งหมด' : 'จัดตารางให้สำเร็จก่อน' }}</span>
      </button>
    </section>

    <section v-if="isSuccess && dash" data-testid="coverage-card" class="rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div><h2 class="font-bold text-text-primary">สถานะการใช้ข้อมูล</h2><p class="text-xs text-text-muted">เทียบข้อมูลที่นำเข้ากับรายการในตารางที่จัดได้</p><p v-if="homeFilterActive" data-testid="whole-job-note" class="mt-1 text-xs text-text-muted">สถานะและรายการที่ยังไม่ได้ใช้แสดงข้อมูลทั้งงาน</p></div>
        <span data-testid="coverage-headline" class="rounded-pill border px-3 py-1 text-sm font-bold" :class="coverageComplete ? 'border-success-border bg-success-bg text-success' : 'border-warning-border bg-warning-bg text-warning'">{{ coverageHeadline }}</span>
      </div>
      <div class="space-y-2">
        <RouterLink v-for="row in coverageRows" :key="row.key" :to="row.key === 'hours' ? timetableLocation() : dataLocation(row.table)"
          :data-testid="`coverage-${row.key}`" class="grid grid-cols-[minmax(6rem,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-ctrl px-2 py-2 hover:bg-bg-page focus-visible:outline-2 focus-visible:outline-primary sm:grid-cols-[9rem_minmax(7rem,auto)_1fr_3.5rem]">
          <span class="text-sm font-medium text-text-primary">{{ row.label }}</span>
          <span class="text-right text-sm tabular-nums text-text-secondary">{{ row.total ? `${row.used} / ${row.total}` : '—' }}</span>
          <span class="col-span-2 h-1.5 overflow-hidden rounded-pill bg-bg-subtle sm:col-span-1" aria-hidden="true"><span class="block h-full rounded-pill" :class="coverageComplete ? 'bg-success' : 'bg-warning'" :style="{ width: `${row.percent ?? 0}%` }" /></span>
          <span class="text-right text-xs tabular-nums text-text-muted">{{ row.percent === null ? '—' : `${row.percent.toFixed(1)}%` }}</span>
        </RouterLink>
      </div>
      <details v-if="coverageRows.some((row) => row.unused?.length)" class="mt-3 border-t border-border pt-3">
        <summary class="cursor-pointer text-sm font-semibold text-primary">รายการที่ยังไม่ได้ใช้</summary>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <div v-for="row in coverageRows.filter((item) => item.unused?.length)" :key="row.key">
            <h3 class="text-xs font-semibold text-text-secondary">{{ row.label }}</h3>
            <ul class="mt-1 space-y-1">
              <li v-for="item in row.unused" :key="item.id">
                <RouterLink v-if="item.row >= 0" :to="dataLocation(row.table, item.row)" class="text-sm text-primary underline">{{ item.name }}</RouterLink>
                <span v-else class="text-sm text-text-secondary">{{ item.name }}</span>
              </li>
            </ul>
          </div>
        </div>
      </details>
    </section>
    <p v-else class="rounded-card border border-border bg-bg-surface p-4 text-sm text-text-muted">ยังไม่มีผลการจัดตาราง</p>

    <section data-testid="lookup-panel" class="min-w-0 rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
      <div class="mb-4"><h2 class="font-bold text-text-primary">ดูข้อมูลรายกลุ่ม / ห้อง / ครู</h2><p class="text-xs text-text-muted">เลือกหัวข้อเพื่อดูชั่วโมงและตารางเฉพาะรายการ</p></div>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div class="grid grid-cols-3 gap-1 rounded-ctrl bg-bg-subtle p-1" role="group" aria-label="ประเภทข้อมูล">
          <button v-for="choice in [{key:'group',label:'กลุ่มเรียน'},{key:'room',label:'ห้อง'},{key:'teacher',label:'ครู'}]" :key="choice.key" type="button" :aria-pressed="lookupView === choice.key" @click="selectLookup(choice.key, lookupKey)"
            class="min-h-[40px] rounded-ctrl px-3 text-sm transition-colors" :class="lookupView === choice.key ? 'bg-ink font-semibold text-white' : 'text-text-secondary hover:bg-ink-soft hover:text-text'">{{ choice.label }}</button>
        </div>
        <select v-model="lookupKey" aria-label="เลือกรายการดูข้อมูล" class="min-h-[44px] w-full rounded-ctrl border border-border-strong bg-bg-surface px-3 text-sm sm:flex-1">
          <option v-for="item in lookupOptions" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
      </div>
      <div v-if="isSuccess && selectedLookup" class="mt-4 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div><h3 class="font-bold text-text-primary">{{ selectedLookup.name }}</h3><p v-if="lookupView === 'teacher' && lookupDepartment" class="text-xs text-text-muted">{{ lookupDepartment }}</p></div>
          <div class="flex flex-wrap gap-2">
            <RouterLink :to="timetableLocation()" class="inline-flex min-h-[40px] items-center rounded-ctrl border border-border-strong px-3 text-sm font-semibold text-primary">เปิดตารางเต็ม</RouterLink>
            <RouterLink v-if="tableRowIndex(LOOKUP_TABLES[lookupView], lookupKey) >= 0" data-testid="lookup-data-link" :to="dataLocation(LOOKUP_TABLES[lookupView], tableRowIndex(LOOKUP_TABLES[lookupView], lookupKey))" class="inline-flex min-h-[40px] items-center rounded-ctrl border border-border-strong px-3 text-sm font-semibold text-primary">ดู/แก้ข้อมูล</RouterLink>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-6">
          <div class="rounded-ctrl bg-bg-page p-2"><span class="block text-[11px] text-text-muted">ชั่วโมง/สัปดาห์</span><strong class="tabular-nums">{{ lookupHours }}</strong></div>
          <div v-for="day in lookupDayHours" :key="day.day" class="rounded-ctrl bg-bg-page p-2 text-center"><span class="block text-[11px] text-text-muted">{{ day.short }}</span><strong class="tabular-nums">{{ day.hours }}</strong></div>
          <div v-if="lookupView === 'room'" class="rounded-ctrl bg-bg-page p-2"><span class="block text-[11px] text-text-muted">ใช้งานห้อง</span><strong class="tabular-nums">{{ lookupRoomPercent ?? '—' }}{{ lookupRoomPercent === undefined ? '' : '%' }}</strong></div>
        </div>
        <div class="overflow-x-auto"><TimetableGrid :result="result" :view="lookupView" :id="lookupKey" /></div>
        <div>
          <h4 class="text-sm font-semibold text-text-primary">รายวิชา</h4>
          <ul v-if="lookupSubjects.length" class="mt-2 grid gap-2 sm:grid-cols-2">
            <li v-for="subject in lookupSubjects" :key="subject.key" class="rounded-ctrl border border-border p-3 text-sm">
              <span class="font-semibold">{{ subject.name }}</span><span class="ml-2 text-xs tabular-nums text-text-muted">{{ subject.hours }} ชม.</span>
              <span class="mt-1 block text-xs text-text-secondary">{{ lookupView === 'group' ? 'ครู' : 'กลุ่มเรียน' }}: {{ subject.related.join('、') }}</span>
            </li>
          </ul>
          <p v-else class="mt-1 text-sm text-text-muted">ไม่มีรายการสอน</p>
        </div>
      </div>
      <p v-else class="rounded-ctrl bg-bg-page p-3 text-sm text-text-muted">{{ isSuccess && homeFilterActive ? 'ไม่มีรายการตรงกับตัวกรอง' : 'ยังไม่มีผลการจัดตาราง' }}</p>
    </section>

    <template v-if="isSuccess && dash && !noFilteredGroups">
      <h2 class="text-lg font-bold text-text-primary">รายละเอียด</h2>
        <section class="min-w-0 rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
          <div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 class="text-base font-bold text-text-primary">ภาระสอนรายสัปดาห์ของครู แยกตามแผนกวิชา</h2>
              <p v-if="homeFilterActive" data-testid="teacher-load-caption" class="mt-0.5 text-xs text-text-muted">ชั่วโมงที่สอนกลุ่มเรียนที่เลือก</p>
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
              :data-testid="`group-day-${g.id}`"
                role="button"
                tabindex="0"
                class="mt-1.5 grid cursor-pointer items-center gap-1 rounded-ctrl hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-primary"
                style="grid-template-columns: minmax(84px,1.8fr) repeat(5, minmax(30px,1fr)) minmax(44px,0.9fr)"
                @click="selectLookup('group', g.id)"
                @keydown.enter.prevent="selectLookup('group', g.id)"
                @keydown.space.prevent="selectLookup('group', g.id)"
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
    <section v-if="isSuccess && noFilteredGroups" data-testid="home-filter-empty" class="rounded-card border border-border bg-bg-surface p-6 text-sm text-text-secondary">
      <p>ไม่มีกลุ่มเรียนตรงกับตัวกรอง</p>
      <button type="button" class="mt-2 font-semibold text-primary underline" @click="clearHomeFilters">ล้างตัวกรอง</button>
    </section>

    <DownloadAllDialog
      :open="confirmDownloadAll"
      :items="downloadItems"
      :filters="homeFilters"
      @close="confirmDownloadAll = false"
      @confirm="confirmPdfAll"
    />
  </div>
</template>
