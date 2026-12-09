import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import TimetableGrid from './TimetableGrid.vue';
import { formatPickerOptions } from '../nav.js';
import mock from '../mock/result.json';

const G1 = '682010101';

describe('TimetableGrid', () => {
  it('TimetableGrid renders block spanning length columns', () => {
    const w = mount(TimetableGrid, { props: { result: mock, view: 'group', id: G1 } });
    const spanned = w.findAll('td[colspan="4"]');
    expect(spanned.some((td) => td.text().includes('ระบบไฟฟ้ายานยนต์'))).toBe(true);
  });

  it('TimetableGrid shows styled header, lunch column, sticky day header, and activity style', () => {
    const w = mount(TimetableGrid, { props: { result: mock, view: 'group', id: G1 } });
    expect(w.find('thead th.corner-head').text()).toBe('วัน');
    expect(w.findAll('thead th.period-head').length).toBeGreaterThan(0);
    expect(w.find('th.lunch-head').text()).toContain('พักเที่ยง');
    expect(w.findAll('td.cell-lunch')).toHaveLength(5);
    expect(w.find('td.cell-lunch').text()).toContain('พักเที่ยง');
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

  it('formats picker labels with names only, duplicate group numbering, and empty-name fallback', () => {
    const groups = {
      '672010102': 'ช่างยนต์ ปวช.3 (672010102)',
      '672010101': 'ช่างยนต์ ปวช.3 (672010101)',
      '682010101': 'ช่างไฟฟ้า ปวช.1 (682010101)',
      '690000001': '',
    };
    expect(formatPickerOptions(groups, 'group')).toEqual([
      { id: '672010101', name: 'ช่างยนต์ ปวช.3 กลุ่ม 1' },
      { id: '672010102', name: 'ช่างยนต์ ปวช.3 กลุ่ม 2' },
      { id: '682010101', name: 'ช่างไฟฟ้า ปวช.1' },
      { id: '690000001', name: '690000001' },
    ]);
    expect(formatPickerOptions({ T01: 'ครูสมชาย', T02: '  ' }, 'teacher')).toEqual([
      { id: 'T01', name: 'ครูสมชาย' },
      { id: 'T02', name: 'T02' },
    ]);
    expect(formatPickerOptions({ R101: 'ห้อง 101', R102: '' }, 'room')).toEqual([
      { id: 'R101', name: 'ห้อง 101' },
      { id: 'R102', name: 'R102' },
    ]);
  });
});
