<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { isMock, lastJobId, downloadFile } from '../api.js';

const props = defineProps({
  open: { type: Boolean, default: false },
});
const emit = defineEmits(['close']);

const route = useRoute();
const closeBtnRef = ref(null);
const downloading = ref(false);
const templateError = ref('');

const activeJobId = computed(() => route.params.id || lastJobId.value || (isMock() ? 'mock' : ''));
const linkTo = (path) => ({ path, query: isMock() ? { mock: '1' } : {} });

const isDashboard = computed(() => route.name === 'home' || route.name === 'dashboard');
const isUpload = computed(() => route.name === 'upload');
const isData = computed(() => route.name === 'data' || route.name === 'data-home');
const isTimetable = computed(() => route.name === 'timetable');
const dataPath = computed(() => (activeJobId.value ? `/jobs/${activeJobId.value}/data` : '/data'));

const navItemClass = (active) =>
  active
    ? 'bg-bg-subtle font-semibold text-text-primary'
    : 'text-text-secondary hover:bg-bg-subtle/70 hover:text-text-primary';

function close() {
  emit('close');
}

async function getTemplate() {
  downloading.value = true;
  templateError.value = '';
  try {
    await downloadFile('/api/template', 'template.xlsx');
    close();
  } catch (err) {
    templateError.value = err.message;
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
    class="fixed inset-0 z-40 bg-text-primary/40 lg:hidden"
    @click="close"
  />

  <aside
    id="app-drawer"
    aria-label="เมนูหลัก"
    :data-open="open ? 'true' : 'false'"
    class="fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-border bg-bg-surface transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:translate-x-0"
    :class="open ? 'translate-x-0' : '-translate-x-full max-lg:invisible'"
  >
    <div class="flex h-14 items-center justify-between border-b border-border px-4">
      <RouterLink
        :to="linkTo('/')"
        class="flex items-center gap-2.5 text-sm font-bold text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span class="flex size-7 shrink-0 items-center justify-center rounded-ctrl bg-primary text-white" aria-hidden="true">
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M3 10h18M9 4v16" />
          </svg>
        </span>
        <span class="truncate">ระบบจัดตารางสอน</span>
      </RouterLink>
      <button
        ref="closeBtnRef"
        type="button"
        data-testid="drawer-close"
        aria-label="ปิดเมนู"
        class="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-ctrl text-text-secondary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:hidden"
        @click="close"
      >
        <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
        </svg>
      </button>
    </div>

    <nav aria-label="นำทางหลัก" class="flex-1 overflow-y-auto px-3 pb-4">
      <div class="px-3 pt-4 pb-1 text-[11px] font-semibold tracking-wider text-text-muted">ภาพรวม</div>
      <div class="space-y-0.5">
        <RouterLink
          :to="linkTo('/')"
          :aria-current="isDashboard ? 'page' : undefined"
          class="flex min-h-[44px] items-center gap-2.5 rounded-ctrl px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[40px]"
          :class="navItemClass(isDashboard)"
        >
          <svg class="size-[18px] shrink-0" :class="isDashboard ? 'text-text-primary' : 'text-text-muted'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 13h8V3H3v10Zm10 8h8V11h-8v10ZM3 21h8v-6H3v6Zm10-10h8V3h-8v8Z" />
          </svg>
          <span>หน้าหลัก</span>
        </RouterLink>

        <RouterLink
          v-if="activeJobId"
          :to="linkTo(`/jobs/${activeJobId}`)"
          :aria-current="isTimetable ? 'page' : undefined"
          class="flex min-h-[44px] items-center gap-2.5 rounded-ctrl px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[40px]"
          :class="navItemClass(isTimetable)"
        >
          <svg class="size-[18px] shrink-0" :class="isTimetable ? 'text-text-primary' : 'text-text-muted'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          <span>ตารางสอน</span>
        </RouterLink>
        <span
          v-else
          aria-disabled="true"
          data-testid="nav-timetable-disabled"
          class="flex min-h-[44px] cursor-not-allowed items-center gap-2.5 rounded-ctrl px-3 text-sm text-text-muted opacity-50 sm:min-h-[40px]"
        >
          <svg class="size-[18px] shrink-0 text-text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          <span>ตารางสอน</span>
        </span>
      </div>

      <div class="px-3 pt-4 pb-1 text-[11px] font-semibold tracking-wider text-text-muted">จัดการข้อมูล</div>
      <div class="space-y-0.5">
        <RouterLink
          :to="linkTo('/upload')"
          :aria-current="isUpload ? 'page' : undefined"
          class="flex min-h-[44px] items-center gap-2.5 rounded-ctrl px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[40px]"
          :class="navItemClass(isUpload)"
        >
          <svg class="size-[18px] shrink-0" :class="isUpload ? 'text-text-primary' : 'text-text-muted'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
          </svg>
          <span>อัปโหลดและจัดตาราง</span>
        </RouterLink>

        <RouterLink
          :to="linkTo(dataPath)"
          data-testid="nav-data"
          :aria-current="isData ? 'page' : undefined"
          class="flex min-h-[44px] items-center gap-2.5 rounded-ctrl px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[40px]"
          :class="navItemClass(isData)"
        >
          <svg class="size-[18px] shrink-0" :class="isData ? 'text-text-primary' : 'text-text-muted'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <ellipse cx="12" cy="5" rx="9" ry="3" />
            <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5M3 12c0 1.66 4 3 9 3s9-1.34 9-3" />
          </svg>
          <span>ข้อมูล</span>
        </RouterLink>
      </div>

      <div class="px-3 pt-4 pb-1 text-[11px] font-semibold tracking-wider text-text-muted">เครื่องมือ</div>
      <div class="space-y-1">
        <button
          type="button"
          class="flex min-h-[44px] w-full items-center gap-2.5 rounded-ctrl px-3 text-left text-sm text-text-secondary hover:bg-bg-subtle/70 hover:text-text-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[40px]"
          :disabled="downloading"
          @click="getTemplate"
        >
          <svg class="size-[18px] shrink-0 text-text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
          </svg>
          <span>{{ downloading ? 'กำลังสร้างแม่แบบ…' : 'ดาวน์โหลดแม่แบบ .xlsx' }}</span>
        </button>
        <p v-if="templateError" role="alert" class="rounded-ctrl border border-error-border bg-error-bg px-2.5 py-1.5 text-xs text-error">
          {{ templateError }}
        </p>
      </div>
    </nav>

    <div class="mt-auto border-t border-border p-3">
      <p class="text-xs font-medium text-text-primary">
        {{ activeJobId ? 'มีงานจัดตารางที่เปิดอยู่' : 'ยังไม่มีงานในระบบ' }}
      </p>
      <p class="mt-0.5 text-[11px] text-text-muted">เก็บข้อมูลชั่วคราว 24 ชม. · แนะนำส่งออก Excel</p>
    </div>
  </aside>
</template>
