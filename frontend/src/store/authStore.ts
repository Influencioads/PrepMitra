import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthSession, User } from '@prepmitra/shared';
import { STORAGE_KEYS } from '@prepmitra/shared';
import { demoStorage } from './storage';
import toast from 'react-hot-toast';
import { setAuthHandlers } from '@/services/http';
import { translate } from '@/i18n';
import { authMessages } from '@/i18n/messages/auth';

export interface PendingOtp {
  phone: string;
  requestId: string;
  purpose: 'login' | 'signup' | 'recovery';
  signup?: { name: string; email?: string };
  demoCode?: string;
  redirectTo?: string;
}

interface AuthState {
  session: AuthSession | null;
  pending: PendingOtp | null;
  setPending: (p: PendingOtp | null) => void;
  signIn: (session: AuthSession) => void;
  updateUser: (patch: Partial<User>) => void;
  signOut: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      session: null,
      pending: null,
      setPending: (pending) => set({ pending }),
      signIn: (session) => set({ session, pending: null }),
      updateUser: (patch) =>
        set((s) => (s.session ? { session: { ...s.session, user: { ...s.session.user, ...patch } } } : s)),
      signOut: () => set({ session: null, pending: null }),
    }),
    { name: STORAGE_KEYS.auth, storage: demoStorage },
  ),
);

// Rotated tokens from the HTTP client are saved here; an expired refresh token signs the user out.
setAuthHandlers({
  refreshed: (tokens) =>
    useAuthStore.setState((s) => (s.session ? { session: { ...s.session, tokens } } : s)),
  // Refresh token no longer valid: sign out and say why. RequireAuth then sends the user to
  // /login?redirect=<current page>, so they come back to the same screen after logging in.
  expired: () => {
    if (!useAuthStore.getState().session) return;
    useAuthStore.getState().signOut();
    toast.error(translate(authMessages, 'sessionExpired'), { id: 'session-expired' });
  },
});

/** User id inside a persisted auth value (null when logged out or unreadable). */
const storedUserId = (raw: string | null): string | null => {
  if (!raw) return null;
  try {
    return (JSON.parse(raw) as { state?: { session?: { user?: { id?: string } } | null } }).state?.session?.user?.id ?? null;
  } catch {
    return null;
  }
};

/**
 * Keeps every open tab on the same account. The login lives in localStorage, shared by all tabs, while each tab
 * also holds the user in memory. A login or logout in another tab reloads this one, so it never shows one account
 * while sending another account's token; a token refresh for the same account is picked up quietly, so this tab
 * does not later write back a rotated (revoked) refresh token.
 */
export function syncAuthFromOtherTab(e: Pick<StorageEvent, 'key' | 'newValue'>, reload = () => window.location.reload()) {
  if (e.key !== null && e.key !== STORAGE_KEYS.auth) return;
  const current = useAuthStore.getState().session?.user.id ?? null;
  const next = e.key === null ? null : storedUserId(e.newValue);
  if (next !== current) reload();
  else if (next) void useAuthStore.persist.rehydrate();
}

if (typeof window !== 'undefined') window.addEventListener('storage', (e) => syncAuthFromOtherTab(e));

export const useCurrentUser = () => useAuthStore((s) => s.session?.user ?? null);
export const useIsAuthenticated = () => useAuthStore((s) => !!s.session);
