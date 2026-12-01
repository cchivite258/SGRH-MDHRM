<script lang="ts" setup>
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import Card from "@/app/common/components/Card.vue";
import DataTableServer from "@/app/common/components/DataTableServer.vue";
import Status from "@/app/common/components/Status.vue";
import { formateDate } from "@/app/common/dateFormate";
import type { DataTableHeaderType } from "@/app/common/types/table.types";
import type { EmployeeRefundDeductionOrder } from "@/app/http/services/amm/refundDeductionOrderService";
import { formatAmount, lineTypeLabelKey, lineTypeStatusValue, toAmount } from "@/components/paymentOrderPeriod/lines/utils";
import {
  formatIsoDate,
  formatMonthYear,
  statusChipValue,
  statusChipVariant,
  statusLabelKey,
} from "@/components/paymentOrderPeriod/listView/utils";

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  order: {
    type: Object as () => EmployeeRefundDeductionOrder | null,
    default: null,
  },
  employeeName: {
    type: String,
    default: "",
  },
  employeeNumber: {
    type: String,
    default: "",
  },
  loading: {
    type: Boolean,
    default: false,
  },
  exporting: {
    type: String,
    default: "",
  },
});

const emit = defineEmits<{
  (event: "update:modelValue", value: boolean): void;
  (event: "export", type: "pdf" | "excel"): void;
}>();

const { t } = useI18n();
const detailPage = ref(1);
const detailPageSize = ref(10);

const dialogValue = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit("update:modelValue", value),
});

const periodLabel = computed(() => {
  const period = props.order?.paymentOrderPeriod;
  if (period?.month && period?.year) return formatMonthYear(period.month, period.year);
  if (props.order?.startDate || props.order?.endDate) {
    return [formatIsoDate(props.order?.startDate), formatIsoDate(props.order?.endDate)]
      .filter(value => value && value !== "-")
      .join(" - ") || "-";
  }
  return "-";
});

const amounts = computed(() => {
  if (!props.order) return [];
  return [
    { label: "t-payment-order-total-refund", value: props.order.totalRefund },
    { label: "t-payment-order-total-deduction", value: props.order.totalDeduction },
    { label: "t-payment-order-previous-balance", value: props.order.previousBalance },
    { label: "t-payment-order-amount-to-pay", value: props.order.amountToPay, strong: true },
    { label: "t-payment-order-amount-settled", value: props.order.amountSettled },
    { label: "t-payment-order-balance", value: props.order.balance, strong: true },
  ];
});

const invoiceNumber = (detail: NonNullable<EmployeeRefundDeductionOrder["details"]>[number]) =>
  detail.invoice?.invoiceNumber || "-";

const invoiceDate = (value?: string | Date | null) => {
  if (!value) return "-";
  return formatIsoDate(value instanceof Date ? value.toISOString() : String(value));
};

const details = computed(() => props.order?.details || []);

const invoiceTotal = (detail: NonNullable<EmployeeRefundDeductionOrder["details"]>[number]) =>
  detail.invoice?.totalAmount;

const detailRefund = (detail: NonNullable<EmployeeRefundDeductionOrder["details"]>[number]) =>
  detail.type === "REFUND" ? detail.amount : 0;

const detailDeduction = (detail: NonNullable<EmployeeRefundDeductionOrder["details"]>[number]) =>
  detail.type === "DEDUCTION" ? detail.amount : 0;

const detailHeaders = computed<DataTableHeaderType[]>(() => [
  { title: t("t-invoice-number"), key: "invoiceNumber", sortable: false },
  { title: t("t-issue-date"), key: "issueDate", sortable: false },
  { title: t("t-service-provision-date"), key: "serviceProvisionDate", sortable: false },
  { title: t("t-type"), key: "type", sortable: false },
  { title: t("t-invoice-total-amount"), key: "totalAmount", sortable: false, align: "end" },
  { title: t("t-payment-order-total-refund"), key: "totalRefund", sortable: false, align: "end" },
  { title: t("t-payment-order-total-deduction"), key: "totalDeduction", sortable: false, align: "end" },
]);

const pagedDetails = computed(() => {
  const start = (detailPage.value - 1) * detailPageSize.value;
  return details.value.slice(start, start + detailPageSize.value);
});

const invoiceTotalSum = computed(() => details.value.reduce((sum, detail) => sum + toAmount(invoiceTotal(detail)), 0));
const refundSum = computed(() => details.value.reduce((sum, detail) => sum + toAmount(detailRefund(detail)), 0));
const deductionSum = computed(() => details.value.reduce((sum, detail) => sum + toAmount(detailDeduction(detail)), 0));

const onDetailPage = ({ page, itemsPerPage }: { page: number; itemsPerPage: number }) => {
  detailPage.value = page;
  detailPageSize.value = itemsPerPage;
};

watch(() => props.order?.id, () => {
  detailPage.value = 1;
});
</script>

