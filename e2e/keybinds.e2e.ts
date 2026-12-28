// eslint-disable-next-line import-x/no-extraneous-dependencies -- Playwright is only used for browser tests.
import { expect, test } from '@playwright/test';
import type { APIResponse, Page } from '@playwright/test';

const seedLaunchShortcut = async (page: Page) => {
    await page.addInitScript(() => {
        const link = {
            id: 'launch',
            title: 'Launch link',
            type: 'link',
            url: 'https://example.com/launch',
            feed: true,
        };
        localStorage.setItem(
            'homepage.bookmarks',
            JSON.stringify({
                categories: [
                    {
                        id: 'work',
                        category: 'Work',
                        children: [link],
                        links: [link],
                    },
                ],
                trash: [],
            })
        );
        localStorage.setItem(
            'homepage.keybinds',
            JSON.stringify([
                { id: 'launch', key: 'f', target: 'command:quick-launch' },
            ])
        );
        globalThis.open = (url) => {
            sessionStorage.setItem(
                'attempted-tabs',
                JSON.stringify([
                    ...JSON.parse(
                        sessionStorage.getItem('attempted-tabs') ?? '[]'
                    ),
                    String(url),
                ])
            );
            // eslint-disable-next-line unicorn/no-null -- Simulate a blocked popup.
            return null;
        };
    });
};

const withholdBookmarks = async (page: Page) =>
    await page.evaluate(() => {
        const value = localStorage.getItem('homepage.bookmarks');
        if (!value) {
            throw new Error('Missing seeded bookmarks');
        }
        localStorage.removeItem('homepage.bookmarks');
        return value;
    });
const restoreBookmarks = async (page: Page, cached: string) => {
    await page.evaluate((value) => {
        localStorage.setItem('homepage.bookmarks', value);
    }, cached);
};

for (const warm of [true, false]) {
    test(
        warm
            ? 'warm Quick Launch opens in the first keydown before hydration'
            : 'cold Quick Launch replays once when bookmarks become available',
        async ({ page }, testInfo) => {
            test.skip(
                testInfo.project.name === 'mobile-chromium',
                'Desktop keybinds'
            );
            await seedLaunchShortcut(page);
            const hydration = Promise.withResolvers<undefined>();
            await page.route('**/_next/static/**/*.js', async (route) => {
                await hydration.promise;
                await route.continue();
            });
            try {
                await page.goto('/', { waitUntil: 'commit' });
                await page
                    .locator('.search-input')
                    .waitFor({ state: 'attached' });
                const cached = warm ? undefined : await withholdBookmarks(page);
                await page.evaluate(() => {
                    // Check synchronously in the same event, with all React chunks still held back.
                    globalThis.addEventListener(
                        'keydown',
                        () => {
                            sessionStorage.setItem(
                                'during-keydown',
                                sessionStorage.getItem('attempted-tabs') ??
                                    'none'
                            );
                        },
                        { once: true }
                    );
                });
                await page.keyboard.press('f');
                expect(
                    await page.evaluate(() =>
                        sessionStorage.getItem('during-keydown')
                    )
                ).toBe(
                    warm
                        ? JSON.stringify(['https://example.com/launch'])
                        : 'none'
                );
                if (cached) {
                    await restoreBookmarks(page, cached);
                }
            } finally {
                hydration.resolve(undefined);
            }
            await expect(
                page
                    .locator('.quick-launch-fallback-links')
                    .getByRole('link', { name: 'Launch link' })
            ).toBeVisible();
            expect(
                await page.evaluate(() =>
                    JSON.parse(sessionStorage.getItem('attempted-tabs') ?? '[]')
                )
            ).toEqual(['https://example.com/launch']);
        }
    );
}

