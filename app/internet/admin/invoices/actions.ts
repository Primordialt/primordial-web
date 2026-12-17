"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { nairaToKobo } from "@/lib/internet/billing";
import { InvoiceError, cancelInvoice, createDraftInvoice, issueInvoice, recordPayment, reversePayment, updateDraftInvoice } from "@/lib/internet/invoices";
import { requireStaff } from "@/lib/internet/session";
import {
  cancelInvoiceSchema,
  invoiceDraftSchema,
  invoiceEditSchema,
  invoiceIdSchema,
  paymentInputSchema,
  reversalInputSchema,
} from "@/lib/internet/validation";

export type InvoiceActionState = {
  error?: string;
  success?: string;
};

function readLines(formData: FormData) {
  const descriptions = formData.getAll("lineDescription");
  const quantities = formData.getAll("lineQuantity");
  const units = formData.getAll("lineUnit");
  const lines = [];

  for (let index = 0; index < descriptions.length; index += 1) {
    const description = String(descriptions[index] ?? "");
    const unitAmount = String(units[index] ?? "");
    if (!description.trim() && !unitAmount.trim()) continue;
    lines.push({
      description,
      quantity: quantities[index],
      unitAmount,
    });
  }

  return lines;
}

function moneyLines(
  lines: Array<{ description: string; quantity: number; unitAmount: string }>,
) {
  const converted = [];

  for (const line of lines) {
    const unitAmountKobo = nairaToKobo(line.unitAmount);
    if (unitAmountKobo === null) {
      return { error: "Enter line amounts in naira, with at most two decimal places." };
    }
    converted.push({
      description: line.description,
      quantity: line.quantity,
      unitAmountKobo,
    });
  }

  return { lines: converted };
}

function refreshInvoice(invoiceId: string) {
  revalidatePath("/internet/admin/invoices");
  revalidatePath(`/internet/admin/invoices/${invoiceId}`);
  revalidatePath("/internet/dashboard");
  revalidatePath("/internet/dashboard/invoices");
  revalidatePath(`/internet/dashboard/invoices/${invoiceId}`);
}

export async function createInvoice(
  _previous: InvoiceActionState,
  formData: FormData,
): Promise<InvoiceActionState> {
  const actor = await requireStaff();
  const parsed = invoiceDraftSchema.safeParse({
    customerUserId: formData.get("customerUserId"),
    category: formData.get("category"),
    description: formData.get("description"),
    issueDate: formData.get("issueDate"),
    dueDate: formData.get("dueDate"),
    staffNotes: formData.get("staffNotes") ?? "",
    lines: readLines(formData),
  });

  if (!parsed.success) {
    return { error: "Check the customer, dates, description, and line items." };
  }

  const priced = moneyLines(parsed.data.lines);
  if ("error" in priced) return { error: priced.error };

  try {
    const invoiceId = await createDraftInvoice(actor.role, actor.id, {
      ...parsed.data,
      lines: priced.lines,
    });
    redirect(`/internet/admin/invoices/${invoiceId}`);
  } catch (error) {
    if (error instanceof InvoiceError) return { error: error.message };
    if (typeof error === "object" && error && "digest" in error) throw error;
    console.error("[internet] Invoice create failed.");
    return { error: "The invoice could not be saved." };
  }
}

export async function saveInvoiceDraft(
  _previous: InvoiceActionState,
  formData: FormData,
): Promise<InvoiceActionState> {
  const actor = await requireStaff();
  const parsed = invoiceEditSchema.safeParse({
    invoiceId: formData.get("invoiceId"),
    category: formData.get("category"),
    description: formData.get("description"),
    issueDate: formData.get("issueDate"),
    dueDate: formData.get("dueDate"),
    staffNotes: formData.get("staffNotes") ?? "",
    lines: readLines(formData),
  });

  if (!parsed.success) {
    return { error: "Check the dates, description, and line items." };
  }

  const priced = moneyLines(parsed.data.lines);
  if ("error" in priced) return { error: priced.error };

  try {
    await updateDraftInvoice(actor.role, actor.id, parsed.data.invoiceId, {
      ...parsed.data,
      lines: priced.lines,
    });
  } catch (error) {
    if (error instanceof InvoiceError) return { error: error.message };
    console.error("[internet] Invoice edit failed.");
    return { error: "The invoice could not be saved." };
  }

  refreshInvoice(parsed.data.invoiceId);
  return { success: "Draft saved." };
}

