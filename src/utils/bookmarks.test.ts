import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { BookmarkCategoryData } from '@/types/bookmarks';
import {
    bookmarkRootCategoryId,
    coerceBookmarkTree,
    getBookmarkRootNodes,
    replaceBookmarkRootNodes,
    serializeBrowserBookmarks,
    storedCategories,
} from './bookmarks';

const bookmarkTree: BookmarkCategoryData[] = [
    {
        category: 'Bookmarks',
        children: [
            {
                id: 'root-link',
                title: 'Root link',
                type: 'link',
                url: 'https://example.com/',
            },
        ],
        id: bookmarkRootCategoryId,
        links: [],
    },
    {
        category: 'Reading',
        children: [],
        id: 'reading',
        links: [],
    },
];

describe('bookmark root adapter', () => {
    test('presents root bookmarks and categories as sibling nodes', () => {
        assert.deepEqual(getBookmarkRootNodes(bookmarkTree), [
            bookmarkTree[0]?.children[0],
            {
                children: [],
                id: 'reading',
                title: 'Reading',
                type: 'folder',
            },
        ]);
    });

    test('stores root links separately while keeping folders as categories', () => {
        const nextTree = replaceBookmarkRootNodes(bookmarkTree, [
            ...getBookmarkRootNodes(bookmarkTree),
            {
                id: 'second-link',
                title: 'Second link',
                type: 'link',
                url: 'https://example.org/',
            },
        ]);

        assert.deepEqual(
            nextTree.map((category) => category.category),
            ['Bookmarks', 'Reading']
        );
        assert.deepEqual(
            nextTree[0]?.children.map((node) => node.id),
            ['root-link', 'second-link']
        );
        assert.deepEqual(nextTree[1], {
            category: 'Reading',
            children: [],
            id: 'reading',
            links: [],
        });
    });
});

test('stored categories omit the flat index and rebuild it from nested links', () => {
    const link = bookmarkTree[0].children[0];
    const tree = coerceBookmarkTree([
        {
            category: 'Reading',
            id: 'reading',
            children: [
                {
                    id: 'folder',
                    type: 'folder',
                    title: 'Read later',
                    children: [link],
                },
            ],
        },
    ]);
    assert.ok(tree);
    const stored = storedCategories(tree);
    assert.equal('links' in stored[0], false);
    assert.deepEqual(coerceBookmarkTree(stored), tree);
    assert.deepEqual(
        coerceBookmarkTree([{ category: 'Reading', links: [link] }])?.[0].links,
        [link]
    );
});

test('root saves preserve same-name folders regardless of order or root origin', () => {
    const folder = {
        ...bookmarkTree[1],
        category: 'bOoKMaRKs',
        children: [{ ...bookmarkTree[0].children[0], id: 'inside' }],
    };
    for (const id of [bookmarkRootCategoryId, 'imported-root-category']) {
        const root = { ...bookmarkTree[0], id };
        for (const tree of [
            [root, folder],
            [folder, root],
        ]) {
            const nodes = getBookmarkRootNodes(tree);
            assert.deepEqual(
                nodes.map((node) => node.id),
                ['root-link', 'reading']
            );
            const saved = replaceBookmarkRootNodes(tree, nodes);
            assert.deepEqual(
                storedCategories(saved),
                storedCategories([root, folder])
            );
        }
    }
    const ambiguous = [folder, { ...folder, id: 'other', children: [] }];
    assert.deepEqual(
        storedCategories(
            replaceBookmarkRootNodes(ambiguous, getBookmarkRootNodes(ambiguous))
        ),
        storedCategories(ambiguous)
    );
});

test('an explicit root takes precedence without dropping a legacy import', () => {
    const imported = {
        ...bookmarkTree[0],
        id: 'imported-root-category',
        children: [{ ...bookmarkTree[0].children[0], id: 'imported' }],
    };
    const tree = [imported, bookmarkTree[0]];
    const nodes = getBookmarkRootNodes(tree);
    assert.deepEqual(
        nodes.map(({ id }) => id),
        ['root-link', imported.id]
    );
    assert.deepEqual(
        storedCategories(replaceBookmarkRootNodes(tree, nodes)),
        storedCategories([bookmarkTree[0], imported])
    );
});

test('HTML exports keep loose links beside folders with browser wrapper names', () => {
    const folder = { ...bookmarkTree[1], category: 'Bookmarks' };
    for (const id of [bookmarkRootCategoryId, 'imported-root-category']) {
        const root = { ...bookmarkTree[0], id };
        for (const tree of [
            [folder, root],
            [root, folder],
        ]) {
            const html = serializeBrowserBookmarks(tree);
            assert.match(html, /<META NAME="homepage-root" CONTENT="1">/);
            assert.match(html, /<DL><p>\s*<DT><A /);
            assert.deepEqual(html.match(/<H3\b/g), ['<H3']);
            assert.match(html, />Bookmarks<\/H3>/);
        }
    }
});
