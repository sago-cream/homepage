import { ApiError, createApiErrorResponse } from '@/server/apiError';
import { requireMatchingAccount } from '@/server/auth';
import { getUserKeybinds } from '@/server/keybindStore';
import type { Json } from '@/types/database';
import { validateKeybindPayload } from '@/utils/keybinds';

const headers = { 'Cache-Control': 'private, no-store' };

export const GET = async (request: Request): Promise<Response> => {
    try {
        const { client, userId } = await requireMatchingAccount(request);
        const keybinds = await getUserKeybinds({ client, userId });
        return Response.json({ keybinds }, { headers });
    } catch (error) {
        return createApiErrorResponse(error);
    }
};

export const PUT = async (request: Request): Promise<Response> => {
    try {
        const { client, userId } = await requireMatchingAccount(request);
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
