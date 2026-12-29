import { useCallback, useEffect, useRef, useState } from 'react';

import { isBrowser } from '@/utils/browserEnv';

export const useHideLinks = (): { hideLinks: boolean } => {
    const ticking = useRef(false);
    const [hideLinks, setHideLinks] = useState(
        () => isBrowser() && globalThis.scrollY !== 0
    );

    const onScroll = useCallback(() => {
        if (!ticking.current) {
            globalThis.requestAnimationFrame(() => {
                setHideLinks(globalThis.scrollY !== 0);
                ticking.current = false;
            });
            ticking.current = true;
        }
    }, []);

    useEffect(() => {
        globalThis.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            globalThis.removeEventListener('scroll', onScroll);
        };
    }, [onScroll]);

    return { hideLinks };
};
