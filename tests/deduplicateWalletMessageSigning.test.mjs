// Run with `node --experimental-strip-types --test tests/deduplicateWalletMessageSigning.test.mjs`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { getAddressDecoder } from '@solana/addresses';
import {
  createNosanaClient,
  NosanaNetwork,
  validateHeaders,
} from '@nosana/kit';
import { NOSANA_API_AUTH_MESSAGE } from '@nosana/api/dist/client/createClient.js';

const { deduplicateWalletMessageSigning } = await import(
  '../app/utils/deduplicateWalletMessageSigning.ts'
);

function createDeferredWallet({ failOnce = false } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPub = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  const address = getAddressDecoder().decode(rawPub);
  let signCalls = 0;
  let shouldFail = failOnce;

  const wallet = {
    address,
    async modifyAndSignMessages(messages) {
      signCalls++;
      // Yield a tick so concurrent callers overlap before the user approves.
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (shouldFail) {
        shouldFail = false;
        throw new Error('User rejected signature');
      }
      return messages.map((msg) => ({
        ...msg,
        signatures: {
          ...msg.signatures,
          [address]: new Uint8Array(sign(null, msg.content, privateKey)),
        },
      }));
    },
  };

  return { address, wallet, getSignCalls: () => signCalls };
}

test('3 concurrent API calls across separate Kit clients trigger only 1 wallet signature prompt', async () => {
  const { address, wallet, getSignCalls } = createDeferredWallet();
  const inFlight = new Map();
  const cookies = new Map();
  const store = {
    get: (id) => cookies.get(id),
    set: (id, _opts, value) => {
      if (value) cookies.set(id, value);
      else cookies.delete(id);
    },
  };

  // Three separate clients, mirroring three components each calling useKit().
  const clients = [0, 1, 2].map(() =>
    createNosanaClient(NosanaNetwork.MAINNET, {
      wallet: deduplicateWalletMessageSigning(wallet, inFlight),
      authorization: { store },
    }),
  );

  const results = await Promise.all(
    clients.map((c) => c.api.clients.deploymentManager.connection.headers()),
  );

  assert.equal(getSignCalls(), 1);
  assert.equal(inFlight.size, 0);
  for (const headers of results) {
    assert.equal(
      validateHeaders(
        Object.fromEntries(new Headers(headers).entries()),
        address,
        { expected_message: NOSANA_API_AUTH_MESSAGE },
      ),
      true,
    );
  }
});

test('clears in-flight lock after rejection so a subsequent retry can sign', async () => {
  const { address, wallet, getSignCalls } = createDeferredWallet({
    failOnce: true,
  });
  const inFlight = new Map();
  const wrapped = deduplicateWalletMessageSigning(wallet, inFlight);

  const clientA = createNosanaClient(NosanaNetwork.MAINNET, { wallet: wrapped });
  const clientB = createNosanaClient(NosanaNetwork.MAINNET, { wallet: wrapped });

  const settled = await Promise.allSettled([
    clientA.api.clients.deploymentManager.connection.headers(),
    clientB.api.clients.deploymentManager.connection.headers(),
  ]);

  assert.equal(getSignCalls(), 1);
  assert.equal(inFlight.size, 0);
  assert.equal(settled[0].status, 'rejected');
  assert.equal(settled[1].status, 'rejected');

  // Next retry prompts again and succeeds.
  const headers =
    await clientA.api.clients.deploymentManager.connection.headers();
  assert.equal(getSignCalls(), 2);
  assert.equal(
    validateHeaders(
      Object.fromEntries(new Headers(headers).entries()),
      address,
      { expected_message: NOSANA_API_AUTH_MESSAGE },
    ),
    true,
  );
});

test('does not coalesce different messages for the same wallet', async () => {
  const { wallet, getSignCalls } = createDeferredWallet();
  const inFlight = new Map();
  const wrapped = deduplicateWalletMessageSigning(wallet, inFlight);

  const client = createNosanaClient(NosanaNetwork.MAINNET, { wallet: wrapped });
  const [a, b] = await Promise.all([
    client.authorization.generate('message-a', { skipCache: true }),
    client.authorization.generate('message-b', { skipCache: true }),
  ]);

  assert.equal(getSignCalls(), 2);
  assert.ok(a.startsWith('message-a:'));
  assert.ok(b.startsWith('message-b:'));
});
