/* eslint-disable @typescript-eslint/promise-function-async, @typescript-eslint/require-await -- Async act callbacks flush state and deferred responses control request ordering. */
import { act } from 'react';
import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
// eslint-disable-next-line import-x/no-extraneous-dependencies -- DOM runtime is used only by tests.
import { Window } from 'happy-dom';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

import type { BookmarkCategoryData } from '@/types/bookmarks';
import { enableActEnvironment } from './actEnvironment';
import { useBookmarks } from './useBookmarks';
import type { BookmarkControls } from './useBookmarks';

const category: BookmarkCategoryData = {
    category: 'Work',
    children: [],
    icon: '💼',
    id: 'work',
    links: [],
};
let restoreActEnvironment: () => void;
let browser: Window;
let root: Root;
let controls: BookmarkControls;
let userId: string | undefined;
let authenticated: boolean;
const originalFetch = globalThis.fetch;
const globals = ['window', 'document', 'localStorage', 'DOMParser'] as const;
const originals = globals.map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
);

function Consumer({
    auth,
}: {
    auth: NonNullable<Parameters<typeof useBookmarks>[0]>['auth'];
}) {
    controls = useBookmarks(authenticated ? { auth } : {});
    return <span />;
}
const render = async () => {
    await act(async () => {
        root.render(
            <Consumer
                auth={{
                    isLoaded: true,
                    isSignedIn: userId !== undefined,
                    userId,
                }}
            />
        );
        await Promise.resolve();
    });
};
const readCache = (id: string) =>
    JSON.parse(
        browser.localStorage.getItem(`homepage.bookmarks.user.${id}`) ?? '{}'
    ) as { categories?: Array<Omit<BookmarkCategoryData, 'links'>> };

beforeEach(() => {
    authenticated = true;
    userId = 'user-a';
    browser = new Window({ url: 'http://localhost' });
    restoreActEnvironment = enableActEnvironment();
    for (const key of globals) {
        Object.defineProperty(globalThis, key, {
            configurable: true,
            value: browser[key],
        });
    }
    root = createRoot(document.createElement('div'));
    globalThis.fetch = mock(() =>
        Promise.resolve(Response.json({ categories: [category], trash: [] }))
    ) as unknown as typeof fetch;
});

afterEach(async () => {
    await act(async () => {
        root.unmount();
        await Promise.resolve();
    });
    restoreActEnvironment();
    globalThis.fetch = originalFetch;
    await browser.happyDOM.close();
    for (const [key, descriptor] of originals) {
        if (descriptor) {
            Object.defineProperty(globalThis, key, descriptor);
        } else {
            Reflect.deleteProperty(globalThis, key);
        }
    }
});

test('deleting the final category persists an empty tree and retains restorable trash', async () => {
    const requests: RequestInit[] = [];
    globalThis.fetch = mock((_url: unknown, init?: RequestInit) => {
        if (init?.method === 'POST') {
            requests.push(init);
            return Promise.resolve(
                Response.json(JSON.parse(init.body as string))
            );
        }
        return Promise.resolve(
            Response.json({ categories: [category], trash: [] })
        );
    }) as unknown as typeof fetch;
    await render();
    let trashId: false | string = false;
    await act(async () => {
        trashId = controls.deleteCategory(0);
    });
    expect(controls.bookmarkTree).toEqual([]);
    expect(controls.bookmarkTrash).toHaveLength(1);
    expect(controls.saveState).toBe('saved');
    expect(JSON.parse(requests[0]?.body as string)).toMatchObject({
        categories: [],
    });
    expect(readCache('user-a').categories).toEqual([]);
    await act(async () => {
        expect(controls.restoreTrashItem(String(trashId))).toBe(true);
    });
    expect(controls.bookmarkTree[0]?.id).toBe('work');
    expect(controls.bookmarkTrash).toEqual([]);
});

test('an older save response cannot overwrite the cache of a newer edit', async () => {
    const first = Promise.withResolvers<Response>();
    const second = Promise.withResolvers<Response>();
    let saves = 0;
    globalThis.fetch = mock((_url: unknown, init?: RequestInit) => {
        if (init?.method === 'POST') {
            saves++;
            return saves === 1 ? first.promise : second.promise;
        }
        return Promise.resolve(Response.json({ categories: [category] }));
    }) as unknown as typeof fetch;
    await render();
    await act(async () => {
        controls.updateCategory(0, { category: 'First' });
    });
    await act(async () => {
        controls.updateCategory(0, { category: 'Intermediate' });
    });
    await act(async () => {
        controls.updateCategory(0, { category: 'Second' });
    });
    await act(async () => {
        first.resolve(
            Response.json({
                categories: [{ ...category, category: 'First' }],
                trash: [],
            })
        );
    });
    expect(saves).toBe(2);
    expect(readCache('user-a').categories?.[0]?.category).toBe('Second');
    expect(controls.saveState).toBe('saving');
    await act(async () => {
        second.resolve(
            Response.json({
                categories: [{ ...category, category: 'Second' }],
                trash: [],
            })
        );
    });
    expect(controls.saveState).toBe('saved');
});

