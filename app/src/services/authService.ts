import type { AuthSession, User } from '@prepmitra/shared';
import { API_ENDPOINTS, DEMO_OTP, DEMO_USER, toMe, toMePatch } from '@prepmitra/shared';
import type { Json } from '@prepmitra/shared';
import { useAuthStore } from '@/store/authStore';
import { http } from './http';
import { USE_MOCK, delay, mockError } from './mock';
import {
  getAuth, signInWithPhoneNumber, signOut as firebaseSignOut, type ConfirmationResult,
} from '@react-native-firebase/auth';

/** Pending Firebase SMS requests, by request id (the confirm step needs the object Firebase returned). */
const confirmations = new Map<string, ConfirmationResult>();

/** Firebase error codes → messages a student understands. */
function firebaseError(e: unknown) {
  const code = (e as { code?: string })?.code ?? '';
  const known: Record<string, [number, string, string]> = {
    'auth/invalid-verification-code': [400, 'OTP_INVALID', 'That code is incorrect. Check the SMS and try again.'],
    'auth/code-expired': [400, 'OTP_EXPIRED', 'This code has expired. Tap Resend to get a new one.'],
    'auth/session-expired': [400, 'OTP_EXPIRED', 'This code has expired. Tap Resend to get a new one.'],
    'auth/invalid-phone-number': [400, 'PHONE_INVALID', 'Enter a valid 10-digit mobile number.'],
    'auth/too-many-requests': [429, 'TOO_MANY_REQUESTS', 'Too many tries. Please wait a few minutes and try again.'],
    'auth/quota-exceeded': [429, 'TOO_MANY_REQUESTS', 'We cannot send more codes right now. Please try again later.'],
    'auth/network-request-failed': [0, 'NETWORK', 'No internet connection. Check it and try again.'],
  };
  const hit = known[code];
  return hit ? mockError(...hit) : mockError(500, 'OTP_FAILED', 'Could not send or check the code. Please try again.');
}

/** Firebase ID token → backend session (POST /v1/auth/session), the same as the website. */
async function exchangeFirebaseToken(idToken: string, signup?: { name: string; email?: string }): Promise<AuthSession> {
  const { data } = await http.post(API_ENDPOINTS.authSession, { id_token: idToken }, { headers: { Authorization: `Bearer ${idToken}` } });
  return backendSession(data, signup);
}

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
  /** Firebase sends the SMS (demo numbers are Firebase test numbers: no SMS, fixed code). */
  async sendOtp(req: OtpRequest): Promise<OtpRequestResult> {
    if (!USE_MOCK) {
      try {
        const confirmation = await signInWithPhoneNumber(getAuth(), `+91${req.phone}`);
        const requestId = `fb-${req.phone}-${Date.now()}`;
        confirmations.set(requestId, confirmation);
        return { requestId, expiresInSec: 60 };
      } catch (e) {
        throw firebaseError(e);
      }
    }
    await delay(600);
    return { requestId: `otp-${req.phone}-${Date.now()}`, expiresInSec: 120, demoCode: DEMO_OTP };
  },

  /** Firebase checks the code, then the backend turns the Firebase login into a session (account made on first login). */
  async verifyOtp(input: VerifyOtpInput): Promise<AuthSession> {
    if (!USE_MOCK) {
      const confirmation = confirmations.get(input.requestId);
      const auth = getAuth();
      let idToken: string;
      try {
        if (confirmation) {
          const cred = await confirmation.confirm(input.otp);
          const user = cred?.user ?? auth.currentUser;
          if (!user) throw mockError(400, 'OTP_INVALID', 'That code is incorrect. Check the SMS and try again.');
          idToken = await user.getIdToken();
        } else if (auth.currentUser?.phoneNumber === `+91${input.phone}`) {
          // Android verified the SMS by itself already.
          idToken = await auth.currentUser.getIdToken();
        } else {
          throw mockError(400, 'OTP_EXPIRED', 'This code has expired. Tap Resend to get a new one.');
        }
      } catch (e) {
        throw (e as { status?: number }).status !== undefined ? e : firebaseError(e);
      }
      confirmations.delete(input.requestId);
      const session = await exchangeFirebaseToken(idToken, input.signup);
      // The app uses the backend session from here on.
      await firebaseSignOut(auth).catch(() => undefined);
      return session;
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
