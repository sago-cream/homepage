import { useCallback, useEffect } from 'react';
import { usePathname } from 'next/navigation';

import type { BookmarkControls } from '@/hooks/useBookmarks';
import { useHydrated } from '@/hooks/useHydrated';
import {
    getSettingsSection,
    navigateSettings,
} from '@/utils/settingsNavigation';
import { SettingsMenu } from './SettingsMenu';
import { WallpaperSettingsMenu } from './WallpaperSettingsMenu';

export const RoutedSettings: React.FC<{
    bookmarkControls: BookmarkControls;
    isSupabaseEnabled: boolean;
}> = ({ bookmarkControls, isSupabaseEnabled }) => {
    const pathname = usePathname();
    const isOpen =
        pathname === '/settings' || getSettingsSection(pathname) !== undefined;
    useEffect(() => {
        document.title = isOpen ? 'Settings · Homepage' : 'Homepage';
    }, [isOpen]);
    const hasMounted = useHydrated();
    const onOpenChange = useCallback((nextOpen: boolean) => {
        if (!nextOpen) {
            navigateSettings('/');
        }
    }, []);
    if (!hasMounted) {
        return undefined;
    }
    const props = {
        bookmarkControls,
        isOpen,
        onOpenChange,
    };
    return isSupabaseEnabled ? (
        <WallpaperSettingsMenu {...props} />
    ) : (
        <SettingsMenu {...props} />
    );
};