test('switching accounts discards queued saves and isolates in-flight failures', async () => {
    const pending = Promise.withResolvers<Response>();
    let saves = 0;
    globalThis.fetch = mock((_url: unknown, init?: RequestInit) => {
        if (init?.method === 'POST') {
            saves++;
            return saves === 1
                ? pending.promise
                : Promise.resolve(
                      Response.json(JSON.parse(init.body as string))
                  );
        }
        return Promise.resolve(
            Response.json({ categories: [{ ...category, category: userId }] })
        );
    }) as unknown as typeof fetch;
    await render();
    await act(async () => {
        controls.updateCategory(0, { category: 'Old account first' });
    });
    await act(async () => {
        controls.updateCategory(0, { category: 'Old account queued' });
    });
    userId = 'user-b';
    await render();
    await act(async () => {
        controls.updateCategory(0, { category: 'New account' });
    });
    expect(saves).toBe(2);
    expect(controls.saveState).toBe('saved');
    await act(async () => {
        pending.resolve(
            Response.json({ error: 'Late failure' }, { status: 502 })
        );
    });
    expect(saves).toBe(2);
    expect(controls.status).toBeUndefined();
    expect(controls.bookmarkTree[0]?.category).toBe('New account');
    expect(browser.localStorage.getItem('homepage.bookmarks.active-user')).toBe(
        'user-b'
    );
});

test('a successful old-account save cannot reactivate its cache after sign-out', async () => {
    const pending = Promise.withResolvers<Response>();
    globalThis.fetch = mock((_url: unknown, init?: RequestInit) =>
        init?.method === 'POST'
            ? pending.promise
            : Promise.resolve(Response.json({ categories: [category] }))
    ) as unknown as typeof fetch;
    await render();
    await act(async () => {
        controls.updateCategory(0, { category: 'Old account' });
    });
    userId = undefined;
    await render();
    await act(async () => {
        pending.resolve(Response.json({ categories: [category] }));
    });
    expect(controls.bookmarkTree).toEqual([]);
    expect(
        browser.localStorage.getItem('homepage.bookmarks.active-user')
    ).toBeNull();
});

test('missing credentials report a failed save instead of staying in saving state', async () => {
    await render();
    globalThis.fetch = mock(() =>
        Promise.resolve(
            Response.json({ error: 'Sign in is required.' }, { status: 401 })
        )
    ) as unknown as typeof fetch;
    await act(async () => {
        controls.updateCategory(0, { category: 'Unsynced' });
    });
    expect(controls.saveState).toBe('error');
    expect(controls.status?.messageKey).toBe('bookmarksSyncFailed');
});

test('a successful save clears a previous bookmark sync error', async () => {
    let fail = true;
    globalThis.fetch = mock((_url: unknown, init?: RequestInit) => {
        if (init?.method === 'POST') {
            return Promise.resolve(
                fail
                    ? Response.json(
                          { error: 'Temporary failure' },
                          { status: 502 }
                      )
                    : Response.json(JSON.parse(init.body as string))
            );
        }
        return Promise.resolve(Response.json({ categories: [category] }));
    }) as unknown as typeof fetch;
    await render();
    await act(async () => {
        controls.updateCategory(0, { category: 'First edit' });
    });
    expect(controls.saveState).toBe('error');
    expect(controls.status?.messageKey).toBe('bookmarksSyncFailed');
    fail = false;
    await act(async () => {
        controls.updateCategory(0, { category: 'Recovered edit' });
    });
    expect(controls.saveState).toBe('saved');
    expect(controls.status).toBeUndefined();
    expect(readCache('user-a').categories?.[0]?.category).toBe(
        'Recovered edit'
    );
});

