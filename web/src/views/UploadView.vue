<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import {
  TERMINAL, LOST_MESSAGE, LAST_JOB_KEY, isMock, isLostJob, setLastJob, forgetLastJob,
  mockUpload, uploadFile, startSolve, pollResult, downloadFile,
} from '../api.js';
import { goTo, pageHref } from '../nav.js';
import StageProgress from '../components/StageProgress.vue';
import IssueList from '../components/IssueList.vue';
import FileDropZone from '../components/FileDropZone.vue';

const props = defineProps({ lost: { type: Boolean, default: false } });
const router = useRouter();

const MAX_MB = 5;
const SUMMARY = [
  ['groups', 'กลุ่มเรียน'], ['teachers', 'ครู'], ['rooms', 'ห้อง'], ['courses', 'วิชา'],
  ['sections', 'รายการสอน'], ['total_hours', 'ชั่วโมงรวม/สัปดาห์'], ['locks', 'การล็อกครู'],
];

const jobId = ref('');
const file = ref(null);
const validation = ref(null);
const summary = ref(null);
const busy = ref(false);
const downloadingTemplate = ref(false);
const solving = ref(false);
const progress = ref({ status: '', stage: '', stages: [] });
const finished = ref(null);
const error = ref('');
let poller = null;

const canSolve = computed(() => !!jobId.value && validation.value?.ok !== false && !solving.value && !busy.value);
const warningCount = computed(() => validation.value?.warnings?.length || 0);

function applyUpload(res) {
  poller?.stop();
  solving.value = false;
  jobId.value = res.job_id;
  validation.value = res.validation;
  summary.value = res.summary;
  finished.value = null;
  progress.value = { status: '', stage: '', stages: [] };
  error.value = '';
  setLastJob(res.job_id);
}

function applyProgress(r) {
  if (r.status === 'not_started') {
    solving.value = false;
    finished.value = null;
    progress.value = { status: '', stage: '', stages: [] };
    if (r.validation) validation.value = r.validation;
    if (r.summary) summary.value = r.summary;
    return;
  }
  progress.value = { status: r.status, stage: r.stage, stages: r.stages || [] };
  solving.value = !TERMINAL.includes(r.status);
  if (!solving.value) finished.value = r;
}

// Follows a job until it ends. `navigateOnFinish` jumps when solved (or when a resumed running job finishes).
function follow(id, navigateOnFinish) {
  poller?.stop();
  let sawActive = navigateOnFinish;
  poller = pollResult(id, (r) => {
    if (jobId.value !== id) return;
    if (r.status === 'queued' || r.status === 'running') sawActive = true;
    applyProgress(r);
  });
  poller.done
    .then((r) => {
      if (jobId.value !== id) return;
      if (sawActive && ['optimal', 'feasible'].includes(r.status)) goTo(router, `/jobs/${id}/dashboard`);
    })
    .catch((err) => {
      if (jobId.value !== id) return;
      solving.value = false;
      if (isLostJob(err)) {
        forgetLastJob();
        jobId.value = '';
        progress.value = { status: '', stage: '', stages: [] };
        error.value = LOST_MESSAGE;
      } else {
        error.value = err.message;
      }
    });
}

async function upload() {
  if (!file.value) return;
  poller?.stop();
  solving.value = false;
  busy.value = true;
  error.value = '';
  try {
    applyUpload(await uploadFile(file.value));
  } catch (err) {
    error.value = err.message;
  } finally {
    busy.value = false;
  }
}

async function solve() {
  error.value = '';
  finished.value = null;
  solving.value = true;
  progress.value = { status: 'queued', stage: '', stages: [] };
  try {
    await startSolve(jobId.value);
  } catch (err) {
    // 409 = already running (e.g. after refresh); keep following it.
    if (err.status !== 409) {
      solving.value = false;
      progress.value = { status: '', stage: '', stages: [] };
      return (error.value = err.message);
    }
  }
  follow(jobId.value, true);
}

