<template>
  <div :class="{ 'min-height-container': loadingJobs }">
    <div class="table-container">
      <table class="table is-fullwidth is-striped is-hoverable">
        <thead>
          <tr>
            <th>GPU</th>
            <th>Image</th>
            <th>Country</th>
            <th>Started</th>
            <th class="is-hidden-mobile">Duration</th>
            <th class="is-hidden-touch">Price</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loadingJobs">
            <td colspan="7" class="has-text-centered py-6">Loading jobs...</td>
          </tr>
          <tr v-else-if="displayedJobs.length === 0">
            <td colspan="7" class="has-text-centered">No jobs found</td>
          </tr>
          <template v-else>
            <tr
              v-for="job in displayedJobs"
              :key="job.address"
              class="clickable-row"
              @click="openJob($event, job.address)"
            >
              <td>
                <NuxtLink
                  :to="`/jobs/${job.address}`"
                  class="clickable-row-link clickable-row-cell-content is-flex is-align-items-center"
                >
                  <NvidiaIcon
                    alt="Nvidia"
                    class="mr-2"
                    style="width: 20px; height: 20px"
                  />
                  <span>{{ marketLabel(job.market.toString()) }}</span>
                </NuxtLink>
              </td>
              <td>
                <NuxtLink
                  :to="`/jobs/${job.address}`"
                  class="clickable-row-link clickable-row-cell-content is-flex is-align-items-center"
                >
                  <template v-if="getTemplateForJob(job)">
                    <div class="template-icon mr-2">
                      <img
                        :src="getTemplateForJob(job)?.icon"
                        :alt="getTemplateForJob(job)?.name"
                      />
                    </div>
                    <span>{{ getTemplateForJob(job)?.name }}</span>
                  </template>
                  <template v-else>
                    <template v-if="isGHCR(getJobImage(job))">
                      <div class="container-icon mr-2">
                        <GithubIcon
                          alt="GitHub"
                          class="github-icon"
                          style="width: 16px; height: 16px"
                        />
                      </div>
                    </template>
                    <template v-else>
                      <div class="container-icon mr-2">
                        <img
                          src="/img/icons/type/docker.svg"
                          alt="Docker"
                          class="docker-icon"
                          style="width: 16px; height: 16px"
                        />
                      </div>
                    </template>
                    <span class="is-family-monospace">{{
                      getJobImage(job)
                    }}</span>
                  </template>
                </NuxtLink>
              </td>
              <td>
                <NuxtLink
                  :to="`/jobs/${job.address}`"
                  class="clickable-row-link clickable-row-cell-content"
                >
                  <span v-if="nodeCountries[job.node]">{{
                    formatCountry(nodeCountries[job.node])
                  }}</span>
                  <span v-else>-</span>
                </NuxtLink>
              </td>
              <td>
                <NuxtLink
                  :to="`/jobs/${job.address}`"
                  class="clickable-row-link clickable-row-cell-content"
                >
                  <span v-if="job.timeStart">{{
                    formatTimeAgo(job.timeStart)
                  }}</span>
                  <span v-else>-</span>
                </NuxtLink>
              </td>
              <td class="is-hidden-mobile">
                <NuxtLink
                  :to="`/jobs/${job.address}`"
                  class="clickable-row-link clickable-row-cell-content"
                >
                  <span
                    v-if="job.timeStart && job.timeEnd"
                    class="duration-cell"
                  >
                    <SecondsFormatter
                      :seconds="job.timeEnd - job.timeStart"
                      :showSeconds="false"
                    />
                    <span v-if="job.timeout" class="max-duration">
                      (Max
                      <SecondsFormatter
                        :seconds="job.timeout"
                        :showSeconds="false"
                      />)
                    </span>
                  </span>
                  <span v-else>-</span>
                </NuxtLink>
              </td>
              <td class="is-hidden-touch">
                <NuxtLink
                  :to="`/jobs/${job.address}`"
                  class="clickable-row-link clickable-row-cell-content"
                >
                  <JobPrice
                    :job="job"
                    :options="{
                      showPerHour:
                        job.state === 1 || (!job.timeStart && !job.timeEnd),
                    }"
                  />
                </NuxtLink>
              </td>
              <td>
                <NuxtLink
                  :to="`/jobs/${job.address}`"
                  class="clickable-row-link clickable-row-cell-content"
                >
                  <div
                    class="tag is-outlined status-tag"
                    :class="getStatusClass(job.state)"
                  >
                    <component
                      class="mr-2 status-icon"
                      :is="getStatusIconComponent(job.state)"
                    />
                    <span>{{ getStatusText(job.state) }}</span>
                  </div>
                </NuxtLink>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>

  <Pagination
    v-if="hasSearchQuery && totalPages > 1"
    v-model="currentPage"
    class="pagination is-centered mt-4"
    :total-page="totalPages"
    :max-page="6"
  />
  <nav
    v-else-if="totalPages > 1"
    class="pagination is-centered mt-4"
    role="navigation"
    aria-label="pagination"
  >
    <ul class="pagination-list">
      <li>
        <button
          class="pagination-link"
          :disabled="page.order === 'desc' && !page.cursor"
          @click="goTo('desc')"
        >
          Newest
        </button>
      </li>
      <li>
        <button
          class="pagination-link"
          :disabled="!previousCursors.length"
          @click="goPrevious"
        >
          Previous
        </button>
      </li>
      <li>
        <button
          class="pagination-link"
          :disabled="!postedJobs?.nextCursor"
          @click="goNext"
        >
          Next
        </button>
      </li>
      <li>
        <button
          class="pagination-link"
          :disabled="page.order === 'asc' && !page.cursor"
          @click="goTo('asc')"
        >
          Oldest
        </button>
      </li>
    </ul>
  </nav>
