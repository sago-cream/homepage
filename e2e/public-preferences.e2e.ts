// eslint-disable-next-line import-x/no-extraneous-dependencies -- Playwright is only used for browser tests.
import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'America/Los_Angeles' });

test('new imports start with empty Quick Launch and support an optional daily reset', async ({
    page,
}) => {
    await page.goto('/settings/bookmarks');
    await page.locator('.bookmark-settings input[type="file"]').setInputFiles({
        name: 'bookmarks.html',
        mimeType: 'text/html',
        buffer: Buffer.from(
            '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3>Work</H3><DL><p><DT><A HREF="https://example.com/store">Supercell Store</A><DT><A HREF="https://example.com/git">GitHub</A></DL><p></DL>'
        ),
    });
    await expect(
        page
            .locator('.bookmark-settings')
            .getByRole('button', { name: 'Work', exact: true })
    ).toBeVisible();
    await page.goto('/settings/quick-launch');
    const section = page.locator('[data-setting="quickLaunch"]');
    await expect(section.getByText('No Quick Launch bookmarks')).toBeVisible();
    const add = section.getByRole('button', { name: 'Add bookmark' });
    await add.click();
    const dialog = page.locator('.settings-launch-dialog');
    const search = dialog.getByRole('searchbox');
    await expect(search).toBeFocused();
    await page.keyboard.type('Supercell Store');
    await expect(search).toHaveValue('Supercell Store');
    await expect(search).toBeFocused();
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await search.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(add).toBeFocused();

    await add.click();
    await search.fill('Supercell Store');
    await dialog.getByRole('button', { name: /Supercell Store/ }).click();
    await search.fill('GitHub');
    await dialog.getByRole('button', { name: /GitHub/ }).click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    const storeRow = section
        .locator('.settings-launch-bookmark')
        .filter({ hasText: 'Supercell Store' });
    const daily = storeRow.getByRole('checkbox', { name: 'Once daily' });
    await expect(daily).not.toBeChecked();
    await daily.check();
    const reset = storeRow.locator('input[type="time"]');
    await reset.fill('16:00');
    await page.reload();
    await expect(daily).toBeChecked();
    await expect(reset).toHaveValue('16:00');
    await daily.uncheck();
    await page.reload();
    await expect(daily).not.toBeChecked();
    await expect(reset).toHaveCount(0);
});

test('international device tracking and the timezone setting persist independently', async ({
    page,
    context,
}) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 35.6762, longitude: 139.6503 });
    await page.route('**/api/weather?*', async (route) => {
        await route.fulfill({
            json: { temp: 20, weatherType: 'Clear', source: 'open-meteo' },
        });
    });
    await page.route('**/api/aqi?*', async (route) => {
        await route.fulfill({
            json: {
                aqi: 40,
                siteName: 'Open-Meteo / CAMS',
                county: '',
                status: '',
                publishTime: '2026-12-08T04:00 UTC',
            },
        });
    });
    await page.clock.setFixedTime(new Date('2026-12-08T01:00:00Z'));
    await page.goto('/');
    await expect(page.locator('.title')).toHaveText('17:00');
    await expect(page.locator('.weather-date')).toContainText('Dec 7');
    await page.goto('/settings/preferences');
    const timezone = page.locator('#time-zone-picker');
    await expect(timezone).toContainText('Device time zone');
    await timezone.click();
    await page
        .getByRole('combobox', { name: 'Search time zones' })
        .fill('Taipei');
    await page
        .getByRole('option', { name: 'Asia/Taipei', exact: true })
        .click();
    await expect(timezone).toContainText('Asia/Taipei');
    const internationalAqi = page.waitForRequest((request) =>
        request.url().includes('/api/aqi?lat=35.68&lon=139.65')
    );
    await page.getByRole('button', { name: 'Track current location' }).click();
    await internationalAqi;
    await expect(page.locator('#location-picker')).toContainText(
        'Current location'
    );
    await page.goto('/');
    await expect(page.locator('.title')).toHaveText('09:00');
    await expect(page.locator('.weather-date')).toContainText('Dec 8');
    await expect
        .poll(
            async () =>
                await page.evaluate(() =>
                    localStorage.getItem('homepage_location_id')
                )
        )
        .toBe('global:35.68,139.65');
});

test('settings dismiss one layer per Escape and leave composition to the input', async ({
    page,
}, testInfo) => {
    await page.goto('/settings/preferences');
    const language = page.locator('#language-picker');
    await language.press('Space');
    await expect(language).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(language).toBeFocused();
    await expect(language).toHaveAttribute('aria-expanded', 'false');

    const timezone = page.locator('#time-zone-picker');
    await timezone.press('ArrowUp');
    const input = page.getByRole('combobox', { name: 'Search time zones' });
    await expect(input).toBeFocused();
    await input.fill('Taipei');
    await input.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('Taipei');
    await page.keyboard.press('Escape');
    await expect(timezone).toBeFocused();
    await timezone.dispatchEvent('keydown', { key: 'Escape', repeat: true });
    await expect(timezone).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(
        testInfo.project.name === 'mobile-chromium' ? '/settings' : '/'
    );
});

test('Settings opens, switches and closes without route requests', async ({
    page,
}, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium';
    await page.goto('/');
    await page.waitForFunction(
        () => !globalThis.window.__homepageFinishStartupSearch
    );
    const routes: string[] = [];
    await page.route('**/*', async (route) => {
        const request = route.request();
        if (request.headers().rsc || request.isNavigationRequest()) {
            routes.push(request.url());
            await route.abort();
            return;
        }
        await route.continue();
    });
    if (!mobile) {
        await page
            .getByRole('button', { name: 'Lock bookmark panel open' })
            .click();
    }
    if (mobile) {
        await page.locator('.user-menu-trigger:visible').first().click();
    }
    await page.locator('a[href="/settings"]:visible').first().click();
    const preferences = page.locator('[data-section="preferences"]');
    await expect(preferences).toBeVisible();
    await expect(page).toHaveTitle('Settings · Homepage');
    await preferences.click();
    await expect(page.locator('#language-picker')).toBeVisible();
    await expect(page).toHaveURL('/settings/preferences');
    await page.keyboard.press('Escape');
    if (mobile) {
        await expect(preferences).toBeVisible();
        await page.keyboard.press('Escape');
    }
    await expect(page).toHaveURL('/');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page).toHaveTitle('Homepage');
    await page.goBack();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.goForward();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect(routes).toEqual([]);
});
