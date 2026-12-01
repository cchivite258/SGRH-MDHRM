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
import { normalizeObjectStringFieldsInPlace } from "@/app/common/normalizers";
import { ERP_CODE_MAX_LENGTH, normalizePaymentOrderCode, paymentOrderCodeRules, shouldSavePaymentOrderCode } from "@/app/common/paymentOrderData";
import IntegrationDataCard from "@/components/shared/IntegrationDataCard.vue";

// Components
import ButtonNav from "@/components/employee/create/ButtonNav.vue";
import FormCard from "@/app/common/components/FormCard.vue";
import FormPageHeader from "@/app/common/components/FormPageHeader.vue";
import TerminateEmployeeContractDialog from "@/app/common/components/TerminateEmployeeContractDialog.vue";
import RehireEmployeeContractDialog from "@/app/common/components/RehireEmployeeContractDialog.vue";
import Step1 from "@/components/employee/create/TabGeneralInfo.vue";
import Step2 from "@/components/employee/create/TabInstitution&Classification.vue";
import Step3 from "@/components/employee/create/TabSalaryReview.vue";
import Step4 from "@/components/employee/create/TabDependents.vue";
import Step5 from "@/components/employee/create/TabHealthPlan.vue";
import TabRefundDeductionOrders from "@/components/employee/shared/TabRefundDeductionOrders.vue";

// Stores
import { useEmployeeStore } from '@/store/employee/employeeStore';
import { useProvinceStore } from '@/store/baseTables/countryStore';
import { useInstitutionStore } from '@/store/institution/institutionStore';
import { useDepartmentStore } from '@/store/institution/departmentStore';
import { usePositionStore } from '@/store/institution/positionStore';
import { PERMISSIONS } from "@/app/permissions/constants";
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
const { can, canAny, useFieldAccess } = usePermissions();

const isEmployeeEditRoute = () => route.name === "EditEmployee";
const isEmployeeCreateRoute = () => route.name === "CreateEmployee";
const isEmployeeFormRoute = () => isEmployeeEditRoute() || isEmployeeCreateRoute();

