/* eslint-disable @typescript-eslint/promise-function-async, unicorn/no-null -- Match Supabase query response shapes. */
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, mock, test } from 'bun:test';

import type { Database } from '@/types/database';
import { coerceBookmarkTree } from '@/utils/bookmarks';

mock.module('server-only', () => ({}));
const { getUserBookmarks, saveUserBookmarks } = await import('./bookmarkStore');

test('empty bookmarks are valid while missing and malformed trees remain invalid', () => {
    expect(coerceBookmarkTree([])).toEqual([]);
    for (const value of [
        undefined,
        null,
        {},
        [null],
        [{ category: 'Invalid' }],
    ]) {
        expect(coerceBookmarkTree(value)).toBeUndefined();
    }
});

test('empty collections round-trip through the bookmark store with trash intact', async () => {
    const trash = [
        {
            deletedAt: '2026-11-02T00:00:00.000Z',
            folderPath: [],
            id: 'trash-work',
            item: { category: 'Work', children: [], id: 'work', links: [] },
            kind: 'category' as const,
            label: 'Work',
        },
    ];
    let row: { categories: unknown; trash: unknown } = {
        categories: [],
        trash,
    };
    const upsert = mock((value: typeof row) => {
        row = value;
        return Promise.resolve({ error: null });
    });
    const query = {
        eq: () => query,
        maybeSingle: () => Promise.resolve({ data: row, error: null }),
        select: () => query,
        upsert,
    };
    const client = { from: () => query } as unknown as SupabaseClient<Database>;
    expect(
        await saveUserBookmarks(client, 'user-a', { categories: [], trash })
    ).toEqual({ categories: [], trash });
    expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({ categories: [], user_id: 'user-a' }),
        { onConflict: 'user_id' }
    );
    expect(await getUserBookmarks(client, 'user-a')).toEqual({
        categories: [],
        trash,
    });
    await assert.rejects(
        saveUserBookmarks(client, 'user-a', { categories: {}, trash }),
        /Bookmarks are invalid/
    );
    expect(upsert).toHaveBeenCalledTimes(1);
});

test('sync sends only children and preserves nested quick launch settings', async () => {
    const link = {
        id: 'guide',
        title: 'Guide',
        type: 'link' as const,
        url: 'https://example.org',
        feed: true,
        feedOrder: 2,
        dailyResetTime: '08:30',
    };
    const categories = [
        {
            category: 'Work',
            id: 'work',
            icon: 'star',
            children: [
                {
                    id: 'folder',
                    title: 'Docs',
                    type: 'folder' as const,
                    children: [link],
                },
            ],
        },
    ];
    const snapshot = { categories, trash: [] };
    const query = {
        eq: () => query,
        maybeSingle: () => Promise.resolve({ data: snapshot, error: null }),
        select: () => query,
        upsert: mock(() => Promise.resolve({ error: null })),
    };
    const client = { from: () => query } as unknown as SupabaseClient<Database>;
    const saved = await saveUserBookmarks(client, 'user-a', snapshot);
    const loaded = await getUserBookmarks(client, 'user-a');
    expect(saved).toEqual(snapshot);
    expect(loaded).toEqual(snapshot);
    expect(coerceBookmarkTree(loaded?.categories)?.[0].links).toEqual([link]);
    expect(query.upsert).toHaveBeenCalledWith(
        expect.objectContaining(snapshot),
        { onConflict: 'user_id' }
    );
});

test('failed upserts never acknowledge a snapshot', async () => {
    const client = {
        from: () => ({
            upsert: () => Promise.resolve({ error: { message: 'failed' } }),
        }),
    } as unknown as SupabaseClient<Database>;
    await assert.rejects(
        saveUserBookmarks(client, 'user-a', { categories: [], trash: [] }),
        /Bookmarks could not be saved/
    );
});
