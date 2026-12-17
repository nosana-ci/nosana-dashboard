<template>
  <div class="template-step">
    <!-- Once the hero has scrolled away, a slim header keeps which template
         and which variant in view. The holder takes no height. -->
    <div class="slim-holder">
      <Transition name="slim">
        <div v-if="!heroInView" class="deploy-surface slim-header">
          <span class="deploy-surface-grid" aria-hidden="true"></span>
          <div class="slim-body">
            <img
              v-if="template?.icon"
              class="hero-logo is-slim"
              :src="template.icon"
              alt=""
            />
            <span
              v-else-if="template"
              class="hero-logo is-slim hero-logo-fallback"
            >
              {{ title.charAt(0).toUpperCase() }}
            </span>
            <span v-else class="hero-logo is-slim hero-logo-fallback">
              <DeployCategoryIcon icon="code" />
            </span>
            <strong class="slim-title">{{ title }}</strong>
            <DeployVariantSelect
              v-if="template?.variants?.length"
              class="slim-variant"
              surface
              :variants="template.variants"
              :selected="selectedVariant"
              :label="`${title} variant`"
              @select="emit('select-variant', $event)"
            />
          </div>
        </div>
      </Transition>
    </div>

    <!-- Hero: only the template, what it is and what it does -->
    <section ref="hero" class="deploy-surface template-hero">
      <span class="deploy-surface-grid" aria-hidden="true"></span>
      <div class="hero-body">
        <div class="hero-text">
          <button type="button" class="hero-back" @click="emit('back')">
            ← All templates
          </button>
          <div class="hero-identity">
            <img
              v-if="template?.icon"
              class="hero-logo"
              :src="template.icon"
              alt=""
            />
            <span v-else-if="template" class="hero-logo hero-logo-fallback">
              {{ title.charAt(0).toUpperCase() }}
            </span>
            <span v-else class="hero-logo hero-logo-fallback">
              <DeployCategoryIcon icon="code" />
            </span>
            <div class="hero-heading">
              <div v-if="tags.length" class="hero-tags">
                <span v-for="tag in tags" :key="tag" class="hero-tag">{{
                  tag
                }}</span>
              </div>
              <h2 class="hero-title">{{ title }}</h2>
            </div>
          </div>
          <p v-if="lead" class="hero-lead">{{ lead }}</p>
          <p v-if="vramUnknown" class="hero-warning mt-4" role="note">
            <strong class="has-text-warning">GPU memory unknown.</strong>
            This model's size could not be worked out, so no minimum is set.
            Pick a GPU with enough memory for it, or set vram_total_mb in the
            job definition.
          </p>
        </div>

        <!-- The readme across the hero, folded until opened -->
        <div v-if="readmeHtml" class="hero-readme">
          <div
            class="hero-readme-fold"
            :class="{
              'is-folded': !readmeOpen,
              'is-faded': !readmeOpen && readmeOverflows,
            }"
          >
            <div
              ref="readmeBody"
              class="hero-readme-body"
              v-html="readmeHtml"
            />
          </div>
          <button
            v-if="readmeOpen || readmeOverflows"
            type="button"
            class="hero-readme-toggle"
            :aria-expanded="readmeOpen"
            @click="readmeOpen = !readmeOpen"
          >
            {{ readmeOpen ? "Show less" : "Read more" }}
            <svg
              viewBox="0 0 24 24"
              :class="{ 'is-open': readmeOpen }"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
      </div>

      <!-- Everything about running it, on one bar along the hero's foot -->
      <div class="hero-specs">
        <DeployVariantSelect
          v-if="template?.variants?.length"
          class="hero-variant"
          surface
          :variants="template.variants"
          :selected="selectedVariant"
          :label="`${title} variant`"
          @select="emit('select-variant', $event)"
        />
        <div class="hero-spec">
          <span>Image</span>
          <span :class="{ 'is-muted': !image }">{{
            image ?? "No image yet"
          }}</span>
        </div>
        <div v-if="ports.length" class="hero-spec">
          <span>Exposes</span>
          <span>Port {{ ports.join(", ") }}</span>
        </div>
        <!-- With variants the picker shows the VRAM; without, it's a spec -->
        <div v-if="vram && !template?.variants?.length" class="hero-spec">
          <span>GPU memory</span>
          <span>{{ vram }}</span>
        </div>
        <button
          v-if="template"
          type="button"
          class="hero-edit"
          @click="emit('edit-job', 'builder')"
        >
          <DeployCategoryIcon icon="code" />
          Edit job definition
        </button>
      </div>
    </section>

    <!-- Deploying: the configurator, and the summary beside it, level with
         the first step rather than with the heading above the steps -->
    <div class="template-body">
      <header class="configurator-head">
        <h2>Customise your deployment</h2>
      </header>

      <div class="configurator">
        <section v-if="!template" ref="inlineJob" class="deploy-step">
          <header class="deploy-step-head">
            <span class="deploy-step-num" aria-hidden="true"></span>
            <h3>Container</h3>
            <span class="deploy-step-hint">What runs on the GPU</span>
            <button
              type="button"
              class="deploy-step-action deploy-link"
              @click="emit('edit-job', 'json')"
            >
              Edit as JSON
            </button>
          </header>
          <slot name="job" />
        </section>

        <slot name="compute" />

        <section class="deploy-step">
          <header class="deploy-step-head">
            <span class="deploy-step-num" aria-hidden="true"></span>
            <h3>Configure settings</h3>
          </header>
          <div class="settings-panel">
            <slot name="settings" />
          </div>
        </section>
      </div>

      <!-- Your deployment: ready to deploy in one click, following every
           change and sticking while you scroll. A template starts on its
           recommended setup and marks what differs; your own image has none. -->
      <aside class="summary-card">
        <div class="summary-head">
          <span class="deploy-eyebrow">Your deployment</span>
          <span v-if="template && isRecommended" class="summary-rec">
            ✓ Recommended setup
          </span>
          <button
            v-else-if="template"
            type="button"
            class="deploy-link summary-reset"
            @click="emit('reset')"
          >
            Reset to recommended
          </button>
        </div>
        <dl class="summary-rows">
          <!-- The name, edited in place: always set, so it never blocks
               the deploy. Cleared, it keeps the name it had. -->
          <div class="summary-name">
            <dt>Name</dt>
            <dd>
              <label class="summary-name-edit">
                <input
                  ref="nameInput"
                  type="text"
                  :value="deploymentName"
                  :title="deploymentName"
                  aria-label="Deployment name"
                  spellcheck="false"
                  @change="saveName"
                  @keydown.enter="nameInput?.blur()"
                  @keydown.esc="cancelName"
                />
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"
                  />
                </svg>
              </label>
            </dd>
          </div>
          <div>
            <dt>{{ gpus.length > 1 ? "GPUs" : "GPU" }}</dt>
            <dd>
              <template v-if="gpus.length">
                <b :title="gpuFullNames">{{ gpuNames }}</b>
                <span class="summary-nowrap">· {{ gpuVram }}</span>
              </template>
              <template v-else>{{ runsOn }}</template>
              <span v-if="template && changes.gpu" class="summary-changed"
                >Changed</span
              >
            </dd>
          </div>
          <div v-if="requirements.length">
            <dt>Requirements</dt>
            <dd>
              <span
                v-for="item in requirements"
                :key="item.key"
                class="summary-chip"
                >{{ item.text }}</span
              >
            </dd>
          </div>
          <div v-if="storage?.length">
            <dt>Storage</dt>
            <dd>
              <span
                v-for="item in storage"
                :key="item.key"
                class="summary-chip"
                >{{ item.text }}</span
              >
            </dd>
          </div>
          <div v-if="gpus.length">
            <dt>Matching</dt>
            <dd>
              <template v-if="qualifying !== null && requirements.length">
                {{ qualifying }} of {{ hosts.available }} available meet your
                requirements · {{ hosts.working }} working
              </template>
              <template v-else>
                {{ hosts.available }} available · {{ hosts.working }} working
              </template>
            </dd>
          </div>
          <div>
            <dt>Strategy</dt>
            <dd>
              {{ runs }}
              <span v-if="template && changes.runs" class="summary-changed"
                >Changed</span
              >
            </dd>
          </div>
        </dl>
        <div class="summary-price">
          <span>Price</span>
          <strong>{{ hourlyCost }}<small>/h</small></strong>
        </div>
        <p v-if="deployNotice" class="deploy-notice">{{ deployNotice }}</p>
        <p v-if="deployNote" class="deploy-note">{{ deployNote }}</p>
        <button
          ref="deployCta"
          type="button"
          class="deploy-cta"
          :disabled="deployDisabled"
          @click="emit('deploy')"
        >
          {{ deployLabel }}
        </button>
        <button
          v-if="showClaim"
          type="button"
          class="deploy-link deploy-claim"
          @click="emit('claim')"
        >
          Have a code? Claim it
        </button>
      </aside>
    </div>

    <!-- On narrow screens the summary sits below the settings: once its
         button is out of view, the action follows in a bar. The holder keeps
         the bar's height at the end of the page, so nothing jumps. -->
    <div class="deploy-bar-holder">
      <Transition name="deploy-bar">
        <div v-if="!ctaInView" class="deploy-bar">
          <span class="deploy-bar-text">
            <strong>{{ deploymentName }}</strong>
            <small>{{ barSummary }}</small>
          </span>
          <button
            type="button"
            class="deploy-cta deploy-bar-cta"
            :disabled="deployDisabled"
            @click="emit('deploy')"
          >
            {{ deployLabel }}
          </button>
        </div>
      </Transition>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { JobDefinition } from "@nosana/kit";
