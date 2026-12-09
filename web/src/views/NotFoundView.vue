<script setup>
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
      class="mt-6 inline-flex min-h-[44px] items-center rounded-ctrl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      กลับไปหน้าแดชบอร์ด
    </RouterLink>
  </section>
</template>
