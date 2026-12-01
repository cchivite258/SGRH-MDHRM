import * as XLSX from "xlsx-js-style";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import i18n from "@/plugins/i18n";
import { formateDate } from "@/app/common/dateFormate";
import type { EmployeeRefundDeductionOrder } from "@/app/http/services/amm/refundDeductionOrderService";
import {
  employeeName,
  employeeNumber,
  formatAmount,
  lineTypeLabelKey,
  toAmount,
} from "@/components/paymentOrderPeriod/lines/utils";
import {
  formatIsoDate,
  formatMonthYear,
  statusChipVariant,
  statusLabelKey,
} from "@/components/paymentOrderPeriod/listView/utils";
import type {
  PaymentOrderLineDetail,
  PaymentOrderPeriodStatus,
} from "@/components/paymentOrderPeriod/types";

export type EmployeeRefundDeductionOrderExportContext = {
  employeeName?: string;
  employeeNumber?: string;
  generatedBy?: string;
  fileSuffix?: string;
};

type Rgb = [number, number, number];

const SOFT_BLUE = "DCEBFF";
const LIGHT_GRAY = "F8F9FA";
const BORDER = "D9D9D9";
const CARD_BORDER = "C9D3E0";

const EXCEL_COLORS = {
  text: "212529",
  muted: "64748B",
  primary: "3577F1",
  primaryFill: "E7EFFD",
  success: "0AB39C",
  successFill: "E7F7F5",
  danger: "F06548",
  dangerFill: "FDEDE9",
};

const EXCEL_STATUS_COLORS: Record<PaymentOrderPeriodStatus, { text: string; fill: string }> = {
  OPEN: { text: "299CDB", fill: "E5F3FB" },
  GENERATED: { text: "3577F1", fill: "E7EFFD" },
  SUBMITTED: { text: "C77C0E", fill: "FEF4E4" },
  QUEUED: { text: "C77C0E", fill: "FEF4E4" },
  SENDING: { text: "0AB39C", fill: "E7F7F5" },
  RETRY_SCHEDULED: { text: "C77C0E", fill: "FEF4E4" },
  NEEDS_INTERVENTION: { text: "F06548", fill: "FDEDE9" },
  INTEGRATED: { text: "0AB39C", fill: "E7F7F5" },
  PROCESSED: { text: "FFFFFF", fill: "3577F1" },
  NOTIFIED: { text: "0AB39C", fill: "E7F7F5" },
  POSTED: { text: "0AB39C", fill: "E7F7F5" },
};

const PDF_COLORS = {
  text: [33, 37, 41] as Rgb,
  muted: [100, 116, 139] as Rgb,
  border: [232, 237, 243] as Rgb,
  primary: [53, 119, 241] as Rgb,
  success: [10, 179, 156] as Rgb,
  danger: [240, 101, 72] as Rgb,
  warning: [230, 145, 30] as Rgb,
  info: [41, 156, 219] as Rgb,
};

const PDF_STATUS_COLORS: Record<PaymentOrderPeriodStatus, Rgb> = {
  OPEN: PDF_COLORS.info,
  GENERATED: PDF_COLORS.primary,
  SUBMITTED: PDF_COLORS.warning,
  QUEUED: PDF_COLORS.warning,
  SENDING: PDF_COLORS.success,
  RETRY_SCHEDULED: PDF_COLORS.warning,
  NEEDS_INTERVENTION: PDF_COLORS.danger,
  INTEGRATED: PDF_COLORS.success,
  PROCESSED: PDF_COLORS.primary,
  NOTIFIED: PDF_COLORS.success,
  POSTED: PDF_COLORS.success,
};

const tr = (key: string, params?: Record<string, unknown>) => {
  const translated = (i18n as any).global.t(key, params);
  return typeof translated === "string" ? translated : String(translated);
};

const localeCode = () => {
  const rawLocale = (i18n as any).global.locale;
  const locale = typeof rawLocale === "string" ? rawLocale : rawLocale?.value;
  return locale === "en" ? "en-US" : "pt-PT";
};