<template>
  <v-dialog v-model="dialogValue" width="1280" scrollable>
    <Card v-if="order" :title="$t('t-view')" title-class="py-0" style="overflow: hidden">
      <template #title-action>
        <v-btn icon="ph-x" variant="plain" @click="dialogValue = false" />
      </template>
      <v-divider />
      <v-progress-linear v-if="loading" indeterminate color="primary" height="2" />

      <v-card-text class="overflow-y-auto" style="max-height: 70vh">
        <v-row>
          <v-col cols="12" md="4">
            <div class="text-caption font-weight-bold mb-1">{{ $t("t-employee") }}</div>
            <div>{{ employeeName || "-" }}</div>
            <div class="text-caption text-medium-emphasis">{{ employeeNumber || "-" }}</div>
          </v-col>
          <v-col cols="12" md="4">
            <div class="text-caption font-weight-bold mb-1">{{ $t("t-period") }}</div>
            <div>{{ periodLabel }}</div>
          </v-col>
          <v-col cols="12" md="4">
            <div class="text-caption font-weight-bold mb-1">{{ $t("t-status") }}</div>
            <Status
              v-if="order.paymentOrderPeriod?.status"
              :status="statusChipValue(order.paymentOrderPeriod.status)"
              :variant="statusChipVariant(order.paymentOrderPeriod.status)"
              :label="$t(statusLabelKey(order.paymentOrderPeriod.status))"
            />
            <div v-else>-</div>
          </v-col>
          <v-col cols="12" md="6">
            <div class="text-caption font-weight-bold mb-1">{{ $t("t-start-date") }}</div>
            <div>{{ order.startDate ? formateDate(order.startDate) : "-" }}</div>
          </v-col>
          <v-col cols="12" md="6">
            <div class="text-caption font-weight-bold mb-1">{{ $t("t-end-date") }}</div>
            <div>{{ order.endDate ? formateDate(order.endDate) : "-" }}</div>
          </v-col>
          <v-col v-for="amount in amounts" :key="amount.label" cols="12" md="4">
            <div class="text-caption font-weight-bold mb-1">{{ $t(amount.label) }}</div>
            <div :class="{ 'font-weight-bold': amount.strong }">{{ formatAmount(amount.value) }}</div>
          </v-col>
          <v-col cols="12">
            <div class="text-caption font-weight-bold mb-1">{{ $t("t-notes") }}</div>
            <div>{{ order.notes || "-" }}</div>
          </v-col>
        </v-row>

        <DataTableServer
          v-if="details.length"
          class="mt-4"
          :headers="detailHeaders"
          :items="pagedDetails"
          :items-per-page="detailPageSize"
          :page="detailPage"
          :total-items="details.length"
          :loading="loading"
          :show-select="false"
          :show-pagination="details.length > detailPageSize"
          item-value="id"
          @load-items="onDetailPage"
        >
          <template #body>
            <tr v-for="detail in pagedDetails" :key="detail.id" height="50">
              <td>{{ invoiceNumber(detail) }}</td>
              <td class="text-no-wrap">{{ invoiceDate(detail.invoice?.issueDate) }}</td>
              <td class="text-no-wrap">{{ invoiceDate(detail.invoice?.serviceProvisionDate) }}</td>
              <td>
                <Status
                  v-if="detail.type"
                  :status="lineTypeStatusValue(detail.type)"
                  :label="$t(lineTypeLabelKey(detail.type))"
                />
                <span v-else>-</span>
              </td>
              <td class="text-end text-no-wrap">{{ invoiceTotal(detail) == null ? "-" : formatAmount(invoiceTotal(detail)) }}</td>
              <td class="text-end text-no-wrap">{{ formatAmount(detailRefund(detail)) }}</td>
              <td class="text-end text-no-wrap">{{ formatAmount(detailDeduction(detail)) }}</td>
            </tr>
            <tr class="font-weight-bold">
              <td>{{ $t("t-totals") }}</td>
              <td />
              <td />
              <td />
              <td class="text-end text-no-wrap">{{ formatAmount(invoiceTotalSum) }}</td>
              <td class="text-end text-no-wrap">{{ formatAmount(refundSum) }}</td>
              <td class="text-end text-no-wrap">{{ formatAmount(deductionSum) }}</td>
            </tr>
          </template>
        </DataTableServer>
      </v-card-text>

      <v-divider />
      <v-card-actions class="d-flex justify-end ga-2">
        <v-btn
          color="primary"
          variant="tonal"
          :loading="exporting === 'pdf'"
          :disabled="loading || (!!exporting && exporting !== 'pdf')"
          @click="emit('export', 'pdf')"
        >
          <i class="ph-file-pdf me-1" /> {{ $t("t-export") }} PDF
        </v-btn>
        <v-btn
          color="primary"
          variant="tonal"
          :loading="exporting === 'excel'"
          :disabled="loading || (!!exporting && exporting !== 'excel')"
          @click="emit('export', 'excel')"
        >
          <i class="ph-file-xls me-1" /> {{ $t("t-export") }} Excel
        </v-btn>
        <v-btn color="secondary" variant="outlined" @click="dialogValue = false">
          {{ $t("t-close") }}
        </v-btn>
      </v-card-actions>
    </Card>
  </v-dialog>
</template>
