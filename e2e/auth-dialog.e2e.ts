// eslint-disable-next-line import-x/no-extraneous-dependencies -- Browser tests use Playwright.
import { expect, test } from '@playwright/test';
// eslint-disable-next-line import-x/no-extraneous-dependencies -- Bundle the auth-only fixture without configuring the app server.
import { buildSync } from 'esbuild';

test('sign-in explains invalid links and restores menu focus on dismissal', async ({
    page,
}) => {
    const bundle = buildSync({
        stdin: {
            resolveDir: process.cwd(),
            loader: 'tsx',
            contents: `
                import { createRoot } from 'react-dom/client';
                import { AuthProvider } from './src/auth/AuthProvider';
                import { UserFloatingBar } from './src/components/UserFloatingBar';
                createRoot(document.body).render(<AuthProvider><UserFloatingBar /></AuthProvider>);
            `,
        },
        bundle: true,
        write: false,
        jsx: 'automatic',
        define: {
            'process.env.NEXT_PUBLIC_SUPABASE_URL': '"https://auth.invalid"',
            'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': '"fixture"',
        },
    });
    await page.route('**/*', async (route) => {
        if (route.request().isNavigationRequest()) {
            await route.fulfill({
                contentType: 'text/html',
                body: '<!doctype html><body></body>',
            });
            return;
        }
        await route.abort();
    });
    await page.goto(
        'https://homepage.invalid/?auth_error=invalid_link&keep=1#section'
    );
    await page.addStyleTag({ path: 'src/components/Controls.css' });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const dialog = page.getByRole('dialog', { name: 'Sign in' });
    await expect(dialog.getByRole('alert')).toContainText('invalid or expired');
    await expect(page).toHaveURL('https://homepage.invalid/?keep=1#section');
    const close = dialog.getByRole('button', { name: 'Close sign-in' });
    await close.click();
    await expect(dialog).toBeHidden();
    const trigger = page.getByRole('button', { name: 'Open user menu' });
    await trigger.click();
    await page.getByRole('menuitem', { name: 'Sign in' }).click();
    await expect(close).toBeFocused();
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await page.getByRole('menuitem', { name: 'Sign in' }).click();
    await expect(close).toBeFocused();
    // Press the full-screen backdrop outside the centered sign-in panel.
    await dialog.click({ position: { x: 5, y: 5 } });
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
});
