import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import TimetableGrid from './TimetableGrid.vue';
import mock from '../mock/result.json';

const G1 = '682010101';

describe('TimetableGrid', () => {
  it('TimetableGrid renders block spanning length columns', () => {
    const w = mount(TimetableGrid, { props: { result: mock, view: 'group', id: G1 } });
    const spanned = w.findAll('td[colspan="4"]');
    expect(spanned.some((td) => td.text().includes('ระบบไฟฟ้ายานยนต์'))).toBe(true);
  });

  it('TimetableGrid shows lunch column, sticky day header, and activity style', () => {
    const w = mount(TimetableGrid, { props: { result: mock, view: 'group', id: G1 } });
    expect(w.find('th.lunch-head').text()).toContain('พักเที่ยง');
    expect(w.findAll('td.cell-lunch')).toHaveLength(5);
    expect(w.find('td.cell-activity').text()).toContain('กิจกรรมแนะแนว');
    expect(w.find('td.cell-activity').text()).toContain('กิจกรรม');
    expect(w.find('tbody th.day-head').classes()).toContain('sticky');
  });

  it('TimetableGrid switches group/teacher/room views and hides repeated room in room view', async () => {
    const w = mount(TimetableGrid, { props: { result: mock, view: 'group', id: G1 } });
    expect(w.text()).toContain('ครูสุดา');
    await w.setProps({ view: 'teacher', id: 'T02' });
    expect(w.text()).toContain('ปวช.2 การบัญชี (1)');
    await w.setProps({ view: 'room', id: 'R201' });
    expect(w.text()).toContain('ครูวิไล');
    expect(w.text()).toContain('ปวช.2 การบัญชี (1)');
    expect(w.find('td.cell-block').text()).not.toContain('ห้อง 201');
  });
});
