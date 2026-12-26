export const isDailyResetTime = (value: unknown): value is string =>
    typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

// Compare wall-clock date and time in the chosen timezone, not a fixed UTC offset.
export const createDailyLaunchWindowReader = (timeZone?: string) => {
    let formatter: Intl.DateTimeFormat | undefined;
    return (date: Date, resetTime: string): string => {
        // Delay construction until a saved timestamp actually needs comparison.
        formatter ??= new Intl.DateTimeFormat('en-CA', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        });
        const parts = formatter.formatToParts(date);
        const part = (type: string) =>
            parts.find((item) => item.type === type)?.value ?? '';
        const day = new Date(
            `${part('year')}-${part('month')}-${part('day')}T00:00:00Z`
        );
        if (`${part('hour')}:${part('minute')}` < resetTime) {
            day.setUTCDate(day.getUTCDate() - 1);
        }
        return day.toISOString().slice(0, 10);
    };
};
