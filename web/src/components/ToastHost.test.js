import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import ToastHost from './ToastHost.vue';
import { useToast, clearToasts } from '../toast.js';

afterEach(() => {
  clearToasts();
  vi.useRealTimers();
});

describe('ToastHost & useToast', () => {
  it('shows messages for each action, uses role=alert for errors, and caps at 3 newest on top', async () => {
    const toast = useToast();
    const w = mount(ToastHost);

    toast.success('นำเข้าไฟล์แล้ว (9 แผ่นงาน)');
    toast.success('บันทึกแล้ว');
    toast.info('เริ่มจัดตารางแล้ว');
    toast.error('รหัสเข้าใช้ไม่ถูกต้อง');
    await w.vm.$nextTick();

    const items = w.findAll('[data-testid^="toast-"]:not([data-testid="toast-host"]):not([data-testid="toast-close"])');
    expect(items).toHaveLength(3);
    expect(items[0].text()).toContain('รหัสเข้าใช้ไม่ถูกต้อง');
    expect(items[0].attributes('role')).toBe('alert');
    expect(items[1].attributes('role')).toBe('status');

    w.unmount();
  });

  it('auto-closes success after 4s, pauses on hover, and keeps errors open until dismissed', async () => {
    vi.useFakeTimers();
    const toast = useToast();
    const w = mount(ToastHost);

    toast.success('ดาวน์โหลดแล้ว');
    toast.error('ดาวน์โหลดไม่สำเร็จ');
    await w.vm.$nextTick();

    const successEl = w.get('[data-testid="toast-success"]');
    await successEl.trigger('mouseenter');
    await vi.advanceTimersByTimeAsync(5000);
    await w.vm.$nextTick();
    expect(w.find('[data-testid="toast-success"]').exists()).toBe(true);

    await successEl.trigger('mouseleave');
    await vi.advanceTimersByTimeAsync(4100);
    await w.vm.$nextTick();
    expect(w.find('[data-testid="toast-success"]').exists()).toBe(false);
    expect(w.find('[data-testid="toast-error"]').exists()).toBe(true);

    await w.get('[data-testid="toast-close"]').trigger('click');
    await w.vm.$nextTick();
    expect(w.find('[data-testid="toast-error"]').exists()).toBe(false);

    w.unmount();
  });
});
