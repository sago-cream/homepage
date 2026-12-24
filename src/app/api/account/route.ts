import { createApiErrorResponse } from '@/server/apiError';
import { requireMatchingAccount } from '@/server/auth';
import { getUserBookmarks } from '@/server/bookmarkStore';
import { getUserKeybinds } from '@/server/keybindStore';
import { getUserWallpaper } from '@/server/wallpaperStore';

export const GET = async (request: Request): Promise<Response> => {
    try {
        const auth = await requireMatchingAccount(request);
        const { client, userId } = auth;
        const [bookmarks, wallpaper, keybinds] = await Promise.allSettled([
            getUserBookmarks(client, userId),
            getUserWallpaper(client, userId),
            getUserKeybinds(auth),
        ]);
        return Response.json(
            {
                ...(bookmarks.status === 'fulfilled' ? bookmarks.value : {}),
                wallpaper:
                    wallpaper.status === 'fulfilled'
                        ? wallpaper.value
                        : undefined,
                keybinds:
                    keybinds.status === 'fulfilled'
                        ? keybinds.value
                        : undefined,
                failed: {
                    bookmarks: bookmarks.status === 'rejected',
                    wallpaper: wallpaper.status === 'rejected',
                    keybinds: keybinds.status === 'rejected',
                },
            },
            { headers: { 'Cache-Control': 'private, no-store' } }
        );
    } catch (error) {
        return createApiErrorResponse(error);
    }
};