const currentDateTime = () =>
  new Date().toLocaleDateString(localeCode(), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const currentDate = () => new Date().toLocaleDateString(localeCode());

const money = (value: unknown) => formatAmount(value);

const periodLabel = (order: EmployeeRefundDeductionOrder) => {
  const period = order.paymentOrderPeriod;
  if (period?.month && period?.year) return formatMonthYear(period.month, period.year);
  const start = order.startDate ? formateDate(order.startDate) : "";
  const end = order.endDate ? formateDate(order.endDate) : "";
  return [start, end].filter(Boolean).join(" - ") || "-";
};

const statusText = (order: EmployeeRefundDeductionOrder) => {
  const key = statusLabelKey(order.paymentOrderPeriod?.status);
  return key === "-" ? "-" : tr(key);
};

const typeText = (type?: EmployeeRefundDeductionOrder["type"] | PaymentOrderLineDetail["type"]) => {
  const key = lineTypeLabelKey(type);
  return key === "-" ? "-" : tr(key);
};

const displayEmployee = (order: EmployeeRefundDeductionOrder, context: EmployeeRefundDeductionOrderExportContext) =>
  context.employeeName?.trim() || employeeName(order);

const displayNumber = (order: EmployeeRefundDeductionOrder, context: EmployeeRefundDeductionOrderExportContext) =>
  context.employeeNumber?.trim() || employeeNumber(order);

const reportTitle = (order: EmployeeRefundDeductionOrder) =>
  `${tr("t-refunds-and-deductions")} - ${periodLabel(order)}`;

const invoiceNumber = (detail: PaymentOrderLineDetail) => detail.invoice?.invoiceNumber || "-";

const invoiceDate = (value?: string | Date | null) => {
  if (!value) return "-";
  return formatIsoDate(value instanceof Date ? value.toISOString() : String(value));
};

const detailInvoiceTotal = (detail: PaymentOrderLineDetail) =>
  detail.invoice?.totalAmount == null ? null : toAmount(detail.invoice.totalAmount);

const detailRefund = (detail: PaymentOrderLineDetail) =>
  detail.type === "REFUND" ? toAmount(detail.amount) : 0;

const detailDeduction = (detail: PaymentOrderLineDetail) =>
  detail.type === "DEDUCTION" ? toAmount(detail.amount) : 0;

const detailRows = (order: EmployeeRefundDeductionOrder) => order.details || [];

const fileBaseName = (context: EmployeeRefundDeductionOrderExportContext) => {
  const number = context.employeeNumber?.trim().replace(/[^\w.-]+/g, "-");
  const suffix = context.fileSuffix?.trim().replace(/[^\w.-]+/g, "-");
  const stamp = new Date().toISOString().slice(0, 10);
  return ["reembolsos-descontos", number || "colaborador", suffix, stamp].filter(Boolean).join("-");
};

const saveFile = (data: BlobPart, fileName: string, mimeType: string) => {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};

const fitText = (pdf: jsPDF, text: string, maxWidth: number) => {
  let output = text || "";
  while (pdf.getTextWidth(output) > maxWidth && output.length > 1) {
    output = `${output.slice(0, -4)}...`;
  }
  return output;
};

const tint = (color: Rgb, amount = 0.86): Rgb =>
  color.map(channel => Math.round(channel + (255 - channel) * amount)) as Rgb;

const infoItems = (order: EmployeeRefundDeductionOrder, context: EmployeeRefundDeductionOrderExportContext) =>
  [
    { label: tr("t-employee-number"), value: displayNumber(order, context) },
    { label: tr("t-type"), value: typeText(order.type) },
    { label: tr("t-period"), value: periodLabel(order) },
    { label: tr("t-start-date"), value: order.startDate ? formateDate(order.startDate) : "-" },
    { label: tr("t-end-date"), value: order.endDate ? formateDate(order.endDate) : "-" },
    { label: tr("t-payment-order-previous-balance"), value: money(order.previousBalance) },
  ];

const amountCards = (order: EmployeeRefundDeductionOrder) => {
  const details = detailRows(order);
  const countLabel = (type: "REFUND" | "DEDUCTION") => {
    const count = details.filter(detail => detail.type === type).length;
    return `${count} ${tr("t-payment-order-lines")}`;
  };
  return [
    {
      title: tr("t-payment-order-refunds"),
      subtitle: countLabel("REFUND"),
      value: order.totalRefund,
      accent: "success" as const,
    },
    {
      title: tr("t-payment-order-deductions"),
      subtitle: countLabel("DEDUCTION"),
      value: order.totalDeduction,
      accent: "danger" as const,
    },
    {
      title: tr("t-payment-order-amount-to-pay"),
      subtitle: `${tr("t-payment-order-balance")}: ${money(order.balance)}`,
      value: order.amountToPay,
      accent: "primary" as const,
    },
  ];
};

const addPdfHeader = (
  pdf: jsPDF,
  order: EmployeeRefundDeductionOrder,
  context: EmployeeRefundDeductionOrderExportContext,
  margin: number,
  pageWidth: number
) => {
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(16);
  pdf.setFont("helvetica", "bold");
  pdf.text(reportTitle(order), margin, margin);

  pdf.setFontSize(9);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(100, 100, 100);
  pdf.text(
    `${tr("t-payment-order-batches-subtitle")} - ${tr("t-status")}: ${statusText(order)}`,
    margin,
    margin + 6
  );

  pdf.setFontSize(11);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(0, 0, 0);
  pdf.text(displayEmployee(order, context), margin, margin + 13);

  pdf.setDrawColor(180, 180, 180);
  pdf.setLineWidth(0.3);
  pdf.line(margin, margin + 18, pageWidth - margin, margin + 18);
};

const drawPdfInfoCard = (
  pdf: jsPDF,
  order: EmployeeRefundDeductionOrder,
  context: EmployeeRefundDeductionOrderExportContext,
  x: number,
  y: number,
  width: number
) => {
  const height = 22;
  const padding = 5;
  pdf.setDrawColor(...PDF_COLORS.border);
  pdf.setLineWidth(0.2);
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(x, y, width, height, 2.5, 2.5, "FD");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7);
  pdf.setTextColor(...PDF_COLORS.muted);
  const eyebrow = tr("t-employee").toUpperCase();
  pdf.text(eyebrow, x + padding, y + 6);

  const status = order.paymentOrderPeriod?.status;
  const label = statusText(order);
  if (label !== "-") {
    const statusColor = (status && PDF_STATUS_COLORS[status]) || PDF_COLORS.primary;
    pdf.setFontSize(6.5);
    const pillWidth = pdf.getTextWidth(label) + 5;
    const pillX = x + width - padding - pillWidth;
    const filled = status ? statusChipVariant(status) === "elevated" : false;
    pdf.setFillColor(...(filled ? statusColor : tint(statusColor)));
    pdf.roundedRect(pillX, y + 2.9, pillWidth, 4, 1, 1, "F");
    pdf.setTextColor(...(filled ? ([255, 255, 255] as Rgb) : statusColor));
    pdf.text(label, pillX + 2.5, y + 5.75);
  }

  const items = infoItems(order, context);
  const itemWidth = (width - padding * 2) / items.length;
  items.forEach((item, index) => {
    const itemX = x + padding + itemWidth * index;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(6.5);
    pdf.setTextColor(...PDF_COLORS.muted);
    pdf.text(fitText(pdf, item.label, itemWidth - 3), itemX, y + 12.5);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.5);
    pdf.setTextColor(...PDF_COLORS.text);
    pdf.text(fitText(pdf, item.value, itemWidth - 3), itemX, y + 17);
  });

  return height;
};

