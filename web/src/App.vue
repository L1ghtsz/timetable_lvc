<script setup>
import { ref, computed, nextTick } from 'vue';
import { useRoute } from 'vue-router';
import AccessCodeDialog from './components/AccessCodeDialog.vue';
import AppDrawer from './components/AppDrawer.vue';
import { isMock, lastJobId } from './api.js';

const route = useRoute();
const drawerOpen = ref(false);
const menuBtnRef = ref(null);

const TITLES = {
  home: 'แดชบอร์ด',
  dashboard: 'แดชบอร์ด',
  upload: 'อัปโหลดและจัดตาราง',
  data: 'ข้อมูลสำหรับจัดตาราง',
  'data-home': 'ข้อมูลสำหรับจัดตาราง',
  timetable: 'ตารางสอน',
  'not-found': 'ไม่พบหน้าที่ต้องการ',
};

const pageTitle = computed(() => TITLES[route.name] || 'ระบบจัดตารางสอนอาชีวะ');
const activeJobId = computed(() => route.params.id || lastJobId.value || (isMock() ? 'mock' : ''));
const linkTo = (path) => ({ path, query: isMock() ? { mock: '1' } : {} });

async function closeDrawer() {
  if (!drawerOpen.value) return;
  drawerOpen.value = false;
  await nextTick();
  menuBtnRef.value?.focus();
}
</script>

<template>
  <div class="flex min-h-screen bg-bg-page text-text-primary">
    <AppDrawer :open="drawerOpen" @close="closeDrawer" />

    <div class="flex min-w-0 flex-1 flex-col">
      <header class="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-bg-surface px-4 lg:px-6">
        <div class="flex min-w-0 items-center gap-3">
          <button
            ref="menuBtnRef"
            type="button"
            data-testid="menu-btn"
            aria-label="เปิดเมนู"
            aria-controls="app-drawer"
            :aria-expanded="drawerOpen ? 'true' : 'false'"
            class="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-ctrl border border-border bg-bg-surface text-text-primary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:hidden"
            @click="drawerOpen = true"
          >
            <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <span class="truncate text-sm font-semibold text-text-primary">{{ pageTitle }}</span>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <RouterLink
            v-if="route.name !== 'upload'"
            :to="linkTo('/upload')"
            class="hidden min-h-[38px] items-center rounded-ctrl border border-border-strong bg-bg-surface px-3 py-1.5 text-sm font-medium text-text-primary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:inline-flex"
          >
            อัปโหลดไฟล์
          </RouterLink>
          <RouterLink
            v-if="activeJobId && route.name !== 'timetable'"
            :to="linkTo(`/jobs/${activeJobId}`)"
            class="inline-flex min-h-[38px] items-center rounded-ctrl border border-border-strong bg-bg-surface px-3 py-1.5 text-sm font-medium text-text-primary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            ดูตารางสอน
          </RouterLink>
        </div>
      </header>

      <main class="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <RouterView />
      </main>
    </div>

    <AccessCodeDialog />
  </div>
</template>
