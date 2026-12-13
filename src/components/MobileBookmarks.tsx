import type { ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, ChevronLeft, ChevronRight, Link2 } from 'lucide-react';

import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { BookmarkNodeData } from '@/types/bookmarks';
import type { CategoryData } from '@/utils/bookmarkPresentation';
import { createBookmarkIcon } from '@/utils/bookmarkPresentation';
import { isBookmarkFolder } from '@/utils/bookmarks';

interface MobileBookmarksProps {
    bookmarksLabel: string;
    disabled: boolean;
    emptyState: ReactNode;
    hidden: boolean;
    bookmarkTree: CategoryData[];
    onClearSearch: () => void;
}

const closeSwipeThreshold = 72;

interface MobileBookmarkFrame {
    nodes: readonly BookmarkNodeData[];
    title: string;
}

export const MobileBookmarks: React.FC<MobileBookmarksProps> = ({
    bookmarksLabel,
    disabled,
    emptyState,
    hidden,
    bookmarkTree,
    onClearSearch,
}) => {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const backRef = useRef<HTMLButtonElement>(null);
    const mobile = useMediaQuery('(width < 37.5rem)');
    const swipe = useRef<{ x: number; y: number; offset: number } | undefined>(
        undefined
    );
    const [navigationStack, setNavigationStack] = useState<
        MobileBookmarkFrame[]
    >([]);
    const [swipeOffset, setSwipeOffset] = useState(0);
    const currentFrame = navigationStack.at(-1);
    const isRootFrame = currentFrame === undefined;
    const headerTitle = currentFrame?.title ?? bookmarksLabel;

    const resetSwipe = () => {
        swipe.current = undefined;
        setSwipeOffset(0);
    };

    useLayoutEffect(() => {
        if (!mobile || disabled || hidden) {
            dialogRef.current?.close();
        }
    }, [mobile, disabled, hidden]);

    useLayoutEffect(() => {
        if (dialogRef.current?.open) {
            dialogRef.current.scrollTop = 0;
            backRef.current?.focus({ preventScroll: true });
        }
    }, [navigationStack]);

    useEffect(() => {
        setNavigationStack([]);
    }, [bookmarkTree]);

    const goBack = () => {
        if (!isRootFrame) {
            setNavigationStack(navigationStack.slice(0, -1));
            return;
        }

        dialogRef.current?.close();
    };

    const mobileBookmarkContent = ((): ReactNode => {
        if (bookmarkTree.length === 0) {
            return emptyState;
        }

        if (currentFrame === undefined) {
            return bookmarkTree.map((categoryData, categoryIndex) => (
                <button
                    className='mobile-bookmark-link mobile-bookmark-folder'
                    type='button'
                    key={`${categoryData.category}-${categoryIndex}`}
                    onClick={() => {
                        setNavigationStack([
                            {
                                nodes: categoryData.children,
                                title: categoryData.category,
                            },
                        ]);
                    }}
                >
                    {categoryData.icon}
                    <span className='mobile-bookmark-node-label'>
                        {categoryData.category}
                    </span>
                    <ChevronRight
                        className='icon mobile-bookmark-chevron'
                        aria-hidden
                    />
                </button>
            ));
        }

        return currentFrame.nodes.map((node) => {
            if (isBookmarkFolder(node)) {
                return (
                    <button
                        className='mobile-bookmark-link mobile-bookmark-folder'
                        type='button'
                        key={node.id}
                        onClick={() => {
                            setNavigationStack([
                                ...navigationStack,
                                {
                                    nodes: node.children,
                                    title: node.title,
                                },
                            ]);
                        }}
                    >
                        {createBookmarkIcon(
                            node.icon,
                            'icon mobile-bookmark-folder-icon'
                        )}
                        <span className='mobile-bookmark-node-label'>
                            {node.title}
                        </span>
                        <ChevronRight
                            className='icon mobile-bookmark-chevron'
                            aria-hidden
                        />
                    </button>
                );
            }

            return (
                <a
                    className='mobile-bookmark-link'
                    href={node.url}
                    key={node.id}
                >
                    <Link2 className='icon' aria-hidden='true' />
                    <span className='mobile-bookmark-node-label'>
                        {node.title}
                    </span>
                </a>
            );
        });
    })();

    return (
        <>
            <button
                className={`mobile-bookmark-button ${
                    hidden || disabled ? 'hidden' : ''
                }`}
                type='button'
                aria-label='Open bookmarks'
                aria-haspopup='dialog'
                disabled={disabled || hidden}
                onClick={(event) => {
                    onClearSearch();
                    event.currentTarget.focus({ preventScroll: true });
                    dialogRef.current?.showModal();
                }}
            >
                <Bookmark className='icon' />
            </button>
            <dialog
                ref={dialogRef}
                className='mobile-bookmark-page'
                aria-label={headerTitle}
                onCancel={(event) => {
                    event.preventDefault();
                    goBack();
                }}
                onClose={() => {
                    setNavigationStack([]);
                    resetSwipe();
                }}
                style={
                    {
                        '--mobile-swipe-offset': `${swipeOffset}px`,
                    } as React.CSSProperties
                }
                onTouchStart={(event) => {
                    resetSwipe();
                    if (event.touches.length === 1) {
                        const touch = event.touches[0];
                        swipe.current = {
                            x: touch.clientX,
                            y: touch.clientY,
                            offset: 0,
                        };
                    }
                }}
                onTouchMove={(event) => {
                    const start = swipe.current;
                    if (!start) {
                        return;
                    }
                    const touch = event.touches[0];
                    const dx = touch.clientX - start.x;
                    const dy = Math.abs(touch.clientY - start.y);
                    if (dy > 8 && dy > Math.abs(dx)) {
                        resetSwipe();
                        return;
                    }
                    start.offset = Math.max(0, dx);
                    setSwipeOffset(start.offset);
                }}
                onTouchCancel={resetSwipe}
                onTouchEnd={() => {
                    if ((swipe.current?.offset ?? 0) >= closeSwipeThreshold) {
                        dialogRef.current?.close();
                    }
                    resetSwipe();
                }}
            >
                <div className='mobile-bookmark-header'>
                    <button
                        ref={backRef}
                        className='mobile-bookmark-back'
                        type='button'
                        aria-label={isRootFrame ? 'Close bookmarks' : 'Back'}
                        onClick={goBack}
                    >
                        <ChevronLeft className='icon' />
                    </button>
                    <span>{headerTitle}</span>
                </div>
                <div
                    className={[
                        'mobile-bookmark-list',
                        bookmarkTree.length === 0 && 'empty',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                >
                    {mobileBookmarkContent}
                </div>
            </dialog>
        </>
    );
};
