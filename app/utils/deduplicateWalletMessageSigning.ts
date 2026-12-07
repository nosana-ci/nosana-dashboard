import type { Wallet } from "@nosana/kit";

const textDecoder = new TextDecoder();
const sharedInFlight = new Map<string, Promise<unknown>>();

function messageKey(address: string, messages: readonly { content: Uint8Array }[]): string {
  const joined = messages.map((msg) => textDecoder.decode(msg.content)).join("\0");
  return `${address}\0${joined}`;
}

function deduplicateCall<T>(
  inFlight: Map<string, Promise<unknown>>,
  key: string,
  run: () => Promise<T>,
): Promise<T> {
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const pending = run().finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, pending);
  return pending;
}

/**
 * Coalesces identical concurrent message-signing requests for the same wallet
 * so multiple components loading at once trigger a single wallet prompt.
 */
export function deduplicateWalletMessageSigning<T extends Wallet>(
  wallet: T,
  inFlight: Map<string, Promise<unknown>> = sharedInFlight,
): T {
  const wrapped: Record<string, unknown> = { ...wallet };

  if ("modifyAndSignMessages" in wallet && typeof wallet.modifyAndSignMessages === "function") {
    const original = wallet.modifyAndSignMessages.bind(wallet);
    wrapped.modifyAndSignMessages = (
      messages: Parameters<typeof original>[0],
      config?: Parameters<typeof original>[1],
    ) =>
      deduplicateCall(inFlight, `modify:${messageKey(wallet.address, messages)}`, () =>
        original(messages, config),
      );
  }

  if ("signMessages" in wallet && typeof wallet.signMessages === "function") {
    const original = wallet.signMessages.bind(wallet);
    wrapped.signMessages = (
      messages: Parameters<typeof original>[0],
      config?: Parameters<typeof original>[1],
    ) =>
      deduplicateCall(inFlight, `sign:${messageKey(wallet.address, messages)}`, () =>
        original(messages, config),
      );
  }

  return wrapped as T;
}
