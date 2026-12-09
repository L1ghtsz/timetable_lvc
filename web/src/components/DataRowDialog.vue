<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { refForColumn, refOptions, validateRow, normalizeRow } from '../dataRules.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  tableLabel: { type: String, default: '' },
  tableSchema: { type: Object, default: null },
  schema: { type: Object, default: () => ({}) },
  allTables: { type: Object, default: () => ({}) },
  existingRows: { type: Array, default: () => [] },
  editIndex: { type: Number, default: -1 },
  initialRow: { type: Object, default: null },
  saving: { type: Boolean, default: false },
  serverError: { type: String, default: '' },
});
const emit = defineEmits(['close', 'save']);

const form = ref({});
const fieldErrors = ref({});
const inputRefs = ref({});

const isEdit = computed(() => props.editIndex >= 0);
const columns = computed(() => props.tableSchema?.columns || []);
const title = computed(() =>
  isEdit.value
    ? `แก้ไข${props.tableLabel} (แถวที่ ${props.editIndex + 2})`
    : `เพิ่ม${props.tableLabel}`,
);

function buildInitial() {
  const next = {};
  for (const col of columns.value) {
    next[col.name] = String(props.initialRow?.[col.name] ?? '');
  }
  form.value = next;
  fieldErrors.value = {};
}

watch(
  () => [props.open, props.editIndex, props.initialRow],
  async ([isOpen]) => {
    if (!isOpen) return;
    buildInitial();
    await nextTick();
    const firstCol = columns.value[0]?.name;
    if (firstCol) inputRefs.value[firstCol]?.focus?.();
  },
  { immediate: true },
);

const refMetaByCol = computed(() => {
  const out = {};
  for (const col of columns.value) {
    const r = refForColumn(props.tableSchema, col.name);
    if (!r) continue;
    const meta = refOptions(r, props.allTables, props.schema);
    const current = String(form.value[col.name] ?? '').trim();
    const hasCurrent = !current || meta.options.some((o) => o.value === current);
    const options = hasCurrent
      ? meta.options
      : [{ value: current, label: `${current} (ไม่อยู่ในตาราง${meta.targetLabel})` }, ...meta.options];
    out[col.name] = { ...meta, options };
  }
  return out;
});

function close() {
  if (props.saving) return;
  emit('close');
}

function onKeydown(e) {
  if (e.key === 'Escape' && props.open) close();
}

