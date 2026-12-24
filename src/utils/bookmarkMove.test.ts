/* eslint-disable @typescript-eslint/no-non-null-assertion -- Successful-move fixtures must return a tree; missing results fail the test. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { BookmarkCategoryData, BookmarkNodeData } from '@/types/bookmarks';
import { moveBookmarkTreeNodes } from './bookmarkMove';
import { bookmarkRootCategoryId, getBookmarkRootNodes } from './bookmarks';

const link = (id: string): BookmarkNodeData => ({
    id,
    type: 'link',
    title: id,
    url: `https://example.com/${id}`,
});

describe('bookmark group moves', () => {
    test('moves a group atomically in source order even when dragged from its middle', () => {
        const result = moveBookmarkTreeNodes(tree, a, ['two', 'one'], b)!;
        assert.deepEqual(ids(result[1].children), ['nested']);
        assert.deepEqual(ids(result[2].children), ['one', 'two']);
    });
    test('reorders a contiguous group down and back up', () => {
        const down = moveBookmarkTreeNodes(tree, a, ['one', 'two'], a, 3)!;
        assert.deepEqual(ids(down[1].children), ['nested', 'one', 'two']);
        const up = moveBookmarkTreeNodes(down, a, ['one', 'two'], a, 0)!;
        assert.deepEqual(ids(up[1].children), ['one', 'two', 'nested']);
    });
    test('adjusts the insertion index for a noncontiguous group', () => {
        const result = moveBookmarkTreeNodes(tree, a, ['one', 'nested'], a, 2)!;
        assert.deepEqual(ids(result[1].children), ['two', 'one', 'nested']);
    });
    test('moves mixed root links and folders without category-index drift', () => {
        const result = moveBookmarkTreeNodes(tree, root, ['a', 'root'], b)!;
        assert.equal(result.length, 1);
        assert.equal(result[0].id, 'b');
        assert.deepEqual(ids(result[0].children), ['root', 'a']);
        const folder = result[0].children[1];
        assert.ok(folder.type === 'folder');
        assert.deepEqual(ids(folder.children), ['one', 'two', 'nested']);
    });
    test('promotes a folder and links together without losing nested children', () => {
        const result = moveBookmarkTreeNodes(tree, a, ['one', 'nested'], root)!;
        assert.deepEqual(ids(getBookmarkRootNodes(result)), [
            'root',
            'one',
            'a',
            'b',
            'nested',
        ]);
        assert.deepEqual(
            ids(result.find((category) => category.id === 'nested')!.children),
            ['three']
        );
    });
    test('rejects the whole group if any selected folder contains the destination', () => {
        assert.equal(
            moveBookmarkTreeNodes(tree, a, ['one', 'nested'], nested),
            undefined
        );
        assert.equal(
            moveBookmarkTreeNodes(tree, root, ['root', 'a'], nested),
            undefined
        );
    });
    test('rejects missing members, empty selections, invalid destinations, and unchanged order', () => {
        assert.equal(
            moveBookmarkTreeNodes(tree, a, ['one', 'missing'], b),
            undefined
        );
        assert.equal(moveBookmarkTreeNodes(tree, a, [], b), undefined);
        assert.equal(
            moveBookmarkTreeNodes(tree, a, ['one', 'two'], {
                categoryIndex: 50,
            }),
            undefined
        );
        assert.equal(
            moveBookmarkTreeNodes(tree, a, ['one', 'two'], a, 2),
            undefined
        );
        assert.equal(
            moveBookmarkTreeNodes(tree, a, ['one', 'two'], a),
            undefined
        );
    });
    test('deduplicates selected IDs and does not mutate the original tree', () => {
        const before = structuredClone(tree);
        const result = moveBookmarkTreeNodes(
            tree,
            a,
            ['two', 'one', 'two'],
            b
        )!;
        assert.deepEqual(ids(result[2].children), ['one', 'two']);
        assert.deepEqual(tree, before);
    });
});
const tree: BookmarkCategoryData[] = [
    {
        id: bookmarkRootCategoryId,
        category: 'Bookmarks',
        children: [link('root')],
        links: [],
    },
    {
        id: 'a',
        category: 'A',
        children: [
            link('one'),
            link('two'),
            {
                id: 'nested',
                type: 'folder',
                title: 'Nested',
                children: [link('three')],
            },
        ],
        links: [],
    },
    { id: 'b', category: 'B', children: [], links: [] },
];
const root = { categoryIndex: -1, folderPath: [] };
const a = { categoryIndex: 1, folderPath: [] };
const b = { categoryIndex: 2, folderPath: [] };
const nested = { categoryIndex: 1, folderPath: ['nested'] };
const ids = (nodes: readonly BookmarkNodeData[]) =>
    nodes.map((node) => node.id);

describe('bookmark drag moves', () => {
    test('reorders siblings in both directions', () => {
        const down = moveBookmarkTreeNodes(tree, a, ['one'], a, 2)!;
        assert.deepEqual(ids(down[1].children), ['two', 'one', 'nested']);
        const up = moveBookmarkTreeNodes(down, a, ['one'], a, 0)!;
        assert.deepEqual(ids(up[1].children), ['one', 'two', 'nested']);
    });
    test('moves a root bookmark into an empty category', () => {
        const result = moveBookmarkTreeNodes(tree, root, ['root'], b)!;
        assert.deepEqual(
            ids(result.find((category) => category.id === 'b')!.children),
            ['root']
        );
        assert.equal(
            result.some((category) => category.id === bookmarkRootCategoryId),
            false
        );
    });
    test('moves bookmarks across folders and back to their parent', () => {
        const result = moveBookmarkTreeNodes(tree, a, ['one'], nested)!;
        const back = moveBookmarkTreeNodes(result, nested, ['one'], a, 0)!;
        assert.deepEqual(ids(back[1].children), ['one', 'two', 'nested']);
    });
    test('promotes nested folders to the root without losing their children', () => {
        const result = moveBookmarkTreeNodes(tree, a, ['nested'], root)!;
        assert.deepEqual(
            ids(result.find((category) => category.id === 'nested')!.children),
            ['three']
        );
    });
    test('nests a top-level folder inside another category', () => {
        const result = moveBookmarkTreeNodes(tree, root, ['a'], b)!;
        assert.deepEqual(
            ids(result.find((category) => category.id === 'b')!.children),
            ['a']
        );
        assert.equal(
            result.some((category) => category.id === 'a'),
            false
        );
    });
    test('reorders root folders', () => {
        const result = moveBookmarkTreeNodes(tree, root, ['b'], root, 1)!;
        assert.deepEqual(ids(getBookmarkRootNodes(result)), ['root', 'b', 'a']);
    });
    test('rejects self and descendant moves, missing nodes, and invalid destinations', () => {
        assert.equal(moveBookmarkTreeNodes(tree, root, ['a'], a), undefined);
        assert.equal(
            moveBookmarkTreeNodes(tree, root, ['a'], nested),
            undefined
        );
        assert.equal(
            moveBookmarkTreeNodes(tree, a, ['nested'], nested),
            undefined
        );
        assert.equal(moveBookmarkTreeNodes(tree, a, ['missing'], b), undefined);
        assert.equal(
            moveBookmarkTreeNodes(tree, a, ['one'], { categoryIndex: 50 }),
            undefined
        );
        assert.equal(moveBookmarkTreeNodes(tree, a, ['one'], a), undefined);
    });
    test('does not mutate the source tree', () => {
        const before = JSON.stringify(tree);
        moveBookmarkTreeNodes(tree, a, ['nested'], b);
        assert.equal(JSON.stringify(tree), before);
    });
});