for (const opener of ['Space', 'Slash', 'Click'] as const) {
    test(`rapid search typing after ${opener} never launches a startup hotkey`, async ({
        page,
    }, testInfo) => {
        test.skip(
            testInfo.project.name === 'mobile-chromium',
            'Desktop keybinds'
        );
        await seedLaunchShortcut(page);
        const hydration = Promise.withResolvers<undefined>();
        await page.route('**/_next/static/**/*.js', async (route) => {
            await hydration.promise;
            await route.continue();
        });
        const input = page.locator('.search-input');
        const query = opener === 'Slash' ? '/f' : 'f';
        try {
            await page.goto('/', { waitUntil: 'commit' });
            await input.waitFor({ state: 'attached' });
            // A cold press is buffered, then cancelled when search takes focus.
            const cached = await withholdBookmarks(page);
            await page.keyboard.press('f');
            await restoreBookmarks(page, cached);
            await (opener === 'Click'
                ? page.locator('.search-icon').click()
                : page.keyboard.press(opener));
            await page.keyboard.press('f');
            await expect(input).toBeFocused();
            await expect(input).toHaveValue(query);
        } finally {
            hydration.resolve(undefined);
        }

        // The same input and query must survive the handoff to the hydrated app.
        await expect(input).toBeFocused();
        await expect(input).toHaveValue(query);
        await expect(page.locator('.search')).toHaveClass(/focused/);
        await page.keyboard.press('f');
        await expect(input).toHaveValue(`${query}f`);
        expect(
            await page.evaluate(() => sessionStorage.getItem('attempted-tabs'))
        ).toBeNull();

        // Leaving search immediately restores the ordinary shortcut.
        await page.keyboard.press('Escape');
        await page.keyboard.press('f');
        await expect(
            page.locator('.quick-launch-fallback-links')
        ).toBeVisible();
        expect(
            await page.evaluate(() =>
                JSON.parse(sessionStorage.getItem('attempted-tabs') ?? '[]')
            )
        ).toEqual(['https://example.com/launch']);

        // Repeat the same rapid opening and typing once hydration is finished.
        await (opener === 'Click'
            ? page.locator('.search-icon').click()
            : page.keyboard.press(opener));
        await page.keyboard.press('f');
        await expect(input).toBeFocused();
        await expect(input).toHaveValue(query);
        expect(
            await page.evaluate(() =>
                JSON.parse(sessionStorage.getItem('attempted-tabs') ?? '[]')
            )
        ).toEqual(['https://example.com/launch']);
    });
}

test('keybind rows scroll independently of the heading and add button', async ({
    page,
}, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'Desktop keybinds');
    await page.setViewportSize({ width: 1024, height: 520 });
    await page.addInitScript(() => {
        localStorage.setItem(
            'homepage.keybinds',
            JSON.stringify(
                Array.from({ length: 10 }, (_, index) => ({
                    id: `binding-${index}`,
                    key: String.fromCodePoint(97 + index),
                    target: 'command:quick-launch',
                }))
            )
        );
    });
    await page.goto('/settings/keybinds');
    const section = page.locator('[data-setting="keybinds"]');
    const list = section.locator('.settings-keybind-list');
    const heading = section.getByRole('heading', { name: 'Keybinds' });
    const add = section.getByRole('button', { name: 'Add keybind' });
    const last = section.getByRole('textbox', { name: 'Hotkey' }).last();
    await expect(last).toHaveValue('J');
    await page.locator('.settings-page').evaluate(async (element) => {
        await Promise.all(
            element
                .getAnimations()
                .map(async (animation) => await animation.finished)
        );
    });
    const headingBefore = await heading.boundingBox();
    const addBefore = await add.boundingBox();
    await last.scrollIntoViewIfNeeded();
    await expect
        .poll(async () => await list.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(0);
    expect(await section.evaluate((element) => element.scrollTop)).toBe(0);
    expect(await heading.boundingBox()).toEqual(headingBefore);
    expect(await add.boundingBox()).toEqual(addBefore);
    await expect(last).toBeInViewport();
    await add.click();
    await expect(
        section.locator('.settings-keybind-action button').last()
    ).toBeFocused();
    await expect(add).toBeInViewport();
});

