// Run with `node --experimental-strip-types --test tests/generateWalletApiHeaders.test.mjs`.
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

const { generateWalletApiHeaders } = await import(
  '../app/utils/generateWalletApiHeaders.ts'
);
const { createAuthCookiesKey } = await import(
  '../app/utils/createAuthCookiesKey.ts'
);

globalThis.useRuntimeConfig = () => ({ public: { network: 'mainnet' } });

function createTestWallet() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPublicKey = Buffer.from(
    publicKey.export({ format: 'jwk' }).x,
    'base64url',
  );
  const address = getAddressDecoder().decode(rawPublicKey);
  const signedMessages = [];

  const wallet = {
    address,
    async signMessages(messages) {
      return messages.map(({ content }) => {
        signedMessages.push(new TextDecoder().decode(content));
        const signature = new Uint8Array(sign(null, content, privateKey));
        return { [address]: signature };
      });
    },
  };

  return { address, wallet, signedMessages };
}

function createMemoryAuthStore() {
  const cookies = new Map();
  return {
    cookies,
    store: {
      get: (identifier) => cookies.get(createAuthCookiesKey(identifier)),
      set: (identifier, _options, value) => {
        const key = createAuthCookiesKey(identifier);
        if (value) cookies.set(key, value);
        else cookies.delete(key);
      },
    },
  };
}

test('signs Kit API login message so deployment manager auth check passes and caches it', async () => {
  const { address, wallet, signedMessages } = createTestWallet();
  const { cookies, store } = createMemoryAuthStore();
  const client = createNosanaClient(NosanaNetwork.MAINNET, {
    wallet,
    authorization: { store },
  });

  const headers = await generateWalletApiHeaders(client);

  assert.deepEqual(signedMessages, [NOSANA_API_AUTH_MESSAGE]);
  assert.equal(headers.get('x-user-id'), address);
  assert.equal(
    validateHeaders(Object.fromEntries(headers.entries()), address, {
      expected_message: NOSANA_API_AUTH_MESSAGE,
    }),
    true,
  );
  assert.equal(
    cookies.get(createAuthCookiesKey(address)),
    headers.get('authorization'),
  );

  // Subsequent deployment-manager requests reuse the cached cookie without re-signing.
  const requestHeaders =
    await client.api.clients.deploymentManager.connection.headers();
  assert.equal(signedMessages.length, 1);
  assert.equal(
    validateHeaders(
      Object.fromEntries(new Headers(requestHeaders).entries()),
      address,
      { expected_message: NOSANA_API_AUTH_MESSAGE },
    ),
    true,
  );
});

test('forceNew clears cached cookie and re-signs', async () => {
  const { address, wallet, signedMessages } = createTestWallet();
  const { cookies, store } = createMemoryAuthStore();
  const client = createNosanaClient(NosanaNetwork.MAINNET, {
    wallet,
    authorization: { store },
  });

  await generateWalletApiHeaders(client);
  assert.equal(signedMessages.length, 1);

  await generateWalletApiHeaders(client, {
    forceNew: true,
    clearCache: () => cookies.delete(createAuthCookiesKey(address)),
  });
  assert.equal(signedMessages.length, 2);
});

test('throws when client has no wallet configured for API authorization', async () => {
  const client = createNosanaClient(NosanaNetwork.MAINNET);

  await assert.rejects(
    () => generateWalletApiHeaders(client),
    /Wallet is not connected for API authorization/,
  );
});

test('auth cookie key is bumped past v2 so previously cached nosana-auth cookies are ignored', () => {
  assert.equal(
    createAuthCookiesKey('WalletAddress123'),
    'nosana_auth_v3_mainnet_WalletAddress123',
  );
});
