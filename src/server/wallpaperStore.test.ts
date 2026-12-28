/* eslint-disable @typescript-eslint/promise-function-async, unicorn/no-null -- Match Supabase response shapes in query mocks. */
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, mock, spyOn, test } from 'bun:test';

import type { Database } from '@/types/database';

mock.module('server-only', () => ({}));
const { clearUserWallpaper, saveUserWallpaper } =
    await import('./wallpaperStore');

function clientWithDeletion(databaseError: unknown, storageError: unknown) {
    const remove = mock(() => Promise.resolve({ error: storageError }));
    const query = {
        delete: () => query,
        eq: () => query,
        select: () => query,
        maybeSingle: () =>
            Promise.resolve({
                data: { object_key: 'old.webp' },
                error: databaseError,
            }),
    };
    return {
        client: {
            from: () => query,
            storage: { from: () => ({ remove }) },
        } as unknown as SupabaseClient<Database>,
        remove,
    };
}

test('metadata deletion succeeds even when storage cleanup fails', async () => {
    const { client, remove } = clientWithDeletion(
        null,
        new Error('Storage unavailable')
    );
    const log = spyOn(console, 'error').mockImplementation(() => undefined);
    try {
        await clearUserWallpaper(client, 'user-a');
        expect(remove).toHaveBeenCalledWith(['old.webp']);
        expect(log).toHaveBeenCalledTimes(1);
    } finally {
        log.mockRestore();
    }
});

test('database deletion failure rejects without deleting the file', async () => {
    const { client, remove } = clientWithDeletion(
        new Error('Database unavailable'),
        null
    );
    await assert.rejects(
        clearUserWallpaper(client, 'user-a'),
        /Wallpaper could not be removed/
    );
    expect(remove).not.toHaveBeenCalled();
});

const checkConflictingUploads = async (initial: string | null) => {
    let current = initial;
    const remove = mock(() => Promise.resolve({ error: null }));
    const client = {
        storage: { from: () => ({ remove }) },
        from: () => {
            let next: { object_key: string } | undefined;
            let expected: string | undefined;
            const query = {
                select: () => query,
                eq: (column: string, value: string) => {
                    if (column === 'object_key') {
                        expected = value;
                    }
                    return query;
                },
                insert: (values: { object_key: string }) => {
                    next = values;
                    return query;
                },
                update: (values: { object_key: string }) => {
                    next = values;
                    return query;
                },
                maybeSingle: () => {
                    if (!next) {
                        return Promise.resolve({
                            data: current ? { object_key: current } : null,
                            error: null,
                        });
                    }
                    if (expected === undefined && current !== null) {
                        return Promise.resolve({
                            data: null,
                            error: { code: '23505' },
                        });
                    }
                    if (expected !== undefined && expected !== current) {
                        return Promise.resolve({ data: null, error: null });
                    }
                    current = next.object_key;
                    return Promise.resolve({ data: next, error: null });
                },
            };
            return query;
        },
    } as unknown as SupabaseClient<Database>;
    const save = (name: string) =>
        saveUserWallpaper(client, 'a', {
            contentType: 'image/webp',
            width: 1,
            height: 1,
            sizeBytes: 1,
            pathname: `homepage-assets/a/wallpapers/${name}.webp`,
        });
    const first = save('first');
    const second = save('second');
    await assert.rejects(second, { statusCode: 409 });
    const saved = await first;
    expect(saved.pathname).toBe('homepage-assets/a/wallpapers/first.webp');
    expect(current).toBe('homepage-assets/a/wallpapers/first.webp');
    if (initial) {
        expect(remove).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledWith([initial]);
    } else {
        expect(remove).not.toHaveBeenCalled();
    }
};

test('overlapping uploads cannot both replace the same wallpaper', async () => {
    await checkConflictingUploads(null);
    await checkConflictingUploads('old.webp');
});