export async function issueInvoiceAction(
  _previous: InvoiceActionState,
  formData: FormData,
): Promise<InvoiceActionState> {
  const actor = await requireStaff();
  const parsed = invoiceIdSchema.safeParse({ invoiceId: formData.get("invoiceId") });
  if (!parsed.success) return { error: "That invoice could not be issued." };

  try {
    await issueInvoice(actor.role, actor.id, parsed.data.invoiceId);
  } catch (error) {
    if (error instanceof InvoiceError) return { error: error.message };
    console.error("[internet] Invoice issue failed.");
    return { error: "The invoice could not be issued." };
  }

  refreshInvoice(parsed.data.invoiceId);
  return { success: "Invoice issued." };
}

export async function cancelInvoiceAction(
  _previous: InvoiceActionState,
  formData: FormData,
): Promise<InvoiceActionState> {
  const actor = await requireStaff();
  const parsed = cancelInvoiceSchema.safeParse({
    invoiceId: formData.get("invoiceId"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) return { error: "Enter a reason for cancelling the invoice." };

  try {
    await cancelInvoice(actor.role, actor.id, parsed.data.invoiceId, parsed.data.reason);
  } catch (error) {
    if (error instanceof InvoiceError) return { error: error.message };
    console.error("[internet] Invoice cancel failed.");
    return { error: "The invoice could not be cancelled." };
  }

  refreshInvoice(parsed.data.invoiceId);
  return { success: "Invoice cancelled." };
}

export async function recordPaymentAction(
  _previous: InvoiceActionState,
  formData: FormData,
): Promise<InvoiceActionState> {
  const actor = await requireStaff();
  const parsed = paymentInputSchema.safeParse({
    invoiceId: formData.get("invoiceId"),
    amount: formData.get("amount"),
    paidOn: formData.get("paidOn"),
    method: formData.get("method"),
    externalReference: formData.get("externalReference") ?? "",
    notes: formData.get("notes") ?? "",
    idempotencyKey: formData.get("idempotencyKey"),
  });

  if (!parsed.success) return { error: "Check the payment amount, date, and method." };

  const amountKobo = nairaToKobo(parsed.data.amount);
  if (amountKobo === null || amountKobo <= 0) {
    return { error: "Enter a payment amount greater than zero." };
  }

  try {
    await recordPayment(actor.role, actor.id, { ...parsed.data, amountKobo });
  } catch (error) {
    if (error instanceof InvoiceError) return { error: error.message };
    console.error("[internet] Payment record failed.");
    return { error: "The payment could not be recorded." };
  }

  refreshInvoice(parsed.data.invoiceId);
  return { success: "Payment recorded. This does not complete a Starlink renewal." };
}

export async function reversePaymentAction(
  _previous: InvoiceActionState,
  formData: FormData,
): Promise<InvoiceActionState> {
  const actor = await requireStaff();
  const parsed = reversalInputSchema.safeParse({
    invoiceId: formData.get("invoiceId"),
    paymentId: formData.get("paymentId"),
    reason: formData.get("reason"),
    idempotencyKey: formData.get("idempotencyKey"),
  });

  if (!parsed.success) return { error: "Enter a reason for the reversal." };

  try {
    await reversePayment(actor.role, actor.id, parsed.data);
  } catch (error) {
    if (error instanceof InvoiceError) return { error: error.message };
    console.error("[internet] Payment reversal failed.");
    return { error: "The payment could not be reversed." };
  }

  refreshInvoice(parsed.data.invoiceId);
  return { success: "Reversal recorded. The original payment remains in the history." };
}
