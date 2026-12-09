import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import FileDropZone from './FileDropZone.vue';

function drop(wrapper, files) {
  return wrapper.get('[data-testid="dropzone"]').trigger('drop', { dataTransfer: { files } });
}

describe('FileDropZone', () => {
  it('accepts a valid .zip file on drop and shows filename and size', async () => {
    const w = mount(FileDropZone, { props: { modelValue: null } });
    const good = new File(['x'.repeat(2048)], 'school.zip', { type: 'application/zip' });
    await drop(w, [good]);
    expect(w.emitted('update:modelValue')?.[0]?.[0]).toBe(good);
    await w.setProps({ modelValue: good });
    expect(w.get('[data-testid="selected-file"]').text()).toContain('school.zip');
    expect(w.get('[data-testid="selected-file"]').text()).toContain('2.0 KB');
  });

  it('rejects an unsupported file type immediately with a Thai error', async () => {
    const w = mount(FileDropZone, { props: { modelValue: null } });
    const bad = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await drop(w, [bad]);
    expect(w.emitted('update:modelValue')?.[0]?.[0]).toBeNull();
    expect(w.get('[role="alert"]').text()).toContain('รองรับเฉพาะไฟล์ .zip หรือ .xlsx');
  });

  it('rejects a file larger than maxMb immediately', async () => {
    const w = mount(FileDropZone, { props: { modelValue: null, maxMb: 5 } });
    const huge = new File([new Uint8Array(6 * 1024 * 1024)], 'big.xlsx');
    await drop(w, [huge]);
    expect(w.emitted('update:modelValue')?.[0]?.[0]).toBeNull();
    expect(w.get('[role="alert"]').text()).toContain('ไฟล์ใหญ่เกิน 5 MB');
  });

  it('picks only the first file and shows a notice when multiple files are dropped', async () => {
    const w = mount(FileDropZone, { props: { modelValue: null } });
    const first = new File(['a'], 'first.xlsx');
    const second = new File(['b'], 'second.zip');
    await drop(w, [first, second]);
    expect(w.emitted('update:modelValue')?.[0]?.[0]).toBe(first);
    expect(w.get('[role="status"]').text()).toContain('ไฟล์แรก');
  });
});
