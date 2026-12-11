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
import { parseKeybinds, validateKeybindPayload } from '@/utils/keybinds';
import type { Keybind } from '@/utils/keybinds';

const pendingControls: KeybindControls = {
    keybinds: [],
    canEdit: false,
    isLoading: true,
    saveKeybinds: () => false,
};

const accountStorageKey = (accountId: string) =>
    `homepage.keybinds.user.${accountId}`;

const readAccountKeybinds = async (response: Response): Promise<Keybind[]> => {
    if (!response.ok) {
        throw new Error('Keybind sync failed.');
    }
    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null || !('keybinds' in data)) {
        throw new Error('Invalid keybind response.');
    }
    const keybinds = validateKeybindPayload(data.keybinds);
    if (!keybinds) {
        throw new Error('Invalid keybind response.');
    }
    return keybinds;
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
    const [keybinds, setKeybinds] = useState(() =>
        parseKeybinds(readStorageValue(storageKey))
    );
    const [isLoading, setIsLoading] = useState(true);
    const [canEdit, setCanEdit] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [syncError, setSyncError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const controllerRef = useRef<AbortController | undefined>(undefined);
    const saveQueue = useRef<Promise<void>>(Promise.resolve());
    const version = useRef(0);
    const browserKeybinds = useBrowserKeybinds().keybinds;

    useEffect(() => {
        const controller = new AbortController();
        controllerRef.current = controller;
        const load = async () => {
            try {
                const data = await readAccountKeybinds(
                    await fetch(endpoint, {
                        signal: controller.signal,
                        cache: 'no-store',
                    })
                );
                if (!controller.signal.aborted) {
                    setKeybinds(data);
                    writeStorageValue(storageKey, JSON.stringify(data));
                    setCanEdit(true);
                    setSyncError(false);
                }
            } catch {
                if (!controller.signal.aborted) {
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
    }, [endpoint, loadAttempt, storageKey]);

    const saveKeybinds = useCallback(
        (next: readonly Keybind[]): boolean => {
            const signal = controllerRef.current?.signal;
            const validated = validateKeybindPayload(next);
            if (!canEdit || !signal || signal.aborted || !validated) {
                return false;
            }
            version.current++;
            const currentVersion = version.current;
            setIsSaving(true);
            setKeybinds(validated);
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
        [canEdit, endpoint, storageKey]
    );

    // Refresh on tab focus, and share successfully saved data with other tabs. Never replace
    // in-flight or unsaved local edits.
    useEffect(() => {
        if (!canEdit || isSaving || syncError) {
            return undefined;
        }
        let active = true;
        const mountedVersion = version.current;
        const onFocus = () => {
            const currentVersion = version.current;
            const refresh = async () => {
                try {
                    const data = await readAccountKeybinds(
                        await fetch(endpoint, {
                            cache: 'no-store',
                            signal: controllerRef.current?.signal,
                        })
                    );
                    if (active && currentVersion === version.current) {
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
    }, [canEdit, endpoint, isSaving, storageKey, syncError]);

    const retry = useCallback(() => {
        setSyncError(false);
        if (canEdit) {
            saveKeybinds(keybinds);
        } else {
            setIsLoading(true);
            setLoadAttempt((attempt) => attempt + 1);
        }
    }, [canEdit, keybinds, saveKeybinds]);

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
