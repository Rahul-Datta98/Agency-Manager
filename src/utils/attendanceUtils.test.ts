import assert from 'node:assert/strict';
import test from 'node:test';
import type { AttendanceLog } from '../types/erp';
import {
  calculateShiftHours,
  formatHoursLabel,
  getActiveShiftForUser,
  parseTimeToMinutes,
  summarizeAttendanceByMember,
} from './attendanceUtils';

test('parseTimeToMinutes handles valid and invalid 24h strings', () => {
  assert.equal(parseTimeToMinutes('09:30'), 570);
  assert.equal(parseTimeToMinutes('00:00'), 0);
  assert.equal(parseTimeToMinutes('23:59'), 1439);
  assert.equal(parseTimeToMinutes('25:00'), null);
  assert.equal(parseTimeToMinutes('9:30'), null);
});

test('calculateShiftHours computes regular and overnight shifts accurately', () => {
  assert.equal(calculateShiftHours('09:00', '17:30'), 8.5);
  assert.equal(calculateShiftHours('22:00', '02:00'), 4);
  assert.equal(calculateShiftHours('09:00', 'invalid'), 0);
});

test('formatHoursLabel renders concise hour/minute strings', () => {
  assert.equal(formatHoursLabel(0), '0m');
  assert.equal(formatHoursLabel(0.5), '30m');
  assert.equal(formatHoursLabel(8), '8h');
  assert.equal(formatHoursLabel(8.25), '8h 15m');
});

test('getActiveShiftForUser matches email case-insensitively', () => {
  const logs: AttendanceLog[] = [
    {
      id: 'att_1',
      ownerId: 'desi_muchads_hq',
      userEmail: 'emp@desimuchads.com',
      userName: 'Riya',
      date: '2026-12-18',
      timeIn: '09:15',
      timeOut: '',
      totalHours: 0,
      status: 'clocked_in',
      notes: 'Morning calls',
    },
    {
      id: 'att_2',
      ownerId: 'desi_muchads_hq',
      userEmail: 'emp@desimuchads.com',
      userName: 'Riya',
      date: '2026-12-17',
      timeIn: '09:00',
      timeOut: '18:00',
      totalHours: 9,
      status: 'clocked_out',
      notes: '',
    },
  ];
  assert.equal(getActiveShiftForUser(logs, 'EMP@desimuchads.com')?.id, 'att_1');
  assert.equal(getActiveShiftForUser(logs, 'other@desimuchads.com'), null);
});

test('summarizeAttendanceByMember orders active clocked-in staff first and sums hours', () => {
  const logs: AttendanceLog[] = [
    {
      id: 'a1',
      ownerId: 'hq',
      userEmail: 'a@dm.in',
      userName: 'Aarav',
      date: '2026-12-18',
      timeIn: '09:00',
      timeOut: '18:00',
      totalHours: 9,
      status: 'clocked_out',
      notes: '',
    },
    {
      id: 'b1',
      ownerId: 'hq',
      userEmail: 'b@dm.in',
      userName: 'Neha',
      date: '2026-12-18',
      timeIn: '10:00',
      timeOut: '',
      totalHours: 0,
      status: 'clocked_in',
      notes: '',
    },
    {
      id: 'b2',
      ownerId: 'hq',
      userEmail: 'b@dm.in',
      userName: 'Neha',
      date: '2026-12-17',
      timeIn: '09:00',
      timeOut: '14:00',
      totalHours: 5,
      status: 'clocked_out',
      notes: '',
    },
  ];
  const summary = summarizeAttendanceByMember(logs);
  assert.equal(summary.length, 2);
  assert.equal(summary[0].userName, 'Neha');
  assert.equal(summary[0].currentlyClockedIn, true);
  assert.equal(summary[0].totalHours, 5);
  assert.equal(summary[1].userName, 'Aarav');
  assert.equal(summary[1].totalHours, 9);
});
