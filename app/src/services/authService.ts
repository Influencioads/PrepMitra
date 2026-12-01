import type { AuthSession, User } from '@prepmitra/shared';
import { API_ENDPOINTS, DEMO_OTP, DEMO_USER, toMe, toMePatch } from '@prepmitra/shared';
import type { Json } from '@prepmitra/shared';
import { useAuthStore } from '@/store/authStore';
import { http } from './http';
import { USE_MOCK, delay, mockError } from './mock';

export interface OtpRequest {
  phone: string;
  purpose: 'login' | 'signup';
}

export interface OtpRequestResult {
  requestId: string;
  expiresInSec: number;
  /** Only when the backend runs in development (or mock mode): the code it accepts. */
  demoCode?: string;
}

export interface VerifyOtpInput {
  requestId: string;
  phone: string;
  otp: string;
  signup?: { name: string; email?: string };
}

const fakeTokens = () => ({
  accessToken: `demo-access-${Date.now().toString(36)}`,
  refreshToken: `demo-refresh-${Date.now().toString(36)}`,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
});

/** Tokens from POST /v1/auth/otp/verify → session with the profile from GET /v1/me (same as the website). */
async function backendSession(tokens: Json, signup?: { name: string; email?: string }): Promise<AuthSession> {
  const auth = { headers: { Authorization: `Bearer ${tokens.access_token}` } };
  let me = (await http.get(API_ENDPOINTS.me, auth)).data;
  if (signup && !me.name) {
    me = await http.patch(API_ENDPOINTS.me, toMePatch({ user: { name: signup.name, email: signup.email } }), auth).then((r) => r.data, () => me);
  }
  return {
    user: toMe(me).user,
    tokens: {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    },
    isNewUser: !!tokens.is_new_user || !me.profile_complete,
  };
}

export const authService = {
  /** POST /v1/auth/otp/send — the server sends the SMS. */
  async sendOtp(req: OtpRequest): Promise<OtpRequestResult> {
    if (!USE_MOCK) {
      const { data } = await http.post('/v1/auth/otp/send', { phone: req.phone });
      return { requestId: `otp-${req.phone}-${Date.now()}`, expiresInSec: data.expires_in ?? 300, demoCode: data.dev_otp ?? undefined };
    }
    await delay(600);
    return { requestId: `otp-${req.phone}-${Date.now()}`, expiresInSec: 120, demoCode: DEMO_OTP };
  },

  /** POST /v1/auth/otp/verify — creates the account on the first verified login. */
  async verifyOtp(input: VerifyOtpInput): Promise<AuthSession> {
    if (!USE_MOCK) {
      const { data } = await http.post('/v1/auth/otp/verify', { phone: input.phone, code: input.otp });
      return backendSession(data, input.signup);
    }
    await delay(700);
    if (input.otp !== DEMO_OTP) throw mockError(400, 'OTP_INVALID', `That code is incorrect. In demo mode, use ${DEMO_OTP}.`);
    if (input.signup) {
      const user: User = {
        id: `user-${input.phone}`, name: input.signup.name, phone: input.phone, email: input.signup.email || undefined,
        preferredLanguage: 'en', role: 'user', createdAt: new Date().toISOString(), onboardingComplete: false,
      };
      return { user, tokens: fakeTokens(), isNewUser: true };
    }
    return { user: { ...DEMO_USER, phone: input.phone }, tokens: fakeTokens(), isNewUser: false };
  },

  /** Google sign-in needs the Firebase native SDK; the app uses phone OTP for now. */
  async googleSignIn(): Promise<AuthSession> {
    if (!USE_MOCK) throw mockError(501, 'GOOGLE_NOT_CONFIGURED', 'Google sign-in is coming soon. Please use your mobile number.');
    await delay(800);
    return { user: DEMO_USER, tokens: fakeTokens(), isNewUser: false };
  },

  async logout(): Promise<void> {
    if (!USE_MOCK) {
      const refreshToken = useAuthStore.getState().session?.tokens.refreshToken;
      if (refreshToken) await http.post('/v1/auth/logout', { refresh_token: refreshToken }).catch(() => undefined);
      return;
    }
    await delay(200);
  },
};
