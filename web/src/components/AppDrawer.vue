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
    class="fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-border bg-bg-surface transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0"
    :class="open ? 'translate-x-0' : '-translate-x-full max-lg:invisible'"
  >
    <div class="flex h-14 items-center justify-between border-b border-border px-4">
      <RouterLink
        :to="linkTo('/')"
        class="text-base font-bold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        ระบบจัดตารางสอนอาชีวะ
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

    <nav aria-label="นำทางหลัก" class="flex-1 space-y-1 p-3">
      <RouterLink
        :to="linkTo('/')"
        :aria-current="isDashboard ? 'page' : undefined"
        class="flex min-h-[44px] items-center rounded-ctrl px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        :class="isDashboard ? 'bg-primary-soft font-semibold text-primary' : 'text-text-secondary hover:bg-bg-subtle hover:text-text-primary'"
      >
        แดชบอร์ด
      </RouterLink>

      <RouterLink
        :to="linkTo('/upload')"
        :aria-current="isUpload ? 'page' : undefined"
        class="flex min-h-[44px] items-center rounded-ctrl px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        :class="isUpload ? 'bg-primary-soft font-semibold text-primary' : 'text-text-secondary hover:bg-bg-subtle hover:text-text-primary'"
      >
        อัปโหลดและจัดตาราง
      </RouterLink>

      <RouterLink
        :to="linkTo(dataPath)"
        data-testid="nav-data"
        :aria-current="isData ? 'page' : undefined"
        class="flex min-h-[44px] items-center rounded-ctrl px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        :class="isData ? 'bg-primary-soft font-semibold text-primary' : 'text-text-secondary hover:bg-bg-subtle hover:text-text-primary'"
      >
        ข้อมูล
      </RouterLink>

      <RouterLink
        v-if="activeJobId"
        :to="linkTo(`/jobs/${activeJobId}`)"
        :aria-current="isTimetable ? 'page' : undefined"
        class="flex min-h-[44px] items-center rounded-ctrl px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        :class="isTimetable ? 'bg-primary-soft font-semibold text-primary' : 'text-text-secondary hover:bg-bg-subtle hover:text-text-primary'"
      >
        ตารางสอน
      </RouterLink>
      <span
        v-else
        aria-disabled="true"
        data-testid="nav-timetable-disabled"
        class="flex min-h-[44px] cursor-not-allowed items-center rounded-ctrl px-3 py-2 text-sm text-text-muted opacity-50"
      >
        ตารางสอน
      </span>

      <hr class="my-2 border-border" />

      <button
        type="button"
        class="flex min-h-[44px] w-full items-center rounded-ctrl px-3 py-2 text-left text-sm text-text-secondary hover:bg-bg-subtle hover:text-text-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        :disabled="downloading"
        @click="getTemplate"
      >
        {{ downloading ? 'กำลังสร้างแม่แบบ…' : 'ดาวน์โหลดแม่แบบ .xlsx' }}
      </button>
      <p v-if="templateError" role="alert" class="rounded-ctrl border border-error-border bg-error-bg px-2.5 py-1.5 text-xs text-error">
        {{ templateError }}
      </p>
    </nav>
  </aside>
</template>