</template>

<script setup lang="ts">
import { useRouter } from "vue-router";
import { useWallet } from "@nosana/solana-vue";
import NvidiaIcon from "@/assets/img/icons/nvidia.svg?component";
import GithubIcon from "@/assets/img/icons/github.svg?component";
import PlusSymbolIcon from "@/assets/img/icons/plus_symbol.svg?component";
import RunningIcon from "@/assets/img/icons/status/running.svg?component";
import StoppedIcon from "@/assets/img/icons/status/stopped.svg?component";
import FailedIcon from "@/assets/img/icons/status/failed.svg?component";
import QueuedIcon from "@/assets/img/icons/status/queued.svg?component";
import DoneIcon from "@/assets/img/icons/status/done.svg?component";
import { useTemplates } from "~/composables/useTemplates";
import { useMarkets } from "~/composables/useMarkets";
import JobPrice from "~/components/Job/Price.vue";
import SecondsFormatter from "~/components/SecondsFormatter.vue";
import { computed, type PropType } from "vue";
import { useStatus } from "~/composables/useStatus";
import {
  jobsPageQuery,
  newestJobsPage,
  type JobsPage,
} from "~/utils/jobPagination";

const router = useRouter();

// Navigate on plain row clicks, but let the browser handle the real <a> links
// for modifier/middle clicks so jobs can be opened in a new tab/window.
const openJob = (event: MouseEvent, address: string) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  if ((event.target as Element)?.closest("a")) return;
  router.push(`/jobs/${address}`);
};

const { account: walletAccount } = useWallet();
const { templates } = useTemplates();
const { isAuthenticated, userData } = useSuperTokens();

const activeAddress = computed(() => {
  if (isAuthenticated.value && userData.value?.generatedAddress) {
    return userData.value.generatedAddress;
  }
  if (walletAccount.value?.address) {
    return walletAccount.value.address;
  }
  return null;
});

const props = defineProps({
  itemsPerPage: {
    type: Number,
    default: 10,
  },
  statusFilter: {
    type: [String, null] as PropType<string | null>,
    default: null,
  },
});

const emit = defineEmits(["update:total-deployments"]);

// Client-side page while searching; otherwise the API cursor page below.
const currentPage = ref(1);
const page = ref<JobsPage>(newestJobsPage());
// Cursors of the pages before this one, for Previous.
const previousCursors = ref<Array<string | null>>([]);
const goTo = (order: JobsPage["order"]) => {
  previousCursors.value = [];
  page.value = { order, cursor: null };
};
const goNext = () => {
  previousCursors.value.push(page.value.cursor);
  page.value = { ...page.value, cursor: postedJobs.value?.nextCursor ?? null };
};
const goPrevious = () => {
  page.value = {
    ...page.value,
    cursor: previousCursors.value.pop() ?? null,
  };
};

// Convert string status filter to number for backwards compatibility
const currentState = computed(() => {
  if (props.statusFilter === null || props.statusFilter === undefined)
    return null;
  const parsed = parseInt(props.statusFilter);
  return isNaN(parsed) ? null : parsed;
});

const jobStateMapping: Record<number, string> = {
  0: "QUEUED",
  1: "RUNNING",
  2: "COMPLETED",
  3: "STOPPED",
};

