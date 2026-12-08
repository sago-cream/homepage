import { useEffect, useState } from 'react';

import { resolveTimeZone, useTimeZone } from './useTimeZone';

export const useTime = (): { time: string; date: Date; timeZone?: string } => {
    const preference = useTimeZone();
    const timeZone = resolveTimeZone(preference);
    const [date, setDate] = useState(() => new Date());

    useEffect(() => {
        let timeout: ReturnType<typeof setTimeout>;
        const update = () => {
            setDate(new Date());
            timeout = setTimeout(update, 60_000 - (Date.now() % 60_000));
        };
        timeout = setTimeout(update, 0);
        return () => {
            clearTimeout(timeout);
        };
    }, []);

    return {
        date,
        timeZone,
        time: date.toLocaleTimeString('en-US', {
            hour: '2-digit',
            hourCycle: 'h23',
            minute: '2-digit',
            timeZone,
        }),
    };
};
