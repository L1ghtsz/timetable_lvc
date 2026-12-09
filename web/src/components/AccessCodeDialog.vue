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
  <div v-if="accessCodeState.open" class="fixed inset-0 z-50 flex items-center justify-center bg-text/50 p-4" role="dialog" aria-modal="true" aria-labelledby="access-title">
    <form class="w-full max-w-sm rounded-card border border-border bg-surface p-6 shadow-float" @submit.prevent="onSubmit">
      <h2 id="access-title" class="mb-3 text-lg font-bold text-text">กรุณาใส่รหัสเข้าใช้งาน</h2>
      <input
        v-model="code"
        type="password"
        autocomplete="off"
        placeholder="ใส่รหัสเข้าใช้งาน"
        aria-label="รหัสเข้าใช้งาน"
        class="min-h-[44px] w-full rounded-ctrl border border-border-field bg-surface px-3 py-2 text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      />
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="btn-secondary" @click="cancelAccessCode">ยกเลิก</button>
        <button type="submit" class="btn-primary" :disabled="!code.trim()">เข้าใช้งาน</button>
      </div>
    </form>
  </div>
</template>
