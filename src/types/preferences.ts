import type { AppLocale } from '@/constants/i18n';
import type { AnimationMode, ThemeColor, ThemeMode } from '@/constants/theme';

export interface InitialAppPreferences {
    animationMode: AnimationMode;
    locale: AppLocale;
    themeColor: ThemeColor;
    themeMode: ThemeMode;
}
