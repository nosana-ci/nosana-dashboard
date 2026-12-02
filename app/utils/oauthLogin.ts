// The login challenge when `redirect` is the OAuth consent page, otherwise null.
export function loginChallengeFromRedirect(redirect?: string | null): string | null {
  if (!redirect || !redirect.startsWith("/") || redirect.startsWith("//")) return null;
  try {
    const url = new URL(redirect, "https://nosana.invalid");
    if (url.pathname.replace(/\/+$/, "") !== "/st-auth") return null;
    return url.searchParams.get("loginChallenge") ?? url.searchParams.get("login_challenge");
  } catch {
    return null;
  }
}
