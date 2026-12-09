import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import StageProgress from './StageProgress.vue';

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
  });
});
