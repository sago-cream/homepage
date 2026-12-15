import { ApiError } from '@/server/apiError';
import type { AuthenticatedRequest } from '@/server/auth';
import type { Keybind } from '@/utils/keybinds';
import { validateKeybindPayload } from '@/utils/keybinds';

export async function getUserKeybinds({
    client,
    userId,
}: AuthenticatedRequest): Promise<readonly Keybind[]> {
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
    return keybinds;
}
