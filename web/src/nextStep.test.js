import { describe, it, expect } from 'vitest';
import { nextStep } from './nextStep.js';

describe('nextStep(jobState, page)', () => {
  it('handles no job and expired job', () => {
    for (const status of ['none', 'expired']) {
      expect(nextStep({ status }, 'home')?.label).toBe('นำเข้าไฟล์');
      expect(nextStep({ status }, 'upload')).toBeNull();
      expect(nextStep({ status }, 'data')?.label).toBe('นำเข้าไฟล์');
      expect(nextStep({ status }, 'timetable')?.label).toBe('นำเข้าไฟล์');
    }
  });

  it('handles imported job with errors', () => {
    const state = { status: 'errors', errorCount: 3, firstErrorTable: 'teachers' };
    expect(nextStep(state, 'home')).toMatchObject({ label: 'แก้ข้อมูลที่ผิด (3 รายการ)', action: 'data', table: 'teachers' });
    expect(nextStep(state, 'upload')).toMatchObject({ label: 'แก้ข้อมูลที่ผิด (3 รายการ)', action: 'data', table: 'teachers' });
    expect(nextStep(state, 'data')).toBeNull();
    expect(nextStep(state, 'timetable')).toMatchObject({ label: 'แก้ข้อมูลที่ผิด', action: 'data', table: 'teachers' });
  });

  it('handles warnings only or clean imported job', () => {
    for (const status of ['warnings', 'ready_to_solve', 'not_started']) {
      for (const page of ['home', 'upload', 'data', 'timetable']) {
        expect(nextStep({ status }, page)).toMatchObject({ label: 'เริ่มจัดตาราง', action: 'solve' });
      }
    }
  });

  it('returns null while queued or running', () => {
    for (const status of ['queued', 'running']) {
      for (const page of ['home', 'upload', 'data', 'timetable']) {
        expect(nextStep({ status }, page)).toBeNull();
      }
    }
  });

  it('handles infeasible state', () => {
    const state = { status: 'infeasible', firstErrorTable: 'rooms' };
    expect(nextStep(state, 'home')).toMatchObject({ label: 'แก้ข้อมูล', action: 'data', table: 'rooms' });
    expect(nextStep(state, 'upload')).toMatchObject({ label: 'แก้ข้อมูล', action: 'data', table: 'rooms' });
    expect(nextStep(state, 'data')).toMatchObject({ label: 'จัดตารางใหม่', action: 'solve' });
    expect(nextStep(state, 'timetable')).toMatchObject({ label: 'แก้ข้อมูล', action: 'data', table: 'rooms' });
  });

  it('handles error and timeout states', () => {
    for (const status of ['error', 'timeout']) {
      for (const page of ['home', 'upload', 'data', 'timetable']) {
        expect(nextStep({ status }, page)).toMatchObject({ label: 'จัดตารางใหม่ (เพิ่มเวลา)', action: 'solve', moreTime: true });
      }
    }
  });

  it('handles stale data edited after solve', () => {
    for (const page of ['home', 'upload', 'data', 'timetable']) {
      expect(nextStep({ status: 'stale' }, page)).toMatchObject({ label: 'จัดตารางใหม่', action: 'solve' });
    }
  });

  it('handles timetable ready state', () => {
    expect(nextStep({ status: 'ready' }, 'home')).toMatchObject({ label: 'ดาวน์โหลด PDF ทั้งหมด', action: 'pdf' });
    expect(nextStep({ status: 'ready' }, 'upload')).toMatchObject({ label: 'ดูตารางเรียน', action: 'timetable' });
    expect(nextStep({ status: 'ready' }, 'data')).toMatchObject({ label: 'ดูตารางเรียน', action: 'timetable' });
    expect(nextStep({ status: 'ready' }, 'timetable')).toMatchObject({ label: 'ดาวน์โหลด PDF ทั้งหมด', action: 'pdf' });
  });

  it('handles status fetch failure', () => {
    for (const page of ['home', 'upload', 'data', 'timetable']) {
      expect(nextStep({ status: 'fetch_error' }, page)).toMatchObject({ label: 'ลองใหม่', action: 'retry' });
    }
  });
});
