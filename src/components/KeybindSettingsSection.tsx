import type { ReactElement } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Plus, Trash2 } from 'lucide-react';

import type { BookmarkControls } from '@/hooks/useBookmarks';
import { useKeybinds } from '@/hooks/useKeybinds';
import { useLocale } from '@/hooks/useLocale';
import { getKeybindFolders, normalizeHotkey } from '@/utils/keybinds';
import type { Keybind } from '@/utils/keybinds';
import { getKeyboardKey } from '@/utils/keyboard';
import { getSearchItems, getSlashCommandResults } from '@/utils/search';
import { SettingsDropdown } from './SettingsDropdown';

export const KeybindSettingsSection = ({
    bookmarkControls,
    openDropdownId,
    onOpenDropdownChange,
}: {
    bookmarkControls: BookmarkControls;
    openDropdownId?: string;
    onOpenDropdownChange: (id: string | undefined) => void;
}): ReactElement => {
    const { t } = useLocale();
    const {
        keybinds,
        saveKeybinds,
        canEdit,
        isLoading,
        isSaving,
        syncError,
        retry,
        resolveConflict,
        browserKeybinds,
    } = useKeybinds();
    const addButtonRef = useRef<HTMLButtonElement>(null);
    const pendingKeybindRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        const id = pendingKeybindRef.current;
        if (id && keybinds.some((binding) => binding.id === id)) {
            pendingKeybindRef.current = undefined;
            document
                .querySelector<HTMLButtonElement>(
                    `#${CSS.escape(`keybind-action-${id}`)}`
                )
                ?.focus();
        }
    }, [keybinds]);
    const [error, setError] = useState<{ id?: string; message: string }>();
    const bookmarks = getSearchItems(bookmarkControls.bookmarkTree);
    const folders = getKeybindFolders(bookmarkControls.bookmarkTree);
    const commands = getSlashCommandResults('/');
    const actionOptions = [
        { value: '', label: t.keybindSelectAction },
        ...commands.map((command) => ({
            value: `command:${command.command}`,
            label: command.label,
        })),
        ...folders.map(({ folder, pathLabel }) => ({
            value: `folder:${folder.id}`,
            label: `${pathLabel} — ${t.keybindOpenFolder}`,
        })),
        ...bookmarks.map((bookmark) => ({
            value: `bookmark:${bookmark.id}`,
            label: `${bookmark.title} — ${bookmark.pathLabel}`,
            searchText: `${bookmark.title} ${bookmark.url} ${bookmark.pathLabel}`,
        })),
    ];
    const save = (next: readonly Keybind[]) => {
        setError(
            saveKeybinds(next) ? undefined : { message: t.keybindSaveFailed }
        );
    };
    const update = (id: string, change: Partial<Keybind>) => {
        save(
            keybinds.map((binding) =>
                binding.id === id ? { ...binding, ...change } : binding
            )
        );
    };
    const setHotkey = (id: string, value: string) => {
        const key = normalizeHotkey(value);
        if (key === undefined) {
            setError({ id, message: t.keybindLetterRequired });
        } else if (
            key !== '' &&
            keybinds.some((binding) => binding.id !== id && binding.key === key)
        ) {
            setError({ id, message: t.keybindDuplicate });
        } else {
            update(id, { key });
        }
    };

    const addButton = (
        <button
            ref={addButtonRef}
            disabled={!canEdit}
            className='bookmark-workspace-primary-button'
            type='button'
            onClick={() => {
                const id = globalThis.crypto.randomUUID();
                pendingKeybindRef.current = id;
                save([...keybinds, { id, target: '', key: '' }]);
            }}
        >
            <Plus aria-hidden />
            {t.addKeybind}
        </button>
    );

    return (
        <section
            className='settings-page-section settings-keybinds'
            data-setting='keybinds'
        >
            <div className='settings-section-heading'>
                <h2>{t.keybinds}</h2>
            </div>
            <div className='settings-keybind-list'>
                <div
                    className={
                        keybinds.length === 0
                            ? 'settings-empty-state'
                            : 'settings-card'
                    }
                >
                    {keybinds.length === 0 ? (
                        <>
                            <Keyboard aria-hidden />
                            <strong>
                                {isLoading
                                    ? t.keybindLoading
                                    : t.keybindsEmptyTitle}
                            </strong>
                            <p className='settings-row-description'>
                                {t.keybindsEmpty}
                            </p>
                            {addButton}
                            {canEdit &&
                                browserKeybinds &&
                                browserKeybinds.length > 0 && (
                                    <button
                                        type='button'
                                        className='bookmark-workspace-secondary-button'
                                        onClick={() => {
                                            save(browserKeybinds);
                                        }}
                                    >
                                        {t.importBrowserKeybinds}
                                    </button>
                                )}
                        </>
                    ) : undefined}
                    {keybinds.map((binding, index) => {
                        const isMissingAction =
                            (binding.target.startsWith('folder:') ||
                                binding.target.startsWith('bookmark:')) &&
                            !actionOptions.some(
                                (option) => option.value === binding.target
                            );
                        const unavailableLabel = binding.target.startsWith(
                            'folder:'
                        )
                            ? t.keybindFolderUnavailable
                            : t.keybindBookmarkUnavailable;
                        return (
                            <div
                                className='settings-row settings-keybind-row'
                                key={binding.id}
                            >
                                <div className='settings-keybind-action'>
                                    <span
                                        className='settings-row-label'
                                        id={`keybind-action-${binding.id}-label`}
                                    >
                                        {t.keybindAction} {index + 1}
                                    </span>
                                    <SettingsDropdown
                                        disabled={!canEdit}
                                        searchLabel={t.keybindSearchAction}
                                        id={`keybind-action-${binding.id}`}
                                        labelledBy={`keybind-action-${binding.id}-label`}
                                        value={binding.target}
                                        options={[
                                            ...actionOptions,
                                            ...(isMissingAction
                                                ? [
                                                      {
                                                          value: binding.target,
                                                          label: unavailableLabel,
                                                          disabled: true,
                                                      },
                                                  ]
                                                : []),
                                        ]}
                                        isOpen={openDropdownId === binding.id}
                                        onOpenChange={(isOpen) => {
                                            onOpenDropdownChange(
                                                isOpen ? binding.id : undefined
                                            );
                                        }}
                                        onChange={(target) => {
                                            update(binding.id, { target });
                                        }}
                                    />
                                </div>
                                <label className='settings-hotkey-field'>
                                    <span className='settings-row-label'>
                                        {t.hotkey}
                                    </span>
                                    <input
                                        className='settings-select settings-hotkey-input'
                                        type='text'
                                        disabled={!canEdit}
                                        value={binding.key.toUpperCase()}
                                        maxLength={1}
                                        autoComplete='off'
                                        autoCapitalize='off'
                                        spellCheck={false}
                                        placeholder='A–Z'
                                        aria-invalid={error?.id === binding.id}
                                        aria-describedby={
                                            error?.id === binding.id
                                                ? 'keybind-error'
                                                : undefined
                                        }
                                        onFocus={(event) => {
                                            event.currentTarget.select();
                                        }}
                                        onKeyDown={(event) => {
                                            const key = getKeyboardKey(event);
                                            if (
                                                !event.nativeEvent
                                                    .isComposing &&
                                                !event.ctrlKey &&
                                                !event.metaKey &&
                                                !event.altKey &&
                                                key.length === 1
                                            ) {
                                                event.preventDefault();
                                                setHotkey(binding.id, key);
                                            }
                                        }}
                                        onPaste={(event) => {
                                            event.preventDefault();
                                            setHotkey(
                                                binding.id,
                                                event.clipboardData.getData(
                                                    'text'
                                                )
                                            );
                                        }}
                                        onChange={(event) => {
                                            setHotkey(
                                                binding.id,
                                                event.target.value
                                            );
                                        }}
                                    />
                                </label>
                                <button
                                    className='bookmark-workspace-icon-button settings-keybind-remove'
                                    disabled={!canEdit}
                                    type='button'
                                    aria-label={`${t.removeKeybind} ${index + 1}`}
                                    onClick={() => {
                                        onOpenDropdownChange(undefined);
                                        const next =
                                            keybinds.at(index + 1) ??
                                            keybinds.at(index - 1);
                                        save(
                                            keybinds.filter(
                                                (item) => item.id !== binding.id
                                            )
                                        );
                                        requestAnimationFrame(() => {
                                            const target =
                                                next && next.id !== binding.id
                                                    ? document.querySelector<HTMLButtonElement>(
                                                          `#${CSS.escape(`keybind-action-${next.id}`)}`
                                                      )
                                                    : addButtonRef.current;
                                            target?.focus();
                                        });
                                    }}
                                >
                                    <Trash2 aria-hidden />
                                </button>
                                {error?.id === binding.id && (
                                    <p
                                        id='keybind-error'
                                        className='bookmark-manager-error settings-keybind-error'
                                        role='alert'
                                    >
                                        {error.message}
                                    </p>
                                )}
                            </div>
                        );
                    })}
                </div>
                {resolveConflict && (
                    <div role='alert' className='settings-keybind-sync-error'>
                        <p className='bookmark-manager-error'>
                            {t.keybindConflict}
                        </p>
                        <button
                            type='button'
                            className='bookmark-workspace-secondary-button'
                            onClick={() => {
                                resolveConflict(false);
                            }}
                        >
                            {t.keybindUseAccount}
                        </button>
                        <button
                            type='button'
                            className='bookmark-workspace-secondary-button'
                            onClick={() => {
                                resolveConflict(true);
                            }}
                        >
                            {t.keybindKeepLocal}
                        </button>
                    </div>
                )}
                {syncError && (
                    <div role='alert' className='settings-keybind-sync-error'>
                        <p className='bookmark-manager-error'>
                            {t.keybindSyncFailed}
                        </p>
                        <button
                            className='bookmark-workspace-secondary-button'
                            type='button'
                            onClick={retry}
                        >
                            {t.retryKeybindSync}
                        </button>
                    </div>
                )}
                {error && error.id === undefined ? (
                    <p
                        id='keybind-error'
                        className='bookmark-manager-error'
                        role='alert'
                    >
                        {error.message}
                    </p>
                ) : undefined}
            </div>
            {keybinds.length > 0 && (
                <div className='settings-keybind-footer'>
                    {addButton}
                    {isSaving && (
                        <span
                            role='status'
                            className='settings-row-description'
                        >
                            {t.keybindSaving}
                        </span>
                    )}
                </div>
            )}
        </section>
    );
};
