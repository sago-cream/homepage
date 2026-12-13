import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FloatingTree } from '@floating-ui/react';
import { Moon, PanelLeft, PanelLeftClose, Sun } from 'lucide-react';

import type { BookmarkControls } from '@/hooks/useBookmarks';
import { useHydrated } from '@/hooks/useHydrated';
import { useLinkNavigation } from '@/hooks/useLinkNavigation';
import { useLocale } from '@/hooks/useLocale';
import { MenuAimDebugContext } from '@/hooks/useMenuAim';
import type { InitialAppPreferences } from '@/types/preferences';
import { decorateBookmarkTree } from '@/utils/bookmarkPresentation';
import { isBrowser } from '@/utils/browserEnv';
import { runThemeTransition } from '@/utils/themeTransition';
import { BookmarkEmptyState } from './BookmarkEmptyState';
import { BookmarkPanelLayersContext, LinkCategory } from './LinkCategory';
import { MobileBookmarks } from './MobileBookmarks';
import { UserFloatingBar } from './UserFloatingBar';

interface LinkPanelProps {
    hidden: boolean;
    bookmarkControls: BookmarkControls;
    isSupabaseEnabled: boolean;
    isLockedOpen: boolean;
    isSearchNav: boolean;
    highlightedLink?: string;
    highlightedFolderPath?: string[];
    highlightedCategory?: number;
    initialPreferences: InitialAppPreferences;
    onClearSearch: () => void;
    onToggleLockedOpen: () => void;
}

const areFolderPathsEqual = (
    firstPath: readonly string[],
    secondPath: readonly string[]
): boolean =>
    firstPath.length === secondPath.length &&
    firstPath.every((folderId, index) => folderId === secondPath[index]);

