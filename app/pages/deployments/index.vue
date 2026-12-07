<template>
  <div>
    <Loader v-if="checkingDeployments" />
    <template v-else>
      <!-- Creating a deployment lives in the sidebar now -->
      <DeploymentsTable :items-per-page="20" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { useWallet } from "@nosana/solana-vue";
import DeploymentsTable from "~/components/DeploymentsTable/Table.vue";

import { useSuperTokens } from "~/composables/useSuperTokens";
const { isAuthenticated: superTokensAuth, isLoading } = useSuperTokens();
const { connected } = useWallet();
const router = useRouter();
const { nosana } = useKit();

const checkingDeployments = ref(true);

watch(
  [superTokensAuth, isLoading, connected, nosana],
  async ([auth, loading, conn, client]) => {
    if (!loading && !auth && !conn) {
      router.push("/deployments/create");
      return;
    }
    // Wait until the wallet signer is attached to the Kit client in wallet mode
    // so the initial check does not fire an unauthenticated request.
    if (!loading && (auth || (conn && client.wallet))) {
      if (!checkingDeployments.value) return;
      try {
        // @ts-ignore
        const result = await client.api.deployments.list({ limit: 10 });
        if (!result.deployments || result.deployments.length === 0) {
          router.replace("/deployments/create");
          return;
        }
      } catch {
        // On error, just show the list page
      }
      checkingDeployments.value = false;
    }
  },
  { immediate: true },
);
</script>
