import { API_BASE_URL } from '@/lib/env';
import { authProvider } from '@/lib/auth';

export class ApiError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
  }
}

interface RequestOptions {
  readonly method?: string;
  readonly body?: unknown;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const session = await authProvider.loadSession();
  const token = session?.token ?? '';
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  const data = text.length > 0 ? (JSON.parse(text) as unknown) : null;
  if (!response.ok) {
    const message =
      data !== null && typeof data === 'object' && 'message' in data
        ? String(data.message)
        : `Request failed with ${response.status}`;
    throw new ApiError(response.status, message);
  }
  return data as T;
}
