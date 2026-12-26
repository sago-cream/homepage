/* eslint-disable @typescript-eslint/promise-function-async -- Controlled promises exercise asynchronous account transitions. */
import { act } from 'react';
import { expect, test } from 'bun:test';
// eslint-disable-next-line import-x/no-extraneous-dependencies -- DOM runtime is used only by tests.
import { Window } from 'happy-dom';
import { createRoot } from 'react-dom/client';

import { useKeybinds } from '@/hooks/useKeybinds';
import { keybindStorageKey } from '@/utils/keybinds';
import type { Keybind } from '@/utils/keybinds';
import { AccountKeybindProvider } from './AccountKeybindProvider';

const binding = (id: string, key: string): Keybind => ({
    id,
    key,
    target: 'command:quick-launch',
});

test('account keybinds synchronize, serialize saves and never switch into guest or another account', async () => {
    const browser = new Window({ url: 'https://example.com' });
    const bindings = {
        window: browser,
        document: browser.document,
        localStorage: browser.localStorage,
        addEventListener: browser.addEventListener.bind(browser),
        removeEventListener: browser.removeEventListener.bind(browser),
        dispatchEvent: browser.dispatchEvent.bind(browser),
        Event: browser.Event,
        IS_REACT_ACT_ENVIRONMENT: true,
    };
    const originals = new Map(
        Object.keys(bindings).map((key) => [
            key,
            Object.getOwnPropertyDescriptor(globalThis, key),
        ])
    );
    for (const [key, value] of Object.entries(bindings)) {
        Object.defineProperty(globalThis, key, { configurable: true, value });
    }
    const guest = binding('guest', 'g');
    const first = binding('first', 'a');
    const second = binding('second', 'b');
    const updated = binding('updated', 'u');
    browser.localStorage.setItem(keybindStorageKey, JSON.stringify([guest]));
    const pending = Promise.withResolvers<Response>();
    const reads = new Map<string, Promise<Response>>();
    const requests: Array<{ account: string; method: string }> = [];
    const originalFetch = globalThis.fetch;
    let delaySave = false;
    globalThis.fetch = ((input: string, init?: RequestInit) => {
        const account =
            new URL(input, 'https://example.com').searchParams.get('account') ??
            '';
        requests.push({ account, method: init?.method ?? 'GET' });
        if (init?.method === 'PUT') {
            if (delaySave) {
                return pending.promise;
            }
            return Promise.resolve(
                Response.json({
                    keybinds: JSON.parse(
                        typeof init.body === 'string' ? init.body : '[]'
                    ),
                })
            );
        }
        const read = reads.get(account);
        if (read) {
            return read;
        }
        return Promise.resolve(
            Response.json({ keybinds: [account === 'a' ? first : second] })
        );
    }) as typeof fetch;
    let controls!: ReturnType<typeof useKeybinds>;
    const Consumer = () => {
        controls = useKeybinds();
        return <input defaultValue='search query' />;
    };
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const show = async (accountId?: string, isLoaded = true) => {
        await act(async () => {
            root.render(
                <AccountKeybindProvider
                    accountId={accountId}
                    isLoaded={isLoaded}
                >
                    <Consumer />
                </AccountKeybindProvider>
            );
            await Promise.resolve();
        });
    };
    try {
        await show(undefined, false);
        expect(controls.keybinds).toEqual([]);
        expect(controls.canEdit).toBe(false);
        const input = container.querySelector('input');
        if (!input) {
            throw new Error('Missing consumer input');
        }
        input.focus();
        await show();
        expect(controls.keybinds).toEqual([guest]);
        expect(document.activeElement === input).toBe(true);

        await show('a');
        expect(document.activeElement === input).toBe(true);
        expect(controls.keybinds).toEqual([first]);
        expect(controls.browserKeybinds).toEqual([guest]);
        await act(async () => {
            expect(controls.saveKeybinds([updated])).toBe(true);
            await Promise.resolve();
        });
        expect(controls.keybinds).toEqual([updated]);
        expect(
            JSON.parse(
                browser.localStorage.getItem('homepage.keybinds.user.a') ?? '[]'
            )
        ).toEqual([updated]);
        expect(
            JSON.parse(browser.localStorage.getItem(keybindStorageKey) ?? '[]')
        ).toEqual([guest]);

        const accountKey = 'homepage.keybinds.user.a';
        const stale = Promise.withResolvers<Response>();
        reads.set('a', stale.promise);
        browser.dispatchEvent(new browser.Event('focus'));
        reads.delete('a');
        await act(async () => {
            browser.localStorage.setItem(accountKey, JSON.stringify([second]));
            browser.dispatchEvent(
                new browser.StorageEvent('storage', {
                    key: accountKey,
                    newValue: JSON.stringify([second]),
                })
            );
            stale.resolve(Response.json({ keybinds: [first] }));
            await Promise.resolve();
        });
        expect(controls.keybinds).toEqual([second]);
        expect(
            JSON.parse(browser.localStorage.getItem(accountKey) ?? '[]')
        ).toEqual([second]);

        const older = Promise.withResolvers<Response>();
        reads.set('a', older.promise);
        browser.dispatchEvent(new browser.Event('focus'));
        reads.delete('a');
        await act(async () => {
            browser.dispatchEvent(new browser.Event('focus'));
            await Promise.resolve();
        });
        expect(controls.keybinds).toEqual([first]);
        await act(async () => {
            older.resolve(Response.json({ keybinds: [updated] }));
            await Promise.resolve();
        });
        expect(controls.keybinds).toEqual([first]);
        expect(
            JSON.parse(browser.localStorage.getItem(accountKey) ?? '[]')
        ).toEqual([first]);

        delaySave = true;
        await act(async () => {
            controls.saveKeybinds([first]);
            controls.saveKeybinds([updated]);
            await Promise.resolve();
        });
        await show('b');
        expect(document.activeElement === input).toBe(true);
        expect(controls.keybinds).toEqual([second]);
        await act(async () => {
            pending.resolve(Response.json({ keybinds: [first] }));
            await Promise.resolve();
        });
        expect(controls.keybinds).toEqual([second]);
        expect(
            requests.filter(
                (request) => request.account === 'a' && request.method === 'PUT'
            )
        ).toHaveLength(2);
        await show();
        expect(document.activeElement === input).toBe(true);
        expect(controls.keybinds).toEqual([guest]);
        delaySave = false;
        const checkPendingEdit = async (account: string) => {
            const key = `homepage.keybinds.user.${account}`;
            browser.localStorage.setItem(key, JSON.stringify([first]));
            const load = Promise.withResolvers<Response>();
            reads.set(account, load.promise);
            const writes = () =>
                requests.filter(
                    (request) =>
                        request.account === account && request.method === 'PUT'
                );
            await show(account);
            expect(controls.canEdit).toBe(true);
            expect(controls.isLoading).toBe(false);
            expect(controls.keybinds).toEqual([first]);
            await act(async () => {
                controls.saveKeybinds([second]);
                controls.saveKeybinds([updated]);
                await Promise.resolve();
            });
            expect(controls.keybinds).toEqual([updated]);
            expect(writes()).toHaveLength(0);
            const changed = account === 'remote' || account === 'local';
            await act(async () => {
                load.resolve(
                    account === 'offline'
                        ? new Response('', { status: 503 })
                        : Response.json({
                              keybinds: [changed ? second : first],
                          })
                );
                await Promise.resolve();
            });
            expect(controls.keybinds).toEqual([updated]);
            if (account === 'offline') {
                expect(controls.syncError).toBe(true);
                expect(writes()).toHaveLength(0);
                reads.set(
                    account,
                    Promise.resolve(Response.json({ keybinds: [first] }))
                );
                await act(async () => {
                    controls.retry?.();
                    await Promise.resolve();
                });
            }
            if (changed) {
                expect(writes()).toHaveLength(0);
                expect(controls.resolveConflict).toBeDefined();
                await act(async () => {
                    controls.resolveConflict?.(account === 'local');
                    await Promise.resolve();
                });
            }
            expect(controls.resolveConflict).toBeUndefined();
            expect(writes()).toHaveLength(account === 'remote' ? 0 : 1);
            const expected = account === 'remote' ? second : updated;
            expect(controls.keybinds).toEqual([expected]);
            expect(
                JSON.parse(browser.localStorage.getItem(key) ?? '[]')
            ).toEqual([expected]);
        };
        await checkPendingEdit('warm');
        await checkPendingEdit('remote');
        await checkPendingEdit('local');
        await checkPendingEdit('offline');
    } finally {
        await act(async () => {
            root.unmount();
            await Promise.resolve();
        });
        container.remove();
        globalThis.fetch = originalFetch;
        await browser.happyDOM.close();
        for (const [key, descriptor] of originals) {
            if (descriptor) {
                Object.defineProperty(globalThis, key, descriptor);
            } else {
                Reflect.deleteProperty(globalThis, key);
            }
        }
    }
});