async function onSubmit() {
  const check = validateRow(form.value, props.tableSchema, props.existingRows, props.editIndex);
  fieldErrors.value = check.fieldErrors;
  if (!check.ok) {
    await nextTick();
    const firstErrCol = columns.value.find((c) => check.fieldErrors[c.name])?.name;
    if (firstErrCol) inputRefs.value[firstErrCol]?.focus?.();
    return;
  }
  const merged = props.initialRow ? { ...props.initialRow, ...form.value } : { ...form.value };
  emit('save', normalizeRow(merged, columns.value));
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div
    v-if="open"
    data-testid="row-dialog"
    class="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="row-dialog-title"
    @click.self="close"
  >
    <form
      class="flex max-h-[90vh] w-full max-w-lg flex-col rounded-card border border-border bg-bg-surface shadow-card"
      novalidate
      @submit.prevent="onSubmit"
    >
      <div class="flex items-center justify-between border-b border-border px-5 py-4">
        <h2 id="row-dialog-title" class="text-lg font-bold text-text-primary">{{ title }}</h2>
        <button
          type="button"
          aria-label="ปิดหน้าต่าง"
          class="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-ctrl text-text-secondary hover:bg-bg-subtle disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :disabled="saving"
          @click="close"
        >
          ×
        </button>
      </div>

      <div class="space-y-4 overflow-y-auto px-5 py-4">
        <p v-if="serverError" role="alert" data-testid="row-dialog-error" class="rounded-ctrl border border-error-border bg-error-bg px-3 py-2 text-sm text-error">
          {{ serverError }}
        </p>

        <div v-for="col in columns" :key="col.name" class="space-y-1">
          <label :for="`field-${col.name}`" class="block text-sm font-semibold text-text-primary">
            {{ col.name }}
            <span v-if="col.required" class="text-error" aria-hidden="true">*</span>
          </label>

          <template v-if="refMetaByCol[col.name]">
            <select
              :id="`field-${col.name}`"
              :ref="(el) => { if (el) inputRefs[col.name] = el; }"
              v-model="form[col.name]"
              :disabled="saving"
              :aria-invalid="fieldErrors[col.name] ? 'true' : undefined"
              class="min-h-[44px] w-full rounded-ctrl border bg-bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :class="fieldErrors[col.name] ? 'border-error' : 'border-border-strong'"
              @change="delete fieldErrors[col.name]"
            >
              <option value="">-- เลือก{{ col.name }} --</option>
              <option v-for="opt in refMetaByCol[col.name].options" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
            <p v-if="refMetaByCol[col.name].options.length === 0" class="text-xs text-warning">
              ยังไม่มีข้อมูลในแท็บ "{{ refMetaByCol[col.name].targetLabel }}" กรุณาเพิ่มข้อมูลในแท็บนั้นก่อน
            </p>
          </template>

          <template v-else-if="col.type === 'enum'">
            <input
              :id="`field-${col.name}`"
              :ref="(el) => { if (el) inputRefs[col.name] = el; }"
              v-model="form[col.name]"
              type="text"
              :list="`enum-${col.name}`"
              :placeholder="`เลือกหรือพิมพ์${col.name}`"
              :disabled="saving"
              :aria-invalid="fieldErrors[col.name] ? 'true' : undefined"
              class="min-h-[44px] w-full rounded-ctrl border bg-bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :class="fieldErrors[col.name] ? 'border-error' : 'border-border-strong'"
              @input="delete fieldErrors[col.name]"
            />
            <datalist :id="`enum-${col.name}`">
              <option v-for="opt in (col.options || [])" :key="opt" :value="opt" />
            </datalist>
          </template>

          <input
            v-else-if="col.type === 'int'"
            :id="`field-${col.name}`"
            :ref="(el) => { if (el) inputRefs[col.name] = el; }"
            v-model="form[col.name]"
            type="number"
            inputmode="numeric"
            step="1"
            :disabled="saving"
            :aria-invalid="fieldErrors[col.name] ? 'true' : undefined"
            class="min-h-[44px] w-full rounded-ctrl border bg-bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :class="fieldErrors[col.name] ? 'border-error' : 'border-border-strong'"
            @input="delete fieldErrors[col.name]"
          />

          <input
            v-else
            :id="`field-${col.name}`"
            :ref="(el) => { if (el) inputRefs[col.name] = el; }"
            v-model="form[col.name]"
            type="text"
            :disabled="saving"
            :aria-invalid="fieldErrors[col.name] ? 'true' : undefined"
            class="min-h-[44px] w-full rounded-ctrl border bg-bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :class="fieldErrors[col.name] ? 'border-error' : 'border-border-strong'"
            @input="delete fieldErrors[col.name]"
          />

          <p v-if="fieldErrors[col.name]" role="alert" class="text-xs font-semibold text-error">
            {{ fieldErrors[col.name] }}
          </p>
        </div>
      </div>

      <div class="flex justify-end gap-2 border-t border-border px-5 py-3">
        <button
          type="button"
          class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-4 py-2 text-sm font-semibold text-text-secondary hover:bg-bg-subtle disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :disabled="saving"
          @click="close"
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          data-testid="row-dialog-save"
          class="min-h-[44px] rounded-ctrl bg-primary px-5 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :disabled="saving"
        >
          {{ saving ? 'กำลังบันทึก…' : 'บันทึก' }}
        </button>
      </div>
    </form>
  </div>
</template>
