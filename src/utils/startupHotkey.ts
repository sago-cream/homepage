import type { BookmarkLinkData } from '@/types/bookmarks';
import { coerceBookmarkTree } from './bookmarks';
import {
    activeBookmarkUserStorageKey,
    getUserBookmarkStorageKey,
    guestBookmarkStorageKey,
    timeZoneStorageKey,
} from './browserStorage';
import {
    accountStorageKey,
    canUsePageKeyboard,
    compactShortcutQuery,
    keybindStorageKey,
    parseKeybinds,
} from './keybinds';
import { launchBookmarks } from './launchBookmarks';
import { listenForPageKeys } from './pageKeyboard';
import {
    getQuickLaunchBookmarks,
    migrateQuickLaunchSelection,
} from './quickLaunch';

interface SubmittedSearch {
    scope: string;
    value: string;
    pressedAt: number;
}

interface PendingKey {
    event: KeyboardEvent;
    key: string;
    pressedAt: number;
    scope: string;
}

interface StartupResult {
    pending?: PendingKey;
    blocked?: { scope: string; bookmarks: BookmarkLinkData[] };
}

declare global {
    interface Window {
        __homepageFinishStartupSearch?: () => SubmittedSearch | undefined;
        __homepageStartupHotkey?: () => StartupResult;
    }
}

