<script setup>
import { House } from 'lucide-vue-next';
import { isMock } from '../api.js';
</script>

<template>
  <section
    data-testid="not-found"
    class="flex flex-col items-center justify-center rounded-card border border-border bg-bg-surface px-6 py-12 text-center shadow-card"
  >
    <p class="text-sm font-semibold text-text-muted tabular-nums">404</p>
    <h1 class="mt-1 text-2xl font-bold text-text-primary">ไม่พบหน้าที่ต้องการ</h1>
    <p class="mt-2 text-sm text-text-secondary">ลิงก์นี้อาจไม่ถูกต้องหรือถูกย้ายไปแล้ว</p>
    <RouterLink
      :to="{ path: '/', query: isMock() ? { mock: '1' } : {} }"
      class="btn-primary mt-6"
    >
      <House class="size-[18px]" :stroke-width="2" aria-hidden="true" />
      <span>กลับไปหน้าหลัก</span>
    </RouterLink>
  </section>
</template>