test('folder keybinds persist and launch descendants, with blocked tabs listed', async ({
    page,
}, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'Desktop keybinds');
    await page.addInitScript(() => {
        const attempted: string[] = [];
        globalThis.open = (url) => {
            attempted.push(String(url));
            sessionStorage.setItem('attempted-tabs', JSON.stringify(attempted));
            return String(url).endsWith('/nested')
                ? // eslint-disable-next-line unicorn/no-null -- window.open returns null for blocked popups.
                  null
                : ({ opener: globalThis } as unknown as Window);
        };
    });
    await page.goto('/settings/bookmarks');
    await page.locator('.bookmark-settings input[type="file"]').setInputFiles({
        name: 'bookmarks.html',
        mimeType: 'text/html',
        buffer: Buffer.from(
            '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3>Work</H3><DL><p><DT><A HREF="https://example.com/direct">Direct</A><DT><H3>Projects</H3><DL><p><DT><H3>Deep</H3><DL><p><DT><A HREF="https://example.com/nested">Nested link</A></DL><p></DL><p></DL><p><DT><H3>Other</H3><DL><p><DT><A HREF="https://example.com/other">Other link</A></DL><p></DL>'
        ),
    });
    await expect(
        page
            .locator('.bookmark-settings')
            .getByRole('button', { name: 'Work', exact: true })
    ).toBeVisible();

    await page.goto('/settings/keybinds');
    const section = page.locator('[data-setting="keybinds"]');
    await section.getByRole('button', { name: 'Add keybind' }).click();
    const action = section.locator('.settings-keybind-action button');
    await action.click();
    const search = page.getByRole('combobox', {
        name: 'Search commands, folders or bookmarks',
    });
    await search.fill('Work');
    await expect(
        page.getByRole('option', {
            name: 'Work / Projects / Deep — Open all bookmarks',
            exact: true,
        })
    ).toBeVisible();
    await page
        .getByRole('option', { name: 'Work — Open all bookmarks', exact: true })
        .click();
    await section.getByRole('textbox', { name: 'Hotkey' }).fill('w');
    await expect(section.getByRole('textbox', { name: 'Hotkey' })).toHaveValue(
        'W'
    );
    await page.reload();
    await expect(action).toContainText('Work — Open all bookmarks');
    await expect(section.getByRole('textbox', { name: 'Hotkey' })).toHaveValue(
        'W'
    );

    await page.getByRole('button', { name: 'Back to homepage' }).click();
    await expect(section).not.toBeVisible();
    await page.locator('body').press('w');
    await expect(
        page.getByText('Open remaining folder tabs', { exact: true })
    ).toBeVisible();
    await expect(
        page.locator('.quick-launch-fallback-links').getByRole('link')
    ).toHaveCount(1);
    await expect(
        page
            .locator('.quick-launch-fallback-links')
            .getByRole('link', { name: 'Nested link' })
    ).toHaveAttribute('href', 'https://example.com/nested');
    expect(
        await page.evaluate(() =>
            JSON.parse(sessionStorage.getItem('attempted-tabs') ?? '[]')
        )
    ).toEqual(['https://example.com/direct', 'https://example.com/nested']);
});

test('focused controls own shortcuts and search keeps selection through edits and hover', async ({
    page,
}, testInfo) => {
    await seedLaunchShortcut(page);
    await page.goto('/');
    const input = page.locator('.search-input');
    await expect(page.locator('.link-panel')).toBeAttached();
    const link = page.locator('footer a').first();
    await link.focus();
    await page.keyboard.press('f');
    await page.keyboard.press('/');
    await expect(link).toBeFocused();
    expect(
        await page.evaluate(() => sessionStorage.getItem('attempted-tabs'))
    ).toBeNull();
    await page.locator('.search-icon').click();
    await page.keyboard.type('launch');
    const options = page.getByRole('option');
    await expect(options).toHaveCount(2);
    if (testInfo.project.name === 'desktop-chromium') {
        await page.mouse.move(10, 350);
        await page.mouse.move(12, 351);
        await expect(input).toBeFocused();
        await expect(input).toHaveValue('launch');
    }
    await input.press('ArrowDown');
    await expect(options.last()).toHaveAttribute('aria-selected', 'true');
    await expect(input).toHaveAttribute(
        'aria-activedescendant',
        (await options.last().getAttribute('id')) ?? ''
    );
    await input.selectText();
    await page.keyboard.insertText('zzzzzz');
    await expect(options).toHaveCount(1);
    await expect(options.first()).toHaveText('zzzzzz');
    await input.press('Escape');
    await expect(options).toHaveCount(0);
    await expect(input).not.toBeFocused();
});

test('bookmark navigation owns focus until dismissed', async ({
    page,
}, testInfo) => {
    await seedLaunchShortcut(page);
    await page.goto('/');
    if (testInfo.project.name === 'desktop-chromium') {
        const category = page.locator('.category').filter({ hasText: 'Work' });
        await expect(category).toBeAttached();
        await page
            .getByRole('button', { name: 'Lock bookmark panel open' })
            .press('Enter');
        await expect(
            page.getByRole('button', { name: 'Unlock bookmark panel' })
        ).toBeVisible();
        await page.keyboard.press('Tab');
        await expect(category).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(category).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Tab');
        await expect(
            page.locator('.link-tree a[data-bookmark-id="launch"]')
        ).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(category).toBeFocused();
        await expect(category).toHaveAttribute('aria-expanded', 'false');
        return;
    }
    const trigger = page.getByRole('button', { name: 'Open bookmarks' });
    await trigger.tap();
    const dialog = page.locator('.mobile-bookmark-page');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Work' }).tap();
    await expect(dialog.getByRole('button', { name: 'Back' })).toBeFocused();
    await page.keyboard.press('/');
    await expect(page.locator('.search-input')).not.toBeFocused();
    await page.keyboard.press('Escape');
    await expect(
        dialog.getByRole('button', { name: 'Close bookmarks' })
    ).toBeFocused();
    await dialog.dispatchEvent('touchstart', {
        touches: [{ identifier: 1, clientX: 10, clientY: 20 }],
    });
    await dialog.dispatchEvent('touchmove', {
        touches: [{ identifier: 1, clientX: 115, clientY: 20 }],
    });
    await dialog.dispatchEvent('touchcancel');
    await expect(dialog).toHaveCSS('--mobile-swipe-offset', '0px');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.tap();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(dialog).not.toHaveAttribute('open', '');
    await page.keyboard.press('/');
    await expect(page.locator('.search-input')).toBeFocused();
});

