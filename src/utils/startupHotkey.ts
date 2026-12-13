import { activeBookmarkUserStorageKey } from './browserStorage';
import {
    canUsePageKeyboard,
    compactShortcutQuery,
    getHotkey,
    modalSelector,
    pageTargetSelector,
} from './keybinds';

interface StartupHotkey {
    event: KeyboardEvent;
    scope: string;
    pressedAt: number;
}

declare global {
    interface Window {
        __homepageFinishStartupSearch?: () => void;
        __homepageStartupHotkey?: () => StartupHotkey | undefined;
    }
}

// The static shell can receive input before the application has hydrated or resolved its account.
// Retain at most one recent press, without opening tabs or trusting cached account data until the
// application is ready.
export const getStartupHotkeyScript = (hasAuth: boolean): string => `
(function () {
    if (location.pathname !== '/') return;
    var pending;
    var clear = function () { pending = undefined; };
    var pageOwnsKey = function (event) {
        var page = ${JSON.stringify(pageTargetSelector)};
        return !event.defaultPrevented && !event.repeat && !event.isComposing &&
            !event.ctrlKey && !event.metaKey && !event.altKey && location.pathname === '/' &&
            event.target instanceof HTMLElement && !event.target.isContentEditable &&
            event.target.matches(page) && document.activeElement?.matches(page) &&
            !document.querySelector(${JSON.stringify(modalSelector)});
    };
    // Search must receive focus before the next key, even if React has not hydrated.
    var openSearch = function (event) {
        if (!pageOwnsKey(event)) return;
        var slash = event.key === '/' || event.key === 'ㄥ' ||
            ((event.key === 'Process' || event.key === 'Unidentified') && event.code === 'Slash');
        if (!slash && (event.key !== ' ' || event.shiftKey)) return;
        var input = document.querySelector('.search-input');
        if (!input) return;
        clear();
        event.preventDefault();
        input.focus({ preventScroll: true });
        if (slash) input.value = '/';
    };
    var clickSearch = function (event) {
        if (event.defaultPrevented || location.pathname !== '/') return;
        var form = event.target.closest?.('.search-form');
        form?.querySelector('.search-input')?.focus({ preventScroll: true });
    };
    addEventListener('keydown', openSearch);
    addEventListener('click', clickSearch);
    window.__homepageFinishStartupSearch = function () {
        removeEventListener('keydown', openSearch);
        removeEventListener('click', clickSearch);
        delete window.__homepageFinishStartupSearch;
    };
    var capture = function (event) {
        if (event.repeat) return;
        clear();
        if (!pageOwnsKey(event) || event.shiftKey || matchMedia(${JSON.stringify(compactShortcutQuery)}).matches) return;
        try {
            var scope = ${hasAuth} && localStorage.getItem(${JSON.stringify(activeBookmarkUserStorageKey)});
            pending = { event: event, scope: scope || 'guest', pressedAt: Date.now() };
        } catch {}
    };
    addEventListener('keydown', capture);
    addEventListener('pointerdown', clear, true);
    addEventListener('focusin', clear);
    addEventListener('blur', clear);
    addEventListener('pagehide', clear);
    window.__homepageStartupHotkey = function () {
        removeEventListener('keydown', capture);
        removeEventListener('pointerdown', clear, true);
        removeEventListener('focusin', clear);
        removeEventListener('blur', clear);
        removeEventListener('pagehide', clear);
        delete window.__homepageStartupHotkey;
        return pending;
    };
})();
`;

export const takeStartupHotkey = (scope: string): string | undefined => {
    const pending = globalThis.window.__homepageStartupHotkey?.();
    if (
        pending?.scope !== scope ||
        Date.now() - pending.pressedAt > 5000 ||
        !canUsePageKeyboard(pending.event) ||
        globalThis.matchMedia(compactShortcutQuery).matches
    ) {
        return undefined;
    }
    return getHotkey(pending.event);
};
