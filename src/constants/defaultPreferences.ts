import type { InitialAppPreferences } from '@/types/preferences';
import { defaultLocale } from './i18n';
import { defaultThemeColor, normalAnimationMode } from './theme';

export const defaultInitialAppPreferences: InitialAppPreferences = {
    animationMode: normalAnimationMode,
    locale: defaultLocale,
    themeColor: defaultThemeColor,
    themeMode: 'system',
};
