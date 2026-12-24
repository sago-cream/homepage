import type { WallpaperAsset } from '../../shared/wallpaper';

type Section = 'bookmarks' | 'wallpaper' | 'keybinds';
interface AccountData {
    categories?: unknown;
    trash?: unknown;
    wallpaper?: WallpaperAsset;
    keybinds?: unknown;
    failed?: Partial<Record<Section, boolean>>;
}

const pending = new Map<string, Promise<AccountData>>();

async function fetchAccount(account: string): Promise<AccountData> {
    const response = await fetch(
        `/api/account?${new URLSearchParams({ account })}`,
        {
            cache: 'no-store',
            signal: AbortSignal.timeout(30_000),
        }
    );
    if (!response.ok) {
        throw new Error('Could not load account.');
    }
    return (await response.json()) as AccountData;
}

// Share only in-flight reads, including decoding. Subsequent edits need fresh data.
export async function loadAccount(
    account: string,
    section: Section
): Promise<AccountData> {
    let request = pending.get(account);
    if (!request) {
        request = fetchAccount(account).finally(() => {
            pending.delete(account);
        });
        pending.set(account, request);
    }
    const data = await request;
    if (data.failed?.[section]) {
        throw new Error(`Could not load ${section}.`);
    }
    return data;
}
