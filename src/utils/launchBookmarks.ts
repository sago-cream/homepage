import type { BookmarkLinkData } from '@/types/bookmarks';
import {
    createDailyLaunchWindowReader,
    isDailyResetTime,
} from '@/utils/dailyLaunch';

export const openBookmarkTab = (bookmark: BookmarkLinkData): boolean => {
    const openedTab = globalThis.open(bookmark.url, '_blank');
    if (openedTab) {
        openedTab.opener = undefined;
        return true;
    }
    return false;
};

const dailyLaunchKey = (bookmark: BookmarkLinkData, scope: string): string =>
    `homepage.dailyLaunch.${scope}.${bookmark.id}`;

const shouldOpenQuickLaunchLink = (
    bookmark: BookmarkLinkData,
    scope: string,
    date: Date,
    getDailyLaunchWindow: ReturnType<typeof createDailyLaunchWindowReader>
): boolean => {
    if (!isDailyResetTime(bookmark.dailyResetTime)) {
        return true;
    }
    try {
        const saved = globalThis.localStorage.getItem(
            dailyLaunchKey(bookmark, scope)
        );
        const openedAt = saved ? new Date(saved) : undefined;
        return (
            openedAt === undefined ||
            !Number.isFinite(openedAt.getTime()) ||
            getDailyLaunchWindow(openedAt, bookmark.dailyResetTime) <
                getDailyLaunchWindow(date, bookmark.dailyResetTime)
        );
    } catch {
        return true;
    }
};

export const recordOpenedQuickLaunchLink = (
    bookmark: BookmarkLinkData,
    scope: string,
    date: Date
): void => {
    if (!isDailyResetTime(bookmark.dailyResetTime)) {
        return;
    }
    try {
        globalThis.localStorage.setItem(
            dailyLaunchKey(bookmark, scope),
            date.toISOString()
        );
    } catch {
        // Ignore inaccessible browser storage.
    }
};

export const launchBookmarks = (
    bookmarks: readonly BookmarkLinkData[],
    scope: string,
    timeZone?: string
): BookmarkLinkData[] => {
    const nextBlockedLinks: BookmarkLinkData[] = [];
    const date = new Date();
    const getDailyLaunchWindow = createDailyLaunchWindowReader(timeZone);
    let opened = false;

    for (const bookmark of bookmarks) {
        if (
            !shouldOpenQuickLaunchLink(
                bookmark,
                scope,
                date,
                getDailyLaunchWindow
            )
        ) {
            continue;
        }
        if (openBookmarkTab(bookmark)) {
            opened = true;
            recordOpenedQuickLaunchLink(bookmark, scope, date);
        } else {
            nextBlockedLinks.push(bookmark);
        }
    }

    if (opened && nextBlockedLinks.length === 0) {
        globalThis.requestAnimationFrame(() => {
            Reflect.apply(globalThis.close, globalThis, []);
        });
    }

    return nextBlockedLinks;
};