export const LinkPanel: React.FC<LinkPanelProps> = ({
    hidden,
    bookmarkControls,
    isSupabaseEnabled,
    isLockedOpen,
    isSearchNav,
    highlightedLink,
    highlightedFolderPath,
    highlightedCategory,
    initialPreferences,
    onClearSearch,
    onToggleLockedOpen,
}) => {
    const {
        selectedCategory,
        isMouseNav,
        mouseLeaveCloseSignal,
        startMouseNav,
        endMouseNav,
        resetMouseNav,
    } = useLinkNavigation(isSearchNav, highlightedCategory);
    const { t } = useLocale(initialPreferences.locale);
    useEffect(() => {
        if (!isMouseNav) {
            return undefined;
        }
        const onMove = (event: MouseEvent) => {
            if (
                event.target instanceof Element &&
                !event.target.closest('.link-panel')
            ) {
                endMouseNav();
            }
        };
        document.addEventListener('mousemove', onMove);
        return () => {
            document.removeEventListener('mousemove', onMove);
        };
    }, [endMouseNav, isMouseNav]);

    const [windowHeight, setWindowHeight] = useState(() =>
        isBrowser() ? globalThis.innerHeight : 768
    );
    const [debugMenuAim, setDebugMenuAim] = useState(false);
    const [showMenuAimDebug, setShowMenuAimDebug] = useState(false);
    const [selection, setSelection] = useState<{
        category: number;
        path: string[];
    }>();
    const clickedCategory = selection?.category;
    const panelRef = useRef<HTMLElement>(null);
    const [layerRoot, setLayerRoot] = useState<HTMLDivElement>();
    const attachLayerRoot = useCallback((element: HTMLDivElement | null) => {
        setLayerRoot(element ?? undefined);
    }, []);
    const isExpanded = selectedCategory !== 0 || clickedCategory !== undefined;
    const hydrated = useHydrated();
    const bookmarkTree = useMemo(
        () =>
            hydrated ? decorateBookmarkTree(bookmarkControls.bookmarkTree) : [],
        [bookmarkControls.bookmarkTree, hydrated]
    );
    const bookmarkStatusMessage =
        bookmarkControls.status === undefined
            ? undefined
            : t[bookmarkControls.status.messageKey];

    useEffect(() => {
        const requested = new URLSearchParams(globalThis.location.search).has(
            'debugMenuAim'
        );
        setDebugMenuAim(requested);
        setShowMenuAimDebug(process.env.NODE_ENV !== 'production' || requested);
    }, []);

    useEffect(() => {
        const onResize = () => {
            setWindowHeight(globalThis.innerHeight);
        };
        globalThis.addEventListener('resize', onResize);
        return () => {
            globalThis.removeEventListener('resize', onResize);
        };
    }, []);

    useEffect(() => {
        if (!hidden && !isSearchNav) {
            return;
        }

        setSelection(undefined);
    }, [hidden, isSearchNav]);

    useEffect(() => {
        if (clickedCategory === undefined) {
            return undefined;
        }

        const onOutsidePointerDown = (event: PointerEvent) => {
            if (
                event.target instanceof Node &&
                !panelRef.current?.contains(event.target)
            ) {
                const focused = document.activeElement;
                if (
                    focused instanceof HTMLElement &&
                    panelRef.current?.contains(focused)
                ) {
                    focused.blur();
                }
                setSelection(undefined);
                resetMouseNav();
            }
        };

        document.addEventListener('pointerdown', onOutsidePointerDown, true);
        return () => {
            document.removeEventListener(
                'pointerdown',
                onOutsidePointerDown,
                true
            );
        };
    }, [clickedCategory, resetMouseNav]);

    const selectCategory = useCallback(
        (categoryIndex: number) => {
            setSelection((current) =>
                current?.category === categoryIndex && current.path.length === 0
                    ? undefined
                    : { category: categoryIndex, path: [] }
            );
            onClearSearch();
        },
        [onClearSearch]
    );

    const selectFolder = useCallback(
        (category: number, folderPath: readonly string[]) => {
            setSelection((current) => ({
                category,
                path:
                    current?.category === category &&
                    areFolderPathsEqual(current.path, folderPath)
                        ? folderPath.slice(0, -1)
                        : [...folderPath],
            }));
            onClearSearch();
        },
        [onClearSearch]
    );

    const selectLink = useCallback(
        (category: number, folderPath: readonly string[]) => {
            setSelection({ category, path: [...folderPath] });
            onClearSearch();
        },
        [onClearSearch]
    );

    const panelPaddings = useMemo(() => {
        const remToPx = 16;
        const linkHeight = 3.5 * remToPx;

        return bookmarkTree.map((categoryData, categoryIndex) => {
            const headerPosition =
                windowHeight / 2 +
                (categoryIndex + 1 - bookmarkTree.length / 2 - 0.5) *
                    linkHeight;
            const linksHeight = categoryData.children.length * linkHeight;
            let padding: number;
            padding =
                headerPosition + linksHeight / 2 <= windowHeight - remToPx
                    ? headerPosition - linksHeight / 2
                    : windowHeight - linksHeight - remToPx;
            if (padding < remToPx) {
                padding = remToPx;
            }
            return `${padding}px`;
        });
    }, [bookmarkTree, windowHeight]);

    return (
        <MenuAimDebugContext value={debugMenuAim}>
            <FloatingTree>
                <nav
                    ref={panelRef}
                    className={[
                        'link-panel',
                        debugMenuAim && 'debug-menu-aim',
                        isMouseNav && 'hoverEffective',
                        isSearchNav && 'search-nav',
                        clickedCategory !== undefined &&
                            'category-layer-locked',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                    onMouseDown={(e) => {
                        if (isSearchNav) {
                            e.preventDefault();
                        }
                    }}
                    onMouseMove={startMouseNav}
                    onMouseLeave={endMouseNav}
                    aria-hidden={hidden}
                    inert={hidden}
                >
                    {showMenuAimDebug && (
                        <button
                            className='menu-aim-debug-toggle'
                            type='button'
                            aria-pressed={debugMenuAim}
                            onClick={() => {
                                setDebugMenuAim((enabled) => !enabled);
                            }}
                        >
                            {debugMenuAim
                                ? 'Safety triangles: on'
                                : 'Debug menu aim'}
                        </button>
                    )}
                    <MobileBookmarks
                        bookmarkTree={bookmarkTree}
                        bookmarksLabel={t.bookmarks}
                        disabled={isSearchNav}
                        emptyState={
                            <BookmarkEmptyState
                                bookmarkControls={bookmarkControls}
                                className='mobile-bookmark-empty-state'
                                ctaLabel={t.importBookmarks}
                                description={t.bookmarksEmptyDescription}
                                statusMessage={bookmarkStatusMessage}
                                statusType={bookmarkControls.status?.type}
                                title={t.bookmarksEmpty}
                            />
                        }
                        hidden={hidden}
                        onClearSearch={onClearSearch}
                    />
                    <UserFloatingBar
                        className='mobile-user-floating-bar'
                        closeMenusSignal={mouseLeaveCloseSignal}
                        initialPreferences={initialPreferences}
                        isSupabaseEnabled={isSupabaseEnabled}
                        showSettingsInMenu
                    />
                    <div className={`trigger ${hidden && 'hidden'}`} />
                    <div
                        className='panel-lock-control'
                        onMouseMove={(event) => {
                            event.stopPropagation();
                        }}
                    >
                        <button
                            className='panel-lock-trigger'
                            type='button'
                            aria-label={
                                isLockedOpen
                                    ? 'Unlock bookmark panel'
                                    : 'Lock bookmark panel open'
                            }
                            aria-pressed={isLockedOpen}
                            onClick={onToggleLockedOpen}
                        >
                            {isLockedOpen ? (
                                <PanelLeftClose className='icon' />
                            ) : (
                                <PanelLeft className='icon' />
                            )}
                        </button>
                        {!isLockedOpen && !isExpanded && !isMouseNav && (
                            <button
                                className='panel-lock-trigger theme-toggle-trigger'
                                type='button'
                                aria-label={t.theme}
                                title={t.theme}
                                onClick={(event) => {
                                    runThemeTransition({
                                        button: event.currentTarget,
                                        isDarkMode:
                                            globalThis.document.documentElement
                                                .dataset.theme === 'dark',
                                    });
                                }}
                            >
                                <Sun
                                    className='icon theme-icon-light'
                                    aria-hidden
                                />
                                <Moon
                                    className='icon theme-icon-dark'
                                    aria-hidden
                                />
                            </button>
                        )}
                    </div>
                    <BookmarkPanelLayersContext value={layerRoot}>
                        <div
                            ref={attachLayerRoot}
                            onKeyDown={(event) => {
                                if (
                                    event.key !== 'Escape' ||
                                    event.defaultPrevented ||
                                    event.nativeEvent.isComposing ||
                                    clickedCategory === undefined
                                ) {
                                    return;
                                }
                                event.preventDefault();
                                event.stopPropagation();
                                const category =
                                    event.currentTarget.querySelector<HTMLButtonElement>(
                                        '.category.clicked'
                                    );
                                setSelection(undefined);
                                resetMouseNav();
                                category?.focus({ preventScroll: true });
                            }}
                            data-menu-level
                            className={[
                                'link-tree',
                                (isExpanded || isLockedOpen) && 'expanded',
                            ]
                                .filter(Boolean)
                                .join(' ')}
                        >
                            <div className='panel' />
                            {bookmarkTree.length === 0 ? (
                                <BookmarkEmptyState
                                    bookmarkControls={bookmarkControls}
                                    className='bookmark-panel-empty-state'
                                    ctaLabel={t.importBookmarks}
                                    description={t.bookmarksEmptyDescription}
                                    statusMessage={bookmarkStatusMessage}
                                    statusType={bookmarkControls.status?.type}
                                    title={t.bookmarksEmpty}
                                />
                            ) : (
                                bookmarkTree.map((categoryData, i) => (
                                    <LinkCategory
                                        key={`${categoryData.category}-${i}`}
                                        categoryData={categoryData}
                                        index={i}
                                        clickedCategory={clickedCategory}
                                        clickedFolderPath={
                                            selection?.category === i + 1
                                                ? selection.path
                                                : []
                                        }
                                        selectedCategory={selectedCategory}
                                        isMouseNav={isMouseNav && !hidden}
                                        padding={panelPaddings[i]}
                                        highlightedLinkId={highlightedLink}
                                        highlightedFolderPath={
                                            highlightedFolderPath
                                        }
                                        onSelectCategory={selectCategory}
                                        onSelectFolder={selectFolder}
                                        onSelectLink={selectLink}
                                    />
                                ))
                            )}
                            <UserFloatingBar
                                className='desktop-user-floating-bar'
                                closeMenusSignal={mouseLeaveCloseSignal}
                                initialPreferences={initialPreferences}
                                isSupabaseEnabled={isSupabaseEnabled}
                            />
                        </div>
                    </BookmarkPanelLayersContext>
                </nav>
            </FloatingTree>
        </MenuAimDebugContext>
    );
};
