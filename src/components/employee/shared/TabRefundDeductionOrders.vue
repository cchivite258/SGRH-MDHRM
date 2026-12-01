<script lang="ts" setup>
import { computed, ref, type PropType } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toastification";
import Card from "@/app/common/components/Card.vue";
import DataTableServer from "@/app/common/components/DataTableServer.vue";
import QuerySearch from "@/app/common/components/filters/QuerySearch.vue";
import Status from "@/app/common/components/Status.vue";
import TableActionMenu from "@/app/common/components/TableActionMenu.vue";
import RefundDeductionOrderPreviewDialog from "@/components/employee/shared/RefundDeductionOrderPreviewDialog.vue";
import { getApiErrorMessages } from "@/app/common/apiErrors";
import { formateDate } from "@/app/common/dateFormate";
import { refundDeductionOrderService } from "@/app/http/httpServiceProvider";
import type { EmployeeRefundDeductionOrder } from "@/app/http/services/amm/refundDeductionOrderService";
import type { DataTableHeaderType } from "@/app/common/types/table.types";
import { formatAmount, lineTypeLabelKey, lineTypeStatusValue } from "@/components/paymentOrderPeriod/lines/utils";
import {
  formatIsoDate,
  formatMonthYear,
  statusChipValue,
  statusChipVariant,
  statusLabelKey,
} from "@/components/paymentOrderPeriod/listView/utils";
import { useAuthStore } from "@/store/authStore";
import {
  exportEmployeeRefundDeductionOrdersToExcel,
  exportEmployeeRefundDeductionOrdersToPdf,
} from "@/components/employee/shared/refundDeductionOrdersExport";

const props = defineProps({
  employeeId: {
    type: String,
    default: "",
  },
  employeeName: {
    type: String,
    default: "",
  },
  employeeNumber: {
    type: String,
    default: "",
  },
  previousStep: {
    type: Number as PropType<number | null>,
    default: null,
  },
  nextStep: {
    type: Number as PropType<number | null>,
    default: null,
  },
});

const emit = defineEmits<{
  (event: "onStepChange", step: number): void;
}>();

const changeStep = (step: number | null) => {
  if (step != null) emit("onStepChange", step);
};

const { t } = useI18n();
const toast = useToast();
const authStore = useAuthStore();

const orders = ref<EmployeeRefundDeductionOrder[]>([]);
const totalItems = ref(0);
const itemsPerPage = ref(10);
const loading = ref(false);
const exportingId = ref<string | null>(null);
const exportingType = ref<"" | "pdf" | "excel">("");
const searchQuery = ref("");
const lastSort = ref({ key: "createdAt", order: "desc" });
const previewOpen = ref(false);
const previewLoading = ref(false);
const previewOrder = ref<EmployeeRefundDeductionOrder | null>(null);

const headers = computed<DataTableHeaderType[]>(() => [
  { title: t("t-period"), key: "period", sortable: true },
  { title: t("t-status"), key: "status", sortable: false },
  { title: t("t-type"), key: "type", sortable: true },
  { title: t("t-start-date"), key: "startDate", sortable: true },
  { title: t("t-end-date"), key: "endDate", sortable: true },
  { title: t("t-payment-order-total-refund"), key: "totalRefund", sortable: true, align: "end" },
  { title: t("t-payment-order-total-deduction"), key: "totalDeduction", sortable: true, align: "end" },
  { title: t("t-payment-order-previous-balance"), key: "previousBalance", sortable: true, align: "end" },
  { title: t("t-payment-order-amount-to-pay"), key: "amountToPay", sortable: true, align: "end" },
  { title: t("t-payment-order-amount-settled"), key: "amountSettled", sortable: true, align: "end" },
  { title: t("t-payment-order-balance"), key: "balance", sortable: true, align: "end" },
  { title: t("t-action"), key: "action", sortable: false, align: "center" },
]);

const rowActions = computed(() => [
  { title: t("t-view"), value: "view", icon: "ph-eye" },
  { title: `${t("t-export")} PDF`, value: "export-pdf", icon: "ph-file-pdf" },
  { title: `${t("t-export")} Excel`, value: "export-excel", icon: "ph-file-xls" },
]);