// Read only on a matching press, so an ordinary page load never parses a second bookmark tree.
const cachedLaunch = (scope: string, key: string) => {
    const guest = scope === 'guest';
    const bindings = parseKeybinds(
        localStorage.getItem(
            guest ? keybindStorageKey : accountStorageKey(scope)
        )
    );
    if (
        !bindings.some(
            (binding) =>
                binding.key === key && binding.target === 'command:quick-launch'
        )
    ) {
        return undefined;
    }
    const raw = localStorage.getItem(
        guest ? guestBookmarkStorageKey : getUserBookmarkStorageKey(scope)
    );
    if (!raw) {
        return undefined;
    }
    const data: unknown = JSON.parse(raw);
    const categories =
        data && typeof data === 'object' && 'categories' in data
            ? data.categories
            : data;
    const tree = migrateQuickLaunchSelection(coerceBookmarkTree(categories));
    if (!tree) {
        return undefined;
    }
    const bookmarks = getQuickLaunchBookmarks(tree);
    if (
        bookmarks.length === 0 ||
        bookmarks.some((item) => !/^https?:\/\//i.test(item.url))
    ) {
        return undefined;
    }
    const zone = localStorage.getItem(timeZoneStorageKey);
    const timeZone = zone && zone !== 'local' ? zone : undefined;
    if (timeZone) {
        // An invalid stored zone should defer to normal preference recovery.
        new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions();
    }
    return { bookmarks, timeZone };
};

const clickSearch = (event: MouseEvent) => {
    if (
        !event.defaultPrevented &&
        globalThis.location.pathname === '/' &&
        event.target instanceof Element
    ) {
        event.target
            .closest('.search-form')
            ?.querySelector<HTMLInputElement>('.search-input')
            ?.focus({ preventScroll: true });
    }
};

export const installStartupKeyboard = (hasAuth: boolean): void => {
    if (globalThis.location.pathname !== '/') {
        return;
    }
    const currentScope = () =>
        hasAuth
            ? (localStorage.getItem(activeBookmarkUserStorageKey) ?? 'guest')
            : 'guest';
    let submitted: SubmittedSearch | undefined;
    let pending: PendingKey | undefined;
    let blocked: StartupResult['blocked'];
    let searchReady = false;
    const clear = () => {
        pending = undefined;
    };
    const cancelSubmit = () => {
        submitted = undefined;
    };
    const submitSearch = (event: Event) => {
        if (
            event.defaultPrevented ||
            !(event.target instanceof HTMLElement) ||
            !event.target.matches('.search-form')
        ) {
            return;
        }
        event.preventDefault();
        const input =
            event.target.querySelector<HTMLInputElement>('.search-input');
        if (
            !input ||
            document.activeElement !== input ||
            globalThis.location.pathname !== '/'
        ) {
            return;
        }
        try {
            submitted = {
                scope: currentScope(),
                value: input.value,
                pressedAt: Date.now(),
            };
        } catch {
            cancelSubmit();
        }
    };
    const stop = listenForPageKeys({
        beforeKey(event) {
            if (!event.repeat) {
                clear();
            }
            if (
                searchReady ||
                event.defaultPrevented ||
                event.isComposing ||
                !(event.target instanceof HTMLElement) ||
                !event.target.matches('.search-input')
            ) {
                return;
            }
            if (event.repeat && event.key === 'Enter') {
                event.preventDefault();
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                const input = event.target as HTMLInputElement;
                input.value = '';
                input.blur();
            }
        },
        search(slash) {
            if (searchReady) {
                return false;
            }
            const input =
                document.querySelector<HTMLInputElement>('.search-input');
            if (!input) {
                return false;
            }
            input.focus({ preventScroll: true });
            if (slash) {
                input.value = '/';
            }
            return true;
        },
        shortcut(key, event) {
            let cached: ReturnType<typeof cachedLaunch>;
            let scope: string;
            try {
                scope = currentScope();
                pending = { event, key, scope, pressedAt: Date.now() };
                cached = cachedLaunch(scope, key);
                if (!cached || currentScope() !== scope) {
                    return false;
                }
            } catch {
                return false;
            }
            // Commit to the immediate path before opening anything. Only blocked links cross the
            // handoff, never a second launch request.
            clear();
            const bookmarks = launchBookmarks(
                cached.bookmarks,
                scope,
                cached.timeZone
            );
            blocked = bookmarks.length > 0 ? { scope, bookmarks } : undefined;
            return true;
        },
    });
    globalThis.addEventListener('click', clickSearch);
    globalThis.addEventListener('submit', submitSearch);
    globalThis.addEventListener('input', cancelSubmit);
    globalThis.addEventListener('focusout', cancelSubmit);
    globalThis.addEventListener('blur', cancelSubmit);
    globalThis.addEventListener('pagehide', cancelSubmit);
    globalThis.window.__homepageFinishStartupSearch = () => {
        searchReady = true;
        globalThis.removeEventListener('click', clickSearch);
        globalThis.removeEventListener('submit', submitSearch);
        globalThis.removeEventListener('input', cancelSubmit);
        globalThis.removeEventListener('focusout', cancelSubmit);
        globalThis.removeEventListener('blur', cancelSubmit);
        globalThis.removeEventListener('pagehide', cancelSubmit);
        delete globalThis.window.__homepageFinishStartupSearch;
        return submitted;
    };
    globalThis.addEventListener('pointerdown', clear, true);
    globalThis.addEventListener('focusin', clear);
    globalThis.addEventListener('blur', clear);
    globalThis.addEventListener('pagehide', clear);
    globalThis.window.__homepageStartupHotkey = () => {
        stop();
        globalThis.removeEventListener('pointerdown', clear, true);
        globalThis.removeEventListener('focusin', clear);
        globalThis.removeEventListener('blur', clear);
        globalThis.removeEventListener('pagehide', clear);
        delete globalThis.window.__homepageStartupHotkey;
        return { pending, blocked };
    };
};

export const takeStartupHotkey = (
    scope: string
): { key?: string; blocked?: BookmarkLinkData[] } => {
    const { pending, blocked } =
        globalThis.window.__homepageStartupHotkey?.() ?? {};
    const key =
        pending?.scope === scope &&
        Date.now() - pending.pressedAt <= 5000 &&
        canUsePageKeyboard(pending.event) &&
        !globalThis.matchMedia(compactShortcutQuery).matches
            ? pending.key
            : undefined;
    return {
        key,
        blocked: blocked?.scope === scope ? blocked.bookmarks : undefined,
    };
};
