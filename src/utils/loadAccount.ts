type Section = 'bookmarks' | 'wallpaper' | 'keybinds';
const pending = new Map<string, Promise<Response>>();

// Share only the initial in-flight read. Edits and conflict checks must always see fresh data, and
// one unmount must not abort another consumer's request.
export async function loadAccount(
    account: string,
    section: Section,
    headers?: HeadersInit
): Promise<Response> {
    let request = pending.get(account);
    if (!request) {
        request = fetch(`/api/account?${new URLSearchParams({ account })}`, {
            cache: 'no-store',
            headers,
            signal: AbortSignal.timeout(30_000),
        }).finally(() => {
            pending.delete(account);
        });
        pending.set(account, request);
    }
    const shared = await request;
    const response = shared.clone();
    if (!response.ok) {
        return response;
    }
    const data = (await response.json()) as {
        failed?: Partial<Record<Section, boolean>>;
    };
    if (data.failed?.[section]) {
        return Response.json(
            { error: `Could not load ${section}.` },
            { status: 502 }
        );
    }
    return Response.json(data);
}
