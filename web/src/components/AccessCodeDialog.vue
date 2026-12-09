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
  <div v-if="accessCodeState.open" class="fixed inset-0 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="access-title">
    <form class="w-full max-w-sm rounded-xl bg-white p-6 shadow" @submit.prevent="onSubmit">
      <h2 id="access-title" class="mb-3 text-lg font-bold">กรุณาใส่รหัสเข้าใช้งาน</h2>
      <input v-model="code" type="password" autocomplete="off" aria-label="รหัสเข้าใช้งาน" class="w-full rounded-md border border-border px-3 py-2" />
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="rounded-md border border-border px-4 py-2" @click="cancelAccessCode">ยกเลิก</button>
        <button type="submit" class="rounded-md bg-primary px-4 py-2 text-white disabled:opacity-50" :disabled="!code.trim()">เข้าใช้งาน</button>
      </div>
    </form>
  </div>
</template>