test('a late load failure cannot mark a newer successful save as failed', async () => {
    const load = Promise.withResolvers<Response>();
    browser.localStorage.setItem(
        'homepage.bookmarks.user.user-a',
        JSON.stringify({ categories: [category], trash: [] })
    );
    globalThis.fetch = mock((_url: unknown, init?: RequestInit) =>
        init?.method === 'POST'
            ? Promise.resolve(Response.json(JSON.parse(init.body as string)))
            : load.promise
    ) as unknown as typeof fetch;
    await render();
    await act(async () => {
        controls.updateCategory(0, { category: 'Saved edit' });
    });
    expect(controls.saveState).toBe('saved');
    await act(async () => {
        load.resolve(Response.json({ error: 'Late failure' }, { status: 502 }));
    });
    expect(controls.saveState).toBe('saved');
    expect(controls.status).toBeUndefined();
    expect(controls.bookmarkTree[0]?.category).toBe('Saved edit');
});

test('a successful account reload clears a previous load failure', async () => {
    globalThis.fetch = mock(() =>
        Promise.resolve(
            Response.json({ error: 'Temporary failure' }, { status: 502 })
        )
    ) as unknown as typeof fetch;
    await render();
    expect(controls.saveState).toBe('error');
    expect(controls.status?.messageKey).toBe('bookmarksSyncFailed');
    globalThis.fetch = mock(() =>
        Promise.resolve(Response.json({ categories: [category] }))
    ) as unknown as typeof fetch;
    await render();
    expect(controls.saveState).toBe('saved');
    expect(controls.status).toBeUndefined();
    expect(controls.bookmarkTree).toEqual([category]);
});

test('guest bookmark editing can clear a category icon', async () => {
    authenticated = false;
    browser.localStorage.setItem(
        'homepage.bookmarks',
        JSON.stringify({ categories: [category], trash: [] })
    );
    await render();
    await act(async () => {
        controls.updateCategory(0, { category: 'Work', icon: '' });
    });
    expect(controls.bookmarkTree[0]?.icon).toBeUndefined();
});

test('unavailable storage cannot crash authenticated initialization or sign-out', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get: () => {
            throw new Error('Storage blocked');
        },
    });
    await render();
    expect(controls.bookmarkTree[0]?.id).toBe('work');
    userId = undefined;
    await render();
    expect(controls.bookmarkTree).toEqual([]);
    expect(controls.isLoading).toBe(false);
});

test('an import finishing after an account switch cannot replace the new account bookmarks', async () => {
    const contents = Promise.withResolvers<string>();
    await render();
    let importing: Promise<void> | undefined;
    await act(async () => {
        importing = controls.importBookmarks({
            text: () => contents.promise,
        } as File);
    });
    userId = 'user-b';
    await render();
    await act(async () => {
        contents.resolve(
            '<DL><DT><A HREF="https://example.com">Imported</A></DL>'
        );
        await importing;
    });
    expect(controls.bookmarkTree).toEqual([category]);
    expect(controls.saveState).toBe('saved');
});

test('a session switch selects its cache immediately and a late refresh cannot change the active account', async () => {
    const response = Promise.withResolvers<Response>();
    globalThis.fetch = mock(() => response.promise) as unknown as typeof fetch;
    const key = 'homepage.bookmarks.active-user';
    browser.localStorage.setItem(key, 'previous');
    await render();
    expect(browser.localStorage.getItem(key)).toBe('user-a');
    // Another tab switched accounts while the refresh was in flight.
    browser.localStorage.setItem(key, 'user-b');
    await act(async () => {
        response.resolve(Response.json({ categories: [category] }));
    });
    expect(readCache('user-a').categories?.[0]?.id).toBe('work');
    expect(browser.localStorage.getItem(key)).toBe('user-b');
});

test('editing across categories commits only when both paths exist', async () => {
    authenticated = false;
    const link = {
        id: 'docs',
        type: 'link',
        title: 'Docs',
        url: 'https://example.com/',
    };
    const key = 'homepage.bookmarks';
    browser.localStorage.setItem(
        key,
        JSON.stringify({
            categories: [
                { ...category, children: [link] },
                { ...category, id: 'other', category: 'Other' },
            ],
            trash: [],
        })
    );
    await render();
    const original = browser.localStorage.getItem(key);
    const edit = { title: 'Edited', url: link.url };
    await act(async () => {
        expect(
            controls.updateBookmarkInLocation(
                { categoryIndex: 0 },
                link.id,
                edit,
                { categoryIndex: 1, folderPath: ['removed'] }
            )
        ).toBe(false);
        expect(
            controls.updateBookmarkInLocation(
                { categoryIndex: 0, folderPath: ['removed'] },
                link.id,
                edit,
                { categoryIndex: 1 }
            )
        ).toBe(false);
    });
    expect(browser.localStorage.getItem(key)).toBe(original);
    expect(controls.bookmarkTree[0].links).toMatchObject([link]);
    await act(async () => {
        expect(
            controls.updateBookmarkInLocation(
                { categoryIndex: 0 },
                link.id,
                edit,
                { categoryIndex: 1 }
            )
        ).toBe(true);
    });
    expect(controls.bookmarkTree[0].links).toEqual([]);
    expect(controls.bookmarkTree[1].links).toMatchObject([
        { ...link, ...edit },
    ]);
});

