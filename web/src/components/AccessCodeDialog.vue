<script setup>
import { ref } from 'vue';
import { accessCodeState, submitAccessCode, cancelAccessCode } from '../api.js';

const code = ref('');

function onSubmit() {
  submitAccessCode(code.value);
  code.value = '';
}
</script>

<template>
  <div v-if="accessCodeState.open" class="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4" role="dialog" aria-modal="true" aria-labelledby="access-title">
    <form class="w-full max-w-sm rounded-card border border-border bg-bg-surface p-6 shadow-card" @submit.prevent="onSubmit">
      <h2 id="access-title" class="mb-3 text-lg font-bold text-text-primary">กรุณาใส่รหัสเข้าใช้งาน</h2>
      <input
        v-model="code"
        type="password"
        autocomplete="off"
        placeholder="ใส่รหัสเข้าใช้งาน"
        aria-label="รหัสเข้าใช้งาน"
        class="min-h-[44px] w-full rounded-ctrl border border-border-strong bg-bg-surface px-3 py-2 text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      />
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-4 py-2 text-sm font-semibold text-text-secondary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" @click="cancelAccessCode">ยกเลิก</button>
        <button type="submit" class="min-h-[44px] rounded-ctrl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" :disabled="!code.trim()">เข้าใช้งาน</button>
      </div>
    </form>
  </div>
</template>
