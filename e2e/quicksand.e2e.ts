// eslint-disable-next-line import-x/no-extraneous-dependencies -- Browser tests use Playwright.
import { expect, test } from '@playwright/test';

test('the homepage serves both Quicksand weights and all script subsets locally', async ({
    page,
}) => {
    await page.goto('/');
    const result = await page.evaluate(async () => {
        const weights = [500, 700];
        const faces = await Promise.all(
            weights.map(async (weight) => {
                const loaded = await document.fonts.load(
                    `${weight} 16px Quicksand`,
                    'Home Łódź Việt'
                );
                return loaded.map((face) => face.weight);
            })
        );
        return {
            family: getComputedStyle(document.body).fontFamily,
            faces,
            files: performance
                .getEntriesByType('resource')
                .map(({ name }) => new URL(name))
                .filter(
                    (url) =>
                        url.origin === globalThis.location.origin &&
                        url.pathname.endsWith('.woff2')
                )
                .map(({ pathname }) => pathname),
        };
    });
    expect(result.family).toMatch(/^Quicksand,/);
    expect(result.faces).toEqual([
        ['500', '500', '500'],
        ['700', '700', '700'],
    ]);
    expect(result.files).toEqual(
        expect.arrayContaining([
            '/fonts/quicksand-v37-latin.woff2',
            '/fonts/quicksand-v37-latin-ext.woff2',
            '/fonts/quicksand-v37-vietnamese.woff2',
        ])
    );
});