const userName = computed(() => {
  const user = authStore.user as any;
  if (!user) return "";
  return `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.name || "";
});

const periodLabel = (order: EmployeeRefundDeductionOrder) => {
  const period = order.paymentOrderPeriod;
  if (period?.month && period?.year) return formatMonthYear(period.month, period.year);
  if (order.startDate || order.endDate) {
    return [formatIsoDate(order.startDate), formatIsoDate(order.endDate)].filter(value => value !== "-").join(" - ") || "-";
  }
  return "-";
};

const fetchOrders = async ({
  page,
  itemsPerPage: size,
  sortBy,
  search,
}: {
  page: number;
  itemsPerPage: number;
  sortBy: Array<{ key: string; order: "asc" | "desc" }>;
  search: string;
}) => {
  if (!props.employeeId) {
    orders.value = [];
    totalItems.value = 0;
    return;
  }

  const sort = sortBy[0];
  const sortKey = sort?.key === "period" ? "startDate" : sort?.key;
  lastSort.value = {
    key: sortKey && sortKey !== "status" ? sortKey : "createdAt",
    order: sort?.order || "desc",
  };
  loading.value = true;

  try {
    const { content, meta } = await refundDeductionOrderService.getByEmployee(
      props.employeeId,
      page - 1,
      size,
      lastSort.value.key,
      lastSort.value.order,
      search
    );
    orders.value = content;
    totalItems.value = meta.totalElements ?? content.length;
  } catch (error) {
    orders.value = [];
    totalItems.value = 0;
    getApiErrorMessages(error, t("t-message-save-error")).forEach(message => toast.error(message));
  } finally {
    loading.value = false;
  }
};

const exportContext = (order: EmployeeRefundDeductionOrder) => ({
  employeeName: props.employeeName,
  employeeNumber: props.employeeNumber,
  generatedBy: userName.value,
  fileSuffix: periodLabel(order),
});

const openPreview = async (order: EmployeeRefundDeductionOrder) => {
  previewOrder.value = order;
  previewOpen.value = true;
  previewLoading.value = true;
  try {
    previewOrder.value = await refundDeductionOrderService.getById(order.id);
  } catch (error) {
    getApiErrorMessages(error, t("t-message-save-error")).forEach(message => toast.error(message));
  } finally {
    previewLoading.value = false;
  }
};

const exportOrder = async (order: EmployeeRefundDeductionOrder, type: "pdf" | "excel") => {
  exportingId.value = order.id;
  exportingType.value = type;
  try {
    let fullOrder = order;
    try {
      fullOrder = await refundDeductionOrderService.getById(order.id);
    } catch {
      fullOrder = order;
    }
    const context = exportContext(fullOrder);
    if (type === "pdf") exportEmployeeRefundDeductionOrdersToPdf([fullOrder], context);
    else exportEmployeeRefundDeductionOrdersToExcel([fullOrder], context);
  } catch (error) {
    console.error("Erro ao exportar reembolso ou desconto do colaborador:", error);
    toast.error(t("t-error-exporting-report"));
  } finally {
    exportingId.value = null;
    exportingType.value = "";
  }
};

const onRowAction = (action: string, order: EmployeeRefundDeductionOrder) => {
  if (exportingId.value) return;
  if (action === "view") openPreview(order);
  if (action === "export-pdf") exportOrder(order, "pdf");
  if (action === "export-excel") exportOrder(order, "excel");
};
</script>

<template>
  <Card :title="$t('t-refunds-and-deductions')" title-class="py-5" />

  <div v-if="!employeeId" class="text-center py-12">
    <div class="text-subtitle-1 font-weight-bold">{{ $t("t-employee-refund-deduction-orders-needs-save") }}</div>
  </div>

  <v-row v-else class="mt-3">
    <v-col cols="12">
      <v-card-text>
        <QuerySearch v-model="searchQuery" :placeholder="$t('t-search-employee-refund-deduction-orders')" />
      </v-card-text>

      <DataTableServer
        :headers="headers"
        :items="orders"
        :items-per-page="itemsPerPage"
        :total-items="totalItems"
        :loading="loading"
        :search-query="searchQuery"
        :show-select="false"
        item-value="id"
        @load-items="fetchOrders"
      >
        <template #body="{ items }">
          <tr v-if="!loading && !items.length">
            <td :colspan="headers.length" class="text-center py-10">
              <div class="text-subtitle-1 font-weight-bold">{{ $t("t-employee-refund-deduction-orders-empty") }}</div>
            </td>
          </tr>
          <tr v-for="item in items as EmployeeRefundDeductionOrder[]" :key="item.id" height="50">
            <td>{{ periodLabel(item) }}</td>
            <td>
              <Status
                v-if="item.paymentOrderPeriod?.status"
                :status="statusChipValue(item.paymentOrderPeriod.status)"
                :variant="statusChipVariant(item.paymentOrderPeriod.status)"
                :label="$t(statusLabelKey(item.paymentOrderPeriod.status))"
              />
              <span v-else>-</span>
            </td>
            <td>
              <Status
                v-if="item.type"
                :status="lineTypeStatusValue(item.type)"
                :label="$t(lineTypeLabelKey(item.type))"
              />
              <span v-else>-</span>
            </td>
            <td>{{ item.startDate ? formateDate(item.startDate) : "-" }}</td>
            <td>{{ item.endDate ? formateDate(item.endDate) : "-" }}</td>
            <td class="text-end">{{ formatAmount(item.totalRefund) }}</td>
            <td class="text-end">{{ formatAmount(item.totalDeduction) }}</td>
            <td class="text-end">{{ formatAmount(item.previousBalance) }}</td>
            <td class="text-end">{{ formatAmount(item.amountToPay) }}</td>
            <td class="text-end">{{ formatAmount(item.amountSettled) }}</td>
            <td class="text-end">{{ formatAmount(item.balance) }}</td>
            <td class="text-center">
              <TableActionMenu :menu-items="rowActions" @onSelect="onRowAction($event, item)" />
            </td>
          </tr>
        </template>
      </DataTableServer>
    </v-col>
  </v-row>

  <RefundDeductionOrderPreviewDialog
    v-model="previewOpen"
    :order="previewOrder"
    :employee-name="employeeName"
    :employee-number="employeeNumber"
    :loading="previewLoading"
    :exporting="previewOrder && exportingId === previewOrder.id ? exportingType : ''"
    @export="previewOrder && exportOrder(previewOrder, $event)"
  />

  <v-card-actions v-if="previousStep || nextStep" class="d-flex justify-space-between mt-5">
    <v-btn v-if="previousStep" color="secondary" variant="outlined" @click="changeStep(previousStep)">
      <i class="ph-arrow-left me-2" /> {{ $t("t-back") }}
    </v-btn>
    <v-spacer v-else />
    <v-btn v-if="nextStep" color="secondary" variant="elevated" @click="changeStep(nextStep)">
      {{ $t("t-proceed") }} <i class="ph-arrow-right ms-2" />
    </v-btn>
  </v-card-actions>
</template>
