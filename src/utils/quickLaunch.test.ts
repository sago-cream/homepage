import { expect, test } from 'bun:test';

import type { BookmarkCategoryData, BookmarkLinkData } from '@/types/bookmarks';
import { coerceBookmarkTree } from '@/utils/bookmarks';
import {
    getQuickLaunchBookmarks,
    migrateQuickLaunchSelection,
    setQuickLaunchBookmarkIds,
    setQuickLaunchDailyReset,
} from './quickLaunch';

const makeLink = (
    id: string,
    title: string,
    extra: Partial<BookmarkLinkData> = {}
): BookmarkLinkData => ({
    id,
    title,
    url: 'https://example.com',
    type: 'link',
    ...extra,
});
const tree = (
    ...links: readonly BookmarkLinkData[]
): BookmarkCategoryData[] => [
    {
        id: 'category',
        category: 'Links',
        links: [...links],
        children: [
            {
                type: 'folder',
                id: 'folder',
                title: 'Folder',
                children: [...links],
            },
        ],
    },
];

test('new bookmarks do not inherit the personal lineup or daily limit', () => {
    const data = tree(
        makeLink('store', 'Supercell Store', {
            feed: false,
            dailyResetTime: '',
        }),
        makeLink('git', 'GitHub', { feed: false, dailyResetTime: '' })
    );
    expect(getQuickLaunchBookmarks(data)).toEqual([]);
    expect(
        getQuickLaunchBookmarks(migrateQuickLaunchSelection(data) ?? [])
    ).toEqual([]);
    const selected = setQuickLaunchBookmarkIds(data, ['store']);
    expect(
        getQuickLaunchBookmarks(selected).map(
            (bookmark) => bookmark.dailyResetTime
        )
    ).toEqual(['']);
});

test('existing legacy selection is migrated in original order and remains editable', () => {
    const data = tree(
        makeLink('store', 'Supercell Store'),
        makeLink('git', 'GitHub'),
        makeLink('other', 'Other')
    );
    expect(getQuickLaunchBookmarks(data)).toEqual([]);
    const migrated = migrateQuickLaunchSelection(data) ?? [];
    expect(
        getQuickLaunchBookmarks(migrated).map(({ id, dailyResetTime }) => [
            id,
            dailyResetTime,
        ])
    ).toEqual([
        ['git', undefined],
        ['store', '16:00'],
    ]);
    const cleared = setQuickLaunchDailyReset(migrated, 'store', '');
    const saved =
        migrateQuickLaunchSelection(coerceBookmarkTree(cleared)) ?? [];
    expect(
        getQuickLaunchBookmarks(saved).find(
            (bookmark) => bookmark.id === 'store'
        )?.dailyResetTime
    ).toBe('');
    const generic = setQuickLaunchDailyReset(saved, 'git', '07:30');
    expect(
        getQuickLaunchBookmarks(coerceBookmarkTree(generic) ?? [])[0]
            ?.dailyResetTime
    ).toBe('07:30');
});
