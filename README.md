# Homepage

A personal browser homepage for fast bookmark access across browsers with instant search.

![Homepage](https://raw.githubusercontent.com/sago-cream/homepage/main/docs/demo.webp)

## Use

- Set your browser homepage as <https://homepage.hsichen.dev>.
- Press <kbd>Space</kbd> to start searching, and <kbd>Enter</kbd> to
  open.
- Use `/launch` in search to open your explicitly selected Quick Launch bookmarks together. Optionally set a daily reset time for each bookmark; the opening history stays in this browser, separated by account.
- Open Settings → Keybinds to assign a single letter (A–Z) to `/launch`, a bookmark, or every bookmark in a folder. Guest bindings stay in this browser; signed-in bindings sync across browsers. Existing browser bindings can be imported into an empty signed-in keybind collection. Bindings work while you are not typing or using a dialog. Hotkeys and slash commands also accept equivalent Zhuyin input.
- Sign in to upload a wallpaper; guests keep the default mountain scene.
- Turn on the map pin in Preferences to follow your location, or turn it off to choose a Taiwan weather and AQI location or retain the last international location. Outside Taiwan, location tracking uses rounded coordinates.
- The clock and date default to your device time zone; choose another time zone in Preferences. Daily launch limits use that time zone.

> After combining this with [HandyTab](https://github.com/sago-cream/handy-tab), opening any tabs feels like a breeze.

## Privacy

Core features work without an account. Guest bookmarks and preferences stay in browser storage.
Signed-in bookmarks, keybinds and private wallpapers sync through Supabase Auth, PostgreSQL, and Storage.
Location tracking is off by default and requests browser permission when enabled.

## Development

Requires Node.js 24 and Bun.

```bash
bun install --frozen-lockfile
bun dev
```

Copy `.env.example` to `.env.local` and configure the Supabase public URL and publishable key.
Weather and AQI require server-only `CWA_API_KEY` and `MOENV_API_KEY` values.
Without the corresponding Taiwan key, that metric is omitted. Outside Taiwan,
`OPENWEATHERMAP_API_KEY` (or legacy `OPENWEATHER_API_KEY`) enables
[OpenWeatherMap](https://openweathermap.org/api/current). Weather falls back to
[Open-Meteo](https://open-meteo.com/en/docs); [Open-Meteo / CAMS](https://open-meteo.com/en/docs/air-quality-api)
supplies the model-based US AQI. The free endpoint is for non-commercial use;
set `OPEN_METEO_API_KEY` for a paid commercial plan. The Taiwan provider region uses
Natural Earth 1:10m admin-0 countries v5.1.2 (public domain), plus proximity to configured Taiwan stations.

```bash
bun run lint
bun test
bun run build
bunx playwright install chromium
bun run test:e2e
```

ESLint rejects inline native-dialog ref callbacks and effects that focus
`aria-invalid` fields. Keep dialog refs stable and focus validation errors in
submit handlers so typing and unrelated rerenders cannot reset input focus.
Chromium tests cover desktop and mobile bookmark editing and validation.

## Deployment

Production runs in the Vercel project `homepage` under Hsi's Lab,
serving <https://homepage.hsichen.dev>. The connected `sago-cream/homepage` repository
deploys `main` to production and pull requests to preview deployments.

`vercel.json` configures Next.js, the frozen Bun install, and the custom `dist` build directory.
Set these project environment variables for production and previews:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `CWA_API_KEY`
- `MOENV_API_KEY`
- `OPENWEATHERMAP_API_KEY` (optional, international weather)
- `OPEN_METEO_API_KEY` (optional for non-commercial use)

The homepage is pre-rendered and served by Vercel's CDN. A service worker caches
HTML and static assets locally for fast repeat openings. Weather, AQI, authentication,
bookmarks, and wallpapers use separate server endpoints; they do not block the initial HTML.
`/api/health` provides a basic health check.

Cloudflare manages DNS only: the `homepage` CNAME points to Vercel with proxying disabled.
Oracle containers, Caddy routing, Cloudflare Tunnel ingress, and GHCR image builds are no longer used.

Supabase remains the persistent backend. Schema migrations are tracked in `supabase/migrations/`;
apply them separately before deploying code that requires a schema change.
