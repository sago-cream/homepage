import {
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import type React from 'react';

import { useKeybinds } from '@/hooks/useKeybinds';
import type { BookmarkCategoryData, BookmarkLinkData } from '@/types/bookmarks';
import { getBookmarkLinks } from '@/utils/bookmarks';
import { getDailyLaunchWindow, isDailyResetTime } from '@/utils/dailyLaunch';
import {
    canUsePageKeyboard,
    compactShortcutQuery,
    getHotkey,
    getKeybindFolders,
} from '@/utils/keybinds';
import { getKeyboardKey, getLatinKeySequenceAlias } from '@/utils/keyboard';
import { getQuickLaunchBookmarks } from '@/utils/quickLaunch';
import type {
    LinkItem,
    SearchOption,
    SearchSuggestionsPosition,
} from '@/utils/search';
import {
    getGoogleSearchUrl,
    getSearchItems,
    getSearchOptions,
    getSlashCommandResults,
    isSameSearchSuggestionsPosition,
} from '@/utils/search';
import { takeStartupHotkey } from '@/utils/startupHotkey';

interface BlockedTabLaunch {
    bookmarks: BookmarkLinkData[];
    source: 'folder' | 'quick-launch';
}

const openBookmarkTab = (bookmark: BookmarkLinkData): boolean => {
    const openedTab = globalThis.open(bookmark.url, '_blank');
    if (openedTab) {
        openedTab.opener = undefined;
        return true;
    }
    return false;
};

const defaultMotionTrackingMs = 2000;

const getSearchKeySequenceInput = (
    e: React.KeyboardEvent<HTMLInputElement>
): string | undefined => {
    if (e.metaKey || e.ctrlKey || e.altKey) {
        return undefined;
    }

    const keyCodeMatch = /^Key(?<key>[A-Z])$/.exec(e.code);
    if (keyCodeMatch?.groups?.key) {
        return keyCodeMatch.groups.key.toLowerCase();
    }

    return undefined;
};

const dailyLaunchKey = (bookmark: BookmarkLinkData, scope: string): string =>
    `homepage.dailyLaunch.${scope}.${bookmark.id}`;

const shouldOpenQuickLaunchLink = (
    bookmark: BookmarkLinkData,
    scope: string,
    date: Date,
    timeZone?: string
): boolean => {
    if (!isDailyResetTime(bookmark.dailyResetTime)) {
        return true;
    }
    try {
        const saved = globalThis.localStorage.getItem(
            dailyLaunchKey(bookmark, scope)
        );
        const openedAt = saved ? new Date(saved) : undefined;
        return (
            openedAt === undefined ||
            !Number.isFinite(openedAt.getTime()) ||
            getDailyLaunchWindow(openedAt, bookmark.dailyResetTime, timeZone) <
                getDailyLaunchWindow(date, bookmark.dailyResetTime, timeZone)
        );
    } catch {
        return true;
    }
};

const recordOpenedQuickLaunchLink = (
    bookmark: BookmarkLinkData,
    scope: string,
    date: Date
): void => {
    if (!isDailyResetTime(bookmark.dailyResetTime)) {
        return;
    }
    try {
        globalThis.localStorage.setItem(
            dailyLaunchKey(bookmark, scope),
            date.toISOString()
        );
    } catch {
        // Ignore inaccessible browser storage.
    }
};

const getMaxCssTime = (value: string): number =>
    Math.max(
        ...value.split(',').map((part) => {
            const time = part.trim();
            if (time.endsWith('ms')) {
                return Number.parseFloat(time);
            }
            if (time.endsWith('s')) {
                return Number.parseFloat(time) * 1000;
            }
            return 0;
        }),
        0
    );

const getElementMotionDuration = (element: HTMLElement): number => {
    const style = globalThis.getComputedStyle(element);

    return Math.max(
        getMaxCssTime(style.animationDelay) +
            getMaxCssTime(style.animationDuration),
        getMaxCssTime(style.transitionDelay) +
            getMaxCssTime(style.transitionDuration)
    );
};

export const useBookmarkSearch = (
    bookmarkTree: readonly BookmarkCategoryData[],
    bookmarksLoading = false,
    scope = 'guest',
    timeZone?: string
): {
    blockedTabLaunch: BlockedTabLaunch | undefined;
    recordBlockedTabOpened: (bookmark: BookmarkLinkData) => void;
    clearSearch: () => void;
    clearBlockedTabLaunch: () => void;
    focusSearchInput: () => void;
    options: SearchOption[];
    activeIndex: number;
    onHighlight: (id: string) => void;
    onSelect: (option: SearchOption) => void;
    handleSearchBlur: () => void;
    handleSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    handleSearchFocus: () => void;
    handleSearchKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
    handleSubmit: (e: React.FormEvent) => void;
    inputFocused: boolean;
    inputRef: React.RefObject<HTMLInputElement | null>;
    searchFormRef: React.RefObject<HTMLFormElement | null>;
    searchInputValue: string;
    searchRef: React.RefObject<HTMLDivElement | null>;
    searchSuggestionsId: string;
    searchSuggestionsPosition: SearchSuggestionsPosition | undefined;
    selectedSearchResult: LinkItem | undefined;
} => {
    const { keybinds, isLoading: keybindsLoading } = useKeybinds();
    const inputRef = useRef<HTMLInputElement>(null);
    const searchFormRef = useRef<HTMLFormElement>(null);
    const searchRef = useRef<HTMLDivElement>(null);
    const searchSuggestionsId = useId();
    const [inputFocused, setInputFocused] = useState(false);
    const [searchValue, setSearchValue] = useState('');
    const [searchKeySequence, setSearchKeySequence] = useState('');
    const [blockedTabLaunch, setBlockedTabLaunch] =
        useState<BlockedTabLaunch>();
    const [requestedId, setRequestedId] = useState<string>();
    const [searchSuggestionsPosition, setSearchSuggestionsPosition] = useState<
        SearchSuggestionsPosition | undefined
    >(undefined);
    const searchSuggestionsPositionRef = useRef<
        SearchSuggestionsPosition | undefined
    >(undefined);
    const pendingSearchRef = useRef<
        { keySequence: string; value: string; scope: string } | undefined
    >(undefined);
    useLayoutEffect(() => {
        pendingSearchRef.current = undefined;
        setBlockedTabLaunch(undefined);
        setRequestedId(undefined);
    }, [scope]);

    const flattenedSearchItems = useMemo<LinkItem[]>(
        () => getSearchItems(bookmarkTree),
        [bookmarkTree]
    );

    const options = useMemo(
        () =>
            bookmarksLoading
                ? []
                : getSearchOptions(
                      flattenedSearchItems,
                      searchValue,
                      searchKeySequence
                  ),
        [bookmarksLoading, flattenedSearchItems, searchValue, searchKeySequence]
    );
    const hasSearchSuggestions = options.length > 0;
    const activeIndex = Math.max(
        0,
        options.findIndex((option) => option.id === requestedId)
    );
    const active = options.at(activeIndex);
    const selectedSearchResult =
        active?.kind === 'bookmark' ? active.link : undefined;

    const executeQuickLaunchCommand = useCallback(() => {
        const nextBlockedLinks: BookmarkLinkData[] = [];
        const date = new Date();
        let opened = false;

        for (const bookmark of getQuickLaunchBookmarks(bookmarkTree)) {
            if (!shouldOpenQuickLaunchLink(bookmark, scope, date, timeZone)) {
                continue;
            }
            if (openBookmarkTab(bookmark)) {
                opened = true;
                recordOpenedQuickLaunchLink(bookmark, scope, date);
            } else {
                nextBlockedLinks.push(bookmark);
            }
        }

        if (opened && nextBlockedLinks.length === 0) {
            globalThis.requestAnimationFrame(() => {
                Reflect.apply(globalThis.close, globalThis, []);
            });
        }

        setBlockedTabLaunch(
            nextBlockedLinks.length > 0
                ? { bookmarks: nextBlockedLinks, source: 'quick-launch' }
                : undefined
        );
    }, [bookmarkTree, scope, timeZone]);

    const onSelect = useCallback(
        (option: SearchOption) => {
            if (option.kind === 'command') {
                inputRef.current?.blur();
                executeQuickLaunchCommand();
            } else {
                globalThis.location.href =
                    option.kind === 'bookmark'
                        ? option.link.url
                        : getGoogleSearchUrl(option.query);
            }
        },
        [executeQuickLaunchCommand]
    );

    useLayoutEffect(() => {
        globalThis.window.__homepageFinishStartupSearch?.();
        const input = inputRef.current;
        if (input && globalThis.document.activeElement === input) {
            setInputFocused(true);
            setSearchValue(input.value);
            setSearchKeySequence(
                getLatinKeySequenceAlias(input.value) ?? input.value
            );
        }
    }, []);

    const focusSearchInput = useCallback(() => {
        inputRef.current?.focus({ preventScroll: true });
    }, []);

    useLayoutEffect(() => {
        const handleHotkey = (event: KeyboardEvent) => {
            if (!canUsePageKeyboard(event)) {
                return;
            }
            const slash = getKeyboardKey(event) === '/';
            if (slash || (event.key === ' ' && !event.shiftKey)) {
                event.preventDefault();
                if (slash) {
                    setSearchValue('/');
                    setSearchKeySequence('/');
                    setBlockedTabLaunch(undefined);
                }
                focusSearchInput();
                return;
            }
            if (
                bookmarksLoading ||
                globalThis.matchMedia(compactShortcutQuery).matches
            ) {
                return;
            }
            const key = getHotkey(event);
            if (key === undefined) {
                return;
            }
            const binding = keybinds.find((item) => item.key === key);
            if (!binding) {
                return;
            }
            const command = getSlashCommandResults('/').find(
                (item) => `command:${item.command}` === binding.target
            );
            const bookmark = flattenedSearchItems.find(
                (item) => `bookmark:${item.id}` === binding.target
            );
            if (command) {
                event.preventDefault();
                executeQuickLaunchCommand();
            } else if (bookmark) {
                event.preventDefault();
                globalThis.location.href = bookmark.url;
            } else if (binding.target.startsWith('folder:')) {
                const match = getKeybindFolders(bookmarkTree).find(
                    ({ folder }) => `folder:${folder.id}` === binding.target
                );
                if (match) {
                    event.preventDefault();
                    const blocked = getBookmarkLinks(
                        match.folder.children
                    ).filter((item) => !openBookmarkTab(item));
                    setBlockedTabLaunch(
                        blocked.length > 0
                            ? { bookmarks: blocked, source: 'folder' }
                            : undefined
                    );
                }
            }
        };
        globalThis.addEventListener('keydown', handleHotkey);

        // Let account and bookmark layout updates settle before consuming the initial press. A
        // normal keydown remains synchronous once ready.
        let current = true;
        if (!bookmarksLoading && (!keybindsLoading || keybinds.length > 0)) {
            queueMicrotask(() => {
                if (!current) {
                    return;
                }
                const key = takeStartupHotkey(scope);
                if (
                    keybinds.some(
                        (binding) =>
                            binding.key === key &&
                            binding.target === 'command:quick-launch'
                    )
                ) {
                    executeQuickLaunchCommand();
                }
            });
        }
        return () => {
            current = false;
            globalThis.removeEventListener('keydown', handleHotkey);
        };
    }, [
        bookmarksLoading,
        bookmarkTree,
        executeQuickLaunchCommand,

        flattenedSearchItems,
        focusSearchInput,
        keybinds,
        keybindsLoading,
        scope,
    ]);

    const updateSearchSuggestionsPosition = useCallback(() => {
        const rect =
            searchFormRef.current?.getBoundingClientRect() ??
            searchRef.current?.getBoundingClientRect();
        if (!rect) {
            searchSuggestionsPositionRef.current = undefined;
            setSearchSuggestionsPosition(undefined);
            return;
        }

        const nextPosition = {
            left: rect.left,
            top: rect.bottom,
            width: rect.width,
        };

        if (
            isSameSearchSuggestionsPosition(
                searchSuggestionsPositionRef.current,
                nextPosition
            )
        ) {
            return;
        }

        searchSuggestionsPositionRef.current = nextPosition;
        setSearchSuggestionsPosition(nextPosition);
    }, []);

    useLayoutEffect(() => {
        if (!hasSearchSuggestions) {
            searchSuggestionsPositionRef.current = undefined;
            setSearchSuggestionsPosition(undefined);
            return undefined;
        }

        updateSearchSuggestionsPosition();

        const motionElements = [
            searchRef.current,
            searchFormRef.current,
        ].filter(
            (element): element is HTMLDivElement | HTMLFormElement =>
                element !== null
        );
        let animationFrame: number | undefined;
        let motionTrackingEndsAt = 0;

        const trackMotion = () => {
            updateSearchSuggestionsPosition();

            if (performance.now() >= motionTrackingEndsAt) {
                animationFrame = undefined;
                return;
            }

            animationFrame = globalThis.requestAnimationFrame(trackMotion);
        };

        const startMotionTracking = () => {
            const motionDuration =
                Math.max(...motionElements.map(getElementMotionDuration), 0) ||
                defaultMotionTrackingMs;

            motionTrackingEndsAt = Math.max(
                motionTrackingEndsAt,
                performance.now() + motionDuration
            );

            animationFrame ??= globalThis.requestAnimationFrame(trackMotion);
        };

        const resizeObserver = new ResizeObserver(
            updateSearchSuggestionsPosition
        );
        if (searchFormRef.current) {
            resizeObserver.observe(searchFormRef.current);
        }
        for (const element of motionElements) {
            element.addEventListener('animationstart', startMotionTracking);
            element.addEventListener('transitionstart', startMotionTracking);
        }
        globalThis.addEventListener('resize', updateSearchSuggestionsPosition);
        globalThis.addEventListener('scroll', updateSearchSuggestionsPosition, {
            passive: true,
        });
        startMotionTracking();

        return () => {
            if (animationFrame !== undefined) {
                globalThis.cancelAnimationFrame(animationFrame);
            }
            resizeObserver.disconnect();
            for (const element of motionElements) {
                element.removeEventListener(
                    'animationstart',
                    startMotionTracking
                );
                element.removeEventListener(
                    'transitionstart',
                    startMotionTracking
                );
            }
            globalThis.removeEventListener(
                'resize',
                updateSearchSuggestionsPosition
            );
            globalThis.removeEventListener(
                'scroll',
                updateSearchSuggestionsPosition
            );
        };
    }, [hasSearchSuggestions, updateSearchSuggestionsPosition]);

    const submit = useCallback(
        (value: string) => {
            if (bookmarksLoading) {
                pendingSearchRef.current = {
                    value,
                    keySequence: searchKeySequence,
                    scope,
                };
                return;
            }
            const option =
                value === searchValue
                    ? active
                    : getSearchOptions(flattenedSearchItems, value, '').at(0);
            if (option) {
                onSelect(option);
            }
        },
        [
            active,
            bookmarksLoading,
            flattenedSearchItems,
            onSelect,
            scope,
            searchKeySequence,
            searchValue,
        ]
    );

    useEffect(() => {
        const pending = pendingSearchRef.current;
        if (!pending || bookmarksLoading) {
            return;
        }
        pendingSearchRef.current = undefined;
        if (
            pending.scope === scope &&
            globalThis.document.activeElement === inputRef.current &&
            globalThis.location.pathname === '/'
        ) {
            const option = getSearchOptions(
                flattenedSearchItems,
                pending.value,
                pending.keySequence
            ).at(0);
            if (option) {
                onSelect(option);
            }
        }
    }, [bookmarksLoading, flattenedSearchItems, onSelect, scope]);

    const handleSearchKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLInputElement>) => {
            const sequenceInput = getSearchKeySequenceInput(e);
            if (sequenceInput !== undefined) {
                const input = e.currentTarget;
                const append =
                    input.selectionStart === input.value.length &&
                    input.selectionEnd === input.value.length;
                setSearchKeySequence(
                    (value) => (append ? value : '') + sequenceInput
                );
                return;
            }

            if (e.nativeEvent.isComposing) {
                return;
            }

            if (
                (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
                options.length > 0
            ) {
                e.preventDefault();
                const step = e.key === 'ArrowDown' ? 1 : -1;
                setRequestedId(
                    options[
                        (activeIndex + step + options.length) % options.length
                    ].id
                );
                return;
            }

            if (e.key === 'Escape') {
                e.preventDefault();
                pendingSearchRef.current = undefined;
                setSearchValue('');
                setSearchKeySequence('');
                setRequestedId(undefined);
                inputRef.current?.blur();
                return;
            }

            if (e.key === 'Backspace') {
                setSearchKeySequence((value) => value.slice(0, -1));
                return;
            }

            if (e.key === 'Delete') {
                setSearchKeySequence('');
                return;
            }

            if (e.key !== 'Enter') {
                return;
            }

            e.preventDefault();
            if (!e.repeat) {
                submit(e.currentTarget.value);
            }
        },
        [activeIndex, options, submit]
    );

    const handleSubmit = useCallback(
        (e: React.FormEvent) => {
            e.preventDefault();
            submit(inputRef.current?.value ?? searchValue);
        },
        [searchValue, submit]
    );

    const clearSearch = useCallback(() => {
        inputRef.current?.blur();
    }, []);

    const handleSearchBlur = useCallback(() => {
        pendingSearchRef.current = undefined;
        setInputFocused(false);
        setSearchValue('');
        setSearchKeySequence('');
        setRequestedId(undefined);
    }, []);

    const handleSearchChange = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            pendingSearchRef.current = undefined;
            setSearchValue(e.target.value);
            // Physical keys only supplement IME text. Ordinary edits, paste and undo must never
            // retain a previous query as an invisible alias.
            const { value } = e.target;
            const inputType = (e.nativeEvent as InputEvent | undefined)
                ?.inputType;
            if (
                /^[\u0020-\u007E]*$/.test(value) ||
                (inputType &&
                    ![
                        'insertCompositionText',
                        'insertText',
                        'deleteContentBackward',
                    ].includes(inputType))
            ) {
                setSearchKeySequence(getLatinKeySequenceAlias(value) ?? value);
            }
            setRequestedId(undefined);
            setBlockedTabLaunch(undefined);
        },
        []
    );

    const recordBlockedTabOpened = useCallback(
        (bookmark: BookmarkLinkData) => {
            if (blockedTabLaunch?.source === 'quick-launch') {
                recordOpenedQuickLaunchLink(bookmark, scope, new Date());
            }
        },
        [blockedTabLaunch, scope]
    );

    const clearBlockedTabLaunch = useCallback(() => {
        setBlockedTabLaunch(undefined);
    }, []);

    const handleSearchFocus = useCallback(() => {
        setInputFocused(true);
    }, []);

    return {
        blockedTabLaunch,
        recordBlockedTabOpened,
        clearSearch,
        clearBlockedTabLaunch,
        focusSearchInput,
        options,
        activeIndex,
        onHighlight: setRequestedId,
        onSelect,
        handleSearchBlur,
        handleSearchChange,
        handleSearchFocus,
        handleSearchKeyDown,
        handleSubmit,
        inputFocused,
        inputRef,
        searchFormRef,
        searchInputValue: searchValue,
        searchRef,
        searchSuggestionsId,
        searchSuggestionsPosition,
        selectedSearchResult,
    };
};