const drawPdfAmountCards = (pdf: jsPDF, order: EmployeeRefundDeductionOrder, x: number, y: number, width: number) => {
  const gap = 4;
  const padding = 4;
  const iconSize = 8;
  const cards = amountCards(order);
  const cardWidth = (width - gap * (cards.length - 1)) / cards.length;
  const accents: Record<(typeof cards)[number]["accent"], Rgb> = {
    success: PDF_COLORS.success,
    danger: PDF_COLORS.danger,
    primary: PDF_COLORS.primary,
  };

  const prepared = cards.map(card => {
    const accent = accents[card.accent];
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    const amountText = money(card.value);
    const amountWidth = pdf.getTextWidth(amountText);
    const textX = padding + iconSize + 3;
    const textWidth = Math.max(28, cardWidth - textX - padding - amountWidth - 3);

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    const titleLines = pdf.splitTextToSize(card.title, textWidth) as string[];
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    const subtitleLines = pdf.splitTextToSize(card.subtitle, textWidth) as string[];
    const contentHeight = 7 + titleLines.length * 4 + subtitleLines.length * 3.6;

    return { card, accent, amountText, amountWidth, textX, titleLines, subtitleLines, contentHeight };
  });

  const height = Math.max(18, ...prepared.map(item => item.contentHeight + 3));

  prepared.forEach((item, index) => {
    const cardX = x + (cardWidth + gap) * index;

    pdf.setDrawColor(...PDF_COLORS.border);
    pdf.setLineWidth(0.2);
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(cardX, y, cardWidth, height, 2.5, 2.5, "FD");

    pdf.setFillColor(...tint(item.accent));
    pdf.roundedRect(cardX + padding, y + (height - iconSize) / 2, iconSize, iconSize, 1.5, 1.5, "F");

    let lineY = y + 7;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.setTextColor(...PDF_COLORS.text);
    item.titleLines.forEach(line => {
      pdf.text(line, cardX + item.textX, lineY);
      lineY += 4;
    });

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(...PDF_COLORS.muted);
    item.subtitleLines.forEach(line => {
      pdf.text(line, cardX + item.textX, lineY);
      lineY += 3.6;
    });

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(...item.accent);
    pdf.text(item.amountText, cardX + cardWidth - padding - item.amountWidth, y + height / 2 + 1.2);
  });

  return height;
};