import { marked } from "marked";
import DOMPurify from "dompurify";
import {
  formatVram,
  requiredVramMb,
  templateDockerImage,
  templateReadmeBody,
  templateReadmeSnippet,
  templateTags,
  type Template,
  type TemplateVariant,
} from "~/composables/useTemplates";
import {
  formatVramRange,
  gpuFitsVram,
  hostsOf,
  priceOfGpus,
  shortGpuName,
  type GpuListing,
} from "~/composables/useNodeRequirements";
import { useIntersectionObserver, useResizeObserver } from "@vueuse/core";

const props = defineProps<{
  /** The selected template, flattened onto its variant; null for your own. */
  template: Template | null;
  jobDefinition: JobDefinition | null;
  /** The deployable GPUs and the VRAM the job asks for, to price the fit. */
  listings: GpuListing[];
  requiredVramGb: number | null;
  /** The GPUs a deploy may run on: their names, VRAM and live host counts. */
  gpus: GpuListing[];
  /** The requirements set beyond the GPUs, as chips. */
  requirements: Array<{ key: string; text: string }>;
  /** Configured storage volumes, as chips. */
  storage?: Array<{ key: string; text: string }>;
  /** Of the GPUs' free hosts, those every requirement matches; null while unknown. */
  qualifying: number | null;
  /** "1 replica · Always on · Runs until Stopped": how it runs. */
  runs: string;
  /** What differs from the recommended setup, marked in the summary. */
  changes: { gpu: boolean; runs: boolean };
  /** "$0.28", or "$0.28–$0.90" over several GPUs: every replica's hourly price together. */
  hourlyCost: string;
  deploymentName: string;
  /** The deploy button and the lines around it, decided by the page. */
  deployLabel: string;
  deployDisabled: boolean;
  deployNote: string;
  deployNotice: string;
  showClaim: boolean;
}>();

