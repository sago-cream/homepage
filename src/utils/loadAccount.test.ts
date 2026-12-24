import { expect, mock, test } from 'bun:test';

import { loadAccount } from './loadAccount';

test('shares one read per account, isolates failures and fetches again after completion', async () => {
    const original = globalThis.fetch;
    const fetcher = mock(
        async () =>
            await Promise.resolve(
                Response.json({ keybinds: [], failed: { wallpaper: true } })
            )
    );
    globalThis.fetch = fetcher as unknown as typeof fetch;
    try {
        const [keys, wallpaper, bookmarks, other] = await Promise.all([
            loadAccount('a', 'keybinds'),
            loadAccount('a', 'wallpaper').catch((error: unknown) => error),
            loadAccount('a', 'bookmarks'),
            loadAccount('b', 'keybinds'),
        ]);
        expect(fetcher).toHaveBeenCalledTimes(2);
        expect(keys).toBe(bookmarks);
        expect(other).not.toBe(keys);
        expect(wallpaper).toEqual(new Error('Could not load wallpaper.'));
        await loadAccount('a', 'keybinds');
        expect(fetcher).toHaveBeenCalledTimes(3);
    } finally {
        globalThis.fetch = original;
    }
});
