import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import StageProgress from './StageProgress.vue';

afterEach(() => vi.useRealTimers());

describe('StageProgress', () => {
  it('StageProgress shows plain Thai stages, seconds, hides draft violations, and marks active stage', () => {
    const w = mount(StageProgress, {
      props: {
        status: 'running',
        // engine/cli.py writes the last completed stage into `stage`
        stage: 'cpsat',
        stages: [
          { stage: 'heuristic', seconds: 2.1, hard_violations: 3, soft_score: 800 },
          { stage: 'cpsat', seconds: 38.7, hard_violations: 0, soft_score: 240 },
        ],
      },
    });
    const items = w.findAll('li');
    expect(items).toHaveLength(3);
    expect(w.text()).toContain('2.1 วินาที');
    expect(w.text()).toContain('38.7 วินาที');
    expect(w.text()).toContain('1. ร่างตารางเบื้องต้น');
    expect(w.text()).toContain('2. ตรวจและจัดไม่ให้ชน');
    expect(w.text()).toContain('3. ปรับตารางให้สมดุล');
    expect(items[0].text()).not.toContain('ผิดกฎ');
    expect(items[1].text()).toContain('ไม่พบคาบชน');
    expect(items[2].attributes('data-state')).toBe('active');
    w.unmount();
  });

  it('computes progress percent, ticks smoothly between polls, and caps at 95% while running', async () => {
    vi.useFakeTimers();
    const w = mount(StageProgress, {
      props: { status: 'running', stage: 'cpsat', stages: [], elapsedSec: 30, timeLimit: 100 },
    });
    const bar = w.get('[role="progressbar"]');
    expect(bar.attributes('aria-valuenow')).toBe('30');
    expect(w.get('[data-testid="solve-progress-pct"]').text()).toBe('30%');
    expect(w.get('[data-testid="solve-progress-time"]').text()).toContain('ผ่านไปแล้ว 30 วินาที');
    expect(w.get('[data-testid="solve-progress-time"]').text()).toContain('สูงสุดประมาณ 1 นาที 40 วินาที');

    // Smooth local tick between polls (+5s -> 35%)
    await vi.advanceTimersByTimeAsync(5000);
    await w.vm.$nextTick();
    expect(bar.attributes('aria-valuenow')).toBe('35');

    // Cap at 95% even when elapsed exceeds time_limit
    await w.setProps({ elapsedSec: 120, timeLimit: 100 });
    expect(bar.attributes('aria-valuenow')).toBe('95');
    expect(w.get('[data-testid="solve-progress-pct"]').text()).toBe('95%');
    w.unmount();
  });

  it('shows 100% when done and shows รอคิว (not 0%) when queued', async () => {
    const queued = mount(StageProgress, {
      props: { status: 'queued', stage: '', stages: [], timeLimit: 120 },
    });
    const qBar = queued.get('[role="progressbar"]');
    expect(queued.get('[data-testid="solve-progress-pct"]').text()).toBe('รอคิว');
    expect(queued.get('[data-testid="solve-progress-pct"]').text()).not.toContain('0%');
    expect(qBar.attributes('aria-valuenow')).toBeUndefined();
    queued.unmount();

    const done = mount(StageProgress, {
      props: { status: 'optimal', stage: 'ga', stages: [], elapsedSec: 42, timeLimit: 120 },
    });
    expect(done.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('100');
    expect(done.get('[data-testid="solve-progress-pct"]').text()).toBe('100%');
    done.unmount();
  });
});
