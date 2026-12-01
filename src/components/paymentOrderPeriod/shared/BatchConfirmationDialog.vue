<script lang="ts" setup>
import { computed } from "vue";
import type { BatchConfirmationAction } from "@/components/paymentOrderPeriod/types";

type ActionConfig = {
  icon: string;
  color: string;
  title: string;
  text: string;
  confirm: string;
  cancel?: string;
};

const actionConfigs: Record<BatchConfirmationAction, ActionConfig> = {
  generate: {
    icon: "ph-rows",
    color: "primary",
    title: "t-dialog-title-confirm-generate-batch",
    text: "t-dialog-text-confirm-generate-batch",
    confirm: "t-yes-generate-batch",
  },
  regenerate: {
    icon: "ph-arrows-clockwise",
    color: "warning",
    title: "t-dialog-title-confirm-generate-batch",
    text: "t-dialog-text-confirm-regenerate-batch",
    confirm: "t-yes-regenerate-batch",
  },
  submit: {
    icon: "ph-paper-plane-tilt",
    color: "warning",
    title: "t-dialog-title-confirm-submit-batch",
    text: "t-dialog-text-confirm-submit-batch",
    confirm: "t-yes-submit-batch",
  },
  resend: {
    icon: "ph-arrow-clockwise",
    color: "error",
    title: "t-dialog-title-confirm-resend-batch",
    text: "t-dialog-text-confirm-resend-batch",
    confirm: "t-yes-resend-batch",
  },
  reopen: {
    icon: "ph-x-circle",
    color: "error",
    title: "t-dialog-title-confirm-reopen-batch",
    text: "t-dialog-text-confirm-reopen-batch",
    confirm: "t-yes-reopen-batch",
  },
  process: {
    icon: "ph-gear-six",
    color: "primary",
    title: "t-dialog-title-confirm-process-batch",
    text: "t-dialog-text-confirm-process-batch",
    confirm: "t-yes-process-batch",
  },
  unprocess: {
    icon: "ph-arrow-u-up-left",
    color: "error",
    title: "t-dialog-title-confirm-unprocess-batch",
    text: "t-dialog-text-confirm-unprocess-batch",
    confirm: "t-yes-unprocess-batch",
  },
  notify: {
    icon: "ph-bell",
    color: "success",
    title: "t-dialog-title-confirm-notify-batch",
    text: "t-dialog-text-confirm-notify-batch",
    confirm: "t-yes-notify-batch",
  },
  settle: {
    icon: "ph-coins",
    color: "success",
    title: "t-dialog-title-confirm-settle-batch",
    text: "t-dialog-text-confirm-settle-batch",
    confirm: "t-yes-settle-batch",
  },
  leave: {
    icon: "ph-warning",
    color: "warning",
    title: "t-dialog-title-confirm-leave-batch",
    text: "t-dialog-text-confirm-leave-batch",
    confirm: "t-yes-leave-batch",
    cancel: "t-payment-order-keep-editing",
  },
};

const emit = defineEmits(["update:modelValue", "onConfirm"]);
const prop = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  action: {
    type: String as () => BatchConfirmationAction,
    required: true,
  },
  textParams: {
    type: Object as () => Record<string, unknown>,
    default: () => ({}),
  },
  width: {
    type: Number,
    default: 500,
  },
  loading: {
    type: Boolean,
    default: false,
  },
});

const config = computed(() => actionConfigs[prop.action]);

const dialogValue = computed({
  get() {
    return prop.modelValue;
  },
  set(dialog: boolean) {
    if (prop.loading) return;
    emit("update:modelValue", dialog);
  },
});
</script>

<template>
  <v-dialog :width="width" v-model="dialogValue" :persistent="loading">
    <v-card>
      <v-btn
        variant="text"
        class="confirm-close-icon"
        icon="ph-x"
        :disabled="loading"
        @click="dialogValue = false"
      />

      <v-card-text class="text-center mx-4 my-5">
        <div :class="`text-${config.color}`">
          <i :class="['ph', config.icon, 'ph-4x']" />
        </div>
        <div class="mt-4">
          <h4 class="text-h6 font-weight-bold">
            <slot name="title">{{ $t(config.title) }}</slot>
          </h4>
          <p class="text-muted mx-4 mb-0 text-subtitle-1">
            <slot name="text">{{ $t(config.text, textParams) }}</slot>
          </p>
        </div>
      </v-card-text>
      <v-card-actions class="d-flex justify-center mt-2 mb-6">
        <v-btn class="me-2" flat variant="tonal" :disabled="loading" @click="dialogValue = false">
          {{ $t(config.cancel || "t-close") }}
        </v-btn>
        <v-btn
          :color="config.color"
          flat
          variant="elevated"
          :loading="loading"
          :disabled="loading"
          @click="emit('onConfirm')"
        >
          {{ $t(config.confirm) }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