const emit = defineEmits<{
  "select-variant": [variant: TemplateVariant];
  "edit-job": [mode: "builder" | "json"];
  /** Back to the recommended GPU, no host requirements, default settings. */
  reset: [];
  "update:deploymentName": [name: string];
  deploy: [];
  claim: [];
  back: [];
}>();

const isRecommended = computed(
  () => !props.changes.gpu && !props.requirements.length && !props.changes.runs,
);

const nameInput = ref<HTMLInputElement | null>(null);

function saveName() {
  const input = nameInput.value;
  if (!input) return;
  const name = input.value.trim();
  input.value = name || props.deploymentName;
  if (name) emit("update:deploymentName", name);
}

function cancelName() {
  if (!nameInput.value) return;
  nameInput.value.value = props.deploymentName;
  nameInput.value.blur();
}

// Your own image starts on the container's image field, the one thing it
// needs before it can deploy.
const inlineJob = ref<HTMLElement | null>(null);
onMounted(async () => {
  if (props.template || image.value) return;
  await nextTick();
  inlineJob.value
    ?.querySelector<HTMLInputElement>("input.jinput")
    ?.focus({ preventScroll: true });
});

// The slim header shows once the hero has scrolled out of view.
const hero = ref<HTMLElement | null>(null);
const heroInView = ref(true);
useIntersectionObserver(hero, ([entry]) => {
  heroInView.value = entry?.isIntersecting ?? true;
});

