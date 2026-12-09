<script setup>
import { ref, nextTick } from 'vue';
import AccessCodeDialog from './components/AccessCodeDialog.vue';
import AppDrawer from './components/AppDrawer.vue';
import { pageHref } from './nav.js';

const drawerOpen = ref(false);
const menuBtnRef = ref(null);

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
      <header class="flex h-14 items-center gap-3 border-b border-border bg-bg-surface px-4 lg:hidden">
        <button
          ref="menuBtnRef"
          type="button"
          data-testid="menu-btn"
          aria-label="เปิดเมนู"
          aria-controls="app-drawer"
          :aria-expanded="drawerOpen ? 'true' : 'false'"
          class="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-ctrl border border-border bg-bg-surface text-text-primary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @click="drawerOpen = true"
        >
          <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <a :href="pageHref('/')" class="truncate text-base font-bold text-primary">ระบบจัดตารางสอนอาชีวะ</a>
      </header>

      <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <RouterView />
      </main>
    </div>

    <AccessCodeDialog />
  </div>
</template>