const getRouteEmployeeId = (): string | null => {
  if (!isEmployeeEditRoute()) return null;
  const rawId = route.params.id;
  if (typeof rawId === 'string') return rawId;
  if (Array.isArray(rawId)) return rawId[0] || null;
  return null;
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

const resolveRelationId = (value: unknown): string | number | undefined => {
  if (value == null) return undefined;
  if (typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "object" && "id" in (value as Record<string, unknown>)) {
    return (value as Record<string, unknown>).id as string | number | undefined;
  }
  return undefined;
};

// Refs
const step = ref(1);
const step1Ref = ref<{
  submitForm: () => Promise<void>;
  validateForm: (options?: { showToast?: boolean }) => Promise<boolean>;
} | null>(null);
const step2Ref = ref<{ validateForm: (options?: { showToast?: boolean }) => Promise<boolean> } | null>(null);
const employeeId = ref<string | null>(getRouteEmployeeId());
const routeInstitutionId = ref<string | null>(route.query.institutionId as string || null);
const loading = ref(false);
const errorMsg = ref("");
const apiFieldErrors = ref<Record<string, string[]>>({});
const terminateDialog = ref(false);
const terminateLoading = ref(false);
const terminateFieldErrors = ref<Record<string, string[]>>({});
const rehireDialog = ref(false);
const rehireLoading = ref(false);
const rehireFieldErrors = ref<Record<string, string[]>>({});
const rehireTracksRefreshKey = ref(0);
let alertTimeout: ReturnType<typeof setTimeout> | null = null;

const basicDataValidated = ref(false);
const headerTitle = computed(() => props.cardTitle || (isEmployeeEditRoute() ? t('t-edit-employee') : t('t-add-employee')));
const canUseHeaderSave = computed(() => step.value === 1 || step.value === 2);

// Em criação exigimos permissão de criar; em edição exigimos permissão de actualizar.
const canSaveEmployee = computed(() => (
  isEmployeeCreateRoute()
    ? can(PERMISSIONS.EMPLOYEE.CREATE)
    : can(PERMISSIONS.EMPLOYEE.UPDATE)
));
const canEditPaymentOrderData = computed(() => can(PERMISSIONS.EMPLOYEE.UPDATE_PAYMENT_ORDER_DATA));
const erpCodeRules = computed(() => paymentOrderCodeRules(
  ERP_CODE_MAX_LENGTH,
  t("t-erp-code-invalid"),
  t("t-erp-code-maximum")
));
const isFormReadonly = computed(() => !canSaveEmployee.value);
const headerSaveLabel = computed(() => step.value === 1 ? t('t-proceed') : t('t-save-and-proceed'));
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

// Cada grupo de campos pode ter uma permissão de consulta e outra de edição.
// Assim o ecrã consegue esconder, mostrar só para leitura ou permitir alteração.
const identificationAccess = useFieldAccess(
  PERMISSIONS.EMPLOYEE.FORM_IDENTIFICATION_VIEW,
  PERMISSIONS.EMPLOYEE.FORM_IDENTIFICATION_UPDATE
);
const contactAccess = useFieldAccess(
  PERMISSIONS.EMPLOYEE.FORM_CONTACT_VIEW,
  PERMISSIONS.EMPLOYEE.FORM_CONTACT_UPDATE
);
const institutionAccess = useFieldAccess(
  PERMISSIONS.EMPLOYEE.FORM_INSTITUTION_VIEW,
  PERMISSIONS.EMPLOYEE.FORM_INSTITUTION_UPDATE
);
const hideIdentificationFields = computed(() => identificationAccess.hidden.value);
const identificationReadonly = computed(() => identificationAccess.readonly.value || isFormReadonly.value);
const contactReadonly = computed(() => contactAccess.readonly.value || isFormReadonly.value);
const institutionReadonly = computed(() => institutionAccess.readonly.value || isFormReadonly.value);
const canViewSalaryReview = computed(() =>
  canAny([PERMISSIONS.EMPLOYEE.SALARY_REVIEW_VIEW, PERMISSIONS.EMPLOYEE.SALARY_REVIEW_UPDATE])
);

const getDefaultEmployeeData = (): EmployeeInsertType => ({
  // Dados da primeira tab
  employeeNumber: '',
  firstName: '',
  middleName: '',
  lastName: '',
  gender: '',
  maritalStatus: undefined,
  birthDate: undefined,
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
  idCardExpiryDate: undefined,
  isLifeTimeCard: false,
  idCardIssuanceDate: undefined,
  passportNumber: null,
  passportIssuer: '',
  passportIssuanceDate: undefined,
  passportExpiryDate: undefined,
  enabled: true,

  // Dados da segunda tab
  baseSalary: null,
  grossSalary: null,
  netSalary: null,
  erpCode: null,
  company: undefined,
  department: undefined,
  position: undefined,
  contractDurationType: undefined,
  hireDate: undefined,
  terminationDate: undefined,
  rehireDate: undefined
});

// Dados reativos do formulário
let employeeData = reactive<EmployeeInsertType>(getDefaultEmployeeData());
const employeeDisplayName = computed(() =>
  [employeeData.firstName, employeeData.middleName, employeeData.lastName]
    .map(part => part?.trim())
    .filter(Boolean)
    .join(" ")
);
const persistedErpCode = ref("");

const resetEmployeeData = () => {
  Object.assign(employeeData, getDefaultEmployeeData());
  persistedErpCode.value = "";
};

const loadEmployeeData = async (id: string) => {
  try {
    loading.value = true;
    const response = await employeeService.getEmployeeById(id);

    if (!response.data) {
      throw new Error("Dados do funcionário não disponíveis.");
    }

    const data = response.data;
    Object.assign(employeeData, data);
    persistedErpCode.value = normalizePaymentOrderCode(data.erpCode);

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
  } catch (error) {
    toast.error(t('t-error-loading-employee'));
    console.error('Error loading employee:', error);
  } finally {
    loading.value = false;
  }
};

const applyCreateInstitutionContext = async () => {
  if (!route.query.institutionId) return;

  employeeData.company = Number(route.query.institutionId);
  if (employeeData.company) {
    await departmentStore.fetchDepartments(employeeData.company);
  }

  if (employeeData.department) {
    await positionStore.fetchPositions(employeeData.department);
  }
};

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

  const messages = getApiErrorMessages(error, t('t-error-saving-employee'));
  apiFieldErrors.value = getApiValidationErrors(error);
  messages.forEach((message) => toast.error(message));
  errorMsg.value = Object.keys(apiFieldErrors.value).length > 0 ? "" : messages.join("\n");

  // Configura timeout para limpar a mensagem
  alertTimeout = setTimeout(() => {
    errorMsg.value = "";
    alertTimeout = null;
  }, 5000);
};

const clearApiFieldError = (field: string) => {
  if (!apiFieldErrors.value[field]) return;
  const next = { ...apiFieldErrors.value };
  delete next[field];
  apiFieldErrors.value = next;
};