// The bar under the page shows once the summary's deploy button is no longer
// fully in view (on narrow screens, where the summary is not beside you).
const deployCta = ref<HTMLElement | null>(null);
const ctaInView = ref(true);
useIntersectionObserver(
  deployCta,
  ([entry]) => {
    ctaInView.value = (entry?.intersectionRatio ?? 1) > 0.99;
  },
  { threshold: [0, 1] },
);
// "RTX 4090" for one GPU, "3 GPUs" for several: the summary column is narrow,
// and the list beside it shows which. The full names are its tooltip.
const gpuNames = computed(() =>
  props.gpus.length === 1
    ? shortGpuName(props.gpus[0]?.name ?? "")
    : `${props.gpus.length} GPUs`,
);
const gpuFullNames = computed(() => props.gpus.map((gpu) => gpu.name).join("\n"));
// "24 GB", or "24–80 GB" over several GPUs.
const gpuVram = computed(() => {
  const sizes = props.gpus.map((gpu) => gpu.vramGb);
  return formatVramRange(Math.min(...sizes), Math.max(...sizes));
});
// The chosen GPUs' hosts together.
const hosts = computed(() => hostsOf(props.gpus));

const barSummary = computed(() =>
  [
    props.gpus.length
      ? `${gpuNames.value} · ${props.hourlyCost}/h`
      : "No GPU chosen yet",
    props.runs,
  ].join(" · "),
);

// The flattened name carries " - <variant>"; the page names the template.
const title = computed(() => {
  const template = props.template;
  if (!template) return "Custom deployment";
  const variant = template.selectedVariant;
  const suffix = variant ? ` - ${variant.name}` : "";
  return suffix && template.name.endsWith(suffix)
    ? template.name.slice(0, -suffix.length)
    : template.name;
});

const GROUPING_TAGS = ["Featured", "New", "Community"];
const tags = computed(() =>
  props.template
    ? templateTags(props.template).filter((tag) => !GROUPING_TAGS.includes(tag))
    : [],
);

// The parent description, or the first readme paragraph when there is none.
const lead = computed(() => {
  const template = props.template;
  if (!template) return "Run your own container image on a Nosana GPU.";
  return template.description?.trim() || templateReadmeSnippet(template) || "";
});

const image = computed(() => templateDockerImage(props.jobDefinition));

// Every port the job exposes, whichever shape `expose` takes.
const ports = computed(() =>
  (props.jobDefinition?.ops ?? []).flatMap((op) => {
    const args: unknown = op.args;
    if (!args || typeof args !== "object" || !("expose" in args)) return [];
    const exposed: unknown = args.expose;
    const entries: unknown[] = Array.isArray(exposed) ? exposed : [exposed];
    return entries.flatMap((entry) => {
      if (typeof entry === "number" || typeof entry === "string")
        return [String(entry)];
      if (entry && typeof entry === "object" && "port" in entry)
        return [String(entry.port)];
      return [];
    });
  }),
);

// The variant the template was flattened onto, else its first.
const selectedVariant = computed(
  () => props.template?.selectedVariant ?? props.template?.variants?.[0],
);

// Before a GPU resolves: "GPUs with 12 GB VRAM or more · from $0.14/h".
const cheapestFit = computed(
  () =>
    priceOfGpus(
      props.listings.filter((listing) =>
        gpuFitsVram(listing, props.requiredVramGb),
      ),
    )?.min ?? null,
);
const runsOn = computed(() => {
  const fit = props.requiredVramGb
    ? `GPUs with ${props.requiredVramGb} GB VRAM or more`
    : "Any GPU";
  return cheapestFit.value === null
    ? fit
    : `${fit} · from $${cheapestFit.value.toFixed(2)}/h`;
});

