<script lang="ts" setup>
/**
 * Employee Create/Edit Component - Main Container
 * 
 * Gerencia o fluxo de criação/edição de funcionários com duas abas:
 * 1. Informações Gerais
 * 2. Instituição & Classificação
 */

import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from "vue";
import { useRoute, useRouter } from 'vue-router';
import { useToast } from 'vue-toastification';
import { useI18n } from 'vue-i18n';
import { getApiErrorMessages, getApiValidationErrors } from "@/app/common/apiErrors";

// Components
import ButtonNav from "@/components/employee/view/ButtonNav.vue";
import FormCard from "@/app/common/components/FormCard.vue";
import FormPageHeader from "@/app/common/components/FormPageHeader.vue";
import TerminateEmployeeContractDialog from "@/app/common/components/TerminateEmployeeContractDialog.vue";
import RehireEmployeeContractDialog from "@/app/common/components/RehireEmployeeContractDialog.vue";
import Step1 from "@/components/employee/view/TabGeneralInfo.vue";
import Step2 from "@/components/employee/view/TabInstitution&Classification.vue";
import Step3 from "@/components/employee/view/TabSalaryReview.vue";
import Step4 from "@/components/employee/view/TabDependents.vue";
import Step5 from "@/components/employee/view/TabHealthPlan.vue";
import TabRefundDeductionOrders from "@/components/employee/shared/TabRefundDeductionOrders.vue";
import IntegrationDataCard from "@/components/shared/IntegrationDataCard.vue";

// Stores
import { useEmployeeStore } from '@/store/employee/employeeStore';
import { useProvinceStore } from '@/store/baseTables/countryStore';
import { useInstitutionStore } from '@/store/institution/institutionStore';
import { useDepartmentStore } from '@/store/institution/departmentStore';
import { usePositionStore } from '@/store/institution/positionStore';
import { EMPLOYEE_FORM_TABS, getAllowedFormTabs } from "@/app/permissions/formTabs";
import { usePermissions } from "@/composables/usePermissions";

// Services & Types
import { employeeService } from "@/app/http/httpServiceProvider";
import type { EmployeeInsertType, EmployeeRehireType } from "../types";

// Inicialização de stores
const provinceStore = useProvinceStore();
const institutionStore = useInstitutionStore();
const departmentStore = useDepartmentStore();
const positionStore = usePositionStore();

// Props
const props = defineProps({
  cardTitle: {
    type: String,
    default: ''
  }
});

// Composables
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const toast = useToast();
const employeeStore = useEmployeeStore();
const { canAny } = usePermissions();
const headerTitle = computed(() => props.cardTitle || t('t-view-employee'));
const accessibleEmployeeFormTabs = computed(() => getAllowedFormTabs(EMPLOYEE_FORM_TABS, canAny));
const employeeFormSteps = computed(() => accessibleEmployeeFormTabs.value.map((tab) => tab.value));
const firstAllowedEmployeeStep = computed(() => employeeFormSteps.value[0] || 1);
const currentEmployeeStepIndex = computed(() => employeeFormSteps.value.indexOf(step.value));
const previousEmployeeStep = computed(() => employeeFormSteps.value[currentEmployeeStepIndex.value - 1] || null);
const nextEmployeeStep = computed(() => employeeFormSteps.value[currentEmployeeStepIndex.value + 1] || null);
const isEmployeeStepAllowed = (value: number) => employeeFormSteps.value.includes(value);
const ensureEmployeeStepAllowed = () => {
  if (!isEmployeeStepAllowed(step.value)) {
    step.value = firstAllowedEmployeeStep.value;
  }
};

const resolveRelationId = (value: unknown): string | number | undefined => {
  if (value == null) return undefined;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'object' && 'id' in (value as Record<string, unknown>)) {
    return (value as Record<string, unknown>).id as string | number | undefined;
  }
  return undefined;
};

const getRouteQueryString = (value: unknown): string | null => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const firstString = value.find((item): item is string => typeof item === "string");
    return firstString || null;
  }
  return null;
};

const getReturnToRoute = (): string | null => {
  const returnTo = getRouteQueryString(route.query.returnTo);
  return returnTo?.startsWith("/") ? returnTo : null;
};

