import HttpService from "@/app/http/httpService";
import type {
  PaymentOrderLine,
  PaymentOrderLineType,
  PaymentOrderPeriodId,
  PaymentOrderPeriodStatus,
  PaymentOrderSettleItem,
} from "@/components/paymentOrderPeriod/types";

interface ApiResponse<T> {
  data?: T;
  content?: T;
  meta?: any;
  metadata?: any;
}

const ENDPOINT = "/amm/refund-deduction-orders";
const EMPLOYEE_ORDERS_INCLUDES = "paymentOrderPeriod,details,details.invoice";

export type EmployeeRefundDeductionOrderPeriod = {
  id?: string;
  year?: number | null;
  month?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  status?: PaymentOrderPeriodStatus | null;
};

export type EmployeeRefundDeductionOrder = PaymentOrderLine & {
  previousBalanceType?: PaymentOrderLineType | null;
  paymentOrderPeriod?: EmployeeRefundDeductionOrderPeriod | null;
};

export type EmployeeRefundDeductionOrderPage = {
  content: EmployeeRefundDeductionOrder[];
  meta: {
    totalElements: number;
    page: number;
    size: number;
    totalPages: number;
  };
};
const BY_PERIOD_INCLUDES = "employee,details";
const BY_PERIOD_PAGE_SIZE = 5000;

const getContent = <T>(response: ApiResponse<T[]> | T[]): T[] => {
  if (Array.isArray(response)) return response;
  return response.content ?? response.data ?? [];
};

const getMeta = <T>(response: ApiResponse<T[]> | T[], fallbackLength: number) => {
  if (Array.isArray(response)) {
    return {
      totalElements: fallbackLength,
      page: 0,
      size: fallbackLength || 10,
      totalPages: 1,
    };
  }

  const meta = response.metadata ?? response.meta;
  const resolvedSize = meta?.size ?? meta?.itemsPerPage ?? fallbackLength;
  const pageSize = resolvedSize || 10;

  return {
    totalElements: meta?.totalElements ?? fallbackLength,
    page: meta?.page ?? meta?.currentPage ?? 0,
    size: pageSize,
    totalPages: meta?.totalPages ?? Math.max(1, Math.ceil(fallbackLength / pageSize)),
  };
};

const resolveItem = <T>(response: ApiResponse<T> | T): T => {
  if (response && typeof response === "object" && ("data" in response || "content" in response)) {
    const wrapped = response as ApiResponse<T>;
    return (wrapped.data ?? wrapped.content) as T;
  }

  return response as T;
};

export default class RefundDeductionOrderService extends HttpService {
  async getByEmployee(
    employeeId: string,
    page: number = 0,
    size: number = 10,
    sortColumn: string = "createdAt",
    direction: string = "desc",
    queryValue?: string
  ): Promise<EmployeeRefundDeductionOrderPage> {
    try {
      const params = new URLSearchParams({
        page: String(page),
        size: String(size),
        sortColumn,
        direction,
        includes: EMPLOYEE_ORDERS_INCLUDES,
      });

      const search = queryValue?.trim();
      if (search) {
        params.append("query_props", "type,notes");
        params.append("query_operator", "OR");
        params.append("query_value", search);
      }

      const response = await this.get<ApiResponse<EmployeeRefundDeductionOrder[]> | EmployeeRefundDeductionOrder[]>(
        `/human-resource/employees/${employeeId}/refund-deduction-orders?${params.toString()}`
      );
      const content = getContent<EmployeeRefundDeductionOrder>(response);

      return {
        content,
        meta: getMeta(response, content.length),
      };
    } catch (error) {
      console.error("Erro ao buscar reembolsos e descontos do colaborador:", error);
      throw this.handleError(error);
    }
  }

  async getById(id: string): Promise<EmployeeRefundDeductionOrder> {
    try {
      const response = await this.get<ApiResponse<EmployeeRefundDeductionOrder> | EmployeeRefundDeductionOrder>(
        `${ENDPOINT}/${id}?includes=paymentOrderPeriod,employee,details,details.invoice`
      );
      return resolveItem(response);
    } catch (error) {
      console.error("Erro ao buscar ordem de reembolso/desconto:", error);
      throw this.handleError(error);
    }
  }

  async getAllByPeriod(periodId: PaymentOrderPeriodId): Promise<PaymentOrderLine[]> {
    try {
      const params = new URLSearchParams({
        page: "0",
        size: String(BY_PERIOD_PAGE_SIZE),
        sortColumn: "createdAt",
        direction: "asc",
        includes: BY_PERIOD_INCLUDES,
      });

      const response = await this.get<ApiResponse<PaymentOrderLine[]> | PaymentOrderLine[]>(
        `${ENDPOINT}/by-period/${periodId}?${params.toString()}`
      );

      return getContent<PaymentOrderLine>(response);
    } catch (error) {
      console.error("Erro ao buscar ordens de reembolsos e descontos do período:", error);
      throw this.handleError(error);
    }
  }

  async bulkUpdateByPeriod(
    periodId: PaymentOrderPeriodId,
    items: PaymentOrderSettleItem[]
  ): Promise<PaymentOrderLine[]> {
    try {
      const response = await this.put<ApiResponse<PaymentOrderLine[]> | PaymentOrderLine[]>(
        `${ENDPOINT}/by-period/${periodId}`,
        { items }
      );

      return getContent<PaymentOrderLine>(response);
    } catch (error) {
      console.error("Erro ao actualizar ordens de reembolsos e descontos:", error);
      throw this.handleError(error);
    }
  }

  async updateOrder(id: string, payload: { amountSettled: number; notes?: string }): Promise<PaymentOrderLine> {
    try {
      const response = await this.put<ApiResponse<PaymentOrderLine> | PaymentOrderLine>(
        `${ENDPOINT}/${id}`,
        payload
      );
      return resolveItem(response);
    } catch (error) {
      console.error("Erro ao actualizar ordem de reembolso/desconto:", error);
      throw this.handleError(error);
    }
  }

  private handleError(error: any) {
    if (error.response) {
      return {
        message: error.response.data?.message || "Erro na requisicao",
        error: error.response.data?.error || null,
        status: error.response.status,
        response: error.response,
      };
    }

    return {
      message: "Erro de conexao",
      error: null,
      status: 503,
    };
  }
}
