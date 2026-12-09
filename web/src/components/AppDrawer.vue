<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import {
  House, Upload, ClipboardCheck, CalendarCog, CalendarDays, Download,
  CircleCheck, ChevronDown, ChevronRight, X, Loader2,
} from 'lucide-vue-next';
import { isMock, lastJobId, downloadFile } from '../api.js';
import { TABLE_ORDER, tableLabel } from '../dataRules.js';
import { jobMeta, refreshJobMeta } from '../jobStore.js';
import { useToast } from '../toast.js';

const props = defineProps({
  open: { type: Boolean, default: false },
});
const emit = defineEmits(['close']);

const route = useRoute();
const toast = useToast();
const closeBtnRef = ref(null);
const downloading = ref(false);
const templateError = ref('');

const activeJobId = computed(() => route.params.id || lastJobId.value || (isMock() ? 'mock' : ''));
const isDashboard = computed(() => route.name === 'home' || route.name === 'dashboard');
const isUpload = computed(() => route.name === 'upload');
const isData = computed(() => route.name === 'data' || route.name === 'data-home');
const isTimetable = computed(() => route.name === 'timetable');
const activeDataTable = computed(() => (isData.value ? String(route.query.table || TABLE_ORDER[0]) : ''));

const dataDropdownOpen = ref(isData.value);

const hasJob = computed(() => Boolean(activeJobId.value));
const hasErrors = computed(() => jobMeta.jobId === activeJobId.value && jobMeta.hasErrors);
const hasResult = computed(() => jobMeta.jobId === activeJobId.value && jobMeta.hasResult);

const step1Done = computed(() => hasJob.value);
const step2Disabled = computed(() => !hasJob.value);
const step2Done = computed(() => hasJob.value && !hasErrors.value && (hasResult.value || jobMeta.counts !== null || ['not_started', 'running', 'queued'].includes(jobMeta.status)));
const step3Disabled = computed(() => !hasJob.value || hasErrors.value);
const step3Done = computed(() => hasResult.value);
const step4Disabled = computed(() => !hasResult.value);
const step4Done = computed(() => hasResult.value);

const step2Reason = computed(() => 'นำเข้าไฟล์ก่อน');
const step3Reason = computed(() => (!hasJob.value ? 'นำเข้าไฟล์ก่อน' : 'แก้ข้อผิดพลาดในข้อมูลก่อน'));
const step4Reason = computed(() => (!hasJob.value ? 'นำเข้าไฟล์ก่อน' : 'จัดตารางให้สำเร็จก่อน'));

const dataMenuItems = computed(() => [
  ...TABLE_ORDER.map((key) => ({
    key,
    label: tableLabel(key),
    count: jobMeta.jobId === activeJobId.value && jobMeta.counts ? jobMeta.counts[key] : null,
    errors: jobMeta.jobId === activeJobId.value ? (jobMeta.errorsByTable[key] || 0) : 0,
  })),
  { key: 'rules', label: 'ช่วงเวลาและกฎการจัด', count: null, errors: 0 },
]);

const linkTo = (path, extraQuery = {}) => ({
  path,
  query: { ...(isMock() ? { mock: '1' } : {}), ...extraQuery },
});

const navItemClass = (active) =>
  active
    ? 'border-l-[3px] border-white bg-ink-active font-semibold text-white'
    : 'border-l-[3px] border-transparent text-white/90 hover:bg-ink-active/60 hover:text-white';

function toggleDataDropdown() {
  if (step2Disabled.value) return;
  dataDropdownOpen.value = !dataDropdownOpen.value;
}

function close() {
  emit('close');
}

async function getTemplate() {
  downloading.value = true;
  templateError.value = '';
  try {
    await downloadFile('/api/template', 'template.xlsx');
    toast.success('ดาวน์โหลดแล้ว');
    close();
  } catch (err) {
    templateError.value = err.message;
    toast.error('ดาวน์โหลดไม่สำเร็จ');
  } finally {
    downloading.value = false;
  }
}

function onKeydown(e) {
  if (e.key === 'Escape' && props.open) close();
}

