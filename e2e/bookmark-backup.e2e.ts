// eslint-disable-next-line import-x/no-extraneous-dependencies -- Browser tests use Playwright.
import { expect, test } from '@playwright/test';

import { serializeBrowserBookmarks } from '@/utils/bookmarks';

test('HTML backups preserve ordered siblings, empty folders and duplicate names under different parents', async ({
    page,
}) => {
    const parents = ['West', 'East'].map((category) => ({
        category,
        id: category,
        links: [],
        children: [
            {
                type: 'folder' as const,
                title: 'Empty',
                id: category + '-empty',
                children: [],
            },
            {
                type: 'folder' as const,
                title: 'Same & <shared>',
                id: category + '-shared',
                children: ['first', 'second'].map((title) => ({
                    type: 'link' as const,
                    id: category + title,
                    title,
                    url: `https://example.org/${category}/${title}`,
                })),
            },
        ],
    }));
    await page.goto('/settings/bookmarks');
    await page.locator('.bookmark-settings input[type="file"]').setInputFiles({
        name: 'bookmarks.html',
        mimeType: 'text/html',
        buffer: Buffer.from(serializeBrowserBookmarks(parents)),
    });
    await expect
        .poll(
            async () =>
                await page.evaluate(() => {
                    const stored = localStorage.getItem('homepage.bookmarks');
                    return stored
                        ? (JSON.parse(stored) as { categories: unknown })
                              .categories
                        : [];
                })
        )
        .toMatchObject(
            ['West', 'East'].map((category) => ({
                category,
                children: [
                    { title: 'Empty', children: [] },
                    {
                        title: 'Same & <shared>',
                        children: [
                            {
                                title: 'first',
                                url: `https://example.org/${category}/first`,
                            },
                            {
                                title: 'second',
                                url: `https://example.org/${category}/second`,
                            },
                        ],
                    },
                ],
            }))
        );
});
