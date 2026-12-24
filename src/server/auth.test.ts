/* eslint-disable unicorn/no-null -- Supabase returns null on success. */
import assert from 'node:assert/strict';
import { expect, mock, test } from 'bun:test';

mock.module('server-only', () => ({}));
mock.module('@/lib/supabase/server', () => ({
    createClient: async () =>
        await Promise.resolve({
            auth: {
                getClaims: async () =>
                    await Promise.resolve({
                        data: { claims: { sub: 'current' } },
                        error: null,
                    }),
            },
        }),
}));
const { requireMatchingAccount } = await import('./auth');

const request = (query: string) =>
    new Request(`https://example.org/api/bookmarks${  query}`, {
        method: 'POST',
    });
test('queued writes require the account that owns the current session', async () => {
    const auth = await requireMatchingAccount(request('?account=current'));
    expect(auth.userId).toBe('current');
    await assert.rejects(requireMatchingAccount(request('')), {
        statusCode: 409,
    });
    await assert.rejects(requireMatchingAccount(request('?account=previous')), {
        statusCode: 409,
    });
});