// Check if search is active
const hasSearchQuery = computed(() => {
  const searchQuery = router.currentRoute.value.query.search?.toString();
  return searchQuery && searchQuery.trim().length > 0;
});

// URL for posted jobs
const postedJobsUrl = computed(() => {
  const address = activeAddress.value;
  if (!address) return "";

  let url = `/jobs?${currentState.value != null ? `&state=${jobStateMapping[currentState.value as keyof typeof jobStateMapping]}` : ""}&poster=${address}`;

  // If searching, fetch all jobs without pagination
  if (hasSearchQuery.value) {
    return url;
  }

  // Otherwise, use pagination
  return `${url}&limit=${props.itemsPerPage}${jobsPageQuery(page.value)}`;
});

// Fetch jobs API calls
const {
  data: postedJobs,
  pending: loadingJobs,
  refresh: refreshPostedJobs,
} = useAPI(
  () => {
    return activeAddress.value ? postedJobsUrl.value : "";
  },
  {
    default: () => ({ jobs: [], totalJobs: 0 }),
  },
);

// Get posted jobs
const postedJobsList = computed(() => {
  return postedJobs.value?.jobs || [];
});

// Apply search filter
const filteredJobs = computed(() => {
  let filtered = postedJobsList.value;

  // Apply status filter
  if (currentState.value !== null) {
    filtered = filtered.filter((job) => job.state === currentState.value);
  }

  // Apply search filter
  const searchQuery = router.currentRoute.value.query.search?.toString() as
    | string
    | undefined;
  if (searchQuery) {
    const query = searchQuery.toLowerCase();
    filtered = filtered.filter((job) => {
      const jobAddress = job.address.toLowerCase();
      const jobImage = getJobImage(job).toLowerCase();
      const templateName = getTemplateForJob(job)?.name?.toLowerCase() || "";
      const marketText = marketLabel(job.market.toString()).toLowerCase();

      return (
        jobAddress.includes(query) ||
        jobImage.includes(query) ||
        templateName.includes(query) ||
        marketText.includes(query)
      );
    });
  }

  return filtered;
});

// Create a new computed property for the jobs actually displayed in the table
const displayedJobs = computed(() => {
  // If searching, apply client-side pagination to filtered results
  if (hasSearchQuery.value) {
    const start = (currentPage.value - 1) * props.itemsPerPage;
    const end = start + props.itemsPerPage;
    return filteredJobs.value.slice(start, end);
  }

  // If not searching, API already provides paginated results
  return filteredJobs.value;
});

const totalJobs = computed(() => {
  // If searching, use the filtered results count
  if (hasSearchQuery.value) {
    return filteredJobs.value.length;
  }

  // Otherwise, use API totals for posted jobs
  return postedJobs.value?.totalJobs || 0;
});

// Emit total jobs count when it changes
watch(
  totalJobs,
  (newValue) => {
    emit("update:total-deployments", newValue);
  },
  { immediate: true },
);

const totalPages = computed(() =>
  Math.ceil(totalJobs.value / props.itemsPerPage),
);

const formatTimeAgo = (timestamp: number) => {
  const date = new Date(timestamp * 1000);
  const now = new Date();
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
};

const { marketLabel } = useMarketLabel();

const getStatusIconComponent = (state: number) => {
  switch (state) {
    case 2:
      return DoneIcon;
    case 1:
      return RunningIcon;
    case 0:
      return QueuedIcon;
    case 3:
      return StoppedIcon;
    default:
      return StoppedIcon;
  }
};

// Store node countries for the list view.
const nodeCountries = ref<Record<string, string>>({});

// Helper function to format country code to full name
const formatCountry = (countryCode: string) => {
  if (!countryCode) return "-";
  try {
    return (
      new Intl.DisplayNames(["en"], { type: "region" }).of(countryCode) ||
      countryCode
    );
  } catch {
    return countryCode;
  }
};

// Helper function to fetch the country shown in the list.
const fetchNodeCountry = async (nodeAddress: string) => {
  if (!nodeAddress || nodeAddress === "11111111111111111111111111111111")
    return null;

  try {
    const { data } = await useAPI(`/nodes/${nodeAddress}/metrics`);
    if (data.value) {
      return (
        data.value?.metrics?.network?.country ??
        data.value?.metrics?.country ??
        null
      );
    }
    return null;
  } catch (error) {
    console.error(`Error fetching country for node ${nodeAddress}:`, error);
    return null;
  }
};

