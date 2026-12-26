import { buildSync } from 'esbuild';
import type { NextConfig } from 'next';

const securityHeaders = [
    {
        key: 'Referrer-Policy',
        value: 'strict-origin-when-cross-origin',
    },
    {
        key: 'X-Content-Type-Options',
        value: 'nosniff',
    },
    {
        key: 'X-Frame-Options',
        value: 'DENY',
    },
    {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(self)',
    },
] as const;

const nextConfig: NextConfig = {
    ...(process.env.HOMEPAGE_E2E === '1' && {
        devIndicators: false,
        experimental: { turbopackSourceMaps: false },
    }),
    // Bundle the same shortcut and launch code into the static head, with no extra request.
    env: {
        HOMEPAGE_STARTUP_SCRIPT: buildSync({
            entryPoints: ['src/startup.ts'],
            bundle: true,
            minify: true,
            write: false,
            platform: 'browser',
            target: 'es2022',
        }).outputFiles[0].text,
    },
    allowedDevOrigins: ['*.lhr.life'],
    async headers() {
        return [
            {
                headers: [
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400',
                    },
                ],
                source: '/',
            },
            {
                headers: [
                    {
                        key: 'Cache-Control',
                        value: 'no-cache, no-store, must-revalidate',
                    },
                    {
                        key: 'Service-Worker-Allowed',
                        value: '/',
                    },
                ],
                source: '/sw.js',
            },
            {
                headers: [...securityHeaders],
                source: '/:path*',
            },
        ];
    },
    distDir: 'dist',
    poweredByHeader: false,
    reactStrictMode: true,
};

export default nextConfig;
