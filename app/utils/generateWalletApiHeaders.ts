import type { NosanaClient } from "@nosana/kit";

export interface GenerateWalletApiHeadersOptions {
  forceNew?: boolean;
  clearCache?: () => void;
}

/**
 * Signs API authorization headers through Kit's deployment-manager client so
 * the wallet signs Kit's own API login message rather than a local string that
 * can drift from what the backend validates.
 */
export async function generateWalletApiHeaders(
  client: Pick<NosanaClient, "api">,
  options?: GenerateWalletApiHeadersOptions,
): Promise<Headers> {
  if (options?.forceNew) {
    options.clearCache?.();
  }

  const headers = await client.api.clients.deploymentManager.connection.headers();
  if (!headers.Authorization) {
    throw new Error("Wallet is not connected for API authorization.");
  }

  return new Headers(headers);
}
