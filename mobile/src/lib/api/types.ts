export interface ApiEnvelope<T> {
  success: true;
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  path: string;
}

export interface ApiErrorPayload {
  statusCode?: number;
  message?: string | string[];
  path?: string;
  timestamp?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user: Pick<UserProfile, 'id' | 'email'>;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest extends LoginRequest {}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}
