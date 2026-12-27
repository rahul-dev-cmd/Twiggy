import type { AuthSuccessResponse, City, PublicUser } from '@twiggy/shared';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

const AUTH_TOKEN_KEY = 'twiggy_auth_token';

export type AuthIntent = 'login' | 'signup' | 'forgot';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface SignupPayload {
  name: string;
  email: string;
  password: string;
  city: City;
}

export interface ApiErrorBody {
  error?: string;
  message?: string;
  code?: string;
  issues?: Array<{ path?: string; message?: string }>;
}

export type AuthResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: 'error' | 'unavailable'; message: string; code?: string };

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // Ignore storage quota or private-browsing write errors.
  }
}

export function clearStoredToken(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}

async function readJsonSafe<T>(response: Response): Promise<T | null> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function extractErrorMessage(body: ApiErrorBody | null, fallback: string): string {
  if (body?.issues && body.issues.length > 0 && body.issues[0]?.message) {
    return body.issues[0].message;
  }
  if (typeof body?.error === 'string' && body.error.trim().length > 0) {
    return body.error;
  }
  if (typeof body?.message === 'string' && body.message.trim().length > 0) {
    return body.message;
  }
  return fallback;
}

async function postJson<T>(
  path: string,
  payload: unknown,
  options?: { unavailableMessage?: string; bearerToken?: string | null },
): Promise<AuthResult<T>> {
  const url = `${API_BASE_URL}${path}`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(options?.bearerToken ? { Authorization: `Bearer ${options.bearerToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const data = await readJsonSafe<T>(response);
      if (data === null) {
        return {
          ok: false,
          kind: 'error',
          message: 'Unexpected response from the server. Please try again.',
        };
      }
      return { ok: true, data };
    }

    if ((response.status === 404 || response.status === 501) && options?.unavailableMessage) {
      return {
        ok: false,
        kind: 'unavailable',
        message: options.unavailableMessage,
      };
    }

    const body = await readJsonSafe<ApiErrorBody>(response);
    return {
      ok: false,
      kind: 'error',
      code: body?.code,
      message: extractErrorMessage(
        body,
        'Request failed. Please check your details and try again.',
      ),
    };
  } catch {
    return {
      ok: false,
      kind: 'error',
      message: 'Could not reach the Twiggy server. Please check your connection and try again.',
    };
  }
}

export async function login(payload: LoginPayload): Promise<AuthResult<AuthSuccessResponse>> {
  const result = await postJson<AuthSuccessResponse>('/api/auth/login', {
    email: payload.email.trim(),
    password: payload.password,
  });
  if (result.ok) {
    setStoredToken(result.data.token);
  }
  return result;
}

export async function signup(payload: SignupPayload): Promise<AuthResult<AuthSuccessResponse>> {
  // Backend SignupSchema is .strict(): send only { name, email, password, city }.
  const result = await postJson<AuthSuccessResponse>('/api/auth/signup', {
    name: payload.name.trim(),
    email: payload.email.trim(),
    password: payload.password,
    city: payload.city,
  });
  if (result.ok) {
    setStoredToken(result.data.token);
  }
  return result;
}

export async function logout(): Promise<AuthResult<null>> {
  const token = getStoredToken();
  clearStoredToken();
  if (!token) {
    return { ok: true, data: null };
  }
  try {
    const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (response.ok || response.status === 401) {
      return { ok: true, data: null };
    }
    const body = await readJsonSafe<ApiErrorBody>(response);
    return {
      ok: false,
      kind: 'error',
      code: body?.code,
      message: extractErrorMessage(body, 'Could not complete sign out.'),
    };
  } catch {
    return {
      ok: false,
      kind: 'error',
      message: 'Signed out locally, but could not reach the Twiggy server.',
    };
  }
}

export async function getMe(): Promise<AuthResult<PublicUser>> {
  const token = getStoredToken();
  if (!token) {
    return { ok: false, kind: 'error', code: 'UNAUTHORIZED', message: 'Not signed in.' };
  }
  try {
    const response = await fetch(`${API_BASE_URL}/api/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (response.ok) {
      const data = await readJsonSafe<PublicUser>(response);
      if (!data) {
        return { ok: false, kind: 'error', message: 'Unexpected profile response.' };
      }
      return { ok: true, data };
    }
    const body = await readJsonSafe<ApiErrorBody>(response);
    return {
      ok: false,
      kind: 'error',
      code: body?.code,
      message: extractErrorMessage(body, 'Could not load your profile.'),
    };
  } catch {
    return {
      ok: false,
      kind: 'error',
      message: 'Could not reach the Twiggy server.',
    };
  }
}

export async function requestPasswordReset(
  email: string,
): Promise<AuthResult<{ message?: string }>> {
  return postJson<{ message?: string }>(
    '/api/auth/forgot-password',
    { email: email.trim() },
    {
      unavailableMessage:
        'Password reset is not available yet. Please try again later or create a new account.',
    },
  );
}

export async function initiateGoogleOAuth(
  intent: AuthIntent,
): Promise<AuthResult<{ redirectUrl?: string }>> {
  const url = `${API_BASE_URL}/api/auth/google?intent=${encodeURIComponent(intent)}`;
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (response.ok) {
      const data = await readJsonSafe<{ redirectUrl?: string }>(response);
      if (data?.redirectUrl && typeof window !== 'undefined') {
        window.location.assign(data.redirectUrl);
        return { ok: true, data };
      }
      return {
        ok: false,
        kind: 'unavailable',
        message: 'Google sign-in is not configured yet. Please continue with email and password.',
      };
    }

    if (response.status === 404 || response.status === 501) {
      return {
        ok: false,
        kind: 'unavailable',
        message: 'Google sign-in is not available yet. Please continue with email and password.',
      };
    }

    const body = await readJsonSafe<ApiErrorBody>(response);
    return {
      ok: false,
      kind: 'error',
      code: body?.code,
      message: extractErrorMessage(body, 'Google sign-in could not be started. Please try again.'),
    };
  } catch {
    return {
      ok: false,
      kind: 'error',
      message: 'Could not reach the Twiggy server. Please check your connection and try again.',
    };
  }
}
