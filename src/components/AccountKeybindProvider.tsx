import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import type { ReactElement, ReactNode } from 'react';

import { KeybindContext, useBrowserKeybinds } from '@/hooks/useKeybinds';
import type { KeybindControls } from '@/hooks/useKeybinds';
import { readStorageValue, writeStorageValue } from '@/utils/browserStorage';
import { accountStorageKey, validateKeybindPayload } from '@/utils/keybinds';
import type { Keybind } from '@/utils/keybinds';
import { loadAccount } from '@/utils/loadAccount';

const pendingControls: KeybindControls = {
    keybinds: [],
    canEdit: false,
    isLoading: true,
    saveKeybinds: () => false,
};

const readAccountKeybinds = async (response: Response): Promise<Keybind[]> => {
    if (!response.ok) {
        throw new Error('Keybind sync failed.');
    }
    return parseKeybinds(await response.json());
};

const parseKeybinds = (data: unknown): Keybind[] => {
    if (typeof data !== 'object' || data === null || !('keybinds' in data)) {
        throw new Error('Invalid keybind response.');
    }
    const keybinds = validateKeybindPayload(data.keybinds);
    if (!keybinds) {
        throw new Error('Invalid keybind response.');
    }
    return keybinds;
};

const readCachedBindings = (key: string): Keybind[] | undefined => {
    const raw = readStorageValue(key);
    if (!raw) {
        return undefined;
    }
    try {
        return validateKeybindPayload(JSON.parse(raw));
    } catch {
        return undefined;
    }
};

interface AccountControls {
    accountId: string;
    controls: KeybindControls;
}