async function template() {
  downloadingTemplate.value = true;
  error.value = '';
  try {
    await downloadFile('/api/template', 'template.xlsx');
  } catch (err) {
    if (!solving.value) error.value = err.message;
  } finally {
    downloadingTemplate.value = false;
  }
}

onMounted(() => {
  if (isMock()) return applyUpload(mockUpload());
  const saved = localStorage.getItem(LAST_JOB_KEY);
  if (saved) {
    jobId.value = saved;
    setLastJob(saved);
    follow(saved, false);
  }
});
onUnmounted(() => poller?.stop());
</script>

<template>
  <div class="space-y-6">
    <h1 class="text-2xl font-bold leading-[1.35] text-text-primary">อัปโหลดข้อมูลและจัดตาราง</h1>

    <p v-if="props.lost && !jobId" role="alert" class="rounded-ctrl border border-warning-border bg-warning-bg p-3 text-sm text-warning">{{ LOST_MESSAGE }}</p>
    <p v-if="error" role="alert" class="rounded-ctrl border border-error-border bg-error-bg p-3 text-sm text-error">{{ error }}</p>

    <section class="space-y-4 rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-bold text-text-primary">1. เลือกไฟล์ข้อมูล (.zip หรือ .xlsx ไม่เกิน {{ MAX_MB }} MB)</h2>
        <span class="inline-flex items-center rounded-pill border border-border bg-bg-surface px-2.5 py-0.5 text-xs font-semibold text-text-secondary">
          {{ file ? 'เลือกไฟล์แล้ว' : 'รอเลือกไฟล์' }}
        </span>
      </div>
      <FileDropZone v-model="file" :max-mb="MAX_MB" :disabled="busy || solving" @update:model-value="error = ''" />
      <div class="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          data-testid="upload-btn"
          class="min-h-[44px] rounded-ctrl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[38px]"
          :disabled="!file || busy || solving"
          @click="upload"
        >
          {{ busy ? 'กำลังตรวจข้อมูล…' : 'อัปโหลดและตรวจข้อมูล' }}
        </button>
        <button
          type="button"
          class="min-h-[44px] rounded-ctrl border border-border-strong bg-bg-surface px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-subtle disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[38px]"
          :disabled="downloadingTemplate"
          @click="template"
        >
          {{ downloadingTemplate ? 'กำลังสร้างแม่แบบ…' : 'ดาวน์โหลดแม่แบบ .xlsx' }}
        </button>
      </div>
      <p class="text-xs text-text-muted">หากส่งออก CSV จาก Excel ให้เลือก CSV UTF-8 เพื่อไม่ให้ภาษาไทยเพี้ยน</p>
      <details class="rounded-tile border border-border bg-bg-page px-3.5 py-2.5 text-sm text-text-secondary">
        <summary class="cursor-pointer font-semibold text-text-primary">วิธีล็อกครูผู้สอนในไฟล์แม่แบบ (แผ่นงาน teacher_locks)</summary>
        <ul class="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
          <li><strong>ถ้าเว้นว่างไว้:</strong> ระบบจะเลือกครูที่สอนวิชานั้นได้ให้อัตโนมัติและเกลี่ยภาระสอนให้สมดุล</li>
          <li><strong>ถ้าต้องการระบุครูเอง:</strong> เพิ่มแถวในแผ่นงาน <code>teacher_locks</code> ด้วยคอลัมน์ <code>รหัสกลุ่มเรียน</code>, <code>คีย์รายวิชา</code> และ <code>รหัสครู</code></li>
          <li><strong>การตรวจสอบ:</strong> รหัสไม่พบในตารางหลักจะแจ้งข้อผิดพลาด (สีแดง) ส่วนครูนอกรายชื่อใน <code>teacher_courses</code> จะแจ้งคำเตือนแต่ยังคงล็อกให้ตามที่ระบุ</li>
        </ul>
      </details>
    </section>

    <section v-if="validation" class="space-y-4 rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-bold text-text-primary">2. ผลการตรวจข้อมูล</h2>
        <span
          class="inline-flex items-center rounded-pill border px-2.5 py-0.5 text-xs font-semibold"
          :class="validation.ok !== false ? 'border-success-border bg-success-bg text-success' : 'border-error-border bg-error-bg text-error'"
        >
          {{ validation.ok !== false ? '✓ พร้อมจัดตาราง' : `ต้องแก้ ${(validation.errors || []).length} ข้อ` }}
        </span>
      </div>
      <p
        v-if="validation.ok !== false"
        role="status"
        class="rounded-ctrl border border-success-border bg-success-bg px-3 py-2 text-sm font-semibold text-success"
      >
        {{ warningCount ? `ตรวจข้อมูลผ่านแล้ว พร้อมจัดตารางสอน (มีคำเตือน ${warningCount} รายการ)` : 'ตรวจข้อมูลผ่านแล้ว พร้อมจัดตารางสอน' }}
      </p>
      <dl v-if="summary" class="grid grid-cols-2 gap-2.5 text-sm sm:grid-cols-4">
        <div
          v-for="[key, label] in SUMMARY"
          :key="key"
          class="rounded-tile border p-3"
          :class="key === 'locks' && summary[key] > 0 ? 'border-lock-border bg-lock-bg' : 'border-border/70 bg-bg-page'"
        >
          <dt class="text-xs text-text-secondary">{{ label }}</dt>
          <dd class="mt-0.5 font-bold tabular-nums" :class="key === 'locks' && summary[key] > 0 ? 'text-lock-text' : 'text-text-primary'">
            {{ key === 'locks' ? (summary[key] === 0 ? '0 (เลือกอัตโนมัติ)' : `${summary[key]} รายการ`) : summary[key] }}
          </dd>
        </div>
      </dl>
      <p v-if="validation.ok === false" class="text-sm font-bold text-error">ยังจัดตารางไม่ได้ กรุณาแก้ข้อผิดพลาดด้านล่างแล้วอัปโหลดใหม่</p>
      <IssueList :issues="[...(validation.errors || []), ...(validation.warnings || [])]" />
    </section>

    <section v-if="jobId" class="space-y-4 rounded-card border border-border bg-bg-surface p-4 shadow-card sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-bold text-text-primary">{{ validation ? '3. จัดตาราง' : 'งานจัดตารางล่าสุด' }}</h2>
        <span
          v-if="solving"
          class="inline-flex items-center rounded-pill border border-primary-border bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary"
        >
          กำลังประมวลผล
        </span>
      </div>
      <button
        type="button"
        data-testid="solve-btn"
        class="min-h-[44px] rounded-ctrl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[38px]"
        :disabled="!canSolve"
        @click="solve"
      >
        {{ solving ? 'กำลังจัดตาราง…' : 'จัดตาราง' }}
      </button>
      <StageProgress v-if="solving || progress.status" :status="progress.status" :stage="progress.stage" :stages="progress.stages" />
      <div v-if="finished && !solving && finished.status !== 'optimal' && finished.status !== 'feasible'" class="space-y-2">
        <p class="text-sm font-bold text-error">
          {{ finished.status === 'infeasible' ? 'จัดตารางไม่ได้ ตามสาเหตุด้านล่าง' : 'เกิดข้อผิดพลาดระหว่างจัดตาราง' }}
        </p>
        <IssueList :issues="finished.issues || []" />
      </div>
      <p v-if="finished && (finished.status === 'optimal' || finished.status === 'feasible') && !solving">
        <a :href="pageHref(`/jobs/${jobId}`)" class="inline-flex min-h-[44px] items-center font-bold text-primary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">ดูตารางล่าสุด</a>
      </p>
    </section>
  </div>
</template>
