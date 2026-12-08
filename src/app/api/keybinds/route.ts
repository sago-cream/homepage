import { ApiError, createApiErrorResponse } from '@/server/apiError';
import { requireAuthenticatedRequest } from '@/server/auth';
import type { Json } from '@/types/database';
import { validateKeybindPayload } from '@/utils/keybinds';

const headers = { 'Cache-Control': 'private, no-store' };

async function authenticate(request: Request) {
    const auth = await requireAuthenticatedRequest();
    // Protect a queued save or load from being applied to a newly signed-in account.
    if (new URL(request.url).searchParams.get('account') !== auth.userId) {
        throw new ApiError('Account has changed.', 409);
    }
    return auth;
}

export const GET = async (request: Request): Promise<Response> => {
    try {
        const { client, userId } = await authenticate(request);
        const { data, error } = await client
            .from('user_keybinds')
            .select('keybinds')
            .eq('user_id', userId)
            .maybeSingle();
        if (error) {
            throw new ApiError('Keybinds could not be loaded.', 502);
        }
        const keybinds = validateKeybindPayload(data?.keybinds ?? []);
        if (!keybinds) {
            throw new ApiError('Keybind data is invalid.', 502);
        }
        return Response.json({ keybinds }, { headers });
    } catch (error) {
        return createApiErrorResponse(error);
    }
};

export const PUT = async (request: Request): Promise<Response> => {
    try {
        const { client, userId } = await authenticate(request);
        const value: unknown = await request.json().catch(() => undefined);
        const keybinds = validateKeybindPayload(value);
        if (!keybinds) {
            throw new ApiError('Keybind payload is invalid.', 400);
        }
        const { error } = await client.from('user_keybinds').upsert(
            {
                user_id: userId,
                keybinds: keybinds as unknown as Json,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
        );
        if (error) {
            throw new ApiError('Keybinds could not be saved.', 502);
        }
        return Response.json({ keybinds }, { headers });
    } catch (error) {
        return createApiErrorResponse(error);
    }
};