// The readme as HTML: no title line, no opening paragraph repeating the lead.
// Sanitised, as a quick start's readme is the model card from Hugging Face.
const readmeHtml = computed(() => {
  const readme = props.template
    ? templateReadmeBody(props.template, lead.value)
    : "";
  return readme.trim() ? DOMPurify.sanitize(String(marked(readme))) : "";
});

// "12 GB VRAM": what the chosen variant asks of the GPU.
const vram = computed(() => {
  const mb = requiredVramMb(props.jobDefinition);
  return mb ? formatVram(mb) : null;
});

// A quick-start model whose size its tag does not name asks nothing of the GPU.
const vramUnknown = computed(() => !!props.template?.quickStart && !vram.value);

// Folded, the readme shows only its start; the toggle appears once there is
// more to show, and a new template starts folded again.
const readmeOpen = ref(false);
const readmeBody = ref<HTMLElement | null>(null);
const readmeOverflows = ref(false);
useResizeObserver(readmeBody, () => {
  const fold = readmeBody.value?.parentElement;
  readmeOverflows.value = Boolean(
    fold &&
      readmeBody.value &&
      readmeBody.value.offsetHeight > fold.clientHeight,
  );
});
watch(
  () => props.template?.id,
  () => {
    readmeOpen.value = false;
  },
);
</script>

<style lang="scss" scoped>
.template-step {
  // The slim header's place and size, which the summary sticks below.
  --slim-top: 16px;
  --slim-height: 64px;
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
}

/* ---------- Slim header: pinned once the hero has scrolled away ---------- */
// No height of its own, so the page never moves when the header shows.
.slim-holder {
  position: sticky;
  top: var(--slim-top);
  z-index: 6;
  height: 0;
}

.slim-header {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  display: flex;
  align-items: center;
  height: var(--slim-height);
  box-sizing: border-box;
  padding: 0 12px 0 16px;
  border-radius: 16px;
  box-shadow: 0 18px 40px -16px rgba(0, 0, 0, 0.85);
}

.slim-body {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 14px;
}

// The hero's logo, at the slim header's size.
.hero-logo.is-slim {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  padding: 6px;

  &.hero-logo-fallback {
    font-size: 1rem;
  }

  svg {
    width: 18px;
    height: 18px;
  }
}

.slim-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: $title-family;
  font-weight: 600;
  font-size: 17px;
  color: #fff;
}

.slim-variant {
  flex-shrink: 0;
  width: min(340px, 40%);
  margin-left: auto;
}

.slim-enter-active,
.slim-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.slim-enter-from,
.slim-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

/* ---------- Hero: only the template ---------- */
.template-hero {
  // Shared with the spec bar, which runs to the hero's edges.
  --hero-pad-x: 3rem;
  padding: 2.5rem var(--hero-pad-x) 0;
  // The same name as the workload hero: switching steps morphs one into the
  // other (the transition itself is in deploy-surface.scss).
  view-transition-name: deploy-hero;
}

// The template's identity, then its readme across the full width.
.hero-body {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
}

.hero-back {
  display: block;
  margin-bottom: 1.4rem;
  line-height: 1.5;
  padding: 0;
  border: 0;
  background: transparent;
  color: $secondary;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: #8bf58f;
  }
}

.hero-identity {
  display: flex;
  align-items: center;
  gap: 20px;
  margin-bottom: 1.25rem;
}

.hero-heading {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.hero-logo {
  flex-shrink: 0;
  width: 64px;
  height: 64px;
  border-radius: 16px;
  background: #fff;
  object-fit: contain;
  padding: 10px;
  box-sizing: border-box;
}

.hero-logo-fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba($secondary, 0.12);
  color: $secondary;
  font-family: $title-family;
  font-weight: 700;
  font-size: 1.5rem;
}