// Watch for changes in posted jobs to fetch node specs
watch(
  [postedJobsList, currentPage],
  async ([jobs]) => {
    if (!jobs) return;

    // Get unique node addresses that we haven't fetched yet.
    const nodeAddresses = [...new Set(jobs.map((job) => job.node))].filter(
      (address) =>
        !nodeCountries.value[address as string] &&
        address !== "11111111111111111111111111111111",
    );

    // Fetch countries for each node in parallel.
    const countryPromises = nodeAddresses.map(async (nodeAddress) => {
      const country = await fetchNodeCountry(nodeAddress as string);
      if (country) {
        nodeCountries.value[nodeAddress as string] = country;
      }
    });

    await Promise.all(countryPromises);
  },
  { immediate: true },
);

// Add watcher for status filter changes
watch(
  () => currentState.value,
  () => {
    // Reset to first page when filter changes
    currentPage.value = 1;
    goTo(page.value.order);

    // Refresh the data
    refreshPostedJobs();
  },
  { immediate: false },
);

// Add watcher for search query changes
watch(
  () => router.currentRoute.value.query.search,
  () => {
    // Reset to first page when search changes
    currentPage.value = 1;
    goTo(page.value.order);

    // Refresh the data (will fetch all jobs if searching)
    refreshPostedJobs();
  },
  { immediate: false },
);

// Fetch the new API page; while searching, paging is client-side.
watch(page, () => {
  if (!hasSearchQuery.value) refreshPostedJobs();
});

// Add watcher for items per page changes
watch(
  () => props.itemsPerPage,
  () => {
    // Reset to first page and refresh data when items per page changes
    currentPage.value = 1;
    goTo(page.value.order);
    refreshPostedJobs();
  },
  { immediate: false },
);

// Helper function to get job image from job definition
const getJobImage = (job: any) => {
  if (!job.jobDefinition?.ops?.length) return "Unknown";
  const firstOp = job.jobDefinition.ops[0];
  if (firstOp.type === "container/run" && firstOp.args?.image) {
    return firstOp.args.image;
  }
  return "Unknown";
};

// Helper function to find template for a job
const getTemplateForJob = (job: any) => {
  if (!templates.value || !job.jobDefinition) return null;
  return templates.value.find(
    (t) =>
      JSON.stringify(t.jobDefinition) === JSON.stringify(job.jobDefinition),
  );
};

// Helper function to check if image is from GHCR
const isGHCR = (image: string) => {
  return image.startsWith("ghcr.io");
};
</script>

<style scoped lang="scss">
.address {
  font-family: monospace;
  font-size: 0.9em;
}

.table td {
  vertical-align: middle;
}

.tag {
  min-width: 80px;
  justify-content: center;
}

.pagination-previous.is-disabled,
.pagination-next.is-disabled {
  opacity: 0.5;
  pointer-events: none;
}

@media screen and (max-width: 768px) {
  .address {
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    display: inline-block;
  }
}

.template-icon {
  background-color: #ffffff;
  border: 1px solid $border-soft;
  width: 24px;
  height: 24px;
  border-radius: 100%;
  padding: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.template-icon img {
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.dark-mode .template-icon {
  background-color: #0a0a0a;
  border-color: #363636;
}

.container-icon {
  background-color: #ffffff;
  border: 1px solid $border-soft;
  width: 24px;
  height: 24px;
  border-radius: 100%;
  padding: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.dark-mode .container-icon {
  background-color: #0a0a0a;
  border-color: #363636;
}

.github-icon {
  position: relative;
  top: -1px;
}

.docker-icon {
  filter: invert(48%) sepia(90%) saturate(2299%) hue-rotate(188deg)
    brightness(97%) contrast(91%);
  width: 16px;
  height: 16px;
}

.dark-mode .docker-icon {
  filter: invert(48%) sepia(90%) saturate(2299%) hue-rotate(188deg)
    brightness(97%) contrast(91%);
}

.duration-cell {
  display: inline-flex;
  align-items: baseline;
  gap: 0.35em;
}

.max-duration {
  font-size: 0.85em;
  color: #7a7a7a;
  white-space: nowrap;
}

.dark-mode img[src*="github.svg"] {
  filter: invert(1);
}

.dark-mode .tag img[src*="status/stopped.svg"] {
  filter: brightness(100) !important;
}

.button:hover {
  color: $secondary !important;
  border-color: $secondary !important;
}

.plus-icon {
  display: inline-flex;
  align-items: center;
  fill: currentColor;
  position: relative;
  top: -1px;
}

.button:hover .plus-icon {
  fill: $secondary;
}

.dark-mode .tag img[src*="status/stopped.svg"] {
  filter: brightness(100) !important;
}

.min-height-container {
  min-height: 430px;
}
</style>
