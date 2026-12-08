// eslint-disable-next-line import-x/no-extraneous-dependencies -- Playwright is only used for browser tests.
import { expect, test } from '@playwright/test';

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