const goBackToList = () => {
  router.push(getReturnToRoute() || '/employee/list');
};

// Refs
const step = ref(1); // Controla a aba atual (1 ou 2)
const employeeId = ref<string | null>(
  typeof route.params.id === 'string' ? route.params.id : Array.isArray(route.params.id) ? route.params.id[0] : null
);// ID do employee (null se for criação)
const loading = ref(false); // Estado de loading global
const errorMsg = ref(""); // Mensagem de erro global
const terminateDialog = ref(false);
const terminateLoading = ref(false);
const terminateFieldErrors = ref<Record<string, string[]>>({});
const rehireDialog = ref(false);
const rehireLoading = ref(false);
const rehireFieldErrors = ref<Record<string, string[]>>({});
const rehireTracksRefreshKey = ref(0);
let alertTimeout: ReturnType<typeof setTimeout> | null = null; // Timeout para mensagens de erro

// Dados reativos do formulário
let employeeData = reactive<EmployeeInsertType>({
  // Dados da primeira tab
  employeeNumber: '',
  firstName: '',
  middleName: '',
  lastName: '',
  gender: '',
  maritalStatus: undefined,
  birthDate: new Date().toISOString().split('T')[0],
  bloodGroup: '',
  placeOfBirth: '',
  nationality: '',
  incomeTaxNumber: null,
  socialSecurityNumber: null,
  address: '',
  country: undefined,
  province: undefined,
  postalCode: '',
  email: '',
  phone: '',
  mobile: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  idCardNumber: null,
  idCardIssuer: '',
  idCardExpiryDate: new Date().toISOString().split('T')[0],
  isLifeTimeCard: false,
  idCardIssuanceDate: new Date().toISOString().split('T')[0],
  passportNumber: null,
  passportIssuer: '',
  passportIssuanceDate: new Date().toISOString().split('T')[0],
  passportExpiryDate: new Date().toISOString().split('T')[0],
  enabled: true,

  // Dados da segunda tab
  baseSalary: null,
  grossSalary: null,
  netSalary: null,
  erpCode: null,
  company: undefined,
  department: undefined,
  position: undefined
});
const employeeDisplayName = computed(() =>
  [employeeData.firstName, employeeData.middleName, employeeData.lastName]
    .map(part => part?.trim())
    .filter(Boolean)
    .join(" ")
);

/**
 * Trata erros da API de forma consistente
 * @param error - Objeto de erro da API
 */
const handleApiError = (error: any) => {
  // Limpa timeout anterior se existir
  if (alertTimeout) {
    clearTimeout(alertTimeout);
    alertTimeout = null;
  }

  // Mensagem de erro padrão
  let message = t('t-error-saving-employee');

  // Tratamento específico para erros da API
  if (error?.response?.data) {
    if (error.response.data.error) {
      // Erros de validação
      errorMsg.value = error.response.data.message;
      alertTimeout = setTimeout(() => {
        errorMsg.value = "";
        alertTimeout = null;
      }, 5000);
    }
    message = error.response.data.message || message;
  }
  // Erros gerais
  else if (error.message) {
    message = error.message;
  }

  // Exibe erro no toast e no alert
  toast.error(message);
  errorMsg.value = message;

  // Configura timeout para limpar a mensagem
  alertTimeout = setTimeout(() => {
    errorMsg.value = "";
    alertTimeout = null;
  }, 5000);
};

const hydrateEmployeeData = async (data: EmployeeInsertType) => {
  Object.assign(employeeData, data);

  employeeData.country = resolveRelationId(data.country) as string | undefined;
  employeeData.province = resolveRelationId(data.province) as string | undefined;
  employeeData.company = resolveRelationId(data.company);
  employeeData.department = resolveRelationId(data.department) as string | undefined;
  employeeData.position = resolveRelationId(data.position) as string | undefined;

  if (employeeData.company) {
    await departmentStore.fetchDepartments(employeeData.company);
  }

  if (employeeData.department) {
    await positionStore.fetchPositions(employeeData.department);
  }
};

