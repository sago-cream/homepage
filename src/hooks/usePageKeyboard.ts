import { useEffectEvent, useLayoutEffect } from 'react';

import { useKeybinds } from '@/hooks/useKeybinds';
import type { BookmarkLinkData } from '@/types/bookmarks';
import { listenForPageKeys } from '@/utils/pageKeyboard';
import { takeStartupHotkey } from '@/utils/startupHotkey';

interface PageActions {
    scope: string;
    bookmarksLoading: boolean;
    openSearch: (slash: boolean) => void;
    quickLaunch: () => void;
    showBlockedLinks: (links: readonly BookmarkLinkData[]) => void;
    openTarget: (target: string) => boolean;
}

// React takes over search at mount and shortcuts as soon as their data is ready.
export const usePageKeyboard = ({
    scope,
    bookmarksLoading,
    openSearch,
    quickLaunch,
    showBlockedLinks,
    openTarget,
}: PageActions): void => {
    const { keybinds, isLoading } = useKeybinds();
    const ready = !bookmarksLoading && (!isLoading || keybinds.length > 0);
    const search = useEffectEvent(openSearch);
    const dispatch = useEffectEvent((key: string) => {
        if (!ready) {
            return false;
        }
        const binding = keybinds.find((item) => item.key === key);
        if (!binding) {
            return false;
        }
        if (binding.target === 'command:quick-launch') {
            quickLaunch();
            return true;
        }
        return openTarget(binding.target);
    });
    useLayoutEffect(
        () =>
            listenForPageKeys({
                search: (slash) => {
                    search(slash);
                    return true;
                },
                shortcut: (key) => dispatch(key),
            }),
        []
    );

    const replay = useEffectEvent(() => {
        const { key, blocked } = takeStartupHotkey(scope);
        if (
            keybinds.some(
                (binding) =>
                    binding.key === key &&
                    binding.target === 'command:quick-launch'
            )
        ) {
            quickLaunch();
        } else if (blocked) {
            showBlockedLinks(blocked);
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
