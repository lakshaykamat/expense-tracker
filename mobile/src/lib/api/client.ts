import { ApiError, SessionExpiredError } from '@/lib/api/errors';
import { getApiBaseUrl } from '@/lib/api/config';
import type {
  ApiErrorPayload,
  AuthResponse,
  AuthTokens,
  LoginRequest,
  RegisterRequest,
  UserProfile,
} from '@/lib/api/types';
import { tokenStorage } from '@/lib/auth/token-storage';

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  authenticated?: boolean;
}

const REQUEST_TIMEOUT_MS = 30_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseAuthResponse(payload: unknown): AuthResponse {
  const data = responseData<unknown>(payload);
  if (!isRecord(data) || !isRecord(data.user)) {
    throw new ApiError('The server returned an invalid authentication response.');
  }

  const { access_token, refresh_token, user } = data;
  if (
    typeof access_token !== 'string' ||
    access_token.length === 0 ||
    typeof refresh_token !== 'string' ||
    refresh_token.length === 0 ||
    typeof user.id !== 'string' ||
    typeof user.email !== 'string'
  ) {
    throw new ApiError('The server returned an invalid authentication response.');
  }

  return { access_token, refresh_token, user: { id: user.id, email: user.email } };
}

function responseData<T>(payload: unknown): T {
  if (isRecord(payload) && payload.success === true && 'data' in payload) {
    return payload.data as T;
  }
  return payload as T;
}

function errorMessage(payload: unknown, fallback: string): string {
  if (!isRecord(payload)) return fallback;

  const message = (payload as ApiErrorPayload).message;
  if (Array.isArray(message)) return message.join('\n');
  if (typeof message === 'string' && message.trim()) return message;
  return fallback;
}

class ApiClient {
  private refreshPromise: Promise<AuthTokens> | null = null;
  private sessionExpiredHandler: (() => void) | null = null;

  setSessionExpiredHandler(handler: (() => void) | null): void {
    this.sessionExpiredHandler = handler;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>(path, { authenticated: true });
  }

  post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, { method: 'POST', body, authenticated: true });
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, { method: 'PATCH', body, authenticated: true });
  }

  delete<T = void>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, { method: 'DELETE', body, authenticated: true });
  }

  async exportCsv(): Promise<string> {
    return this.requestCsv(false);
  }

  private async requestCsv(hasRetried: boolean): Promise<string> {
    const tokens = await tokenStorage.read();
    if (!tokens?.accessToken) return this.expireSession();

    const response = await this.fetchResponse('/users/export/csv', {
      method: 'GET',
      headers: { Accept: 'text/csv', Authorization: `Bearer ${tokens.accessToken}` },
    });

    if (response.status === 401) {
      if (hasRetried) return this.expireSession();
      await this.refreshTokens();
      return this.requestCsv(true);
    }
    if (!response.ok) {
      const payload = await this.readPayload(response);
      throw new ApiError(errorMessage(payload, `CSV export failed (${response.status}).`), response.status);
    }

    return response.text();
  }

  async login(credentials: LoginRequest): Promise<AuthResponse> {
    const response = await this.request<unknown>('/auth/login', {
      method: 'POST',
      body: credentials,
    });
    return parseAuthResponse(response);
  }

  async register(credentials: RegisterRequest): Promise<AuthResponse> {
    const response = await this.request<unknown>('/auth/register', {
      method: 'POST',
      body: credentials,
    });
    return parseAuthResponse(response);
  }

  async getProfile(): Promise<UserProfile> {
    const profile = await this.request<unknown>('/auth/me', { authenticated: true });
    if (!isRecord(profile) || typeof profile.id !== 'string' || typeof profile.email !== 'string') {
      throw new ApiError('The server returned an invalid profile response.');
    }

    return {
      id: profile.id,
      email: profile.email,
      ...(typeof profile.createdAt === 'string' ? { createdAt: profile.createdAt } : {}),
      ...(typeof profile.lastLoginAt === 'string' ? { lastLoginAt: profile.lastLoginAt } : {}),
    };
  }

  async saveTokens(response: AuthResponse): Promise<AuthTokens> {
    const tokens = {
      accessToken: response.access_token,
      refreshToken: response.refresh_token,
    };
    await tokenStorage.write(tokens);
    return tokens;
  }

  async logout(): Promise<void> {
    // The server has no logout endpoint. Remove local credentials immediately.
    await tokenStorage.clear();
  }

  private async request<T>(
    path: string,
    options: RequestOptions = {},
    hasRetried = false,
    accessTokenOverride?: string,
  ): Promise<T> {
    const authenticated = options.authenticated === true;
    const storedTokens = authenticated && !accessTokenOverride
      ? await tokenStorage.read()
      : null;
    const accessToken = accessTokenOverride ?? storedTokens?.accessToken;

    if (authenticated && !accessToken) {
      return this.expireSession();
    }

    const response = await this.fetchResponse(path, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });

    if (response.status === 401 && authenticated) {
      if (hasRetried) return this.expireSession();
      const refreshedTokens = await this.refreshTokens();
      return this.request<T>(path, options, true, refreshedTokens.accessToken);
    }

    const payload = await this.readPayload(response);
    if (!response.ok) {
      throw new ApiError(
        errorMessage(payload, `Request failed (${response.status}).`),
        response.status,
      );
    }

    return responseData<T>(payload);
  }

  private async refreshTokens(): Promise<AuthTokens> {
    if (this.refreshPromise) return this.refreshPromise;

    const refreshPromise = this.performRefresh();
    this.refreshPromise = refreshPromise;
    try {
      return await refreshPromise;
    } finally {
      if (this.refreshPromise === refreshPromise) this.refreshPromise = null;
    }
  }

  private async performRefresh(): Promise<AuthTokens> {
    const currentTokens = await tokenStorage.read();
    if (!currentTokens?.refreshToken) {
      return this.expireSession();
    }

    const response = await this.fetchResponse('/auth/refresh', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: currentTokens.refreshToken }),
    });

    const payload = await this.readPayload(response);
    if (response.status === 401 || response.status === 403) {
      return this.expireSession();
    }
    if (!response.ok) {
      throw new ApiError(errorMessage(payload, `Token refresh failed (${response.status}).`), response.status);
    }

    const authResponse = parseAuthResponse(payload);
    return this.saveTokens(authResponse);
  }

  private async expireSession<T>(): Promise<T> {
    await tokenStorage.clear().catch(() => undefined);
    this.sessionExpiredHandler?.();
    throw new SessionExpiredError();
  }

  private async fetchResponse(path: string, init: RequestInit): Promise<Response> {
    const baseUrl = getApiBaseUrl();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      return await fetch(`${baseUrl}${path}`, { ...init, signal: controller.signal });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiError('Request timed out. Check your connection and try again.');
      }
      throw new ApiError('Unable to connect to the server. Check your connection and try again.');
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readPayload(response: Response): Promise<unknown> {
    if (response.status === 204) return null;

    const text = await response.text();
    if (!text) return null;

    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ApiError('The server returned an unreadable response.', response.status);
    }
  }
}

export const apiClient = new ApiClient();
