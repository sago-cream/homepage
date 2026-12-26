import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://localhost:3100';

export default defineConfig({
    testDir: './e2e',
    testMatch: '**/*.e2e.ts',
    fullyParallel: true,
    workers: 2,
    timeout: 60_000,
    use: {
        baseURL,
        storageState: {
            cookies: [],
            origins: [
                {
                    origin: baseURL,
                    localStorage: [{ name: 'animation-mode', value: 'skip' }],
                },
            ],
        },
        screenshot: 'only-on-failure',
    },
    projects: [
        { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
        { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
    ],
    webServer: {
        command: 'bun run dev --hostname localhost --port 3100',
        env: {
            HOMEPAGE_E2E: '1',
            NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.resolve('e2e/fonts.cjs'),
        },
        url: baseURL,
        reuseExistingServer: !process.env.CI,
    },
});
