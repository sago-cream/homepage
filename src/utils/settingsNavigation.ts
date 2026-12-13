export const settingsSectionPaths = {
    content: '/settings/bookmarks',
    quickLaunch: '/settings/quick-launch',
    keybinds: '/settings/keybinds',
    appearance: '/settings/appearance',
    preferences: '/settings/preferences',
} as const;

export type SettingsSectionId = keyof typeof settingsSectionPaths;

export const getSettingsSection = (
    pathname: string
): SettingsSectionId | undefined =>
    (Object.keys(settingsSectionPaths) as SettingsSectionId[]).find(
        (section) => settingsSectionPaths[section] === pathname
    );

// Next synchronizes usePathname and useSearchParams with native history writes. The settings routes
// render no page content outside the shared layout.
export const navigateSettings = (href: string, replace = false): void => {
    const { pathname, search, hash } = globalThis.location;
    if (href === pathname + search + hash) {
        return;
    }
    if (replace) {
        globalThis.history.replaceState({}, '', href);
    } else {
        globalThis.history.pushState({}, '', href);
    }
};
