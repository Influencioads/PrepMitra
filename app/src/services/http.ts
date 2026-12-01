import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiError } from '@prepmitra/shared';
import { toApiErrorBody } from '@prepmitra/shared';
import { useAuthStore } from '@/store/authStore';
import { env } from '@/utils/env';

/**
 * Axios client for the PrepMithra `/v1` backend (the same API the website uses).
 * Requests carry the access token from phone OTP login. An expired access token is
 * refreshed once with the refresh token (POST /v1/auth/refresh) and the request retried;
 * if that fails the user is signed out.
 */
export const http = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: 20_000,
  headers: { 'Content-Type': 'application/json', 'X-Client': 'prepmithra-app' },
});

http.interceptors.request.use((config) => {
  if (config.headers.Authorization) return config;
  const token = useAuthStore.getState().session?.tokens.accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshing: Promise<string | null> | null = null;
function refreshAccessToken(): Promise<string | null> {
  const session = useAuthStore.getState().session;
  const refreshToken = session?.tokens.refreshToken;
  if (!refreshToken) return Promise.resolve(null);
  refreshing ??= axios
    .post(`${env.apiBaseUrl}/v1/auth/refresh`, { refresh_token: refreshToken }, { timeout: 20_000 })
    .then(({ data }) => {
      const current = useAuthStore.getState().session;
      if (!current) return null;
      const tokens = {
        accessToken: data.access_token as string,
        refreshToken: (data.refresh_token as string) ?? refreshToken,
        expiresAt: new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString(),
      };
      useAuthStore.setState({ session: { ...current, tokens } });
      return tokens.accessToken;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

http.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const isAuthCall = config?.url?.startsWith('/v1/auth/');
    if (error.response?.status === 401 && config && !config._retried && !isAuthCall && useAuthStore.getState().session) {
      config._retried = true;
      const token = await refreshAccessToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
        return http(config);
      }
      useAuthStore.getState().signOut();
    }
    // Backend errors arrive as { error: { code, message } } (same reader as the website).
    const body = toApiErrorBody(error.response?.data);
    const apiError: ApiError = {
      status: error.response?.status ?? 0,
      code: body.code ?? (error.code || 'NETWORK_ERROR'),
      message: body.message ?? (error.response ? 'Something went wrong. Please try again.' : 'Unable to reach the server. Check your internet connection and try again.'),
    };
    return Promise.reject(apiError);
  },
);