function SignedInKeybinds({
    accountId,
    onControlsChange,
}: {
    accountId: string;
    onControlsChange: (value: AccountControls | undefined) => void;
}): ReactNode {
    const storageKey = accountStorageKey(accountId);
    const endpoint = `/api/keybinds?${new URLSearchParams({ account: accountId })}`;
    const [cached] = useState(() => readCachedBindings(storageKey));
    const [keybinds, setKeybinds] = useState<Keybind[]>(cached ?? []);
    const [isLoading, setIsLoading] = useState(cached === undefined);
    const [confirmed, setConfirmed] = useState(false);
    const [conflict, setConflict] = useState<Keybind[]>();
    const canEdit = cached !== undefined || confirmed;
    const pendingEdit = useRef<Keybind[] | undefined>(undefined);
    const [isSaving, setIsSaving] = useState(false);
    const [syncError, setSyncError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const controllerRef = useRef<AbortController | undefined>(undefined);
    const saveQueue = useRef<Promise<void>>(Promise.resolve());
    const version = useRef(0);
    const browserKeybinds = useBrowserKeybinds().keybinds;

    const persist = useCallback(
        (validated: readonly Keybind[]): boolean => {
            const signal = controllerRef.current?.signal;
            if (!signal || signal.aborted) {
                return false;
            }
            version.current++;
            const currentVersion = version.current;
            setIsSaving(true);
            setKeybinds([...validated]);
            setSyncError(false);
            const isCurrentAccount = () => !signal.aborted;
            saveQueue.current = saveQueue.current.then(async () => {
                if (!isCurrentAccount()) {
                    return;
                }
                try {
                    const saved = await readAccountKeybinds(
                        await fetch(endpoint, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(validated),
                            signal,
                        })
                    );
                    if (isCurrentAccount()) {
                        writeStorageValue(storageKey, JSON.stringify(saved));
                        if (currentVersion === version.current) {
                            setSyncError(false);
                        }
                    }
                } catch {
                    if (
                        isCurrentAccount() &&
                        currentVersion === version.current
                    ) {
                        setSyncError(true);
                    }
                } finally {
                    if (
                        isCurrentAccount() &&
                        currentVersion === version.current
                    ) {
                        setIsSaving(false);
                    }
                }
            });
            return true;
        },
        [endpoint, storageKey]
    );

    useEffect(() => {
        const controller = new AbortController();
        controllerRef.current = controller;
        const load = async () => {
            try {
                const data = parseKeybinds(
                    await loadAccount(accountId, 'keybinds')
                );
                if (!controller.signal.aborted) {
                    writeStorageValue(storageKey, JSON.stringify(data));
                    setConfirmed(true);
                    const edit = pendingEdit.current;
                    pendingEdit.current = undefined;
                    if (
                        !edit ||
                        JSON.stringify(edit) === JSON.stringify(data)
                    ) {
                        setKeybinds(data);
                        setIsSaving(false);
                    } else if (
                        JSON.stringify(cached) === JSON.stringify(data)
                    ) {
                        persist(edit);
                    } else {
                        // A full-list PUT would silently erase edits from another device.
                        setConflict(data);
                        setIsSaving(false);
                    }
                    setSyncError(false);
                }
            } catch {
                if (!controller.signal.aborted) {
                    setIsSaving(false);
                    setSyncError(true);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                }
            }
        };
        load().catch(console.error);
        return () => {
            controller.abort();
            controllerRef.current = undefined;
        };
    }, [accountId, cached, loadAttempt, persist, storageKey]);

    const saveKeybinds = useCallback(
        (next: readonly Keybind[]): boolean => {
            const validated = validateKeybindPayload(next);
            if (!canEdit || !validated) {
                return false;
            }
            if (!confirmed || conflict) {
                // The cache can drive the UI immediately. Wait for the account read before
                // replacing the remote list, coalescing changes made during that read.
                setKeybinds(validated);
                if (!confirmed) {
                    pendingEdit.current = validated;
                    setIsSaving(!syncError);
                }
                return true;
            }
            return persist(validated);
        },
        [canEdit, confirmed, conflict, persist, syncError]
    );

    const resolveConflict = useCallback(
        (keepLocal: boolean) => {
            if (!conflict) {
                return;
            }
            if (keepLocal) {
                persist(keybinds);
            } else {
                setKeybinds(conflict);
            }
            setConflict(undefined);
        },
        [conflict, keybinds, persist]
    );

    // Refresh on tab focus, and share successfully saved data with other tabs. Never replace
    // in-flight or unsaved local edits.
    useEffect(() => {
        if (!confirmed || conflict || isSaving || syncError) {
            return undefined;
        }
        let active = true;
        const mountedVersion = version.current;
        let refreshVersion = 0;
        const onFocus = () => {
            refreshVersion++;
            const requestVersion = refreshVersion;
            const refresh = async () => {
                try {
                    const data = await readAccountKeybinds(
                        await fetch(endpoint, {
                            cache: 'no-store',
                            signal: controllerRef.current?.signal,
                        })
                    );
                    if (
                        active &&
                        mountedVersion === version.current &&
                        requestVersion === refreshVersion
                    ) {
                        setKeybinds(data);
                        writeStorageValue(storageKey, JSON.stringify(data));
                    }
                } catch {
                    // Keep the last known account preferences on a refresh failure.
                }
            };
            refresh().catch(console.error);
        };
        const onStorage = (event: StorageEvent) => {
            if (
                !active ||
                mountedVersion !== version.current ||
                event.key !== storageKey ||
                event.newValue === null
            ) {
                return;
            }
            try {
                const data = validateKeybindPayload(JSON.parse(event.newValue));
                if (data) {
                    refreshVersion++;
                    setKeybinds(data);
                }
            } catch {
                // Ignore corrupt cache updates.
            }
        };
        globalThis.addEventListener('focus', onFocus);
        globalThis.addEventListener('storage', onStorage);
        return () => {
            active = false;
            globalThis.removeEventListener('focus', onFocus);
            globalThis.removeEventListener('storage', onStorage);
        };
    }, [confirmed, conflict, endpoint, isSaving, storageKey, syncError]);

    const retry = useCallback(() => {
        setSyncError(false);
        if (confirmed) {
            persist(keybinds);
        } else {
            setIsLoading(cached === undefined);
            setIsSaving(pendingEdit.current !== undefined);
            setLoadAttempt((attempt) => attempt + 1);
        }
    }, [cached, confirmed, keybinds, persist]);

    useLayoutEffect(() => {
        onControlsChange({
            accountId,
            controls: {
                keybinds,
                saveKeybinds,
                canEdit,
                isLoading,
                isSaving,
                syncError,
                resolveConflict: conflict ? resolveConflict : undefined,
                retry,
                browserKeybinds,
            },
        });
        return () => {
            onControlsChange(undefined);
        };
    }, [
        accountId,
        browserKeybinds,
        canEdit,
        isLoading,
        isSaving,
        keybinds,
        onControlsChange,
        conflict,
        resolveConflict,
        retry,
        saveKeybinds,
        syncError,
    ]);

    return undefined;
}

export function AccountKeybindProvider({
    accountId,
    isLoaded,
    children,
}: {
    accountId?: string;
    isLoaded: boolean;
    children: ReactNode;
}): ReactElement {
    const [accountControls, setAccountControls] = useState<AccountControls>();
    let controls: KeybindControls | undefined;
    if (!isLoaded) {
        controls = pendingControls;
    } else if (accountId) {
        controls =
            accountControls?.accountId === accountId
                ? accountControls.controls
                : pendingControls;
    }

    // Reset the account-specific synchronization controller, not the homepage. Replacing the
    // provider's children during auth resolution would remove the focused search input and send the
    // next keystroke to the global shortcuts.
    return (
        <KeybindContext.Provider value={controls}>
            {children}
            {isLoaded && accountId && (
                <SignedInKeybinds
                    key={accountId}
                    accountId={accountId}
                    onControlsChange={setAccountControls}
                />
            )}
        </KeybindContext.Provider>
    );
}