.hero-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.hero-tag {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 12px;
  font-weight: 600;
  color: #d7e0d7;
}

.hero-title {
  margin: 0;
  font-family: $title-family;
  font-weight: 600;
  font-size: 2.75rem;
  line-height: 1.05;
  letter-spacing: -0.01em;
  color: #fff;
}

.hero-lead {
  margin: 0;
  max-width: 34rem;
  color: #b7c0b6;
  font-size: 1.0625rem;
  line-height: 1.55;
}

.hero-warning {
  max-width: 34rem;
  padding: 0.7rem 0.9rem;
  border: 1px solid rgba($warning, 0.45);
  border-left-width: 3px;
  border-radius: 8px;
  background: rgba($warning, 0.1);
  color: #f3e3c4;
  font-size: 0.9rem;
  line-height: 1.5;
}

/* ---------- Spec bar: the variant, image, port and the editor ---------- */
.hero-specs {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem 2rem;
  margin: 2rem calc(-1 * var(--hero-pad-x)) 0;
  padding: 1.1rem var(--hero-pad-x);
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(0, 0, 0, 0.22);
}

.hero-variant {
  flex: 0 1 360px;
  min-width: 240px;
}

.hero-spec {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;

  span:first-child {
    font-family: var(--mono);
    font-size: 10.5px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #7c877b;
  }

  span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--mono);
    font-size: 13px;
    color: #e8f0e8;

    &.is-muted {
      color: #8a948a;
    }
  }
}

.hero-edit {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 2.75rem;
  margin-left: auto;
  padding: 0 16px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: transparent;
  color: #fff;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 0.2s ease;

  svg {
    color: $secondary;
  }

  &:hover {
    border-color: $secondary;
  }
}

.hero-logo-fallback svg {
  width: 26px;
  height: 26px;
}

/* ---------- Readme, across the hero ---------- */
.hero-readme-fold {
  &.is-folded {
    max-height: 11rem;
    overflow: hidden;
  }

  // The text itself fades out, so the hero's glow and dot grid show through
  // rather than a painted band of one colour.
  &.is-faded {
    mask-image: linear-gradient(to bottom, #000 45%, transparent);
  }
}

.hero-readme-body {
  color: #c3ccc2;
  font-size: 15px;
  line-height: 1.7;

  :deep(h1),
  :deep(h2),
  :deep(h3) {
    margin: 1.5rem 0 0.5rem;
    font-family: $title-family;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #fff;
  }

  :deep(h1) {
    font-size: 1.3rem;
  }

  :deep(h2) {
    font-size: 1.15rem;
  }

  :deep(h3) {
    font-size: 1.05rem;
  }

  :deep(> :first-child) {
    margin-top: 0;
  }

  :deep(p),
  :deep(ul),
  :deep(ol) {
    margin: 0 0 0.85rem;
  }

  :deep(ul),
  :deep(ol) {
    padding-left: 1.25rem;
  }

  :deep(ul) {
    list-style: disc;
  }

  :deep(ol) {
    list-style: decimal;
  }

  :deep(strong) {
    color: #fff;
  }

  :deep(a) {
    color: $secondary;
  }

  :deep(code) {
    padding: 1px 6px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.08);
    font-family: $family-monospace;
    font-size: 13px;
    color: #e8f0e8;
  }

  // Model cards carry badges, figures and tables.
  :deep(img) {
    max-width: 100%;
    height: auto;
    vertical-align: middle;
  }

  :deep(table) {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
    font-size: 13px;
  }

  :deep(th),
  :deep(td) {
    padding: 4px 10px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    text-align: left;
  }

  :deep(pre) {
    @include code-surface-frame;
    padding: 1rem 1.15rem;
    margin: 0 0 1rem;
    overflow-x: auto;

    code {
      padding: 0;
      background: transparent;
      color: #e6edf3;
    }
  }
}

.hero-readme-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 0.6rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: $secondary;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: #8bf58f;
  }

  svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 0.2s ease;

    &.is-open {
      transform: rotate(180deg);
    }
  }
}

/* ---------- Body: the configurator, and the summary beside it ---------- */
.template-body {
  view-transition-name: deploy-body;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 380px;
  grid-template-rows: auto 1fr;
  gap: 2rem 28px;
  align-items: start;
}

