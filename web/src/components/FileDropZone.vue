<script setup>
import { ref } from 'vue';

const props = defineProps({
  modelValue: { type: Object, default: null },
  maxMb: { type: Number, default: 5 },
  disabled: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue', 'error']);

const inputRef = ref(null);
const dragging = ref(false);
const localError = ref('');
const notice = ref('');

function checkFile(f) {
  const name = (f?.name || '').toLowerCase();
  if (!name.endsWith('.zip') && !name.endsWith('.xlsx')) return 'รองรับเฉพาะไฟล์ .zip หรือ .xlsx';
  if (f.size > props.maxMb * 1024 * 1024) return `ไฟล์ใหญ่เกิน ${props.maxMb} MB`;
  return '';
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function handleFiles(fileList) {
  if (props.disabled) return;
  const files = Array.from(fileList || []);
  if (!files.length) return;
  notice.value = files.length > 1 ? `เลือกเฉพาะไฟล์แรกจาก ${files.length} ไฟล์ที่วาง` : '';
  const picked = files[0];
  const problem = checkFile(picked);
  if (problem) {
    localError.value = problem;
    emit('update:modelValue', null);
    emit('error', problem);
    return;
  }
  localError.value = '';
  emit('error', '');
  emit('update:modelValue', picked);
}

function openPicker() {
  if (props.disabled) return;
  inputRef.value?.click();
}

function onInputChange(e) {
  handleFiles(e.target.files);
  e.target.value = '';
}

function onDrop(e) {
  dragging.value = false;
  handleFiles(e.dataTransfer?.files);
}

function clearFile() {
  localError.value = '';
  notice.value = '';
  if (inputRef.value) inputRef.value.value = '';
  emit('error', '');
  emit('update:modelValue', null);
}
</script>

<template>
  <div class="space-y-2">
    <input
      ref="inputRef"
      type="file"
      accept=".zip,.xlsx"
      aria-label="ไฟล์ข้อมูล"
      class="sr-only"
      :disabled="disabled"
      @change="onInputChange"
    />

    <div
      v-if="!modelValue"
      role="button"
      tabindex="0"
      data-testid="dropzone"
      :aria-disabled="disabled ? 'true' : undefined"
      class="flex cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      :class="[
        dragging ? 'border-solid border-primary bg-primary-soft' : 'border-border-strong bg-bg-page hover:border-primary hover:bg-primary-soft/50',
        disabled ? 'pointer-events-none opacity-60' : '',
      ]"
      @click="openPicker"
      @keydown.enter.prevent="openPicker"
      @keydown.space.prevent="openPicker"
      @dragenter.prevent="dragging = true"
      @dragover.prevent="dragging = true"
      @dragleave.self="dragging = false"
      @drop.prevent="onDrop"
    >
      <svg class="mb-3 size-10 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
      </svg>
      <p class="text-base font-bold text-text-primary">ลากไฟล์มาวางที่นี่ หรือ คลิกเพื่อเลือกไฟล์</p>
      <p class="mt-1 text-xs text-text-muted">รองรับ .zip หรือ .xlsx ไม่เกิน {{ maxMb }} MB</p>
    </div>

    <div
      v-else
      data-testid="selected-file"
      class="flex flex-col gap-3 rounded-card border border-primary-border bg-primary-soft/60 p-4 sm:flex-row sm:items-center sm:justify-between"
      @dragenter.prevent="dragging = true"
      @dragover.prevent="dragging = true"
      @dragleave.self="dragging = false"
      @drop.prevent="onDrop"
    >
      <div class="min-w-0">
        <p class="truncate font-bold text-text-primary">{{ modelValue.name }}</p>
        <p class="text-xs text-text-secondary tabular-nums">{{ formatSize(modelValue.size) }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-3 py-2 text-sm font-semibold text-text-primary hover:bg-bg-subtle disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :disabled="disabled"
          @click="openPicker"
        >เปลี่ยนไฟล์</button>
        <button
          type="button"
          class="min-h-[44px] rounded-ctrl border border-error-border bg-bg-surface px-3 py-2 text-sm font-semibold text-error hover:bg-error-bg disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :disabled="disabled"
          @click="clearFile"
        >ลบ</button>
      </div>
    </div>

    <p v-if="notice" role="status" class="rounded-ctrl border border-info-border bg-info-bg px-3 py-2 text-xs text-info">{{ notice }}</p>
    <p v-if="localError" role="alert" class="rounded-ctrl border border-error-border bg-error-bg px-3 py-2 text-sm text-error">{{ localError }}</p>
  </div>
</template>
