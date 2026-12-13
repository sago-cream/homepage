import { useSyncExternalStore } from 'react';

const unsubscribe = () => undefined;
const subscribe = () => unsubscribe;
const client = () => true;
const server = () => false;

// Match the server snapshot during hydration without delaying later client mounts.
export const useHydrated = (): boolean =>
    useSyncExternalStore(subscribe, client, server);
