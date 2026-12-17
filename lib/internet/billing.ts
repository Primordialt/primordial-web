import type { PortalRole } from "@/lib/internet/access";
import { canManageInvoices } from "@/lib/internet/access";

export const invoiceCategories = ["service_fee", "starlink_renewal"] as const;
export const storedInvoiceStatuses = ["draft", "issued", "partially_paid", "paid", "cancelled"] as const;
export const paymentMethods = ["bank_transfer", "cash", "pos", "other"] as const;

export type InvoiceCategory = (typeof invoiceCategories)[number];
export type StoredInvoiceStatus = (typeof storedInvoiceStatuses)[number];
export type DisplayInvoiceStatus = StoredInvoiceStatus | "overdue";
export type PaymentMethod = (typeof paymentMethods)[number];

const MAX_UNIT_KOBO = 9_999_999_999;
const MAX_QUANTITY = 10_000;

export function lagosToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function nairaToKobo(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;

  const [nairaText, fraction = ""] = trimmed.split(".");
  if (nairaText.length > 9) return null;

  const naira = Number(nairaText);
  const koboPart = Number((fraction + "00").slice(0, 2));
  const kobo = naira * 100 + koboPart;

  if (!Number.isSafeInteger(kobo) || kobo > MAX_UNIT_KOBO) return null;
  return kobo;
}

export function lineTotalKobo(quantity: number, unitAmountKobo: number): number | null {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return null;
  if (!Number.isInteger(unitAmountKobo) || unitAmountKobo < 0 || unitAmountKobo > MAX_UNIT_KOBO) {
    return null;
  }

  const total = quantity * unitAmountKobo;
  if (!Number.isSafeInteger(total)) return null;
  return total;
}

export function formatNgnKobo(kobo: number): string {
  const negative = kobo < 0;
  const absolute = Math.abs(kobo);
  const naira = Math.floor(absolute / 100);
  const cents = absolute % 100;
  return `${negative ? "-" : ""}₦${naira.toLocaleString("en-NG")}.${cents.toString().padStart(2, "0")}`;
}

export function koboToNairaInput(kobo: number): string {
  const naira = Math.floor(Math.abs(kobo) / 100);
  const cents = Math.abs(kobo) % 100;
  if (cents === 0) return String(naira);
  return `${naira}.${cents.toString().padStart(2, "0")}`;
}

export function formatInvoiceNumber(sequence: number): string {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error("Invoice sequence must be a positive integer.");
  }

  return `INV-${String(sequence).padStart(6, "0")}`;
}

export function displayInvoiceStatus(
  status: StoredInvoiceStatus,
  dueDate: string,
  today = lagosToday(),
): DisplayInvoiceStatus {
  if ((status === "issued" || status === "partially_paid") && dueDate < today) return "overdue";
  return status;
}

export function customerCanViewInvoice(
  actorId: string,
  ownerId: string,
  status: StoredInvoiceStatus,
): boolean {
  return actorId === ownerId && status !== "draft";
}

export function canRecordInvoicePayment(actorRole: PortalRole): boolean {
  return canManageInvoices(actorRole);
}

export type MoneyPosition = {
  paidKobo: number;
  outstandingKobo: number;
  status: StoredInvoiceStatus;
  category: InvoiceCategory;
};

type MoneyInput = {
  status: StoredInvoiceStatus;
  totalKobo: number;
  paidKobo: number;
  amountKobo: number;
  category: InvoiceCategory;
};

function position(
  input: MoneyInput,
  paidKobo: number,
  status: StoredInvoiceStatus,
): MoneyPosition {
  return {
    paidKobo,
    outstandingKobo: input.totalKobo - paidKobo,
    status,
    category: input.category,
  };
}

export function applyPayment(
  input: MoneyInput,
): { ok: true; position: MoneyPosition } | { ok: false; error: string } {
  if (!Number.isInteger(input.amountKobo) || input.amountKobo <= 0) {
    return { ok: false, error: "Enter a payment amount greater than zero." };
  }

  if (input.status === "draft") {
    return { ok: false, error: "Issue the invoice before recording a payment." };
  }

  if (input.status === "cancelled") {
    return { ok: false, error: "Cancelled invoices cannot receive payments." };
  }

  if (input.status === "paid" || input.paidKobo >= input.totalKobo) {
    return { ok: false, error: "This invoice is already fully paid." };
  }

  const paidKobo = input.paidKobo + input.amountKobo;
  if (paidKobo > input.totalKobo) {
    return { ok: false, error: "That payment is more than the outstanding balance." };
  }

  return {
    ok: true,
    position: position(input, paidKobo, paidKobo === input.totalKobo ? "paid" : "partially_paid"),
  };
}

export function applyReversal(
  input: MoneyInput & { originalAmountKobo: number },
): { ok: true; position: MoneyPosition } | { ok: false; error: string } {
  if (input.status === "cancelled") {
    return { ok: false, error: "Cancelled invoices cannot be adjusted." };
  }

  if (!Number.isInteger(input.amountKobo) || input.amountKobo <= 0) {
    return { ok: false, error: "A reversal amount must be greater than zero." };
  }

  if (input.amountKobo !== input.originalAmountKobo) {
    return { ok: false, error: "A reversal must match the original payment amount." };
  }

  const paidKobo = input.paidKobo - input.amountKobo;
  if (paidKobo < 0) {
    return { ok: false, error: "That reversal is larger than the amount paid." };
  }

  const status: StoredInvoiceStatus =
    paidKobo === 0 ? "issued" : paidKobo === input.totalKobo ? "paid" : "partially_paid";

  return { ok: true, position: position(input, paidKobo, status) };
}

export function sameSubmission(
  existing: { amountKobo: number; kind: "payment" | "reversal" },
  incoming: { amountKobo: number; kind: "payment" | "reversal" },
): boolean {
  return existing.amountKobo === incoming.amountKobo && existing.kind === incoming.kind;
}

export function categoryLabel(category: InvoiceCategory): string {
  return category === "service_fee" ? "Service fee" : "Starlink renewal collection";
}

export function statusLabel(status: DisplayInvoiceStatus): string {
  if (status === "partially_paid") return "Partially paid";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function methodLabel(method: PaymentMethod): string {
  if (method === "bank_transfer") return "Bank transfer";
  if (method === "pos") return "POS";
  return method.charAt(0).toUpperCase() + method.slice(1);
}
