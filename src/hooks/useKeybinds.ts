import {
    createContext,
    useContext,
    useMemo,
    useSyncExternalStore,
} from 'react';

import type { Keybind } from '@/utils/keybinds';
import {
    keybindChangeEvent,
    keybindStorageKey,
    parseKeybinds,
} from '@/utils/keybinds';

const subscribe = (callback: () => void) => {
    globalThis.addEventListener('storage', callback);
    globalThis.addEventListener(keybindChangeEvent, callback);
    return () => {
        globalThis.removeEventListener('storage', callback);
        globalThis.removeEventListener(keybindChangeEvent, callback);
    };
};
const getSnapshot = () => {
    try {
        return globalThis.localStorage.getItem(keybindStorageKey);
    } catch {
        // eslint-disable-next-line unicorn/no-null -- Distinguish a missing browser value from the server snapshot.
        return null;
    }
};
const getServerSnapshot = () => undefined;

const saveKeybinds = (next: readonly Keybind[]): boolean => {
    try {
        globalThis.localStorage.setItem(
            keybindStorageKey,
            JSON.stringify(next)
        );
        globalThis.dispatchEvent(new Event(keybindChangeEvent));
        return true;
    } catch {
        return false;
    }
};

export interface KeybindControls {
    keybinds: Keybind[];
    saveKeybinds: (next: readonly Keybind[]) => boolean;
    canEdit: boolean;
    isLoading?: boolean;
    isSaving?: boolean;
    syncError?: boolean;
    retry?: () => void;
    resolveConflict?: (keepLocal: boolean) => void;
    browserKeybinds?: Keybind[];
}

export const KeybindContext = createContext<KeybindControls | undefined>(
    undefined
);

export const useBrowserKeybinds = (): KeybindControls => {
    const stored = useSyncExternalStore(
        subscribe,
        getSnapshot,
        getServerSnapshot
    );
    const keybinds = useMemo(() => parseKeybinds(stored), [stored]);
    return {
        keybinds,
        saveKeybinds,
        canEdit: stored !== undefined,
        isLoading: stored === undefined,
    };
};

export const useKeybinds = (): KeybindControls => {
    const account = useContext(KeybindContext);
    const browser = useBrowserKeybinds();
    return account ?? browser;
};
