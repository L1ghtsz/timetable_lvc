import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import StageProgress from './StageProgress.vue';

describe('StageProgress', () => {
  it('StageProgress shows three stages with seconds', () => {
    const w = mount(StageProgress, {
      props: {
        status: 'running',
        stage: 'ga',
        stages: [
          { stage: 'heuristic', seconds: 2.1, hard_violations: 3, soft_score: 800 },
          { stage: 'cpsat', seconds: 38.7, hard_violations: 0, soft_score: 240 },
        ],
      },
    });
    expect(w.findAll('li')).toHaveLength(3);
    expect(w.text()).toContain('2.1 วินาที');
    expect(w.text()).toContain('38.7 วินาที');
    expect(w.text()).toContain('จัดร่างเริ่มต้น');
    expect(w.text()).toContain('ปรับให้ดีขึ้น');
  });
});
