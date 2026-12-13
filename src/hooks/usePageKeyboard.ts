import { useEffectEvent, useLayoutEffect } from 'react';

import { useKeybinds } from '@/hooks/useKeybinds';
import {
    canUsePageKeyboard,
    compactShortcutQuery,
    getHotkey,
} from '@/utils/keybinds';
import { getKeyboardKey } from '@/utils/keyboard';
import { takeStartupHotkey } from '@/utils/startupHotkey';

interface PageActions {
    scope: string;
    bookmarksLoading: boolean;
    openSearch: (slash: boolean) => void;
    quickLaunch: () => void;
    openTarget: (target: string) => boolean;
}

// Only this boundary sees raw global keyboard events. Local controls consume their own keys and
// page actions receive only eligible, resolved shortcuts.
export const usePageKeyboard = ({
    scope,
    bookmarksLoading,
    openSearch,
    quickLaunch,
    openTarget,
}: PageActions): void => {
    const { keybinds, isLoading } = useKeybinds();
    const ready = !bookmarksLoading && (!isLoading || keybinds.length > 0);
    const dispatch = useEffectEvent((event: KeyboardEvent) => {
        if (!canUsePageKeyboard(event)) {
            return;
        }
        const slash = getKeyboardKey(event) === '/';
        if (slash || (event.key === ' ' && !event.shiftKey)) {
            event.preventDefault();
            openSearch(slash);
            return;
        }
        if (!ready || globalThis.matchMedia(compactShortcutQuery).matches) {
            return;
        }
        const key = getHotkey(event);
        const binding = keybinds.find((item) => item.key === key);
        if (!binding) {
            return;
        }
        if (binding.target === 'command:quick-launch') {
            event.preventDefault();
            quickLaunch();
        } else if (openTarget(binding.target)) {
            event.preventDefault();
        }
    });
    useLayoutEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            dispatch(event);
        };
        globalThis.addEventListener('keydown', handleKeyDown);
        return () => {
            globalThis.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const replay = useEffectEvent(() => {
        const key = takeStartupHotkey(scope);
        if (
            keybinds.some(
                (binding) =>
                    binding.key === key &&
                    binding.target === 'command:quick-launch'
            )
        ) {
            quickLaunch();
        }
    });
    useLayoutEffect(() => {
        if (!ready) {
            return undefined;
        }
        // Let account and bookmark layout updates settle before consuming the initial press.
        let current = true;
        queueMicrotask(() => {
            if (current) {
                replay();
            }
        });
        return () => {
            current = false;
        };
    }, [ready, scope]);
};
