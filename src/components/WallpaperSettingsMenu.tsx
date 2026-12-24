import React from 'react';

import { useHomepageAuth } from '@/auth/AuthProvider';
import type { BookmarkControls } from '@/hooks/useBookmarks';
import { useWallpaper } from '@/hooks/useWallpaper';
import { SettingsMenu } from './SettingsMenu';

interface WallpaperSettingsMenuProps {
    bookmarkControls: BookmarkControls;
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
}

export const WallpaperSettingsMenu: React.FC<WallpaperSettingsMenuProps> = ({
    isOpen,
    bookmarkControls,
    onOpenChange,
}) => {
    const wallpaperControls = useWallpaper();
    const { openSignIn } = useHomepageAuth();

    return (
        <SettingsMenu
            bookmarkControls={bookmarkControls}
            isOpen={isOpen}
            onOpenChange={onOpenChange}
            wallpaperControls={wallpaperControls}
            onSignIn={openSignIn}
        />
    );
};
