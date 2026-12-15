<template>
  <div class="s3-wrap">
    <div class="s3-provider" role="radiogroup" aria-label="Storage provider">
      <button
        v-for="option in PROVIDERS"
        :key="option.id"
        type="button"
        role="radio"
        class="s3-provider-btn"
        :class="{ 'is-active': modelValue.provider === option.id }"
        :aria-checked="modelValue.provider === option.id"
        @click="selectProvider(option.id)"
      >
        {{ option.label }}
      </button>
    </div>

    <div class="s3-grid">
      <div class="s3-field">
        <label class="label is-size-7" :for="`${fieldPrefix}-bucket`">
          Bucket &amp; optional prefix <span class="s3-req">required</span>
        </label>
        <input
          :id="`${fieldPrefix}-bucket`"
          :value="modelValue.bucket"
          class="input is-family-monospace"
          :class="{ 'is-danger': showError('bucket') }"
          type="text"
          spellcheck="false"
          :placeholder="copy.bucketPlaceholder"
          @input="patch('bucket', readValue($event))"
          @blur="touch('bucket')"
        />
        <p v-if="showError('bucket')" class="help is-danger">
          {{ errors?.bucket }}
        </p>
      </div>

      <div v-if="modelValue.provider !== 'r2'" class="s3-field">
        <label class="label is-size-7" :for="`${fieldPrefix}-region`">
          Region <span class="s3-req">required</span>
        </label>
        <input
          :id="`${fieldPrefix}-region`"
          :value="modelValue.region"
          class="input is-family-monospace"
          :class="{ 'is-danger': showError('region') }"
          type="text"
          spellcheck="false"
          :placeholder="copy.regionPlaceholder"
          @input="patch('region', readValue($event))"
          @blur="touch('region')"
        />
        <p v-if="showError('region')" class="help is-danger">
          {{ errors?.region }}
        </p>
      </div>

      <div
        v-if="modelValue.provider !== 'aws'"
        class="s3-field"
        :class="{ 'is-wide': modelValue.provider === 'custom' }"
      >
        <label class="label is-size-7" :for="`${fieldPrefix}-url`">
          {{ copy.urlLabel }} <span class="s3-req">required</span>
        </label>
        <input
          :id="`${fieldPrefix}-url`"
          :value="modelValue.url"
          class="input is-family-monospace"
          :class="{ 'is-danger': showError('url') }"
          type="url"
          spellcheck="false"
          :placeholder="copy.urlPlaceholder"
          @input="patch('url', readValue($event))"
          @blur="touch('url')"
        />
        <p v-if="showError('url')" class="help is-danger">{{ errors?.url }}</p>
      </div>

      <div class="s3-field">
        <label class="label is-size-7" :for="`${fieldPrefix}-key`">
          Access Key ID <span class="s3-req">required</span>
        </label>
        <input
          :id="`${fieldPrefix}-key`"
          :value="modelValue.accessKeyId"
          class="input is-family-monospace"
          :class="{ 'is-danger': showError('accessKeyId') }"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :placeholder="copy.keyPlaceholder"
          @input="patch('accessKeyId', readValue($event))"
          @blur="touch('accessKeyId')"
        />
        <p v-if="showError('accessKeyId')" class="help is-danger">
          {{ errors?.accessKeyId }}
        </p>
      </div>

      <div class="s3-field">
        <label class="label is-size-7" :for="`${fieldPrefix}-secret`">
          Secret Access Key <span class="s3-req">required</span>
        </label>
        <div class="s3-secret">
          <input
            :id="`${fieldPrefix}-secret`"
            :value="modelValue.secretAccessKey"
            class="input is-family-monospace"
            :class="{ 'is-danger': showError('secretAccessKey') }"
            :type="showSecret ? 'text' : 'password'"
            autocomplete="off"
            spellcheck="false"
            placeholder="••••••••••••"
            @input="patch('secretAccessKey', readValue($event))"
            @blur="touch('secretAccessKey')"
          />
          <button
            type="button"
            class="s3-secret-toggle"
            :aria-label="showSecret ? 'Hide secret key' : 'Show secret key'"
            @click="showSecret = !showSecret"
          >
            {{ showSecret ? "Hide" : "Show" }}
          </button>
        </div>
        <p v-if="showError('secretAccessKey')" class="help is-danger">
          {{ errors?.secretAccessKey }}
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { S3Provider, S3VolumeForm } from "~/utils/deployVolumes";
import type { VolumeFieldErrors } from "~/utils/deployVolumeValidation";

const PROVIDERS: Array<{ id: S3Provider; label: string }> = [
  { id: "aws", label: "AWS S3" },
  { id: "r2", label: "Cloudflare R2" },
  { id: "custom", label: "S3-compatible" },
];

interface ProviderCopy {
  bucketPlaceholder: string;
  regionPlaceholder: string;
  urlLabel: string;
  urlPlaceholder: string;
  keyPlaceholder: string;
}