watch(() => route.fullPath, () => {
  if (props.open) close();
});

watch(isData, (onDataPage) => {
  dataDropdownOpen.value = onDataPage && hasJob.value;
});

watch(activeJobId, (id) => {
  if (id) refreshJobMeta(id);
}, { immediate: true });

watch(() => props.open, async (isOpen) => {
  if (isOpen) {
    await nextTick();
    closeBtnRef.value?.focus();
  }
});

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div
    v-if="open"
    data-testid="drawer-backdrop"
    class="fixed inset-0 z-40 bg-text/50 lg:hidden"
    @click="close"
  />

  <aside
    id="app-drawer"
    aria-label="เมนูหลัก"
    :data-open="open ? 'true' : 'false'"
    class="fixed inset-y-0 left-0 z-50 flex w-68 shrink-0 flex-col bg-ink text-white transition-transform duration-150 ease-out max-lg:shadow-float lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:translate-x-0"
    :class="open ? 'translate-x-0' : '-translate-x-full max-lg:invisible'"
  >
    <div class="flex h-14 items-center justify-between border-b border-white/15 px-4">
      <RouterLink
        :to="linkTo('/')"
        class="sidebar-focus flex items-center gap-2.5 rounded-ctrl text-[15px] font-semibold text-white"
      >
        <CalendarDays class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
        <span class="truncate">ระบบจัดตารางสอน</span>
      </RouterLink>
      <button
        ref="closeBtnRef"
        type="button"
        data-testid="drawer-close"
        aria-label="ปิดเมนู"
        title="ปิดเมนู"
        class="sidebar-focus flex min-h-[44px] min-w-[44px] items-center justify-center rounded-ctrl text-white/85 hover:bg-ink-active hover:text-white lg:hidden"
        @click="close"
      >
        <X class="size-5" :stroke-width="2" aria-hidden="true" />
      </button>
    </div>

    <nav aria-label="นำทางหลัก" class="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      <RouterLink
        :to="linkTo('/')"
        data-testid="nav-home"
        :aria-current="isDashboard ? 'page' : undefined"
        class="sidebar-focus flex min-h-[44px] items-center gap-2.5 rounded-ctrl px-3 text-[15px]"
        :class="navItemClass(isDashboard)"
      >
        <House class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
        <span class="flex-1 truncate">หน้าหลัก</span>
      </RouterLink>

      <!-- Step 1: นำเข้าไฟล์ -->
      <RouterLink
        :to="linkTo('/upload')"
        data-testid="nav-step-1"
        :aria-current="isUpload ? 'page' : undefined"
        class="sidebar-focus flex min-h-[44px] items-center gap-2.5 rounded-ctrl px-3 text-[15px]"
        :class="navItemClass(isUpload)"
      >
        <Upload class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
        <span class="flex-1 truncate"><span class="mr-1.5 tabular-nums text-white/75">1</span>นำเข้าไฟล์</span>
        <span v-if="step1Done" data-testid="step-1-done" class="inline-flex shrink-0 items-center text-white">
          <CircleCheck class="size-4" :stroke-width="2" aria-hidden="true" />
          <span class="sr-only">เสร็จแล้ว</span>
        </span>
      </RouterLink>

      <!-- Step 2: ตรวจและแก้ข้อมูล + Data dropdown -->
      <div data-testid="nav-step-2-wrap">
        <div v-if="!step2Disabled" class="flex items-center gap-1">
          <RouterLink
            :to="linkTo(`/jobs/${activeJobId}/data`)"
            data-testid="nav-data"
            :aria-current="isData ? 'page' : undefined"
            class="sidebar-focus flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-ctrl px-3 text-[15px]"
            :class="navItemClass(isData)"
          >
            <ClipboardCheck class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
            <span class="flex-1 truncate"><span class="mr-1.5 tabular-nums text-white/75">2</span>ตรวจและแก้ข้อมูล</span>
            <span v-if="step2Done" data-testid="step-2-done" class="inline-flex shrink-0 items-center text-white">
              <CircleCheck class="size-4" :stroke-width="2" aria-hidden="true" />
              <span class="sr-only">เสร็จแล้ว</span>
            </span>
          </RouterLink>
          <button
            type="button"
            data-testid="data-dropdown-toggle"
            aria-label="แสดงรายการข้อมูล"
            title="แสดงรายการข้อมูล"
            :aria-expanded="dataDropdownOpen ? 'true' : 'false'"
            aria-controls="sidebar-data-list"
            class="sidebar-focus flex min-h-[44px] min-w-[36px] shrink-0 items-center justify-center rounded-ctrl text-white/85 hover:bg-ink-active hover:text-white"
            @click="toggleDataDropdown"
            @keydown.enter.prevent="toggleDataDropdown"
            @keydown.space.prevent="toggleDataDropdown"
            @keydown.escape.stop="dataDropdownOpen = false"
          >
            <ChevronDown v-if="dataDropdownOpen" class="size-4" :stroke-width="2" aria-hidden="true" />
            <ChevronRight v-else class="size-4" :stroke-width="2" aria-hidden="true" />
          </button>
        </div>
        <div v-else class="group relative">
          <span
            tabindex="0"
            role="link"
            aria-disabled="true"
            aria-describedby="step-2-reason"
            data-testid="nav-data-disabled"
            class="sidebar-focus flex min-h-[44px] cursor-not-allowed items-center gap-2.5 rounded-ctrl border-l-[3px] border-transparent px-3 text-[15px] text-white/70 opacity-75"
            @keydown.enter.prevent
            @keydown.space.prevent
          >
            <ClipboardCheck class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
            <span class="flex-1 truncate"><span class="mr-1.5 tabular-nums">2</span>ตรวจและแก้ข้อมูล</span>
          </span>
          <span
            id="step-2-reason"
            class="mt-0.5 hidden pl-10 text-[13px] text-white/75 group-focus-within:block group-hover:block"
          >
            {{ step2Reason }}
          </span>
        </div>

        <ul
          v-if="!step2Disabled && dataDropdownOpen"
          id="sidebar-data-list"
          data-testid="data-dropdown-list"
          class="mt-1 space-y-0.5 pl-6"
          @keydown.escape.stop="dataDropdownOpen = false"
        >
          <li v-for="item in dataMenuItems" :key="item.key">
            <RouterLink
              :to="linkTo(`/jobs/${activeJobId}/data`, { table: item.key })"
              :data-testid="`sidebar-table-${item.key}`"
              :aria-current="isData && activeDataTable === item.key ? 'page' : undefined"
              class="sidebar-focus flex min-h-[36px] items-center justify-between gap-2 rounded-ctrl px-2.5 py-1 text-[13px]"
              :class="isData && activeDataTable === item.key ? 'bg-ink-active font-semibold text-white' : 'text-white/80 hover:bg-ink-active/50 hover:text-white'"
            >
              <span class="truncate">{{ item.label }}</span>
              <span class="flex shrink-0 items-center gap-1.5 tabular-nums">
                <span v-if="item.count !== null" class="text-white/75">{{ item.count }}</span>
                <span v-if="item.errors > 0" class="font-semibold text-sidebar-error" :aria-label="`ข้อผิดพลาด ${item.errors} ข้อ`">
                  {{ item.errors }}
                </span>
              </span>
            </RouterLink>
          </li>
        </ul>
      </div>

      <!-- Step 3: จัดตาราง -->
      <RouterLink
        v-if="!step3Disabled"
        :to="linkTo(`/jobs/${activeJobId}/data`, { focus: 'solve' })"
        data-testid="nav-step-3"
        class="sidebar-focus flex min-h-[44px] items-center gap-2.5 rounded-ctrl px-3 text-[15px]"
        :class="navItemClass(false)"
      >
        <CalendarCog class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
        <span class="flex-1 truncate"><span class="mr-1.5 tabular-nums text-white/75">3</span>จัดตาราง</span>
        <span v-if="step3Done" data-testid="step-3-done" class="inline-flex shrink-0 items-center text-white">
          <CircleCheck class="size-4" :stroke-width="2" aria-hidden="true" />
          <span class="sr-only">เสร็จแล้ว</span>
        </span>
      </RouterLink>
      <div v-else class="group relative">
        <span
          tabindex="0"
          role="link"
          aria-disabled="true"
          aria-describedby="step-3-reason"
          data-testid="nav-step-3-disabled"
          class="sidebar-focus flex min-h-[44px] cursor-not-allowed items-center gap-2.5 rounded-ctrl border-l-[3px] border-transparent px-3 text-[15px] text-white/70 opacity-75"
          @keydown.enter.prevent
          @keydown.space.prevent
        >
          <CalendarCog class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
          <span class="flex-1 truncate"><span class="mr-1.5 tabular-nums">3</span>จัดตาราง</span>
        </span>
        <span
          id="step-3-reason"
          class="mt-0.5 hidden pl-10 text-[13px] text-white/75 group-focus-within:block group-hover:block"
        >
          {{ step3Reason }}
        </span>
      </div>

      <!-- Step 4: ตารางสอนและ PDF -->
      <RouterLink
        v-if="!step4Disabled"
        :to="linkTo(`/jobs/${activeJobId}`)"
        data-testid="nav-step-4"
        :aria-current="isTimetable ? 'page' : undefined"
        class="sidebar-focus flex min-h-[44px] items-center gap-2.5 rounded-ctrl px-3 text-[15px]"
        :class="navItemClass(isTimetable)"
      >
        <CalendarDays class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
        <span class="flex-1 truncate"><span class="mr-1.5 tabular-nums text-white/75">4</span>ตารางสอนและ PDF</span>
        <span v-if="step4Done" data-testid="step-4-done" class="inline-flex shrink-0 items-center text-white">
          <CircleCheck class="size-4" :stroke-width="2" aria-hidden="true" />
          <span class="sr-only">เสร็จแล้ว</span>
        </span>
      </RouterLink>
      <div v-else class="group relative">
        <span
          tabindex="0"
          role="link"
          aria-disabled="true"
          aria-describedby="step-4-reason"
          data-testid="nav-timetable-disabled"
          class="sidebar-focus flex min-h-[44px] cursor-not-allowed items-center gap-2.5 rounded-ctrl border-l-[3px] border-transparent px-3 text-[15px] text-white/70 opacity-75"
          @keydown.enter.prevent
          @keydown.space.prevent
        >
          <CalendarDays class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
          <span class="flex-1 truncate"><span class="mr-1.5 tabular-nums">4</span>ตารางสอนและ PDF</span>
        </span>
        <span
          id="step-4-reason"
          class="mt-0.5 hidden pl-10 text-[13px] text-white/75 group-focus-within:block group-hover:block"
        >
          {{ step4Reason }}
        </span>
      </div>

      <hr class="my-3 border-white/15" />

      <button
        type="button"
        data-testid="nav-template-btn"
        class="sidebar-focus flex min-h-[44px] w-full items-center gap-2.5 rounded-ctrl px-3 text-left text-[15px] text-white/90 hover:bg-ink-active/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="downloading"
        @click="getTemplate"
      >
        <Loader2 v-if="downloading" class="size-5 shrink-0 animate-spin" :stroke-width="2" aria-hidden="true" />
        <Download v-else class="size-5 shrink-0" :stroke-width="2" aria-hidden="true" />
        <span>{{ downloading ? 'กำลังสร้างแม่แบบ…' : 'ดาวน์โหลดแม่แบบ .xlsx' }}</span>
      </button>
      <p v-if="templateError" role="alert" class="rounded-ctrl bg-error/20 px-2.5 py-1.5 text-[13px] text-sidebar-error">
        {{ templateError }}
      </p>
    </nav>

    <div class="mt-auto border-t border-white/15 p-3">
      <p class="text-[13px] font-medium text-white">
        {{ activeJobId ? 'มีงานจัดตารางที่เปิดอยู่' : 'ยังไม่มีงานในระบบ' }}
      </p>
      <p class="mt-0.5 text-[13px] text-white/75">เก็บข้อมูลชั่วคราว 24 ชม. · แนะนำส่งออก Excel</p>
    </div>
  </aside>
</template>
