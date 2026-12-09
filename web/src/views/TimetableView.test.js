import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import TimetableView from './TimetableView.vue';
import { createAppRouter } from '../router.js';
import mock from '../mock/result.json';
import mockData from '../mock/data.json';

afterEach(() => vi.unstubAllGlobals());

async function mountTimetable(query = '', tables = mockData.tables, dataOk = true) {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (url.startsWith('/api/data/')) {
      return dataOk
        ? new Response(JSON.stringify({ tables, validation: { ok: true, errors: [], warnings: [] } }), { status: 200 })
        : new Response(JSON.stringify({ detail: 'missing' }), { status: 500 });
    }
    return new Response(JSON.stringify(mock), { status: 200 });
  }));
  const router = createAppRouter(createMemoryHistory());
  await router.push(`/jobs/mock${query}`);
  await router.isReady();
  const wrapper = mount(TimetableView, { props: { id: 'mock' }, global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

describe('TimetableView filters', () => {
  it('narrows group, teacher, and room pickers by f_dept and f_level and persists URL filters', async () => {
    const groupIds = Object.keys(mock.groups);
    const groups = groupIds.map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i === 0 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': i === 0 ? '1' : '3',
    }));
    const { wrapper, router } = await mountTimetable('', { ...mockData.tables, student_groups: groups });

    await wrapper.get('[data-testid="timetable-filter-dept"]').setValue('ช่างยนต์');
    await flushPromises();
    await wrapper.get('[data-testid="timetable-filter-level"]').setValue('1');
    await flushPromises();

    expect(router.currentRoute.value.query.f_dept).toBe('ช่างยนต์');
    expect(router.currentRoute.value.query.f_level).toBe('1');
    const picker = wrapper.get('[data-testid="timetable-picker"]');
    expect(picker.findAll('option').map((o) => o.element.value)).toEqual([groupIds[0]]);

    const expectedEntries = mock.entries.filter((e) => e.group_id === groupIds[0]);
    await wrapper.get('[role="tablist"] button:nth-child(2)').trigger('click');
    await flushPromises();
    expect(new Set(picker.findAll('option').map((o) => o.element.value)))
      .toEqual(new Set(expectedEntries.map((e) => e.teacher_id)));

    await wrapper.get('[role="tablist"] button:nth-child(3)').trigger('click');
    await flushPromises();
    expect(new Set(picker.findAll('option').map((o) => o.element.value)))
      .toEqual(new Set(expectedEntries.map((e) => e.room_id)));

    wrapper.unmount();
  });

  it('ignores bogus f_dept / f_level values and shows all groups', async () => {
    const { wrapper } = await mountTimetable('?f_dept=bogus&f_level=99');
    expect(wrapper.get('[data-testid="timetable-filter-dept"]').element.value).toBe('');
    expect(wrapper.get('[data-testid="timetable-filter-level"]').element.value).toBe('');
    expect(wrapper.get('[data-testid="timetable-picker"]').findAll('option')).toHaveLength(Object.keys(mock.groups).length);
    expect(wrapper.find('[data-testid="clear-timetable-filters"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('shows the empty filter message and clears back to the grid when nothing matches', async () => {
    const groupIds = Object.keys(mock.groups);
    const groups = groupIds.map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i === 0 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': i === 0 ? '1' : '3',
    }));
    const { wrapper } = await mountTimetable('?f_dept=ช่างยนต์&f_level=3', { ...mockData.tables, student_groups: groups });
    expect(wrapper.get('[data-testid="timetable-filter-empty"]').text()).toContain('ไม่มีรายการตรงกับตัวกรอง');
    expect(wrapper.find('table.timetable').exists()).toBe(false);

    await wrapper.get('[data-testid="clear-timetable-filters"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="timetable-filter-empty"]').exists()).toBe(false);
    expect(wrapper.find('table.timetable').exists()).toBe(true);
    wrapper.unmount();
  });

  it('hides filters gracefully when student_groups cannot be loaded', async () => {
    const { wrapper } = await mountTimetable('', mockData.tables, false);
    expect(wrapper.find('[data-testid="timetable-filter-dept"]').exists()).toBe(false);
    expect(wrapper.find('table.timetable').exists()).toBe(true);
    wrapper.unmount();
  });
});
