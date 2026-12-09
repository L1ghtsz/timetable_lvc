<script setup>
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { Trash2, Loader2 } from 'lucide-vue-next';

const props = defineProps({
  open: { type: Boolean, default: false },
  rowNum: { type: Number, default: 2 },
  summary: { type: String, default: '' },
  tableLabel: { type: String, default: '' },
  references: { type: Array, default: () => [] },
  saving: { type: Boolean, default: false },
  serverError: { type: String, default: '' },
});
const emit = defineEmits(['close', 'confirm', 'jump']);

const dialogRef = ref(null);
const okBtnRef = ref(null);
const cancelBtnRef = ref(null);

function close() {
  if (props.saving) return;
  emit('close');
}

function formatRows(rows) {
  const shown = rows.slice(0, 5).map((r) => `แถวที่ ${r}`).join(', ');
  return rows.length > 5 ? `${shown} และอีก ${rows.length - 5} แถว` : shown;
}

function onKeydown(e) {
  if (!props.open) return;
  if (e.key === 'Escape') {
    close();
    return;
  }
  if (e.key === 'Tab' && dialogRef.value) {
    const focusables = dialogRef.value.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])');
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) return;
    await nextTick();
    (props.references.length ? okBtnRef.value : cancelBtnRef.value)?.focus?.();
  },
);

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div
    v-if="open"
    data-testid="delete-dialog"
    class="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="delete-dialog-title"
    @click.self="close"
  >
    <div ref="dialogRef" class="w-full max-w-lg rounded-card border border-border bg-surface p-5 shadow-float">
      <template v-if="references.length">
        <h2 id="delete-dialog-title" class="text-lg font-bold text-error">ยังลบแถวนี้ไม่ได้</h2>
        <p class="mt-2 text-sm text-text-secondary">
          แถวที่ {{ rowNum }} ({{ summary }}) ยังถูกใช้งานอยู่ในตารางอื่น กรุณาไปลบหรือเปลี่ยนข้อมูลที่อ้างถึงด้านล่างก่อน:
        </p>
        <ul class="mt-3 space-y-2 text-sm">
          <li
            v-for="ref in references"
            :key="ref.table"
            class="flex flex-wrap items-center justify-between gap-2 rounded-ctrl border border-error-border bg-error-bg/60 px-3 py-2"
          >
            <span class="text-text-primary">
              <strong>{{ ref.label }}</strong> ({{ formatRows(ref.rows) }})
            </span>
            <button
              type="button"
              :data-testid="`jump-${ref.table}`"
              class="btn-secondary text-xs"
              @click="emit('jump', ref.table)"
            >
              ไปที่แท็บนี้
            </button>
          </li>
        </ul>
        <div class="mt-5 flex justify-end">
          <button
            ref="okBtnRef"
            type="button"
            data-testid="delete-dialog-ok"
            class="btn-primary"
            @click="close"
          >
            เข้าใจแล้ว
          </button>
        </div>
      </template>

      <template v-else>
        <h2 id="delete-dialog-title" class="text-lg font-bold text-text-primary">ยืนยันการลบข้อมูล</h2>
        <p class="mt-2 text-sm text-text-secondary">
          ต้องการลบแถวที่ {{ rowNum }} ({{ summary }}) ออกจาก "{{ tableLabel }}" ใช่หรือไม่? ระบบจะตรวจข้อมูลใหม่ทันทีหลังลบ
        </p>
        <p v-if="serverError" role="alert" class="mt-3 rounded-ctrl border border-error-border bg-error-bg px-3 py-2 text-sm text-error">
          {{ serverError }}
        </p>
        <div class="mt-5 flex justify-end gap-2">
          <button
            ref="cancelBtnRef"
            type="button"
            class="btn-secondary"
            :disabled="saving"
            @click="close"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            data-testid="delete-dialog-confirm"
            class="btn-danger-solid"
            :disabled="saving"
            @click="emit('confirm')"
          >
            <Loader2 v-if="saving" class="size-[18px] animate-spin" :stroke-width="2" aria-hidden="true" />
            <Trash2 v-else class="size-[18px]" :stroke-width="2" aria-hidden="true" />
            <span>{{ saving ? 'กำลังลบ…' : 'ลบแถวนี้' }}</span>
          </button>
        </div>
      </template>
    </div>
  </div>
</template>
