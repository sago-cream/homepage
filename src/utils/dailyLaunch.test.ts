import { expect, test } from 'bun:test';

import { createDailyLaunchWindowReader, isDailyResetTime } from './dailyLaunch';

test('daily windows use reset time and timezone instead of UTC midnight', () => {
    const taipei = createDailyLaunchWindowReader('Asia/Taipei');
    const newYork = createDailyLaunchWindowReader('America/New_York');
    expect(taipei(new Date('2026-12-08T07:59:00Z'), '16:00')).toBe(
        '2026-12-07'
    );
    expect(taipei(new Date('2026-12-08T08:00:00Z'), '16:00')).toBe(
        '2026-12-08'
    );
    expect(newYork(new Date('2026-07-01T11:29:00Z'), '07:30')).toBe(
        '2026-06-30'
    );
    expect(newYork(new Date('2026-07-01T11:30:00Z'), '07:30')).toBe(
        '2026-07-01'
    );
    expect(newYork(new Date('2026-01-01T12:30:00Z'), '07:30')).toBe(
        '2026-01-01'
    );
    expect(isDailyResetTime('24:00')).toBe(false);
    expect(isDailyResetTime('')).toBe(false);
    expect(isDailyResetTime('00:00')).toBe(true);
});

test('one launch can compare different reset times and cross DST boundaries', () => {
    const read = createDailyLaunchWindowReader('America/New_York');
    const date = new Date('2026-03-08T07:00:00Z');
    expect(read(date, '03:00')).toBe('2026-03-08');
    expect(read(date, '03:01')).toBe('2026-03-07');
    expect(read(new Date('2026-03-08T06:59:00Z'), '02:00')).toBe('2026-03-07');
});

test('invalid time zones only throw when checking a saved launch', () => {
    const read = createDailyLaunchWindowReader('Invalid/Zone');
    expect(() => read(new Date(), '00:00')).toThrow(RangeError);
});
