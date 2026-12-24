import { useSyncExternalStore } from 'react';

import type { AppLocale } from '@/constants/i18n';
import {
    defaultLocale,
    getMessages,
    isAppLocale,
    localeCookieName,
    localeStorageKey,
} from '@/constants/i18n';
import { isBrowser } from '@/utils/browserEnv';
import { readStorageValue, writeStorageValue } from '@/utils/browserStorage';
import { writePreferenceCookie } from '@/utils/preferenceCookies';

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function setLocale(locale: AppLocale) {
    writeStorageValue(localeStorageKey, locale);
    writePreferenceCookie(localeCookieName, locale);
    globalThis.document.documentElement.lang = locale;
    for (const listener of listeners) {
        listener();
    }
}

function readLocale(): AppLocale {
    if (!isBrowser()) {
        return defaultLocale;
    }

    const documentLocale = globalThis.document.documentElement.lang;
    if (isAppLocale(documentLocale)) {
        return documentLocale;
    }

    const savedLocale = readStorageValue(localeStorageKey);

    return isAppLocale(savedLocale) ? savedLocale : defaultLocale;
}

export const useLocale = (): {
    locale: AppLocale;
    setLocale: (locale: AppLocale) => void;
    t: ReturnType<typeof getMessages>;
} => {
    const locale = useSyncExternalStore<AppLocale>(
        subscribe,
        readLocale,
        () => defaultLocale
    );
    return { locale, setLocale, t: getMessages(locale) };
};