test('Escape cancels a submitted search before hydration', async ({ page }) => {
    await seedLaunchShortcut(page);
    const hydration = Promise.withResolvers<undefined>();
    await page.route('**/_next/static/**/*.js', async (route) => {
        await hydration.promise;
        await route.continue();
    });
    try {
        await page.goto('/', { waitUntil: 'commit' });
        const input = page.locator('.search-input');
        await input.waitFor({ state: 'attached' });
        await page.keyboard.press('Slash');
        await page.keyboard.type('launch');
        await expect(input).toBeFocused();
        await expect(input).toHaveValue('/launch');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        await expect(input).not.toBeFocused();
        await expect(input).toHaveValue('');
        expect(
            await page.evaluate(() => {
                const finish = globalThis.window.__homepageFinishStartupSearch;
                if (!finish) {
                    throw new Error('Missing startup search handoff');
                }
                return finish();
            })
        ).toBeUndefined();
    } finally {
        hydration.resolve(undefined);
    }
});

test('search submitted before hydration runs once', async ({ page }) => {
    await seedLaunchShortcut(page);
    const hydration = Promise.withResolvers<undefined>();
    await page.route('**/_next/static/**/*.js', async (route) => {
        await hydration.promise;
        await route.continue();
    });
    try {
        await page.goto('/', { waitUntil: 'commit' });
        const input = page.locator('.search-input');
        await input.waitFor({ state: 'attached' });
        await page.keyboard.press('Slash');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        await expect(input).not.toBeFocused();
        await expect(input).toHaveValue('');
        await page.keyboard.press('Slash');
        await page.keyboard.type('launch');
        await page.keyboard.press('Enter');
        await expect(input).toHaveValue('/launch');
        expect(
            await page.evaluate(() => sessionStorage.getItem('attempted-tabs'))
        ).toBeNull();
    } finally {
        hydration.resolve(undefined);
    }
    await expect(page.locator('.quick-launch-fallback-links')).toBeVisible();
    expect(
        await page.evaluate(() => sessionStorage.getItem('attempted-tabs'))
    ).toBe(JSON.stringify(['https://example.com/launch']));
});

test('cached bookmarks stay interactive while Settings code is delayed', async ({
    page,
}, testInfo) => {
    await seedLaunchShortcut(page);
    const release = Promise.withResolvers<undefined>();
    const hydrationErrors: string[] = [];
    page.on('pageerror', (error) => hydrationErrors.push(error.message));
    const held = Promise.withResolvers<undefined>();
    await page.route('**/_next/static/chunks/*.js*', async (route) => {
        // eslint-disable-next-line complete/no-object-any -- Playwright exposes an untyped JSON method. Only the script text is read.
        const response: APIResponse = await route.fetch();
        const script = await response.text();
        if (script.includes('settings-page-sidebar-button')) {
            held.resolve(undefined);
            await release.promise;
        }
        await route.fulfill({ response });
    });
    try {
        await page.goto('/', { waitUntil: 'commit' });
        await held.promise;
        if (testInfo.project.name === 'mobile-chromium') {
            await page.getByRole('button', { name: 'Open bookmarks' }).tap();
            await expect(
                page.getByRole('button', { name: 'Work' })
            ).toBeVisible();
        } else {
            await page
                .getByRole('button', { name: 'Lock bookmark panel open' })
                .press('Enter');
            const category = page
                .locator('.category')
                .filter({ hasText: 'Work' });
            await category.press('Enter');
            await expect(category).toHaveAttribute('aria-expanded', 'true');
        }
    } finally {
        release.resolve(undefined);
    }
    await page.waitForLoadState('load');
    expect(hydrationErrors).toEqual([]);
});