const addPdfFooter = (
  pdf: jsPDF,
  margin: number,
  pageWidth: number,
  pageHeight: number,
  generatedAt: string,
  userName: string
) => {
  const totalPages = pdf.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    pdf.setPage(page);
    const footerY = pageHeight - 10;
    pdf.setDrawColor(180, 180, 180);
    pdf.setLineWidth(0.3);
    pdf.line(margin, footerY - 6, pageWidth - margin, footerY - 6);

    pdf.setFontSize(7);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(100, 100, 100);

    const footerText = tr("t-spr-system-footer");
    const pageText = tr("t-spr-page-of", { current: page, total: totalPages });
    const dateFooter = `${tr("t-spr-date")}: ${currentDate()}`;
    const generatedText = `${tr("t-spr-generated-at")}: ${generatedAt}`;
    const userFooter = `${tr("t-spr-user")}: ${userName || tr("t-spr-system-user")}`;

    pdf.text(footerText, margin, footerY - 2);
    pdf.text(generatedText, margin, footerY - 8);
    pdf.text(userFooter, margin, footerY - 14);
    pdf.text(pageText, pageWidth - margin - pdf.getTextWidth(pageText), footerY - 2);
    pdf.text(dateFooter, pageWidth - margin - pdf.getTextWidth(dateFooter), footerY - 8);
  }
};