test('renaming a populated category to Bookmarks survives a root save and reload', async () => {
    const link = (id: string) => ({
        id,
        type: 'link' as const,
        title: id,
        url: `https://example.org/${id}`,
    });
    const children = [
        link('direct'),
        {
            id: 'nested',
            type: 'folder' as const,
            title: 'Nested',
            children: Array.from({ length: 100 }, (_, index) =>
                link(String(index))
            ),
        },
    ];
    const initial = {
        categories: [
            {
                id: 'bookmark-root',
                category: 'Bookmarks',
                children: [link('original')],
            },
            { id: 'work', category: 'Work', children },
        ],
        trash: [],
    };
    let saved: typeof initial = initial;
    globalThis.fetch = mock((_url: unknown, init?: RequestInit) => {
        if (init?.method === 'POST') {
            saved = JSON.parse(init.body as string) as typeof initial;
        }
        return Promise.resolve(Response.json(saved));
    }) as unknown as typeof fetch;
    await render();
    await act(async () => {
        expect(controls.updateCategory(1, { category: 'Bookmarks' })).toBe(
            true
        );
    });
    await act(async () => {
        expect(
            controls.addBookmarkToLocation({ categoryIndex: -1 }, link('new'))
        ).toBe(true);
    });
    expect(saved.categories[1]).toMatchObject({
        id: 'work',
        category: 'Bookmarks',
        children,
    });
    expect(readCache('user-a').categories).toEqual(saved.categories);
    await act(async () => {
        root.unmount();
    });
    root = createRoot(document.createElement('div'));
    await render();
    expect(controls.bookmarkTree[0].links.map(({ title }) => title)).toEqual([
        'original',
        'new',
    ]);
    expect(controls.bookmarkTree[1].links).toHaveLength(101);
    expect(controls.bookmarkTrash).toEqual([]);
});

const checkImportedFolder = async (
    name: string,
    marker: string,
    expected: string
) => {
    const html = `${marker}<DL><DT><H3>${name}</H3><DL><DT><H3>Work</H3><DL></DL></DT></DL></DT></DL>`;
    await act(async () => {
        await controls.importBookmarks(new File([html], 'bookmarks.html'));
    });
    expect(controls.bookmarkTree[0]?.category).toBe(expected);
};

test('imports unwrap browser folders only for unmarked files', async () => {
    authenticated = false;
    await render();
    await checkImportedFolder('Bookmarks', '', 'Work');
    await checkImportedFolder(
        'Bookmarks',
        '<META NAME="homepage-root" CONTENT="1">',
        'Bookmarks'
    );
    await checkImportedFolder('Favorites', '', 'Work');
    await checkImportedFolder(
        'Favorites',
        '<META NAME="homepage-root" CONTENT="1">',
        'Favorites'
    );
});

test.each([
    ['truncated JSON', '{"categories":['],
    ['missing categories', '{"trash":[]}'],
    ['missing trash', '{"categories":[]}'],
    ['null trash', '{"categories":[],"trash":null}'],
])(
    'a save response with %s preserves the local deletion and reports a sync error',
    async (_, body) => {
        globalThis.fetch = mock(() =>
            Promise.resolve(Response.json({ categories: [category] }))
        ) as unknown as typeof fetch;
        await render();
        expect(controls.bookmarkTrash).toEqual([]);
        expect(controls.saveState).toBe('saved');
        globalThis.fetch = mock(() =>
            Promise.resolve(new Response(body))
        ) as unknown as typeof fetch;
        await act(async () => {
            expect(controls.deleteCategory(0)).toBeTruthy();
        });
        expect(controls.bookmarkTree).toEqual([]);
        expect(controls.bookmarkTrash).toHaveLength(1);
        expect(readCache('user-a')).toMatchObject({
            categories: [],
            trash: controls.bookmarkTrash,
        });
        expect(controls.saveState).toBe('error');
        expect(controls.status?.messageKey).toBe('bookmarksSyncFailed');
    }
);
