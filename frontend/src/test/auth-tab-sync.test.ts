import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '@prepmitra/shared';
import type { AuthSession } from '@prepmitra/shared';
import { syncAuthFromOtherTab, useAuthStore } from '@/store/authStore';

const session = (id: string, role: 'user' | 'admin', accessToken = `access-${id}`): AuthSession =>
  ({
    user: { id, name: id, phone: '9876543210', preferredLanguage: 'en', role, createdAt: '2026-01-01T00:00:00Z', onboardingComplete: true },
    tokens: { accessToken, refreshToken: `refresh-${id}`, expiresAt: '2030-01-01T00:00:00Z' },
    isNewUser: false,
  }) as AuthSession;

const stored = (s: AuthSession | null) => JSON.stringify({ state: { session: s, pending: null }, version: 0 });

describe('auth stays in step across browser tabs', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ session: session('admin-1', 'admin'), pending: null });
  });

  it('reloads when another tab logs in as a different account', () => {
    const reload = vi.fn();
    syncAuthFromOtherTab({ key: STORAGE_KEYS.auth, newValue: stored(session('demo-1', 'user')) }, reload);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('reloads when another tab logs out or storage is cleared', () => {
    const reload = vi.fn();
    syncAuthFromOtherTab({ key: STORAGE_KEYS.auth, newValue: stored(null) }, reload);
    syncAuthFromOtherTab({ key: null, newValue: null }, reload);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('picks up a refreshed token for the same account without reloading', async () => {
    const reload = vi.fn();
    const refreshed = session('admin-1', 'admin', 'access-rotated');
    localStorage.setItem(STORAGE_KEYS.auth, stored(refreshed));
    syncAuthFromOtherTab({ key: STORAGE_KEYS.auth, newValue: stored(refreshed) }, reload);
    await vi.waitFor(() => expect(useAuthStore.getState().session?.tokens.accessToken).toBe('access-rotated'));
    expect(reload).not.toHaveBeenCalled();
  });

  it('ignores changes to other storage keys', () => {
    const reload = vi.fn();
    syncAuthFromOtherTab({ key: 'something-else', newValue: '{}' }, reload);
    expect(reload).not.toHaveBeenCalled();
  });
});