/**
 * Carrega dados do employee quando em modo de edição
 */
onMounted(async () => {
  if (!isEmployeeFormRoute()) return;

  const routeEmployeeId = getRouteEmployeeId();

  // Em modo edicao, o ID da rota e a fonte de verdade.
  if (routeEmployeeId) {
    employeeId.value = routeEmployeeId;
    basicDataValidated.value = true;
    await loadEmployeeData(routeEmployeeId);
    return;
  }

  // Em modo criação, iniciar sempre formulário limpo.
  employeeStore.clearDraft();
  employeeId.value = null;
  basicDataValidated.value = false;
  resetEmployeeData();
  await applyCreateInstitutionContext();
});

watch(
  () => route.params.id,
  async () => {
    if (!isEmployeeEditRoute()) {
      if (isEmployeeCreateRoute()) {
        employeeStore.clearDraft();
        employeeId.value = null;
        basicDataValidated.value = false;
        resetEmployeeData();
        await applyCreateInstitutionContext();
      }
      return;
    }

    const routeEmployeeId = getRouteEmployeeId();

    if (!routeEmployeeId) {
      employeeId.value = null;
      return;
    }

    if (employeeId.value === routeEmployeeId) return;
    employeeId.value = routeEmployeeId;
    basicDataValidated.value = true;
    await loadEmployeeData(routeEmployeeId);
  }
);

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
  if (employeeId.value || basicDataValidated.value) {
    step.value = value;
    return;
  }

  // No modo criação, só permite avançar para a próxima tab sequencialmente
  if (value === step.value + 1 && basicDataValidated.value) {
    step.value = value;
  }
};

const onBasicDataValidated = () => {
  basicDataValidated.value = true;
};

const onSalaryUpdated = (value: number) => {
  employeeData.baseSalary = value;
};

