<script setup>
import { CircleCheck, CircleX, TriangleAlert, Info, X } from 'lucide-vue-next';
import { useToast } from '../toast.js';

const { toasts, dismiss, pause, resume } = useToast();

const STYLES = {
  success: { bar: 'border-l-success', iconClass: 'text-success', Icon: CircleCheck },
  error: { bar: 'border-l-error', iconClass: 'text-error', Icon: CircleX },
  warning: { bar: 'border-l-warning', iconClass: 'text-warning', Icon: TriangleAlert },
  info: { bar: 'border-l-info', iconClass: 'text-info', Icon: Info },
};
</script>

<template>
  <div
    data-testid="toast-host"
    class="pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2 sm:top-4 sm:right-4 sm:bottom-auto sm:left-auto sm:translate-x-0"
  >
    <TransitionGroup name="toast">
      <div
        v-for="item in toasts"
        :key="item.id"
        :data-testid="`toast-${item.type}`"
        :role="item.type === 'error' ? 'alert' : 'status'"
        :aria-live="item.type === 'error' ? 'assertive' : 'polite'"
        class="pointer-events-auto flex items-start gap-2.5 rounded-card border border-border border-l-4 bg-surface p-3 shadow-float"
        :class="STYLES[item.type]?.bar || 'border-l-ink'"
        @mouseenter="pause(item.id)"
        @mouseleave="resume(item.id)"
      >
        <component
          :is="STYLES[item.type]?.Icon || Info"
          class="mt-0.5 size-[18px] shrink-0"
          :class="STYLES[item.type]?.iconClass || 'text-ink'"
          :stroke-width="2"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1 text-sm">
          <p class="font-semibold text-text">{{ item.message }}</p>
          <p v-if="item.detail" class="mt-0.5 text-xs text-text-muted">{{ item.detail }}</p>
        </div>
        <button
          type="button"
          data-testid="toast-close"
          aria-label="ปิดการแจ้งเตือน"
          title="ปิดการแจ้งเตือน"
          class="flex size-7 shrink-0 items-center justify-center rounded-ctrl text-text-muted hover:bg-ink-soft hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          @click="dismiss(item.id)"
        >
          <X class="size-4" :stroke-width="2" aria-hidden="true" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
