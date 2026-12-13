import { useSyncExternalStore } from 'react';

import { timeZoneStorageKey } from '@/utils/browserStorage';

let sessionOverride: string | undefined;
const changeEvent = 'homepage-time-zone-change';

export const isTimeZone = (value: string): boolean => {
    if (value === 'local') {
        return true;
    }
    try {
        return Boolean(
            new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions()
                .timeZone
        );
    } catch {
        return false;
    }
};

const getSnapshot = (): string => {
    if (sessionOverride !== undefined) {
        return sessionOverride;
    }
    try {
        const value = globalThis.localStorage.getItem(timeZoneStorageKey);
        return value && isTimeZone(value) ? value : 'local';
    } catch {
        return 'local';
    }
};

const subscribe = (callback: () => void) => {
    globalThis.addEventListener(changeEvent, callback);
    globalThis.addEventListener('storage', callback);
    return () => {
        globalThis.removeEventListener(changeEvent, callback);
        globalThis.removeEventListener('storage', callback);
    };
};

export const setTimeZone = (value: string): void => {
    if (!isTimeZone(value)) {
        return;
    }
    try {
        globalThis.localStorage.setItem(timeZoneStorageKey, value);
        sessionOverride = undefined;
    } catch {
        sessionOverride = value;
    }
    globalThis.dispatchEvent(new Event(changeEvent));
};

export const useTimeZone = (): string =>
    useSyncExternalStore(subscribe, getSnapshot, () => 'local');

export const resolveTimeZone = (preference: string): string | undefined =>
    preference === 'local' ? undefined : preference;
