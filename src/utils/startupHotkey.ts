import { activeBookmarkUserStorageKey } from './browserStorage';
import {
    getHotkey,
    hotkeyIgnoredTargetSelector,
    searchIgnoredTargetSelector,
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
    // Search must receive focus before the next key, even if React has not hydrated.
    var openSearch = function (event) {
        if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
            location.pathname !== '/' ||
            (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest(${JSON.stringify(searchIgnoredTargetSelector)}))) ||
            document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return;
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
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
            (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest(${JSON.stringify(hotkeyIgnoredTargetSelector)}))) ||
            (document.activeElement instanceof HTMLElement && (document.activeElement.isContentEditable || document.activeElement.closest(${JSON.stringify(hotkeyIgnoredTargetSelector)}))) ||
            location.pathname !== '/' || matchMedia('(width < 48rem)').matches ||
            document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return;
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
        globalThis.location.pathname !== '/' ||
        globalThis.document.activeElement?.closest(
            hotkeyIgnoredTargetSelector
        ) ||
        globalThis.matchMedia('(width < 48rem)').matches ||
        globalThis.document.querySelector(
            '[role="dialog"][aria-modal="true"], dialog[open]'
        )
    ) {
        return undefined;
    }
    return getHotkey(pending.event);
};