// Set in from the hero and the readme, headings and panels alike.
.configurator {
  grid-column: 1;
  display: flex;
  flex-direction: column;
  gap: 2rem;
  min-width: 0;
  padding-left: 18px;
}

.configurator-head {
  grid-column: 1;
  padding-left: 18px;

  h2 {
    margin: 0;
    font-family: $title-family;
    font-weight: 600;
    font-size: 1.5rem;
    letter-spacing: -0.01em;
    color: $text;
  }
}

html.dark-mode .configurator-head h2 {
  color: #fff;
}

.settings-panel {
  @include soft-panel;
  padding: 1.5rem;
}

/* ---------- The summary: your deployment, on the same panel as the steps ---------- */
.summary-card {
  @include soft-panel;
  // Beside the steps, level with the first one.
  grid-column: 2;
  grid-row: 2;
  // Under the slim header, which pins at the top while the settings scroll.
  position: sticky;
  top: calc(var(--slim-top) + var(--slim-height) + 16px);
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px;
  overflow: visible;
}

.summary-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.summary-rec {
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba($secondary, 0.12);
  color: $secondary-text;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}

// A quiet way back, not a second call to action.
.deploy-link.summary-reset {
  color: $text-muted;

  &:hover {
    color: $text;
  }
}

.summary-rows {
  margin: 0;

  > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 0;
    border-top: 1px solid $border-soft;
    font-size: 13.5px;

    &:first-child {
      padding-top: 0;
      border-top: 0;
    }
  }

  dt {
    flex-shrink: 0;
    color: $text-muted;
  }

  dd {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 4px;
    text-align: right;
    color: $text;

    b {
      font-weight: 600;
    }
  }
}

// A row like the others, its value a field only on hover and while editing.
.summary-rows > .summary-name {
  align-items: center;

  dd {
    flex: 1;
    min-width: 0;
  }
}

.summary-name-edit {
  position: relative;
  display: block;
  width: 100%;

  input {
    width: 100%;
    margin: -5px 0;
    padding: 4px 26px 4px 8px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-align: right;
    text-overflow: ellipsis;
    outline: 0;
    cursor: text;
    transition:
      background-color 0.2s ease,
      border-color 0.2s ease,
      box-shadow 0.2s ease;

    &:hover {
      background: $surface-hover;
    }

    &:focus {
      text-align: left;
      border-color: $secondary;
      background: $surface-sunken;
      box-shadow: 0 0 0 3px rgba($secondary, 0.18);
    }
  }

  svg {
    position: absolute;
    top: 50%;
    right: 8px;
    width: 13px;
    height: 13px;
    transform: translateY(-50%);
    fill: none;
    stroke: $text-muted;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    pointer-events: none;
    transition: stroke 0.2s ease;
  }

  &:hover svg,
  &:focus-within svg {
    stroke: $secondary-text;
  }
}

.summary-chip {
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid $border-soft;
  background: $surface-sunken;
  font-family: $family-monospace;
  font-size: 11.5px;
}

// Keeps "· 8–24 GB" on one line when the row wraps.
.summary-nowrap {
  white-space: nowrap;
}

.summary-changed {
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(255, 170, 30, 0.16);
  color: #9a5b00;
  font-size: 10.5px;
  font-weight: 700;
}

.summary-price {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid $border-soft;

  span {
    color: $text-muted;
    font-size: 13px;
  }

  strong {
    font-family: $title-family;
    font-weight: 700;
    font-size: 1.6rem;
    color: $text;

    small {
      font-family: $family-sans-serif;
      font-size: 0.8rem;
      font-weight: 400;
      color: $text-muted;
    }
  }
}