const loadEmployeeData = async () => {
  if (!employeeId.value) return;

  const response = await employeeService.getEmployeeById(employeeId.value);

  if (!response.data) {
    throw new Error("Dados do funcionÃ¡rio nÃ£o disponÃ­veis.");
  }

  await hydrateEmployeeData(response.data as unknown as EmployeeInsertType);
};

/**
 * Carrega dados do employee quando em modo de edição
 */
onMounted(async () => {
  if (employeeId.value) {
    try {
      loading.value = true;
      const response = await employeeService.getEmployeeById(employeeId.value);

      if (!response.data) {
        throw new Error("Dados do funcionário não disponíveis.");
      }

      const data = response.data;

      // Atribui os dados básicos
      Object.assign(employeeData, data);

      // Atribui IDs para relacionamentos
      employeeData.country = resolveRelationId(data.country) as string | undefined;
      employeeData.province = resolveRelationId(data.province) as string | undefined;
      employeeData.company = resolveRelationId(data.company);
      employeeData.department = resolveRelationId(data.department) as string | undefined;
      employeeData.position = resolveRelationId(data.position) as string | undefined;


      // Carrega dados dependentes
      if (employeeData.company) {
        await departmentStore.fetchDepartments(employeeData.company);
      }

      if (employeeData.department) {
        await positionStore.fetchPositions(employeeData.department);
      }

    } catch (error) {
      toast.error(t('t-error-loading-employee'));
      console.error('Error loading employee:', error);
    } finally {
      loading.value = false;
    }
  }
});

/**
 * Muda entre as abas do formulário
 * @param value - Número da aba (1 ou 2)
 */
const onStepChange = (value: number) => {
  if (!isEmployeeStepAllowed(value)) return;

  // Permite sempre voltar para tabs anteriores
  if (value < step.value) {
    step.value = value;
    return;
  }

  // No modo de edição ou quando dados básicos já foram validados, permite navegar livremente
  if (employeeId.value || employeeId.value) {
    step.value = value;
    return;
  }

  // No modo criação, só permite avançar para a próxima tab sequencialmente
  if (value === step.value + 1) {
    step.value = value;
  }
};

const openTerminateDialog = () => {
  terminateFieldErrors.value = {};
  terminateDialog.value = true;
};

const openRehireDialog = () => {
  rehireFieldErrors.value = {};
  rehireDialog.value = true;
};

const clearTerminateFieldError = (field: string) => {
  if (!terminateFieldErrors.value[field]) return;
  const next = { ...terminateFieldErrors.value };
  delete next[field];
  terminateFieldErrors.value = next;
};

const clearRehireFieldError = (field: string) => {
  if (!rehireFieldErrors.value[field]) return;
  const next = { ...rehireFieldErrors.value };
  delete next[field];
  rehireFieldErrors.value = next;
};

const terminateEmployeeContract = async (payload: { terminationDate: string; reasonId: string | number }) => {
  if (!employeeId.value) return;

  terminateLoading.value = true;
  terminateFieldErrors.value = {};

  try {
    const response = await employeeService.terminateEmployee(employeeId.value, payload);

    if (response.status === "error") {
      terminateFieldErrors.value = getApiValidationErrors(response.error);
      getApiErrorMessages(response.error, t("t-toast-message-terminate-contract-error")).forEach((message) => {
        toast.error(message);
      });
      return;
    }

    employeeData.terminationDate = response.data?.terminationDate || payload.terminationDate;
    employeeData.enabled = response.data?.enabled ?? false;
    toast.success(t("t-toast-message-terminate-contract-success"));
    terminateDialog.value = false;
  } catch (error) {
    terminateFieldErrors.value = getApiValidationErrors(error);
    getApiErrorMessages(error, t("t-toast-message-terminate-contract-error")).forEach((message) => {
      toast.error(message);
    });
  } finally {
    terminateLoading.value = false;
  }
};

