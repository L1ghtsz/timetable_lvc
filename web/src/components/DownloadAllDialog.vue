<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { FileDown } from 'lucide-vue-next';

const props = defineProps({
  open: { type: Boolean, default: false },
  items: { type: Object, default: () => ({ groups: [], teachers: [], rooms: [] }) },
  filters: { type: Object, default: () => ({ dept: '', level: '' }) },
});
const emit = defineEmits(['close', 'confirm']);

const dialogRef = ref(null);
const cancelBtnRef = ref(null);
let previousFocus = null;

const sections = computed(() => [
  { key: 'groups', label: 'กลุ่มเรียน', list: props.items?.groups || [] },
  { key: 'teachers', label: 'ครู', list: props.items?.teachers || [] },
  { key: 'rooms', label: 'ห้อง', list: props.items?.rooms || [] },
]);
const totalPages = computed(() => sections.value.reduce((sum, s) => sum + s.list.length, 0));
const filterSummary = computed(() => {
  const parts = [];
  if (props.filters?.dept) parts.push(`แผนก ${props.filters.dept}`);
  if (props.filters?.level) parts.push(`ปวช.${props.filters.level}`);
  return parts.length ? `ตามตัวกรอง: ${parts.join(' · ')}` : 'ทุกแผนก ทุกระดับชั้น';
});

function close() {
  emit('close');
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
  async (isOpen, wasOpen) => {
    if (isOpen) {
      previousFocus = document.activeElement;
      await nextTick();
      cancelBtnRef.value?.focus?.();
    } else if (wasOpen) {
      await nextTick();
      previousFocus?.focus?.();
      previousFocus = null;
    }
  },
);

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div
    v-if="open"
    data-testid="download-all-dialog"
    class="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="download-all-dialog-title"
    @click.self="close"
  >
    <div ref="dialogRef" class="w-full max-w-lg rounded-card border border-border bg-surface p-5 shadow-float">
      <h2 id="download-all-dialog-title" class="text-lg font-bold text-text-primary">ดาวน์โหลดตารางสอนทั้งหมด?</h2>
      <p data-testid="download-all-filter-summary" class="mt-1 text-sm font-medium text-text-secondary">
        {{ filterSummary }}
      </p>

      <div
        v-if="totalPages > 0"
        data-testid="download-all-list"
        class="mt-3 max-h-[50vh] space-y-3 overflow-y-auto rounded-ctrl border border-border bg-bg-page/60 p-3 text-sm"
      >
        <div v-for="sec in sections" :key="sec.key" :data-testid="`download-all-section-${sec.key}`">
          <h3 class="font-semibold text-text-primary">{{ sec.label }} ({{ sec.list.length }})</h3>
          <ul v-if="sec.list.length" class="mt-1 list-disc space-y-0.5 pl-5 text-text-secondary">
            <li v-for="item in sec.list" :key="item.id">{{ item.name }}</li>
          </ul>
          <p v-else class="mt-0.5 text-xs text-text-muted">—</p>
        </div>
      </div>
      <p
        v-else
        data-testid="download-all-empty"
        class="mt-3 rounded-ctrl border border-border bg-bg-page p-4 text-center text-sm text-text-secondary"
      >
        ไม่มีรายการตรงกับตัวกรอง
      </p>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span data-testid="download-all-total" class="text-sm font-semibold text-text-primary tabular-nums">
          รวม {{ totalPages }} หน้า
        </span>
        <div class="flex gap-2">
          <button
            ref="cancelBtnRef"
            type="button"
            data-testid="download-all-cancel"
            class="btn-secondary"
            @click="close"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            data-testid="download-all-confirm"
            class="btn-download"
            :disabled="totalPages === 0"
            @click="emit('confirm')"
          >
            <FileDown class="size-[18px]" :stroke-width="2" aria-hidden="true" />
            <span>ดาวน์โหลดทั้งหมด</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