html.dark-mode {
  .summary-rec {
    color: $secondary;
  }

  .summary-name-edit {
    input:hover {
      background: rgba(255, 255, 255, 0.05);
    }

    input:focus {
      background: rgba(0, 0, 0, 0.25);
    }

    svg {
      stroke: #8a948a;
    }

    &:hover svg,
    &:focus-within svg {
      stroke: $secondary;
    }
  }

  .deploy-link.summary-reset {
    color: #8a948a;

    &:hover {
      color: #fff;
    }
  }

  .summary-rows {
    > div {
      border-color: rgba(255, 255, 255, 0.08);
    }

    dt {
      color: #8a948a;
    }

    dd {
      color: #fff;
    }
  }

  .summary-chip {
    border-color: rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
  }

  .summary-changed {
    background: rgba(255, 190, 60, 0.14);
    color: #ffc24a;
  }

  .summary-price {
    border-color: rgba(255, 255, 255, 0.08);

    span {
      color: #8a948a;
    }

    strong {
      color: #fff;
    }
  }
}

.deploy-eyebrow {
  font-family: var(--mono, $family-monospace);
  font-size: 0.7rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: $secondary-text;
}

.deploy-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: $secondary-text;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.deploy-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 13px 18px;
  border: 0;
  border-radius: 10px;
  background: $secondary;
  color: #05230a;
  font-family: inherit;
  font-weight: 700;
  font-size: 15px;
  cursor: pointer;
  box-shadow: 0 8px 24px -8px rgba($secondary, 0.6);
  transition:
    transform 0.15s ease,
    box-shadow 0.2s ease;

  svg {
    width: 15px;
    height: 15px;
  }

  &:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 12px 28px -8px rgba($secondary, 0.75);
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
    box-shadow: none;
  }
}

.deploy-notice,
.deploy-note {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
}

.deploy-notice {
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(255, 181, 71, 0.12);
  border: 1px solid rgba(255, 181, 71, 0.4);
  color: #8a5300;
}

.deploy-note {
  color: $text-muted;
}

html.dark-mode {
  .deploy-eyebrow,
  .deploy-link {
    color: $secondary;
  }

  .deploy-notice {
    background: rgba(255, 181, 71, 0.1);
    border-color: rgba(255, 181, 71, 0.3);
    color: #ffd38a;
  }

  .deploy-note {
    color: #d7e0d7;
  }
}

.deploy-claim {
  align-self: center;
}

@media screen and (max-width: 1100px) {
  // Stacked: the summary under the settings (the bar carries the action).
  .template-body {
    grid-template-columns: minmax(0, 1fr);
  }

  .summary-card {
    grid-column: 1;
    grid-row: auto;
    position: static;
  }

  .slim-variant {
    display: none;
  }
}

@media screen and (max-width: 768px) {
  .template-hero {
    --hero-pad-x: 1.5rem;
    padding-top: 2rem;
  }

  .hero-edit {
    margin-left: 0;
  }

  .hero-title {
    font-size: 2.1rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .slim-enter-active,
  .slim-leave-active {
    transition: none;
  }
}

/* ---------- The deploy bar, once the card has scrolled away ---------- */
// As tall as the bar, so the end of the page always has room for it and it
// never covers the last content; clicks pass through everywhere but the bar.
.deploy-bar-holder {
  position: sticky;
  bottom: 16px;
  z-index: 5;
  height: 66px;
  pointer-events: none;
}

.deploy-bar {
  pointer-events: auto;
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 14px 12px 20px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(20, 24, 19, 0.94);
  backdrop-filter: blur(10px);
  box-shadow: 0 20px 50px -18px rgba(0, 0, 0, 0.9);
  color: #fff;
}

.deploy-bar-text {
  flex: 1;
  min-width: 0;

  strong,
  small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    font-size: 14px;
    font-weight: 600;
    color: #fff;
  }

  small {
    font-family: var(--mono, $family-monospace);
    font-size: 12px;
    color: #8a948a;
  }
}

.deploy-cta.deploy-bar-cta {
  flex-shrink: 0;
  width: auto;
  padding: 11px 18px;
  font-size: 14px;
}

.deploy-bar-enter-active,
.deploy-bar-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.deploy-bar-enter-from,
.deploy-bar-leave-to {
  opacity: 0;
  transform: translateY(12px);
}

@media (prefers-reduced-motion: reduce) {
  .deploy-bar-enter-active,
  .deploy-bar-leave-active {
    transition: none;
  }
}
</style>
