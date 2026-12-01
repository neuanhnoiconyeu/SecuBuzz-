import { messageCalendarDate } from '../messageCalendarDate';

test.each([
  ['2024-11-29T23:59:00Z', 'UTC', '2024-11-29', '29 November 2024'],
  ['2024-11-30T00:01:00Z', 'UTC', '2024-11-30', '30 November 2024'],
  ['2024-11-29T17:01:00Z', 'Asia/Ho_Chi_Minh', '2024-11-30', '30 November 2024'],
  ['2024-11-30T00:01:00Z', 'America/Los_Angeles', '2024-11-29', '29 November 2024'],
  ['2024-12-31T11:30:00Z', 'Pacific/Kiritimati', '2025-01-01', '1 January 2025'],
  ['2024-02-29T12:00:00Z', 'UTC', '2024-02-29', '29 February 2024'],
  ['2024-11-03T05:30:00Z', 'America/New_York', '2024-11-03', '3 November 2024'],
  ['2024-11-03T06:30:00Z', 'America/New_York', '2024-11-03', '3 November 2024'],
  ['2024-11-30T00:01:00+07:00', 'UTC', '2024-11-29', '29 November 2024'],
])('formats persisted creation time %s in %s', (timestamp, timeZone, key, label) => {
  expect(messageCalendarDate(timestamp, timeZone)).toEqual({ key, label });
});

test('historical years never depend on the current clock, and invalid timestamps never become today', () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-11-29T12:00:00Z'));
  try {
    expect(messageCalendarDate('2024-11-29T12:00:00Z', 'UTC')?.label).toBe('29 November 2024');
    expect(messageCalendarDate('not-a-date')).toBeNull();
    expect(messageCalendarDate('')).toBeNull();
  } finally { jest.useRealTimers(); }
});
