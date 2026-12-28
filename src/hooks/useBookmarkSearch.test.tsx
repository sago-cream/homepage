/* eslint-disable no-await-in-loop -- Keyboard cases run sequentially against one mounted search field. */
import { act } from 'react';
import type { ChangeEvent } from 'react';
import { expect, test } from 'bun:test';
// eslint-disable-next-line import-x/no-extraneous-dependencies -- DOM runtime is used only by tests.
import { Window } from 'happy-dom';
import { createRoot } from 'react-dom/client';

import { AccountKeybindProvider } from '@/components/AccountKeybindProvider';
import { keybindStorageKey } from '@/utils/keybinds';
import { installStartupKeyboard } from '@/utils/startupHotkey';
import { useBookmarkSearch } from './useBookmarkSearch';

const installStartupHotkey = () => {
    installStartupKeyboard(true);
    globalThis.window.__homepageFinishStartupSearch?.();
};

test('search respects native controls and handles Zhuyin hotkeys, folder keybinds and slash commands', async () => {
    const browser = new Window({ url: 'https://example.com' });
    const opened: string[] = [];
    let openSucceeds = false;
    let isCompactViewport = false;
    const accountResponse = Promise.withResolvers<Response>();
    const otherAccountResponse = Promise.withResolvers<Response>();
    const bindings = {
        window: browser,
        document: browser.document,
        location: browser.location,
        HTMLElement: browser.HTMLElement,
        localStorage: browser.localStorage,
        addEventListener: browser.addEventListener.bind(browser),
        removeEventListener: browser.removeEventListener.bind(browser),
        getComputedStyle: browser.getComputedStyle.bind(browser),
        matchMedia: () => ({ matches: isCompactViewport }),
        ResizeObserver: browser.ResizeObserver,
        requestAnimationFrame: () => 0,
        cancelAnimationFrame: () => undefined,
        open: (url: string) => {
            opened.push(url);
            return openSucceeds ? { opener: undefined } : undefined;
        },
        fetch: async (input: string) =>
            input.endsWith('account=a')
                ? await accountResponse.promise
                : await otherAccountResponse.promise,
        IS_REACT_ACT_ENVIRONMENT: true,
    };
    const originals = new Map(
        Object.keys(bindings).map((key) => [
            key,
            Object.getOwnPropertyDescriptor(globalThis, key),
        ])
    );
    for (const [key, value] of Object.entries(bindings)) {
        Object.defineProperty(globalThis, key, { configurable: true, value });
    }
    browser.localStorage.setItem(
        keybindStorageKey,
        JSON.stringify([
            { id: 'quick-launch', target: 'command:quick-launch', key: 'f' },
            { id: 'folder', target: 'folder:category', key: 'w' },
            { id: 'nested-folder', target: 'folder:nested', key: 'n' },
            { id: 'empty-folder', target: 'folder:empty', key: 'e' },
            { id: 'missing-folder', target: 'folder:missing', key: 'm' },
        ])
    );
    const feed = {
        id: 'feed',
        title: 'GitHub',
        type: 'link' as const,
        url: 'https://github.com',
        feed: true,
        dailyResetTime: '',
    };
    const nestedBookmark = {
        id: 'nested-link',
        title: 'Nested link',
        type: 'link' as const,
        url: 'https://example.org/nested',
    };
    const unrelatedBookmark = {
        id: 'unrelated-link',
        title: 'Unrelated link',
        type: 'link' as const,
        url: 'https://example.org/unrelated',
    };
    const bookmarks = [
        {
            id: 'category',
            category: 'QuickLaunch',
            children: [
                feed,
                {
                    id: 'nested',
                    type: 'folder' as const,
                    title: 'Nested',
                    children: [nestedBookmark],
                },
                {
                    id: 'empty',
                    type: 'folder' as const,
                    title: 'Empty',
                    children: [],
                },
            ],
            links: [feed, nestedBookmark],
        },
        {
            id: 'other',
            category: 'Other',
            children: [unrelatedBookmark],
            links: [unrelatedBookmark],
        },
    ];
    let search!: ReturnType<typeof useBookmarkSearch>;
    let scope = 'guest';
    let bookmarksLoading = false;
    function Consumer() {
        search = useBookmarkSearch(bookmarks, bookmarksLoading, scope);
        return (
            <form ref={search.searchFormRef} onSubmit={search.handleSubmit}>
                <input
                    ref={search.inputRef}
                    value={search.searchInputValue}
                    onChange={search.handleSearchChange}
                    onKeyDown={search.handleSearchKeyDown}
                    onFocus={search.handleSearchFocus}
                    onBlur={search.handleSearchBlur}
                />
            </form>
        );
    }
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const press = async (
        target: Element,
        options: Pick<
            KeyboardEventInit,
            | 'key'
            | 'code'
            | 'ctrlKey'
            | 'metaKey'
            | 'altKey'
            | 'shiftKey'
            | 'repeat'
            | 'isComposing'
        >
    ) => {
        await act(async () => {
            target.dispatchEvent(
                new browser.KeyboardEvent('keydown', {
                    bubbles: true,
                    cancelable: true,
                    ...options,
                }) as unknown as Event
            );
            await Promise.resolve();
        });
    };
    const change = async (value: string) => {
        await act(async () => {
            search.handleSearchChange({
                target: { value },
            } as ChangeEvent<HTMLInputElement>);
            await Promise.resolve();
        });
    };
    try {
        await act(async () => {
            root.render(<Consumer />);
            await Promise.resolve();
        });
        const input = container.querySelector('input');
        if (!input) {
            throw new Error('Missing search input');
        }
        await press(document.body, { key: ' ' });
        await change('link');
        expect(search.options.map(({ id }) => id)).toEqual([
            'bookmark:nested-link',
            'bookmark:unrelated-link',
            'google',
        ]);
        await press(input, { key: 'ArrowUp', isComposing: true });
        expect(search.activeIndex).toBe(0);
        await press(input, { key: 'ArrowUp' });
        expect(search.activeIndex).toBe(2);
        await press(input, { key: 'ArrowDown' });
        expect(search.activeIndex).toBe(0);
        await press(input, { key: 'ArrowDown' });
        expect(search.selectedSearchResult?.id).toBe('unrelated-link');
        await press(input, { key: 'Escape' });
        for (const markup of [
            '<button>Action</button>',
            '<a href="/settings">Settings</a>',
            '<div role="dialog"><button>Close</button></div>',
            '<div contenteditable="true"><span>Editor</span></div>',
            '<div role="listbox"><div role="option">Choice</div></div>',
        ]) {
            const host = document.createElement('div');
            host.innerHTML = markup;
            document.body.append(host);
            const target = host.querySelector(
                'button, a, span, [role="option"]'
            );
            if (!target) {
                throw new Error('Missing keyboard target');
            }
            for (const key of [' ', '/', 'f']) {
                await press(target, { key });
                expect(opened).toHaveLength(0);
                expect(document.activeElement).not.toBe(input);
                expect(search.searchInputValue).toBe('');
            }
            host.remove();
        }
        for (const modifier of [
            { ctrlKey: true },
            { metaKey: true },
            { altKey: true },
            { isComposing: true },
            { repeat: true },
        ]) {
            for (const key of [' ', '/']) {
                await press(document.body, { key, ...modifier });
                expect(document.activeElement).not.toBe(input);
            }
        }
        await press(document.body, { key: ' ', shiftKey: true });
        expect(document.activeElement).not.toBe(input);
        document.body.addEventListener(
            'keydown',
            (event) => {
                event.preventDefault();
            },
            { once: true }
        );
        await press(document.body, { key: '/' });
        expect(document.activeElement).not.toBe(input);

        await press(document.body, { key: 'ㄑ' });
        await press(document.body, { key: 'Process', code: 'KeyF' });
        expect(opened).toEqual([feed.url, feed.url]);
        isCompactViewport = true;
        await press(document.body, { key: 'f', code: 'KeyF' });
        expect(opened).toHaveLength(2);
        isCompactViewport = false;
        await press(input, { key: 'Process', code: 'KeyF' });
        expect(opened).toHaveLength(2);

        await press(document.body, { key: 'Process', code: 'Slash' });
        expect(document.activeElement).toBe(input);
        expect(search.searchInputValue).toBe('/');
        await act(async () => {
            for (const letter of 'launch') {
                input.dispatchEvent(
                    new browser.KeyboardEvent('keydown', {
                        key: 'Process',
                        code: `Key${letter.toUpperCase()}`,
                        isComposing: true,
                        bubbles: true,
                    }) as unknown as Event
                );
            }
            await Promise.resolve();
        });
        await change('/ㄘ');
        expect(search.options).toMatchObject([
            {
                kind: 'command',
                command: { command: 'quick-launch', label: '/launch' },
            },
        ]);
        await press(input, { key: 'Enter' });
        expect(opened).toHaveLength(3);

        await act(async () => {
            search.handleSearchBlur();
            await Promise.resolve();
        });
        await press(document.body, { key: ' ' });
        await change('ㄥㄠㄇㄧㄙㄏㄘ');
        expect(search.options).toHaveLength(1);
        await press(input, { key: 'Enter' });
        expect(opened).toHaveLength(4);
        await act(async () => {
            input.blur();
            search.handleSearchBlur();
            await Promise.resolve();
        });

        await press(document.body, { key: 'w' });
        expect(opened.slice(4)).toEqual([feed.url, nestedBookmark.url]);
        expect(search.blockedTabLaunch).toEqual({
            source: 'folder',
            bookmarks: [feed, nestedBookmark],
        });
        await press(document.body, { key: 'n' });
        expect(opened.slice(6)).toEqual([nestedBookmark.url]);
        expect(search.blockedTabLaunch).toEqual({
            source: 'folder',
            bookmarks: [nestedBookmark],
        });
        await press(input, { key: 'w' });
        await press(document.body, { key: 'w', ctrlKey: true });
        await press(document.body, { key: 'm' });
        await press(document.body, { key: 'e' });
        expect(opened).toHaveLength(7);
        expect(search.blockedTabLaunch).toBeUndefined();

        // Opting an ordinary bookmark into a daily limit does not affect folder shortcuts.
        feed.dailyResetTime = '16:00';
        openSucceeds = true;
        await press(document.body, { key: 'f' });
        await press(document.body, { key: 'f' });
        expect(opened.slice(7)).toEqual([feed.url]);
        await press(document.body, { key: 'w' });
        expect(opened.slice(8)).toEqual([feed.url, nestedBookmark.url]);

        // Account shortcuts must work from the same account's cache without waiting for a network
        // response on every new tab.
        feed.dailyResetTime = '';
        browser.localStorage.setItem(
            'homepage.keybinds.user.a',
            JSON.stringify([
                { id: 'cached', target: 'command:quick-launch', key: 'q' },
            ])
        );
        const showAccount = async (accountId?: string, isLoaded = true) => {
            scope = accountId ?? 'guest';
            await act(async () => {
                root.render(
                    <AccountKeybindProvider
                        accountId={accountId}
                        isLoaded={isLoaded}
                    >
                        <Consumer />
                    </AccountKeybindProvider>
                );
                await Promise.resolve();
            });
        };

        await showAccount(undefined, false);
        await press(document.body, { key: 'f' });
        await press(document.body, { key: 'q' });
        expect(opened).toHaveLength(10);

        // The shell receives the shortcut while authentication is still pending.
        browser.localStorage.setItem('homepage.bookmarks.active-user', 'a');
        installStartupHotkey();
        await press(document.body, { key: 'q' });
        expect(opened).toHaveLength(10);
        await showAccount('a');
        await press(document.body, { key: 'f' });
        expect(opened.slice(10)).toEqual([feed.url]);

        await act(async () => {
            accountResponse.resolve(
                Response.json({
                    keybinds: [
                        {
                            id: 'remote',
                            target: 'command:quick-launch',
                            key: 'r',
                        },
                    ],
                })
            );
            await Promise.resolve();
        });
        await press(document.body, { key: 'q' });
        await press(document.body, { key: 'r' });
        expect(opened.slice(11)).toEqual([feed.url]);

        await showAccount('b');
        await press(document.body, { key: 'q' });
        await press(document.body, { key: 'f' });
        await press(document.body, { key: 'r' });
        expect(opened).toHaveLength(12);

        await act(async () => {
            otherAccountResponse.resolve(
                Response.json({
                    keybinds: [
                        {
                            id: 'remote',
                            target: 'command:quick-launch',
                            key: 'r',
                        },
                    ],
                })
            );
            await Promise.resolve();
        });
        await press(document.body, { key: 'r' });
        expect(opened.slice(12)).toEqual([feed.url]);

        // A press captured for the previous account must not launch even when the newly
        // authenticated account uses the exact same letter.
        await showAccount(undefined, false);
        installStartupHotkey();
        await press(document.body, { key: 'r' });
        await showAccount('b');
        expect(opened).toHaveLength(13);

        // Cached bindings may be available before bookmarks have finished loading.
        browser.localStorage.setItem('homepage.bookmarks.active-user', 'b');
        installStartupHotkey();
        bookmarksLoading = true;
        await showAccount('b');
        await press(document.body, { key: 'r' });
        expect(opened).toHaveLength(13);
        bookmarksLoading = false;
        await showAccount('b');
        expect(opened.slice(13)).toEqual([feed.url]);

        // Typing into a focused field or moving on from a queued shortcut must not result in a
        // delayed launch.
        await showAccount(undefined, false);
        installStartupHotkey();
        const pendingInput = document.querySelector('input');
        if (!pendingInput) {
            throw new Error('Missing search input');
        }
        await press(pendingInput, { key: 'r' });
        await showAccount('b');
        expect(opened).toHaveLength(14);
        await showAccount(undefined, false);
        installStartupHotkey();
        await press(document.body, { key: 'r' });
        await press(document.body, { key: 'Escape' });
        await showAccount('b');
        expect(opened).toHaveLength(14);

        // Resolving auth while a user is searching must preserve the live input and never turn the
        // next typed letter into an account shortcut.
        await showAccount(undefined, false);
        await press(document.body, { key: ' ' });
        const focusedInput = container.querySelector('input');
        expect(document.activeElement === focusedInput).toBe(true);
        await change('search');
        await showAccount('b');
        expect(document.activeElement === focusedInput).toBe(true);
        expect(search.searchInputValue).toBe('search');
        await press(document.body, { key: 'r' });
        expect(opened).toHaveLength(14);
        if (!focusedInput) {
            throw new Error('Missing focused search input');
        }
        await press(focusedInput, { key: 'Escape' });
        await press(document.body, { key: 'r' });
        expect(opened.slice(14)).toEqual([feed.url]);

        // A warm account can launch while auth is unresolved. The current storage marker, including
        // changes from other tabs, selects both caches.
        await showAccount(undefined, false);
        installStartupHotkey();
        const storage = browser.localStorage;
        storage.setItem(
            'homepage.bookmarks.user.b',
            JSON.stringify({ categories: bookmarks })
        );
        storage.setItem(
            'homepage.bookmarks.user.a',
            JSON.stringify({
                categories: [
                    {
                        category: 'A',
                        children: [
                            {
                                ...nestedBookmark,
                                feed: true,
                                dailyResetTime: '00:00',
                            },
                        ],
                    },
                ],
            })
        );
        await press(document.body, { key: 'f' });
        await press(document.body, { key: 'r', repeat: true });
        await press(document.body, { key: 'r', isComposing: true });
        expect(opened).toHaveLength(15);
        await press(document.body, { key: 'r' });
        expect(opened.slice(15)).toEqual([feed.url]);
        storage.setItem('homepage.bookmarks.active-user', 'a');
        await press(document.body, { key: 'r' });
        await press(document.body, { key: 'r' });
        expect(opened.slice(16)).toEqual([nestedBookmark.url]);
        expect(
            storage.getItem('homepage.dailyLaunch.a.nested-link')
        ).toBeTruthy();
        storage.removeItem('homepage.bookmarks.active-user');
        await press(document.body, { key: 'r' });
        expect(opened).toHaveLength(17);
        storage.setItem('homepage.bookmarks.active-user', 'b');
        openSucceeds = false;
        await press(document.body, { key: 'Process', code: 'KeyR' });
        expect(opened.slice(17)).toEqual([feed.url]);
        await showAccount('b');
        expect(opened).toHaveLength(18);
        expect(
            search.blockedTabLaunch?.bookmarks.map((item) => item.url)
        ).toEqual([feed.url]);
    } finally {
        await act(async () => {
            root.unmount();
            await Promise.resolve();
        });
        container.remove();
        await browser.happyDOM.close();
        for (const [key, descriptor] of originals) {
            if (descriptor) {
                Object.defineProperty(globalThis, key, descriptor);
            } else {
                Reflect.deleteProperty(globalThis, key);
            }
        }
    }
});
