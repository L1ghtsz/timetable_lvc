<script setup>
import AccessCodeDialog from './components/AccessCodeDialog.vue';
import { pageHref } from './nav.js';
</script>

<template>
  <div class="min-h-screen">
    <header class="border-b border-border bg-white">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <a :href="pageHref('/')" class="text-lg font-bold text-primary">ระบบจัดตารางสอนอาชีวะ</a>
      </div>
    </header>
    <main class="mx-auto max-w-6xl px-4 py-6">
      <RouterView />
    </main>
    <AccessCodeDialog />
  </div>
</template>
