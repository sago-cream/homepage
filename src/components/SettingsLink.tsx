import type { ComponentPropsWithoutRef, ReactElement } from 'react';

import { navigateSettings } from '@/utils/settingsNavigation';

// Settings lives in the persistent home layout. Keep real links for new tabs and pre-hydration
// navigation, but don't fetch an empty route for local clicks.
export const SettingsLink = ({
    onClick,
    ...props
}: ComponentPropsWithoutRef<'a'>): ReactElement => (
    <a
        {...props}
        onClick={(event) => {
            onClick?.(event);
            if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.currentTarget.target ||
                event.currentTarget.hasAttribute('download')
            ) {
                return;
            }
            event.preventDefault();
            const { pathname, search, hash } = event.currentTarget;
            navigateSettings(pathname + search + hash);
        }}
    />
);
