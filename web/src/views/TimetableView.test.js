import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import TimetableView from './TimetableView.vue';
import { createAppRouter } from '../router.js';
import mock from '../mock/result.json';
import mockData from '../mock/data.json';

afterEach(() => vi.unstubAllGlobals());

async function mountTimetable(query = '', tables = mockData.tables, dataOk = true) {
  const fetchSpy = vi.fn(async (url) => {
    if (url.startsWith('/api/data/')) {
      return dataOk
        ? new Response(JSON.stringify({ tables, validation: { ok: true, errors: [], warnings: [] } }), { status: 200 })
        : new Response(JSON.stringify({ detail: 'missing' }), { status: 500 });
    }
    if (url.startsWith('/api/export/')) {
      return new Response(new Blob(['%PDF-1.4']), { status: 200 });
    }
    return new Response(JSON.stringify(mock), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchSpy);
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  const router = createAppRouter(createMemoryHistory());
  await router.push(`/jobs/mock${query}`);
  await router.isReady();
  const wrapper = mount(TimetableView, { props: { id: 'mock' }, global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router, fetchSpy };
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

  it('shows visible labels, section heading, and places the red clear button last in the filter row', async () => {
    const groupIds = Object.keys(mock.groups);
    const groups = groupIds.map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i === 0 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': '1',
    }));
    const { wrapper } = await mountTimetable('?f_dept=ช่างยนต์', { ...mockData.tables, student_groups: groups });

    expect(wrapper.get('label[for="timetable-filter-dept"]').text()).toBe('แผนก');
    expect(wrapper.get('label[for="timetable-filter-level"]').text()).toBe('ระดับชั้น');
    expect(wrapper.get('label[for="timetable-picker"]').text()).toBe('เลือกกลุ่มเรียน');
    expect(wrapper.get('[data-testid="timetable-grid-title"]').text()).toContain('ตารางเรียน ·');

    const rowChildren = Array.from(wrapper.get('[data-testid="timetable-filter-row"]').element.children);
    const clearBtn = wrapper.get('[data-testid="clear-timetable-filters"]');
    expect(rowChildren[rowChildren.length - 1]).toBe(clearBtn.element);
    expect(clearBtn.classes()).toContain('btn-danger');
    expect(clearBtn.classes()).toContain('border-error');
    expect(clearBtn.classes()).toContain('text-error');

    await wrapper.get('[role="tablist"] button:nth-child(2)').trigger('click');
    await flushPromises();
    expect(wrapper.get('label[for="timetable-picker"]').text()).toBe('เลือกครู');

    await wrapper.get('[role="tablist"] button:nth-child(3)').trigger('click');
    await flushPromises();
    expect(wrapper.get('label[for="timetable-picker"]').text()).toBe('เลือกห้อง');

    wrapper.unmount();
  });

  it('confirms before downloading all PDFs: cancel and Esc skip fetch, confirm downloads once without f_ keys when unfiltered', async () => {
    const { wrapper, fetchSpy } = await mountTimetable();
    const exportCalls = () => fetchSpy.mock.calls.filter(([url]) => String(url).startsWith('/api/export/'));

    expect(wrapper.get('[data-testid="next-step-btn"]').classes()).toContain('btn-download');
    expect(wrapper.get('[data-testid="single-pdf-btn"]').classes()).toContain('btn-download-outline');

    // Open and cancel via button
    await wrapper.get('[data-testid="next-step-btn"]').trigger('click');
    await flushPromises();
    const dialog = wrapper.get('[data-testid="download-all-dialog"]');
    expect(dialog.attributes('role')).toBe('dialog');
    expect(dialog.attributes('aria-modal')).toBe('true');
    expect(dialog.get('[data-testid="download-all-filter-summary"]').text()).toBe('ทุกแผนก ทุกระดับชั้น');
    const expectedTotal = Object.keys(mock.groups).length + Object.keys(mock.teachers).length + Object.keys(mock.rooms).length;
    expect(dialog.get('[data-testid="download-all-total"]').text()).toBe(`รวม ${expectedTotal} หน้า`);

    await dialog.get('[data-testid="download-all-cancel"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="download-all-dialog"]').exists()).toBe(false);
    expect(exportCalls()).toHaveLength(0);

    // Open and cancel via Escape
    await wrapper.get('[data-testid="next-step-btn"]').trigger('click');
    await flushPromises();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(wrapper.find('[data-testid="download-all-dialog"]').exists()).toBe(false);
    expect(exportCalls()).toHaveLength(0);

    // Open and confirm
    await wrapper.get('[data-testid="next-step-btn"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-testid="download-all-confirm"]').trigger('click');
    await flushPromises();
    expect(exportCalls()).toHaveLength(1);
    expect(exportCalls()[0][0]).toBe('/api/export/mock.pdf?view=all');
    expect(exportCalls()[0][0]).not.toContain('f_');

    wrapper.unmount();
  });

  it('lists filtered items in the confirm dialog, passes f_dept/f_level on confirm, and disables confirm when empty', async () => {
    const groupIds = Object.keys(mock.groups);
    const groups = groupIds.map((id, i) => ({
      'รหัสกลุ่มเรียน': id,
      'สาขาวิชา': i === 0 ? 'ช่างยนต์' : 'ช่างไฟฟ้า',
      'ชั้นปี ปวช.': i === 0 ? '1' : '3',
    }));
    const { wrapper, fetchSpy } = await mountTimetable('?f_dept=ช่างยนต์&f_level=1', { ...mockData.tables, student_groups: groups });
    const exportCalls = () => fetchSpy.mock.calls.filter(([url]) => String(url).startsWith('/api/export/'));

    await wrapper.get('[data-testid="next-step-btn"]').trigger('click');
    await flushPromises();
    const dialog = wrapper.get('[data-testid="download-all-dialog"]');
    expect(dialog.get('[data-testid="download-all-filter-summary"]').text()).toBe('ตามตัวกรอง: แผนก ช่างยนต์ · ปวช.1');
    expect(dialog.get('[data-testid="download-all-section-groups"]').text()).toContain('กลุ่มเรียน (1)');

    const matchingEntries = mock.entries.filter((e) => e.group_id === groupIds[0]);
    const expectedTeachers = new Set(matchingEntries.map((e) => e.teacher_id)).size;
    const expectedRooms = new Set(matchingEntries.map((e) => e.room_id)).size;
    expect(dialog.get('[data-testid="download-all-section-teachers"]').text()).toContain(`ครู (${expectedTeachers})`);
    expect(dialog.get('[data-testid="download-all-section-rooms"]').text()).toContain(`ห้อง (${expectedRooms})`);
    expect(dialog.get('[data-testid="download-all-total"]').text()).toBe(`รวม ${1 + expectedTeachers + expectedRooms} หน้า`);

    await dialog.get('[data-testid="download-all-confirm"]').trigger('click');
    await flushPromises();
    expect(exportCalls()).toHaveLength(1);
    const calledUrl = new URL(exportCalls()[0][0], 'http://localhost');
    expect(calledUrl.pathname).toBe('/api/export/mock.pdf');
    expect(calledUrl.searchParams.get('view')).toBe('all');
    expect(calledUrl.searchParams.get('f_dept')).toBe('ช่างยนต์');
    expect(calledUrl.searchParams.get('f_level')).toBe('1');
    wrapper.unmount();

    // Empty filter match disables download-all confirm and single-item PDF button
    const empty = await mountTimetable('?f_dept=ช่างยนต์&f_level=3', { ...mockData.tables, student_groups: groups });
    expect(empty.wrapper.get('[data-testid="single-pdf-btn"]').attributes('disabled')).toBeDefined();
    await empty.wrapper.get('[data-testid="next-step-btn"]').trigger('click');
    await flushPromises();
    expect(empty.wrapper.get('[data-testid="download-all-empty"]').text()).toContain('ไม่มีรายการตรงกับตัวกรอง');
    expect(empty.wrapper.get('[data-testid="download-all-confirm"]').attributes('disabled')).toBeDefined();
    empty.wrapper.unmount();
  });
});

describe('TimetableView without data', () => {
  it('shows the "ตารางเรียน" heading and an empty 5-day grid, and calls no API', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const router = createAppRouter(createMemoryHistory());
    await router.push('/timetable');
    await router.isReady();
    const wrapper = mount(TimetableView, { global: { plugins: [router] } });
    await flushPromises();

    expect(wrapper.get('h1').text()).toBe('ตารางเรียน');
    const empty = wrapper.get('[data-testid="timetable-empty"]');
    expect(empty.text()).toContain('ยังไม่มีข้อมูล');
    expect(empty.findAll('tbody tr')).toHaveLength(5);
    expect(empty.findAll('td.cell-empty')).toHaveLength(40);
    expect(empty.text()).toContain('คาบ 8');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
