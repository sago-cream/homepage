import { expect, test } from 'bun:test';

import { getDailyLaunchWindow, isDailyResetTime } from './dailyLaunch';

test('daily windows use reset time and timezone instead of UTC midnight', () => {
    expect(
        getDailyLaunchWindow(
            new Date('2026-12-08T07:59:00Z'),
            '16:00',
            'Asia/Taipei'
        )
    ).toBe('2026-12-07');
    expect(
        getDailyLaunchWindow(
            new Date('2026-12-08T08:00:00Z'),
            '16:00',
            'Asia/Taipei'
        )
    ).toBe('2026-12-08');
    expect(
        getDailyLaunchWindow(
            new Date('2026-07-01T11:29:00Z'),
            '07:30',
            'America/New_York'
        )
    ).toBe('2026-06-30');
    expect(
        getDailyLaunchWindow(
            new Date('2026-07-01T11:30:00Z'),
            '07:30',
            'America/New_York'
        )
    ).toBe('2026-07-01');
    expect(
        getDailyLaunchWindow(
            new Date('2026-01-01T12:30:00Z'),
            '07:30',
            'America/New_York'
        )
    ).toBe('2026-01-01');
    expect(isDailyResetTime('24:00')).toBe(false);
    expect(isDailyResetTime('')).toBe(false);
    expect(isDailyResetTime('00:00')).toBe(true);
});