const exportPdf = (order: EmployeeRefundDeductionOrder, context: EmployeeRefundDeductionOrderExportContext) => {
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const generatedAt = currentDateTime();
  const details = detailRows(order);

  addPdfHeader(pdf, order, context, margin, pageWidth);
  const infoY = margin + 22;
  const infoHeight = drawPdfInfoCard(pdf, order, context, margin, infoY, contentWidth);
  const cardsY = infoY + infoHeight + 4;
  const cardsHeight = drawPdfAmountCards(pdf, order, margin, cardsY, contentWidth);

  let tableStart = cardsY + cardsHeight + 6;
  if (order.notes?.trim()) {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(...PDF_COLORS.muted);
    const noteLines = pdf.splitTextToSize(`${tr("t-notes")}: ${order.notes.trim()}`, contentWidth) as string[];
    pdf.text(noteLines, margin, tableStart);
    tableStart += noteLines.length * 4 + 2;
  }

  const head = details.length
    ? [[
      tr("t-invoice-number"),
      tr("t-issue-date"),
      tr("t-service-provision-date"),
      tr("t-type"),
      tr("t-invoice-total-amount"),
      tr("t-payment-order-total-refund"),
      tr("t-payment-order-total-deduction"),
    ]]
    : [[
      tr("t-payment-order-total-refund"),
      tr("t-payment-order-total-deduction"),
      tr("t-payment-order-amount-settled"),
      tr("t-payment-order-balance"),
    ]];

  const invoiceTotalSum = details.reduce((sum, detail) => sum + (detailInvoiceTotal(detail) ?? 0), 0);
  const refundSum = details.reduce((sum, detail) => sum + detailRefund(detail), 0);
  const deductionSum = details.reduce((sum, detail) => sum + detailDeduction(detail), 0);

  const body = details.length
    ? details.map(detail => [
      invoiceNumber(detail),
      invoiceDate(detail.invoice?.issueDate),
      invoiceDate(detail.invoice?.serviceProvisionDate),
      typeText(detail.type),
      detailInvoiceTotal(detail) == null ? "-" : money(detailInvoiceTotal(detail)),
      money(detailRefund(detail)),
      money(detailDeduction(detail)),
    ])
    : [[
      money(order.totalRefund),
      money(order.totalDeduction),
      money(order.amountSettled),
      money(order.balance),
    ]];

  const foot = details.length
    ? [[tr("t-totals").toUpperCase(), "", "", "", money(invoiceTotalSum), money(refundSum), money(deductionSum)]]
    : [[
      tr("t-totals").toUpperCase(),
      "",
      money(order.amountSettled),
      money(order.balance),
    ]];

  autoTable(pdf, {
    startY: tableStart,
    margin: { left: margin, right: margin, bottom: 30 },
    head,
    body,
    foot,
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 1.8, lineWidth: 0.1, lineColor: [200, 200, 200], overflow: "linebreak" },
    headStyles: { fillColor: [66, 66, 66], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8 },
    footStyles: { fillColor: [248, 249, 250], textColor: [0, 0, 0], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [250, 252, 255] },
    columnStyles: details.length
      ? { 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } }
      : { 3: { halign: "right" } },
    didParseCell: (data: { column: { index: number }; cell: { styles: { halign?: string } } }) => {
      const amountColumns = details.length ? [4, 5, 6] : [3];
      if (amountColumns.includes(data.column.index)) data.cell.styles.halign = "right";
    },
  });

  addPdfFooter(pdf, margin, pageWidth, pageHeight, generatedAt, context.generatedBy || "");
  pdf.save(`${fileBaseName(context)}.pdf`);
};

