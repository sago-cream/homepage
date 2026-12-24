'use client';

import { Main } from '@/components/Main';
import { LocationContext, useTaiwanLocation } from '@/hooks/useTaiwanLocation';
import { WallpaperProvider } from '@/hooks/useWallpaper';

interface HomePageClientProps {
    isSupabaseEnabled: boolean;
}

export const HomePageClient: React.FC<HomePageClientProps> = ({
    isSupabaseEnabled,
}) => {
    const location = useTaiwanLocation();
    const content = (
        <LocationContext.Provider value={location}>
            <Main isSupabaseEnabled={isSupabaseEnabled} />
        </LocationContext.Provider>
    );

    return isSupabaseEnabled ? (
        <WallpaperProvider>{content}</WallpaperProvider>
    ) : (
        content
    );
};
