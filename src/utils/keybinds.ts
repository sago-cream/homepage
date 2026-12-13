import type {
    BookmarkCategoryData,
    BookmarkFolderData,
    BookmarkNodeData,
} from '@/types/bookmarks';
import { getBookmarkRootNodes, isBookmarkFolder } from '@/utils/bookmarks';
import { getKeyboardKey, getLatinKeySequenceAlias } from '@/utils/keyboard';

export interface Keybind {
    id: string;
    target: string;
    key: string;
}

interface KeybindFolder {
    folder: BookmarkFolderData;
    pathLabel: string;
}

const collectKeybindFolders = (
    nodes: readonly BookmarkNodeData[],
    parentPath: readonly string[]
): KeybindFolder[] =>
    nodes.flatMap((node) => {
        if (!isBookmarkFolder(node)) {
            return [];
        }
        const path = [...parentPath, node.title];
        return [
            { folder: node, pathLabel: path.join(' / ') },
            ...collectKeybindFolders(node.children, path),
        ];
    });

export const getKeybindFolders = (
    bookmarkTree: readonly BookmarkCategoryData[]
): KeybindFolder[] =>
    collectKeybindFolders(getBookmarkRootNodes(bookmarkTree), []);

export const keybindStorageKey = 'homepage.keybinds';
export const accountStorageKey = (accountId: string): string =>
    `${keybindStorageKey}.user.${accountId}`;
export const keybindChangeEvent = 'homepage-keybinds-change';
// Page shortcuts are opt-in. A new focusable widget owns its keyboard by default.
export const pageTargetSelector =
    'body:not([contenteditable]), html:not([contenteditable])';
export const modalSelector = 'dialog[open], [aria-modal="true"]';
export const compactShortcutQuery = '(width < 48rem)';

export const canUsePageKeyboard = (event: KeyboardEvent): boolean =>
    !event.defaultPrevented &&
    !event.repeat &&
    !event.isComposing &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    event.target instanceof HTMLElement &&
    event.target.matches(pageTargetSelector) &&
    !event.target.isContentEditable &&
    globalThis.document.activeElement?.matches(pageTargetSelector) === true &&
    globalThis.location.pathname === '/' &&
    !globalThis.document.querySelector(modalSelector);

export const normalizeHotkey = (value: string): string | undefined => {
    const key = getLatinKeySequenceAlias(value) ?? value;
    return key === '' || /^[a-z]$/i.test(key) ? key.toLowerCase() : undefined;
};

export const parseKeybinds = (value: string | null | undefined): Keybind[] => {
    try {
        const parsed: unknown = JSON.parse(value ?? '[]');
        if (!Array.isArray(parsed)) {
            return [];
        }
        const ids = new Set<string>();
        const keys = new Set<string>();
        return parsed.flatMap((item: unknown) => {
            if (
                typeof item !== 'object' ||
                item === null ||
                !('id' in item) ||
                typeof item.id !== 'string' ||
                !('target' in item) ||
                typeof item.target !== 'string' ||
                !('key' in item) ||
                typeof item.key !== 'string'
            ) {
                return [];
            }
            const key = normalizeHotkey(item.key);
            if (
                key === undefined ||
                ids.has(item.id) ||
                (key !== '' && keys.has(key))
            ) {
                return [];
            }
            ids.add(item.id);
            if (key !== '') {
                keys.add(key);
            }
            const target =
                item.target === 'command:feeds'
                    ? 'command:quick-launch'
                    : item.target;
            return [{ id: item.id, target, key }];
        });
    } catch {
        return [];
    }
};

export const getHotkey = (event: KeyboardEvent): string | undefined => {
    if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
    ) {
        return undefined;
    }
    const { target } = event;
    if (
        !(target instanceof HTMLElement) ||
        target.isContentEditable ||
        !target.matches(pageTargetSelector)
    ) {
        return undefined;
    }
    const key = normalizeHotkey(getKeyboardKey(event));
    return key === '' ? undefined : key;
};

export const maxKeybindCount = 200;

export const validateKeybindPayload = (
    value: unknown
): Keybind[] | undefined => {
    if (!Array.isArray(value) || value.length > maxKeybindCount) {
        return undefined;
    }
    const parsed = parseKeybinds(JSON.stringify(value));
    if (
        parsed.length !== value.length ||
        parsed.some(
            (binding) =>
                binding.id === '' ||
                binding.id.length > 128 ||
                binding.target.length > 512 ||
                (binding.target !== '' &&
                    binding.target !== 'command:quick-launch' &&
                    !/^(bookmark|folder):.+$/.test(binding.target))
        )
    ) {
        return undefined;
    }
    return parsed;
};
