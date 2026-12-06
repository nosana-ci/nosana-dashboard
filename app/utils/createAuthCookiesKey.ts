// Bump when Kit changes the signed auth header, so headers cached by an older Kit are not reused.
const AUTH_COOKIE_VERSION = "v2";

export function createAuthCookiesKey(key: string): string {
  const config = useRuntimeConfig();
  return `nosana_auth_${AUTH_COOKIE_VERSION}_${config.public.network}_${key}`;
};
