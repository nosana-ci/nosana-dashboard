import { useWallet } from "@nosana/solana-vue";
import { useCookies } from '@vueuse/integrations/useCookies'

import { createAuthCookiesKey } from "~/utils/createAuthCookiesKey";
import { generateWalletApiHeaders } from "~/utils/generateWalletApiHeaders";

export function useNosanaWallet() {
  const { nosana } = useKit();
  const { connected, account } = useWallet();
  const cookies = useCookies();

  // Compatibility: create publicKey-like object from account
  const publicKey = computed(() => {
    if (!account.value?.address) return null;
    return {
      toString: () => account.value!.address,
      toBase58: () => account.value!.address,
    };
  });

  const userBalances = ref({
    nos: 0,
    sol: 0,
    usdc: 0,
    usdt: 0,
  });

  const refreshAllBalances = async () => {
    try {
      const nosBalanceInfo = await nosana.value.nos.getBalanceInfo();
      userBalances.value.nos = nosBalanceInfo.uiAmount ?? 0;
    } catch (error) {
      console.error("Failed to refresh NOS balance", error);
    }
  };

  watch(
    connected,
    async (isConnected) => {
      if (isConnected) {
        await refreshAllBalances();
      }
    },
    { immediate: true }
  );


  const signMessageError = ref(false);

  const generateAuthHeaders = async (
    options?: { forceNew?: boolean }
  ): Promise<Headers> => {
    try {
      const address = account.value?.address;
      return await generateWalletApiHeaders(nosana.value, {
        forceNew: options?.forceNew,
        clearCache: address
          ? () => cookies.remove(createAuthCookiesKey(address))
          : undefined,
      });
    } catch (error) {
      signMessageError.value = true;
      throw error as Error;
    }
  };


  return {
    userBalances,
    connected,
    publicKey,
    generateAuthHeaders,
    signMessageError,
    refreshAllBalances,
  };
}