const rehireEmployeeContract = async (payload: EmployeeRehireType) => {
  if (!employeeId.value) return;

  rehireLoading.value = true;
  rehireFieldErrors.value = {};

  try {
    const response = await employeeService.rehireEmployee(employeeId.value, payload);

    if (response.status === "error") {
      rehireFieldErrors.value = getApiValidationErrors(response.error);
      getApiErrorMessages(response.error, t("t-toast-message-rehire-contract-error")).forEach((message) => {
        toast.error(message);
      });
      return;
    }

    if (response.data) {
      await hydrateEmployeeData(response.data as unknown as EmployeeInsertType);
    } else {
      await loadEmployeeData();
    }

    toast.success(t("t-toast-message-rehire-contract-success"));
    rehireDialog.value = false;
    rehireTracksRefreshKey.value += 1;
  } catch (error) {
    rehireFieldErrors.value = getApiValidationErrors(error);
    getApiErrorMessages(error, t("t-toast-message-rehire-contract-error")).forEach((message) => {
      toast.error(message);
    });
  } finally {
    rehireLoading.value = false;
  }
};


// E o watcher deve ficar assim:
watch(() => route.query.tab, (newTab) => {
  if (newTab) {
    const tabNumber = Number(newTab);
    if (!isNaN(tabNumber)) {  // Corrigido: parêntese fechando
      onStepChange(tabNumber);
    }
  }
}, { immediate: true });

watch(accessibleEmployeeFormTabs, ensureEmployeeStepAllowed, { immediate: true });

/**
 * Salva os dados do employee
 * @param isFinalStep - Indica se é o passo final (salvar e sair)
 */
const saveEmployee = async (isFinalStep: boolean = false) => {
  try {
    loading.value = true;
    errorMsg.value = "";

    let response;
    if (employeeId.value) {
      // Modo edição
      response = await employeeService.updateEmployee(employeeId.value, employeeData);
    } else {
      // Modo criação
      response = await employeeService.createEmployee(employeeData);

      if (response?.data?.id) {
        employeeId.value = response.data.id;
      } else {
        throw new Error(response?.error?.message || t('t-error-creating-employee'));
      }
    }

    // Feedback de sucesso
    toast.success(employeeId.value
      ? t('t-employee-updated-success')
      : t('t-employee-created-success'));

    // Redirecionamento ou próxima etapa
    if (isFinalStep) {
      await employeeStore.fetchEmployees();
      goBackToList();
    } else {
      step.value++;
    }
  } catch (error) {
    console.error('Error saving employee:', error);
    handleApiError(error);
  } finally {
    loading.value = false;
  }
};

// Limpeza ao desmontar o componente
onBeforeUnmount(() => {
  if (alertTimeout) {
    clearTimeout(alertTimeout);
    alertTimeout = null;
  }
});
</script>