const exportExcel = (order: EmployeeRefundDeductionOrder, context: EmployeeRefundDeductionOrderExportContext) => {
  const columns = 7;
  const blankRow = () => Array<string | number>(columns).fill("");
  const merges: XLSX.Range[] = [];
  const merge = (row: number, startCol: number, endCol: number) => {
    if (endCol > startCol) merges.push({ s: { r: row, c: startCol }, e: { r: row, c: endCol } });
  };
  const data: (string | number)[][] = [];
  const addRow = (row: (string | number)[] = blankRow()) => data.push(row) - 1;

  const titleRow = addRow();
  data[titleRow][0] = reportTitle(order).toUpperCase();
  merge(titleRow, 0, columns - 1);

  const subtitleRow = addRow();
  data[subtitleRow][0] = tr("t-payment-order-batches-subtitle");
  merge(subtitleRow, 0, columns - 1);
  addRow();

  const items = infoItems(order, context);
  const infoHeaderRow = addRow();
  data[infoHeaderRow][0] = tr("t-employee").toUpperCase();
  data[infoHeaderRow][5] = statusText(order);
  merge(infoHeaderRow, 0, 4);
  merge(infoHeaderRow, 5, 6);

  const infoLabelRow = addRow();
  const infoValueRow = addRow();
  items.forEach((item, index) => {
    data[infoLabelRow][index] = item.label;
    data[infoValueRow][index] = item.value;
  });
  addRow();

  const cards = amountCards(order);
  const blocks = [
    { startCol: 0, endCol: 1 },
    { startCol: 2, endCol: 3 },
    { startCol: 4, endCol: 6 },
  ];
  const cardTitleRow = addRow();
  const cardSubtitleRow = addRow();
  const cardValueRow = addRow();
  cards.forEach((card, index) => {
    const block = blocks[index];
    data[cardTitleRow][block.startCol] = card.title;
    merge(cardTitleRow, block.startCol, block.endCol);
    data[cardSubtitleRow][block.startCol] = card.subtitle;
    merge(cardSubtitleRow, block.startCol, block.endCol);
    data[cardValueRow][block.startCol] = toAmount(card.value);
    merge(cardValueRow, block.startCol, block.endCol);
  });
  addRow();

  const details = detailRows(order);
  const sectionRow = addRow();
  data[sectionRow][0] = (details.length ? tr("t-report-details") : tr("t-refunds-and-deductions")).toUpperCase();
  merge(sectionRow, 0, columns - 1);

  const headerRow = details.length
    ? addRow([
      tr("t-invoice-number"),
      tr("t-issue-date"),
      tr("t-service-provision-date"),
      tr("t-type"),
      `${tr("t-invoice-total-amount")} (MT)`,
      `${tr("t-payment-order-total-refund")} (MT)`,
      `${tr("t-payment-order-total-deduction")} (MT)`,
    ])
    : addRow([
      `${tr("t-payment-order-total-refund")} (MT)`,
      `${tr("t-payment-order-total-deduction")} (MT)`,
      `${tr("t-payment-order-amount-settled")} (MT)`,
      `${tr("t-payment-order-balance")} (MT)`,
      "",
      "",
      "",
    ]);

  const firstDataRow = data.length;
  const invoiceTotalSum = details.reduce((sum, detail) => sum + (detailInvoiceTotal(detail) ?? 0), 0);
  const refundSum = details.reduce((sum, detail) => sum + detailRefund(detail), 0);
  const deductionSum = details.reduce((sum, detail) => sum + detailDeduction(detail), 0);
  if (details.length) {
    details.forEach(detail => addRow([
      invoiceNumber(detail),
      invoiceDate(detail.invoice?.issueDate),
      invoiceDate(detail.invoice?.serviceProvisionDate),
      typeText(detail.type),
      detailInvoiceTotal(detail) ?? "",
      detailRefund(detail),
      detailDeduction(detail),
    ]));
  } else {
    addRow([
      toAmount(order.totalRefund),
      toAmount(order.totalDeduction),
      toAmount(order.amountSettled),
      toAmount(order.balance),
      "",
      "",
      "",
    ]);
  }

  const totalsRow = details.length
    ? addRow([tr("t-totals").toUpperCase(), "", "", "", invoiceTotalSum, refundSum, deductionSum])
    : addRow([
      tr("t-totals").toUpperCase(),
      "",
      toAmount(order.amountSettled),
      toAmount(order.balance),
      "",
      "",
      "",
    ]);

  if (order.notes?.trim()) {
    addRow();
    const notesRow = addRow();
    data[notesRow][0] = tr("t-notes");
    data[notesRow][1] = order.notes.trim();
    merge(notesRow, 1, columns - 1);
  }

  addRow();
  const generatedRow = addRow();
  data[generatedRow][0] = tr("t-generated-by");
  data[generatedRow][1] = context.generatedBy || tr("t-spr-system-user");
  data[generatedRow][2] = tr("t-spr-generated-at");
  data[generatedRow][3] = currentDateTime();
  const footerRow = addRow();
  data[footerRow][0] = tr("t-spr-system-footer");
  merge(footerRow, 0, columns - 1);

  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet["!cols"] = [{ wch: 22 }, { wch: 18 }, { wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 20 }, { wch: 18 }];
  sheet["!merges"] = merges;

  const thin = { style: "thin", color: { rgb: BORDER } };
  const cardBorder = { style: "thin", color: { rgb: CARD_BORDER } };
  const border = { top: thin, bottom: thin, left: thin, right: thin };
  const cellAt = (row: number, col: number) => {
    const ref = XLSX.utils.encode_cell({ r: row, c: col });
    if (!sheet[ref]) sheet[ref] = { t: "s", v: "" };
    return sheet[ref];
  };
  const setStyle = (row: number, col: number, style: Record<string, unknown>, format?: string) => {
    const cell = cellAt(row, col);
    cell.s = { ...(cell.s || {}), ...style };
    if (format) cell.z = format;
  };
  const font = (style: Record<string, unknown>) => ({ font: { name: "Calibri", ...style } });
  const styleCard = (startRow: number, endRow: number, startCol: number, endCol: number) => {
    for (let row = startRow; row <= endRow; row += 1) {
      for (let col = startCol; col <= endCol; col += 1) {
        setStyle(row, col, {
          fill: { fgColor: { rgb: "FFFFFF" } },
          border: {
            ...(row === startRow ? { top: cardBorder } : {}),
            ...(row === endRow ? { bottom: cardBorder } : {}),
            ...(col === startCol ? { left: cardBorder } : {}),
            ...(col === endCol ? { right: cardBorder } : {}),
          },
          alignment: { vertical: "center", wrapText: true },
        });
      }
    }
  };
  const moneyFormat = '#,##0.00 "MT"';

  for (let col = 0; col < columns; col += 1) {
    setStyle(titleRow, col, {
      ...font({ sz: 14, bold: true, color: { rgb: "FFFFFF" } }),
      fill: { fgColor: { rgb: "1F3A93" } },
      alignment: { horizontal: "left", vertical: "center" },
    });
  }
  setStyle(subtitleRow, 0, font({ sz: 10, italic: true, color: { rgb: "555555" } }));

  const status = order.paymentOrderPeriod?.status;
  const statusColor = (status && EXCEL_STATUS_COLORS[status]) || { text: EXCEL_COLORS.primary, fill: EXCEL_COLORS.primaryFill };
  styleCard(infoHeaderRow, infoValueRow, 0, columns - 1);
  setStyle(infoHeaderRow, 0, font({ sz: 9, bold: true, color: { rgb: EXCEL_COLORS.muted } }));
  setStyle(infoHeaderRow, 5, {
    ...font({ sz: 9, bold: true, color: { rgb: statusColor.text } }),
    fill: { fgColor: { rgb: statusColor.fill } },
    alignment: { horizontal: "center", vertical: "center" },
  });
  setStyle(infoHeaderRow, 6, { fill: { fgColor: { rgb: statusColor.fill } } });
  items.forEach((_, index) => {
    setStyle(infoLabelRow, index, font({ sz: 9, color: { rgb: EXCEL_COLORS.muted } }));
    setStyle(infoValueRow, index, font({ sz: 10, bold: true, color: { rgb: EXCEL_COLORS.text } }));
  });

  const accentByCard = {
    success: { text: EXCEL_COLORS.success, fill: EXCEL_COLORS.successFill },
    danger: { text: EXCEL_COLORS.danger, fill: EXCEL_COLORS.dangerFill },
    primary: { text: EXCEL_COLORS.primary, fill: EXCEL_COLORS.primaryFill },
  };
  cards.forEach((card, index) => {
    const block = blocks[index];
    const accent = accentByCard[card.accent];
    styleCard(cardTitleRow, cardValueRow, block.startCol, block.endCol);
    for (let col = block.startCol; col <= block.endCol; col += 1) {
      setStyle(cardTitleRow, col, { fill: { fgColor: { rgb: accent.fill } } });
    }
    setStyle(cardTitleRow, block.startCol, font({ sz: 11, bold: true, color: { rgb: accent.text } }));
    setStyle(cardSubtitleRow, block.startCol, font({ sz: 9, color: { rgb: EXCEL_COLORS.muted } }));
    setStyle(cardValueRow, block.startCol, {
      ...font({ sz: 13, bold: true, color: { rgb: EXCEL_COLORS.text } }),
      alignment: { horizontal: "left", vertical: "center" },
    }, moneyFormat);
  });

  for (let col = 0; col < columns; col += 1) {
    setStyle(sectionRow, col, {
      ...font({ sz: 11, bold: true, color: { rgb: "333333" } }),
      fill: { fgColor: { rgb: "E8E8E8" } },
    });
  }

  const tableColumns = details.length ? 7 : 4;
  for (let col = 0; col < tableColumns; col += 1) {
    setStyle(headerRow, col, {
      ...font({ sz: 10, bold: true, color: { rgb: "1F3A93" } }),
      fill: { fgColor: { rgb: SOFT_BLUE } },
      alignment: { horizontal: "left", vertical: "center", wrapText: true },
      border,
    });
  }

  const isAmountColumn = (row: number, col: number) => {
    if (row === totalsRow) return details.length ? col >= 4 : col >= 2;
    return details.length ? col >= 4 : col <= 3;
  };
  for (let row = firstDataRow; row <= totalsRow; row += 1) {
    const isTotals = row === totalsRow;
    const fill = isTotals ? LIGHT_GRAY : (row - firstDataRow) % 2 === 1 ? "FAFCFF" : "FFFFFF";
    for (let col = 0; col < tableColumns; col += 1) {
      const isAmount = isAmountColumn(row, col);
      setStyle(row, col, {
        fill: { fgColor: { rgb: fill } },
        border,
        alignment: { horizontal: isAmount ? "right" : "left", vertical: "center", wrapText: true },
        font: { bold: isTotals },
      }, isAmount ? "#,##0.00" : undefined);
    }
  }

  [0, 2].forEach(col => setStyle(generatedRow, col, font({ bold: true, color: { rgb: "333333" } })));
  setStyle(footerRow, 0, font({ sz: 9, italic: true, color: { rgb: "646464" } }));

  sheet["!rows"] = data.map((_, row) => (row === cardTitleRow || row === cardValueRow ? { hpt: 20 } : {}));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, tr("t-refunds-and-deductions").slice(0, 31));
  const buffer = XLSX.write(workbook, { bookType: "xlsx", type: "array", cellStyles: true });
  saveFile(
    buffer,
    `${fileBaseName(context)}.xlsx`,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
};

const primaryOrder = (orders: EmployeeRefundDeductionOrder[]) => orders[0];

export const exportEmployeeRefundDeductionOrdersToExcel = (
  orders: EmployeeRefundDeductionOrder[],
  context: EmployeeRefundDeductionOrderExportContext
) => {
  const order = primaryOrder(orders);
  if (!order) return;
  exportExcel(order, context);
};

export const exportEmployeeRefundDeductionOrdersToPdf = (
  orders: EmployeeRefundDeductionOrder[],
  context: EmployeeRefundDeductionOrderExportContext
) => {
  const order = primaryOrder(orders);
  if (!order) return;
  exportPdf(order, context);
};
