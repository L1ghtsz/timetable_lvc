<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import {
  TERMINAL, LOST_MESSAGE, LAST_JOB_KEY, isMock, isLostJob, forgetLastJob,
  mockUpload, uploadFile, startSolve, pollResult, downloadFile,
} from '../api.js';
import { goTo, pageHref } from '../nav.js';
import StageProgress from '../components/StageProgress.vue';
import IssueList from '../components/IssueList.vue';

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
const solving = ref(false);
const progress = ref({ status: '', stage: '', stages: [] });
const finished = ref(null);
const error = ref('');
let poller = null;

const canSolve = computed(() => !!jobId.value && validation.value?.ok !== false && !solving.value && !busy.value);

function checkFile(f) {
  const name = f.name.toLowerCase();
  if (!name.endsWith('.zip') && !name.endsWith('.xlsx')) return 'รองรับเฉพาะไฟล์ .zip หรือ .xlsx';
  if (f.size > MAX_MB * 1024 * 1024) return `ไฟล์ใหญ่เกิน ${MAX_MB} MB`;
  return '';
}

function applyUpload(res) {
  jobId.value = res.job_id;
  validation.value = res.validation;
  summary.value = res.summary;
  finished.value = null;
  progress.value = { status: '', stage: '', stages: [] };
  error.value = '';
  if (!isMock()) localStorage.setItem(LAST_JOB_KEY, res.job_id);
}

function applyProgress(r) {
  progress.value = { status: r.status, stage: r.stage, stages: r.stages || [] };
  solving.value = !TERMINAL.includes(r.status);
  if (!solving.value) finished.value = r;
}

// Follows a job until it ends. Failure with a lost job clears the saved id.
function follow(id, onSuccess) {
  poller?.stop();
  poller = pollResult(id, applyProgress);
  poller.done
    .then((r) => {
      if (onSuccess && ['optimal', 'feasible'].includes(r.status)) goTo(router, `/jobs/${id}`);
    })
    .catch((err) => {
      solving.value = false;
      if (isLostJob(err)) {
        forgetLastJob();
        jobId.value = '';
        error.value = LOST_MESSAGE;
      } else {
        error.value = err.message;
      }
    });
}

async function upload() {
  if (!file.value) return (error.value = 'กรุณาเลือกไฟล์ก่อน');
  const problem = checkFile(file.value);
  if (problem) return (error.value = problem);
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
  solving.value = true;
  progress.value = { status: 'queued', stage: '', stages: [] };
  try {
    await startSolve(jobId.value);
  } catch (err) {
    // 409 = already running (e.g. after refresh); keep following it.
    if (err.status !== 409) {
      solving.value = false;
      return (error.value = err.message);
    }
  }
  follow(jobId.value, true);
}

async function template() {
  error.value = '';
  try {
    await downloadFile('/api/template', 'template.xlsx');
  } catch (err) {
    error.value = err.message;
  }
}

onMounted(() => {
  if (isMock()) return applyUpload(mockUpload());
  const saved = localStorage.getItem(LAST_JOB_KEY);
  if (saved) {
    jobId.value = saved;
    follow(saved, false);
  }
});
onUnmounted(() => poller?.stop());
</script>

<template>
  <div class="space-y-6">
    <h1 class="text-2xl font-bold">อัปโหลดข้อมูลและจัดตาราง</h1>

    <p v-if="props.lost && !jobId" role="alert" class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">{{ LOST_MESSAGE }}</p>
    <p v-if="error" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-3 text-sm">{{ error }}</p>

    <section class="rounded-xl border border-border bg-white p-4 space-y-3">
      <h2 class="font-bold">1. เลือกไฟล์ข้อมูล (.zip หรือ .xlsx ไม่เกิน {{ MAX_MB }} MB)</h2>
      <div class="flex flex-wrap items-center gap-3">
        <input type="file" accept=".zip,.xlsx" aria-label="ไฟล์ข้อมูล" @change="file = $event.target.files?.[0] || null" />
        <button type="button" class="rounded-md bg-primary px-4 py-2 text-white disabled:opacity-50" :disabled="busy" @click="upload">
          {{ busy ? 'กำลังตรวจข้อมูล…' : 'อัปโหลดและตรวจข้อมูล' }}
        </button>
        <button type="button" class="rounded-md border border-border px-4 py-2" @click="template">ดาวน์โหลดแม่แบบ .xlsx</button>
      </div>
    </section>

    <section v-if="validation" class="rounded-xl border border-border bg-white p-4 space-y-3">
      <h2 class="font-bold">2. ผลการตรวจข้อมูล</h2>
      <dl v-if="summary" class="grid grid-cols-2 gap-2 sm:grid-cols-4 text-sm">
        <div v-for="[key, label] in SUMMARY" :key="key" class="rounded-md bg-slate-50 p-2">
          <dt class="text-slate-500">{{ label }}</dt>
          <dd class="font-bold">{{ summary[key] }}</dd>
        </div>
      </dl>
      <p v-if="validation.ok === false" class="text-sm font-bold text-red-700">ยังจัดตารางไม่ได้ กรุณาแก้ข้อผิดพลาดด้านล่างแล้วอัปโหลดใหม่</p>
      <IssueList :issues="[...(validation.errors || []), ...(validation.warnings || [])]" />
    </section>

    <section v-if="jobId" class="rounded-xl border border-border bg-white p-4 space-y-3">
      <h2 class="font-bold">3. จัดตาราง</h2>
      <button type="button" data-testid="solve-btn" class="rounded-md bg-primary px-4 py-2 text-white disabled:opacity-50" :disabled="!canSolve" @click="solve">
        {{ solving ? 'กำลังจัดตาราง…' : 'จัดตาราง' }}
      </button>
      <StageProgress v-if="solving || progress.status" :status="progress.status" :stage="progress.stage" :stages="progress.stages" />
      <div v-if="finished && !solving && finished.status !== 'optimal' && finished.status !== 'feasible'" class="space-y-2">
        <p class="text-sm font-bold text-red-700">{{ finished.status === 'infeasible' ? 'จัดตารางไม่ได้ ตามสาเหตุด้านล่าง' : 'เกิดข้อผิดพลาดระหว่างจัดตาราง' }}</p>
        <IssueList :issues="finished.issues || []" />
      </div>
      <p v-if="finished && (finished.status === 'optimal' || finished.status === 'feasible') && !solving">
        <a :href="pageHref(`/jobs/${jobId}`)" class="font-bold text-primary underline">ดูตารางล่าสุด</a>
      </p>
    </section>
  </div>
</template>
