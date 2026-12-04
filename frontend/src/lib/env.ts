const env = import.meta.env;

export const AUTH_MODE = env.VITE_AUTH_MODE === 'cognito' ? 'cognito' : 'local';
export const API_BASE_URL = env.VITE_API_BASE_URL ?? '/dev';
export const LOCAL_ADMIN_TOKEN = env.VITE_LOCAL_ADMIN_TOKEN ?? 'local-admin-token';
export const COGNITO_USER_POOL_ID = env.VITE_COGNITO_USER_POOL_ID ?? '';
export const COGNITO_CLIENT_ID = env.VITE_COGNITO_CLIENT_ID ?? '';
