/**
 * Campaign registration against client-manager's `/campaigns` API, and connecting a
 * GitHub account to a user who signed in with Google or email.
 */

import {
  createNosanaApi,
  NosanaNetwork,
  type Campaign,
  type CampaignField,
  type CampaignMe,
  type CampaignRegisterRequest,
  type CampaignRegistration,
} from "@nosana/api";

// Typed from client-manager's OpenAPI spec by the kit.
export type {
  Campaign,
  CampaignAnswers,
  CampaignCheck,
  CampaignField,
  CampaignMe,
  CampaignRegisterRequest,
  CampaignWallet,
} from "@nosana/api";

export const isCheckboxField = (field: CampaignField) =>
  field.type === "checkbox" || field.type === "newsletter";

export const GITHUB_CHECK_ID = "github";

/** Must match `walletMessage` in client-manager exactly. */
export const campaignWalletMessage = (slug: string, issuedAt: string) =>
  `Verify wallet for Nosana campaign "${slug}"\nIssued at: ${issuedAt}`;

/** A failed campaign request, with the HTTP status and the server's message. */
export class CampaignApiError extends Error {
  constructor(
    readonly status: number,
    readonly serverMessage?: string,
  ) {
    super(serverMessage ?? `Campaign request failed (${status})`);
  }
}

/** The server's message, from a campaign request or a `$fetch` one. */
export const apiErrorMessage = (error: any, fallback: string): string =>
  (error instanceof CampaignApiError
    ? error.serverMessage
    : error?.data?.message) || fallback;

/** client-manager answers errors as `{ message }`. */
const campaignError = (error: unknown, response: Response) => {
  const message =
    error && typeof error === "object" && "message" in error
      ? error.message
      : undefined;
  return new CampaignApiError(
    response.status,
    typeof message === "string" ? message : undefined,
  );
};

/**
 * A client of its own rather than `useKit`'s: the campaign routes need the session
 * cookie on the first request, before `useKit` may have seen the sign-in.
 */
export function useCampaignApi() {
  const { apiBase, network } = useRuntimeConfig().public;
  const client = createNosanaApi(
    network === "devnet" ? NosanaNetwork.DEVNET : NosanaNetwork.MAINNET,
    undefined,
    { client_manager_url: apiBase, include_credentials: true },
  ).clients.clientManager;

  return {
    async getCampaign(slug: string): Promise<Campaign> {
      const { data, error, response } = await client.GET("/campaigns/{slug}", {
        params: { path: { slug } },
      });
      if (error || !data) throw campaignError(error, response);
      // JSON carries dates as ISO strings; the spec only types them loosely.
      return {
        ...data,
        startsAt: String(data.startsAt),
        endsAt: String(data.endsAt),
      };
    },

    async getMe(slug: string, forkUrl?: string): Promise<CampaignMe> {
      const { data, error, response } = await client.GET(
        "/campaigns/{slug}/me",
        // An undefined `forkUrl` is left out of the query string.
        { params: { path: { slug }, query: { forkUrl } } },
      );
      if (error || !data) throw campaignError(error, response);
      return data;
    },

    async register(
      slug: string,
      body: CampaignRegisterRequest,
    ): Promise<CampaignRegistration> {
      const { data, error, response } = await client.POST(
        "/campaigns/{slug}/register",
        { params: { path: { slug } }, body },
      );
      if (error || !data) throw campaignError(error, response);
      return data;
    },
  };
}

// The connect flow shares the sign-in callback page, so the callback tells the two
// apart by this entry: present, and holding the `state` GitHub sent back.
const GITHUB_CONNECT_KEY = "githubConnect";

interface PendingGithubConnect {
  state: string;
  returnTo: string;
}

const githubCallbackUri = () =>
  `${window.location.origin}/st-auth/callback/github`;

/**
 * Returns the pending connect when `state` belongs to it, and clears it either way.
 * A mismatch means this callback is an ordinary GitHub sign-in.
 */
export function takePendingGithubConnect(
  state: string | null,
): PendingGithubConnect | null {
  const raw = sessionStorage.getItem(GITHUB_CONNECT_KEY);
  sessionStorage.removeItem(GITHUB_CONNECT_KEY);
  if (!raw || !state) return null;
  try {
    const pending = JSON.parse(raw) as PendingGithubConnect;
    return pending.state === state ? pending : null;
  } catch {
    return null;
  }
}

export function connectGithub(code: string, state: string) {
  const { apiBase } = useRuntimeConfig().public;
  return $fetch<{ githubLogin: string }>(`${apiBase}/user/github/connect`, {
    method: "POST",
    credentials: "include",
    body: { code, state, redirectUri: githubCallbackUri() },
  });
}

// The backend's `state` is valid for 10 minutes; refetch before that runs out.
const CONNECT_URL_MAX_AGE_MS = 8 * 60 * 1000;

/**
 * Safari only follows a navigation made synchronously in the click handler, so the
 * authorize URL is fetched ahead of the click and `start` just assigns it.
 */
export function useGithubConnect() {
  const { apiBase } = useRuntimeConfig().public;
  let url: string | null = null;
  let fetchedAt = 0;

  const fetchUrl = async () => {
    const response = await $fetch<{ url: string }>(
      `${apiBase}/user/github/connect/start`,
      { credentials: "include", query: { redirectUri: githubCallbackUri() } },
    );
    url = response.url;
    fetchedAt = Date.now();
    return url;
  };

  const prefetch = () =>
    fetchUrl().catch((error) =>
      console.error("Error fetching GitHub connect URL:", error),
    );

  const start = async (returnTo: string) => {
    const target =
      url && Date.now() - fetchedAt < CONNECT_URL_MAX_AGE_MS
        ? url
        : await fetchUrl();
    const state = new URL(target).searchParams.get("state") || "";
    sessionStorage.setItem(
      GITHUB_CONNECT_KEY,
      JSON.stringify({ state, returnTo }),
    );
    window.location.href = target;
  };

  return { prefetch, start };
}
