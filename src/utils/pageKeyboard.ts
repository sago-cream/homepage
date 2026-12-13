import {
    canUsePageKeyboard,
    compactShortcutQuery,
    getHotkey,
} from './keybinds';
import { getKeyboardKey } from './keyboard';

interface KeyboardActions {
    search: (slash: boolean) => boolean;
    shortcut: (key: string, event: KeyboardEvent) => boolean;
    beforeKey?: (event: KeyboardEvent) => void;
}

// The static shell and React must agree about which keystrokes belong to the page.
export const listenForPageKeys = ({
    search,
    shortcut,
    beforeKey,
}: KeyboardActions): (() => void) => {
    const handleKeyDown = (event: KeyboardEvent) => {
        beforeKey?.(event);
        if (!canUsePageKeyboard(event)) {
            return;
        }
        const slash = getKeyboardKey(event) === '/';
        if (slash || (event.key === ' ' && !event.shiftKey)) {
            if (search(slash)) {
                event.preventDefault();
            }
            return;
        }
        const key = getHotkey(event);
        if (
            key &&
            !globalThis.matchMedia(compactShortcutQuery).matches &&
            shortcut(key, event)
        ) {
            event.preventDefault();
        }
    };
    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
        globalThis.removeEventListener('keydown', handleKeyDown);
    };
};