const PROVIDER_COPY: Record<S3Provider, ProviderCopy> = {
  aws: {
    bucketPlaceholder: "my-bucket or my-bucket/checkpoints",
    regionPlaceholder: "us-east-1",
    urlLabel: "",
    urlPlaceholder: "",
    keyPlaceholder: "AKIA…",
  },
  r2: {
    bucketPlaceholder: "my-r2-bucket or my-r2-bucket/checkpoints",
    regionPlaceholder: "auto",
    urlLabel: "R2 endpoint URL",
    urlPlaceholder: "https://<account-id>.r2.cloudflarestorage.com",
    keyPlaceholder: "R2 Access Key ID",
  },
  custom: {
    bucketPlaceholder: "my-bucket or my-bucket/prefix",
    regionPlaceholder: "us-east-1",
    urlLabel: "Endpoint URL",
    urlPlaceholder: "https://s3.example.com",
    keyPlaceholder: "Access Key ID",
  },
};

const props = defineProps<{
  modelValue: S3VolumeForm;
  fieldPrefix: string;
  errors?: VolumeFieldErrors;
}>();
const emit = defineEmits<{ "update:modelValue": [value: S3VolumeForm] }>();

const showSecret = ref(false);
const touched = ref<Partial<Record<keyof S3VolumeForm, boolean>>>({});
const copy = computed(() => PROVIDER_COPY[props.modelValue.provider ?? "aws"]);
const readValue = (event: Event): string => (event.target as HTMLInputElement).value;
const touch = (key: keyof S3VolumeForm) => { touched.value[key] = true; };
const showError = (key: keyof S3VolumeForm): boolean =>
  Boolean(props.errors?.[key]) &&
  (Boolean(touched.value[key]) || String(props.modelValue[key]).length > 0);
const patch = <K extends keyof S3VolumeForm>(key: K, value: S3VolumeForm[K]) => {
  touched.value[key] = true;
  emit("update:modelValue", { ...props.modelValue, [key]: value });
};

const selectProvider = (provider: S3Provider) => {
  if (props.modelValue.provider === provider) return;
  const next: S3VolumeForm = { ...props.modelValue, provider };
  if (provider === "aws") {
    next.url = "";
    if (next.region === "auto") next.region = "";
  } else if (provider === "r2") {
    next.region = "auto";
  } else if (next.region === "auto") {
    next.region = "";
  }
  emit("update:modelValue", next);
};
</script>

<style scoped lang="scss">
.s3-wrap { display: flex; flex-direction: column; gap: 0.95rem; }
.s3-provider { display: inline-flex; align-self: flex-start; padding: 3px; border-radius: 10px; border: 1px solid $border-soft; background: $surface-sunken; gap: 2px; }
.s3-provider-btn {
  padding: 5px 12px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: $text-muted;
  font-family: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;

  &.is-active {
    background: $white;
    color: $text;
    box-shadow: 0 1px 2px rgba($black, 0.08);
  }
}
.s3-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.9rem 1rem; .is-wide { grid-column: 1 / -1; } }

.s3-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;

  .label {
    margin: 0;
    color: $text;
    font-weight: 600;
  }

  .help {
    margin: 0;
    color: $text-muted;

    &.is-danger {
      color: $danger;
    }
  }
}

.s3-req {
  margin-left: 4px;
  font-family: $title-family;
  font-size: 0.62rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: $secondary-text;
}

.input {
  border: 1px solid $border-soft;
  border-radius: $input-radius;
  background: $white;
  color: $text;
  box-shadow: none;
  font-size: 0.875rem;

  &:focus {
    border-color: $secondary;
    box-shadow: 0 0 0 3px rgba($secondary, 0.18);
  }

  &.is-danger {
    border-color: $danger;
  }
}

.s3-secret {
  position: relative;

  .input {
    padding-right: 4rem;
  }
}

.s3-secret-toggle {
  position: absolute;
  top: 50%;
  right: 8px;
  transform: translateY(-50%);
  border: 0;
  background: transparent;
  padding: 4px 8px;
  border-radius: 6px;
  font-family: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  color: $text-muted;
  cursor: pointer;

  &:hover {
    color: $text;
  }
}

@media screen and (max-width: 767px) {
  .s3-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

html.dark-mode {
  .s3-provider {
    background: rgba($white, 0.04);
    border-color: rgba($white, 0.1);
  }

  .s3-provider-btn {
    color: #9aa79a;

    &.is-active {
      background: rgba($secondary, 0.16);
      color: $secondary;
    }
  }

  .s3-field .label {
    color: $white;
  }

  .s3-req {
    color: $secondary;
  }

  .s3-field .help:not(.is-danger),
  .s3-secret-toggle {
    color: #8a948a;
  }

  .s3-secret-toggle:hover {
    color: $white;
  }

  .input {
    background: rgba($white, 0.05);
    border-color: rgba($white, 0.12);
    color: $white;

    &::placeholder {
      color: #6f7a6e;
    }

    &.is-danger {
      border-color: $danger;
    }
  }
}
</style>