<template>
  <FormPageHeader
    :title="headerTitle"
    subtitle="Consulte os dados do colaborador em blocos claros."
    :loading="loading"
    :show-save="false"
    @back="goBackToList"
  />

  <ButtonNav v-model="step" class="employee-form-tabs" />

  <FormCard v-if="step === 1 && isEmployeeStepAllowed(1)" class="employee-form-section">
      <!-- Indicador de loading -->
      <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4"></v-progress-linear>

      <!-- Mensagens de erro -->
      <transition name="fade">
        <v-alert v-if="errorMsg" :text="errorMsg" type="error" class="mb-4 mx-5 mt-3" variant="tonal" color="danger"
          density="compact" @click="errorMsg = ''" style="cursor: pointer; white-space: pre-line;" />
      </transition>

      <!-- Abas do formulário -->
      <Step1 @onStepChange="onStepChange" v-model="employeeData" @save="saveEmployee(false)"
        :loading="loading" :show-actions="false" />

  </FormCard>

  <FormCard v-if="step === 2 && isEmployeeStepAllowed(2)" class="employee-form-section">
      <Step2 @onStepChange="onStepChange" v-model="employeeData" @save="saveEmployee(true)"
        :loading="loading" :show-actions="false" :employee-id="employeeId"
        :rehire-tracks-refresh-key="rehireTracksRefreshKey"
        @terminate-contract="openTerminateDialog" @rehire-contract="openRehireDialog" />

  </FormCard>

  <FormCard v-if="step === 3 && isEmployeeStepAllowed(3)" class="employee-form-section">
      <Step3 @onStepChange="onStepChange" :loading="loading" :employee-id="employeeId"
        :allow-edit="false"
        :previous-step="previousEmployeeStep" previous-label-key="t-back" :next-step="nextEmployeeStep" />

  </FormCard>

  <FormCard v-if="step === 4 && isEmployeeStepAllowed(4)" class="employee-form-section">
      <Step4
        @onStepChange="onStepChange"
        :loading="loading"
        :employee-id="employeeId"
        :previous-step="previousEmployeeStep"
        :next-step="nextEmployeeStep"
      />

  </FormCard>

  <FormCard v-if="step === 5 && isEmployeeStepAllowed(5)" class="employee-form-section">
      <Step5
        @onStepChange="onStepChange"
        :loading="loading"
        :employee-id="employeeId"
        :previous-step="previousEmployeeStep"
        :next-step="nextEmployeeStep"
      />

  </FormCard>

  <FormCard v-if="step === 6 && isEmployeeStepAllowed(6)" class="employee-form-section">
    <IntegrationDataCard
      :model-value="employeeData.erpCode"
      :label="t('t-erp-code')"
      readonly
    />
  </FormCard>

  <FormCard v-if="step === 7 && isEmployeeStepAllowed(7)" class="employee-form-section">
    <TabRefundDeductionOrders
      :employee-id="employeeId || ''"
      :employee-name="employeeDisplayName"
      :employee-number="employeeData.employeeNumber"
      :previous-step="previousEmployeeStep"
      :next-step="nextEmployeeStep"
      @onStepChange="onStepChange"
    />
  </FormCard>

  <TerminateEmployeeContractDialog
    v-model="terminateDialog"
    :loading="terminateLoading"
    :server-errors="terminateFieldErrors"
    @onConfirm="terminateEmployeeContract"
    @clear-server-error="clearTerminateFieldError"
  />

  <RehireEmployeeContractDialog
    v-model="rehireDialog"
    :loading="rehireLoading"
    :server-errors="rehireFieldErrors"
    :employee-data="employeeData"
    @onConfirm="rehireEmployeeContract"
    @clear-server-error="clearRehireFieldError"
  />
</template>

<style scoped>
.employee-form-section {
  --employee-custom-input-bg: #ffffff;
  --employee-custom-input-border: #dde1ef;
  --employee-custom-input-text: #ababab;
}

.employee-form-tabs {
  margin-bottom: 24px;
}

.employee-form-section + .employee-form-section {
  margin-top: 24px;
}

@media (max-width: 767px) {
  .employee-form-tabs {
    margin-bottom: 18px;
  }

  .employee-form-section + .employee-form-section {
    margin-top: 18px;
  }
}

/* Estilos para o date picker */
:deep(.dp__input) {
  height: 2.63rem;
}

/* Estilos para inputs de telefone */
.custom-phone-input {
  background-color: var(--employee-custom-input-bg);
  border: 1px solid var(--employee-custom-input-border);
  border-radius: 3px;
  padding: 0;
  color: var(--employee-custom-input-text) !important;
}

/* Ajustes para inputs com label */
:deep(.m-input.--has-label .m-input-input) {
  padding-left: 0 !important;
  padding-right: 0 !important;
  padding-top: 0.8rem !important;
}

:deep(.m-input.--sm .m-input-input),
:deep(.m-input.--sm .m-input-label) {
  font-size: 0.8rem !important;
  color: var(--employee-custom-input-text) !important;
}

/* Placeholder */
:deep(.m-input-input::placeholder) {
  font-size: 0.75rem !important;
}

/* Transição para mensagens de erro */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.5s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Barra de progresso para alertas */
.v-alert {
  position: relative;
  overflow: hidden;
}

.v-alert::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: rgba(0, 0, 0, 0.1);
  transform: scaleX(0);
  transform-origin: left;
  animation: progressBar 5s linear forwards;
}

@keyframes progressBar {
  to {
    transform: scaleX(1);
  }
}

.employee-form-section :deep(.form-card--dark),
.employee-form-section :deep(.form-card--dark .form-card__body) {
  --employee-custom-input-bg: #111827;
  --employee-custom-input-border: #334155;
  --employee-custom-input-text: #cbd5e1;
}
</style>
