<script setup>
import { ref, computed, nextTick } from 'vue';
import { useRoute } from 'vue-router';
import { Menu } from 'lucide-vue-next';
import AccessCodeDialog from './components/AccessCodeDialog.vue';
import AppDrawer from './components/AppDrawer.vue';
import ToastHost from './components/ToastHost.vue';
import { jobMeta } from './jobStore.js';

const route = useRoute();
const drawerOpen = ref(false);
const menuBtnRef = ref(null);

const TITLES = {
  home: 'หน้าหลัก',
  dashboard: 'หน้าหลัก',
  upload: 'นำเข้าไฟล์',
  data: 'ตรวจข้อมูล',
  'data-home': 'ตรวจข้อมูล',
  timetable: 'ตารางเรียน',
  'timetable-empty': 'ตารางเรียน',
  'not-found': 'ไม่พบหน้าที่ต้องการ',
};

const pageTitle = computed(() => TITLES[route.name] || 'ระบบจัดตารางสอนอาชีวะ');

async function closeDrawer() {
  if (!drawerOpen.value) return;
  drawerOpen.value = false;
  await nextTick();
  menuBtnRef.value?.focus();
}
</script>

<template>
  <div class="flex min-h-screen bg-bg-page text-text">
    <AppDrawer :open="drawerOpen" @close="closeDrawer" />

    <div class="flex min-w-0 flex-1 flex-col">
      <header class="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-linear-to-r from-ink-soft via-surface to-pink-soft px-4 lg:px-6">
        <div class="flex min-w-0 items-center gap-3">
          <button
            ref="menuBtnRef"
            type="button"
            data-testid="menu-btn"
            aria-label="เปิดเมนู"
            title="เปิดเมนู"
            aria-controls="app-drawer"
            :aria-expanded="drawerOpen ? 'true' : 'false'"
            class="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-ctrl border border-text bg-surface text-text hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink lg:hidden"
            @click="drawerOpen = true"
          >
            <Menu class="size-5" :stroke-width="2" aria-hidden="true" />
          </button>
          <span class="truncate text-[15px] font-semibold text-text">{{ pageTitle }}</span>
          <span
            v-if="jobMeta.termLabel"
            data-testid="header-job-name"
            class="hidden truncate rounded-pill border border-border bg-bg-page px-2.5 py-0.5 text-[13px] font-medium text-text-muted sm:inline-flex"
          >
            {{ jobMeta.termLabel }}
          </span>
        </div>
      </header>

      <main class="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <RouterView />
      </main>
    </div>

    <AccessCodeDialog />
    <ToastHost />
  </div>
</template>