const proceedFromGeneralInfo = async () => {
  await step1Ref.value?.submitForm();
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

    toast.success(t("t-toast-message-rehire-contract-success"));
    rehireDialog.value = false;
    await loadEmployeeData(employeeId.value);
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

const goBackToList = () => {
  router.push(getReturnToRoute() || '/employee/list');
};

const goToNextAvailableStep = () => {
  const currentStepIndex = employeeFormSteps.value.indexOf(step.value);
  if (currentStepIndex === -1) return;

  const nextStep = employeeFormSteps.value[currentStepIndex + 1];
  if (nextStep) {
    step.value = nextStep;
  }
};

const onHeaderSave = async () => {
  if (!canSaveEmployee.value) {
    toast.warning("Sem permissão para gravar dados do colaborador.");
    return;
  }

  if (step.value === 1) {
    await proceedFromGeneralInfo();
    return;
  }

  if (step.value === 2) {
    const isInstitutionValid = await step2Ref.value?.validateForm({ showToast: false });

    if (!isInstitutionValid) {
      toast.error(t('t-validation-error'));
      return;
    }

    await saveEmployee({ ...employeeData }, false);
  }
};

watch(
  () => employeeData,
  () => {
    if (!employeeId.value && step.value === 1) {
      basicDataValidated.value = false;
    }
  },
  { deep: true }
);

watch(accessibleEmployeeFormTabs, ensureEmployeeStepAllowed, { immediate: true });


// E o watcher deve ficar assim:
watch(() => route.query.tab, (newTab) => {
  if (newTab) {
    const tabNumber = Number(newTab);
    if (!isNaN(tabNumber)) {  // Corrigido: parêntese fechando
      onStepChange(tabNumber);
    }
  }
}, { immediate: true });


/**
 * Salva os dados do employee
 * @param isFinalStep - Indica se é o passo final (salvar e sair)
 */
const saveEmployee = async (payload: EmployeeInsertType, isFinalStep: boolean = false) => {
  if (!canSaveEmployee.value) {
    toast.warning("Sem permissão para gravar dados do colaborador.");
    return;
  }

  try {
    loading.value = true;
    errorMsg.value = "";
    apiFieldErrors.value = {};
    const isEdit = !!employeeId.value;
    console.log('EmployeeInsertType:', payload);

    // Usa os dados recebidos do payload
    Object.assign(employeeData, payload);
    const normalizedPayload = { ...payload } as EmployeeInsertType;
    normalizeObjectStringFieldsInPlace(normalizedPayload as Record<string, any>, {
      employeeNumber: "trimToEmpty",
      firstName: "trimToEmpty",
      middleName: "trimToNull",
      lastName: "trimToEmpty",
      bloodGroup: "trimToNull",
      placeOfBirth: "trimToNull",
      nationality: "trimToNull",
      incomeTaxNumber: "trimToNull",
      socialSecurityNumber: "trimToNull",
      address: "trimToNull",
      postalCode: "trimToNull",
      email: "trimToNull",
      phone: "trimToNull",
      mobile: "trimToNull",
      emergencyContactName: "trimToNull",
      emergencyContactPhone: "trimToNull",
      idCardNumber: "trimToEmpty",
      idCardIssuer: "trimToEmpty",
      passportNumber: "trimToNull",
      passportIssuer: "trimToNull",
    });

    let response;
    if (isEdit) {
      // Modo edição
      const currentEmployeeId = employeeId.value;
      if (!currentEmployeeId) {
        throw new Error(t('t-error-saving-employee'));
      }
      response = await employeeService.updateEmployee(currentEmployeeId, normalizedPayload);
    } else {
      // Modo criação
      response = await employeeService.createEmployee(normalizedPayload);

      if (response?.data?.id) {
        employeeId.value = response.data.id;
        employeeStore.setCurrentEmployeeId(response.data.id);
        basicDataValidated.value = true;
      } else {
        handleApiError(response?.error || new Error(t('t-error-creating-employee')));
        return;
      }
    }

    const savedEmployeeId = employeeId.value;
    if (
      savedEmployeeId &&
      can(PERMISSIONS.EMPLOYEE.UPDATE_PAYMENT_ORDER_DATA) &&
      shouldSavePaymentOrderCode(normalizedPayload.erpCode, persistedErpCode.value, !isEdit)
    ) {
      const paymentResponse = await employeeService.updatePaymentOrderData(
        savedEmployeeId,
        normalizePaymentOrderCode(normalizedPayload.erpCode)
      );

      if (paymentResponse.status === "error") {
        handleApiError(paymentResponse.error);
        return;
      }

      persistedErpCode.value = normalizePaymentOrderCode(paymentResponse.data?.erpCode ?? normalizedPayload.erpCode);
      employeeData.erpCode = persistedErpCode.value || null;
    }

    // Salvar/limpar draft na store
    if (isFinalStep) {
      employeeStore.clearDraft();
    } else {
      employeeStore.setDraftEmployee(employeeData);
    }


    // Feedback de sucesso
    toast.success(isEdit
      ? t('t-employee-updated-success')
      : t('t-employee-created-success'));

    // Redirecionamento ou próxima etapa
    if (isFinalStep) {
      await employeeStore.fetchEmployees();
      goBackToList();
    } else {
      goToNextAvailableStep();
    }
  } catch (error) {
    console.error('Error saving employee:', error);
    handleApiError(error);
  } finally {
    loading.value = false;
  }
};

const saveEmployeePaymentOrder = async () => {
  const savedEmployeeId = employeeId.value;
  if (!savedEmployeeId || !canEditPaymentOrderData.value) return;

  if (!shouldSavePaymentOrderCode(employeeData.erpCode, persistedErpCode.value, false)) {
    toast.success(t("t-employee-updated-success"));
    return;
  }

  loading.value = true;
  errorMsg.value = "";
  try {
    const paymentResponse = await employeeService.updatePaymentOrderData(
      savedEmployeeId,
      normalizePaymentOrderCode(employeeData.erpCode)
    );

    if (paymentResponse.status === "error") {
      handleApiError(paymentResponse.error);
      return;
    }

    persistedErpCode.value = normalizePaymentOrderCode(paymentResponse.data?.erpCode ?? employeeData.erpCode);
    employeeData.erpCode = persistedErpCode.value || null;
    toast.success(t("t-employee-updated-success"));
  } catch (error) {
    handleApiError(error);
  } finally {
    loading.value = false;
  }
};

watch(() => employeeData.erpCode, () => clearApiFieldError("erpCode"));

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
    subtitle="Crie e organize os dados do colaborador em blocos claros."
    :save-label="headerSaveLabel"
    save-icon="ph-arrow-right"
    save-icon-position="end"
    :loading="loading"
    :show-save="canUseHeaderSave && canSaveEmployee"
    :save-disabled="!canUseHeaderSave || !canSaveEmployee"
    @back="goBackToList"
    @save="onHeaderSave"
  />

  <ButtonNav v-model="step" class="employee-form-tabs" :employee-id="employeeId || ''"
    :basic-data-validated="basicDataValidated" />

  <!-- Barra de progresso para carregamento -->
  <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4"></v-progress-linear>

  <!-- Mensagens de erro -->
  <transition name="fade">
    <v-alert v-if="errorMsg" :text="errorMsg" type="error" class="mb-4 mx-5 mt-3" variant="tonal" color="danger"
      density="compact" @click="errorMsg = ''" style="cursor: pointer; white-space: pre-line;" />
  </transition>

  <!-- Abas do formulário -->
  <FormCard v-if="step === 1 && isEmployeeStepAllowed(1)" class="employee-form-section">
    <Step1 ref="step1Ref" @onStepChange="onStepChange" v-model="employeeData"
      @save="(payload) => saveEmployee(payload, false)" :loading="loading" :server-errors="apiFieldErrors"
      :show-actions="false" :readonly="isFormReadonly" :hide-identification-fields="hideIdentificationFields"
      :identification-readonly="identificationReadonly" :contact-readonly="contactReadonly"
      @clear-server-error="clearApiFieldError" @validated="onBasicDataValidated" />
  </FormCard>

  <FormCard v-if="step === 2 && isEmployeeStepAllowed(2)" class="employee-form-section">
    <Step2 ref="step2Ref" @onStepChange="onStepChange" v-model="employeeData"
      @save="(payload) => saveEmployee(payload, false)" :loading="loading" :server-errors="apiFieldErrors"
      :show-actions="false" @clear-server-error="clearApiFieldError" :is-edit-mode="isEmployeeEditRoute()"
      :employee-id="employeeId" :rehire-tracks-refresh-key="rehireTracksRefreshKey"
      :readonly="institutionReadonly" :allow-terminate-contract="can(PERMISSIONS.EMPLOYEE.TERMINATE_CONTRACT)"
      :allow-rehire-contract="can(PERMISSIONS.EMPLOYEE.REHIRE_CONTRACT)"
      @terminate-contract="openTerminateDialog" @rehire-contract="openRehireDialog" />
  </FormCard>

  <FormCard v-if="step === 3 && isEmployeeStepAllowed(3) && canViewSalaryReview" class="employee-form-section">
    <Step3 @onStepChange="onStepChange" :loading="loading" :employee-id="employeeId"
      :previous-step="previousEmployeeStep" previous-label-key="t-back" :next-step="nextEmployeeStep"
      :allow-edit="can(PERMISSIONS.EMPLOYEE.SALARY_REVIEW_UPDATE)" @salaryUpdated="onSalaryUpdated" />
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
      v-model="employeeData.erpCode"
      :label="t('t-erp-code')"
      :placeholder="t('t-enter-erp-code')"
      :rules="erpCodeRules"
      :disabled="!canEditPaymentOrderData"
      :error-messages="apiFieldErrors.erpCode || []"
      :loading="loading"
      :show-save="canEditPaymentOrderData && !!employeeId"
      @save="saveEmployeePaymentOrder"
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

  <div v-if="step === 1 || step === 2" class="employee-form-footer-actions">
    <v-btn
      class="employee-form-footer-actions__back"
      color="secondary"
      variant="outlined"
      :disabled="loading"
      @click="step === 1 ? goBackToList() : onStepChange(1)"
    >
      <i class="ph-arrow-left me-2" />
      {{ step === 1 ? $t('t-back-to-list') : $t('t-back-to-general-info') }}
    </v-btn>

    <v-btn
      class="employee-form-footer-actions__save"
      v-if="canSaveEmployee"
      color="secondary"
      variant="elevated"
      :loading="loading"
      :disabled="loading"
      @click="step === 1 ? proceedFromGeneralInfo() : onHeaderSave()"
    >
      {{ step === 1 ? $t('t-proceed') : headerSaveLabel }}
      <i class="ph-arrow-right ms-2" />
    </v-btn>
  </div>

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

.employee-form-footer-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 24px;
}

.employee-form-footer-actions__save,
.employee-form-footer-actions__back {
  border-radius: 8px;
  font-size: 0.8125rem;
  font-weight: 700;
  letter-spacing: 0;
  min-height: 36px;
  padding-inline: 14px;
  text-transform: none;
}

.employee-form-footer-actions__save {
  box-shadow: none;
}

@media (max-width: 767px) {
  .employee-form-tabs {
    margin-bottom: 18px;
  }

  .employee-form-section + .employee-form-section {
    margin-top: 18px;
  }

  .employee-form-footer-actions {
    flex-direction: column;
    align-items: stretch;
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

