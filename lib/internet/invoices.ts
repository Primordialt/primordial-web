import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";

import { canManageInvoices, type PortalRole } from "@/lib/internet/access";
import {
  applyPayment,
  applyReversal,
  displayInvoiceStatus,
  formatInvoiceNumber,
  lagosToday,
  lineTotalKobo,
  sameSubmission,
  type InvoiceCategory,
  type DisplayInvoiceStatus,
  type PaymentMethod,
  type StoredInvoiceStatus,
} from "@/lib/internet/billing";
import { getBillingDb } from "@/lib/internet/billing-db";
import { getDb } from "@/lib/internet/db";
import { invoice, invoiceAudit, invoiceLine, invoicePayment, user } from "@/lib/internet/schema";

export class InvoiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvoiceError";
  }
}

export type InvoiceLineInput = {
  description: string;
  quantity: number;
  unitAmountKobo: number;
};

export type InvoiceLineView = InvoiceLineInput & {
  id: string;
  lineTotalKobo: number;
};

export type PaymentView = {
  id: string;
  amountKobo: number;
  paidOn: string;
  method: PaymentMethod;
  externalReference: string | null;
  notes: string | null;
  kind: "payment" | "reversal";
  reversesPaymentId: string | null;
  reversed: boolean;
};

export type InvoiceSummary = {
  id: string;
  number: string;
  customerUserId: string;
  customerName: string;
  category: InvoiceCategory;
  description: string;
  issueDate: string;
  dueDate: string;
  totalKobo: number;
  paidKobo: number;
  outstandingKobo: number;
  status: StoredInvoiceStatus;
  displayStatus: DisplayInvoiceStatus;
};

export type InvoiceDetail = InvoiceSummary & {
  customerEmail: string;
  staffNotes: string | null;
  cancellationReason: string | null;
  lines: InvoiceLineView[];
  payments: PaymentView[];
};

const pageSize = 20;

function assertStaff(actorRole: PortalRole) {
  if (!canManageInvoices(actorRole)) {
    throw new InvoiceError("You do not have permission to manage invoices.");
  }
}

function asCategory(value: string): InvoiceCategory | null {
  return value === "service_fee" || value === "starlink_renewal" ? value : null;
}

function asStatus(value: string): StoredInvoiceStatus | null {
  if (
    value === "draft" ||
    value === "issued" ||
    value === "partially_paid" ||
    value === "paid" ||
    value === "cancelled"
  ) {
    return value;
  }
  return null;
}

function asMethod(value: string): PaymentMethod | null {
  if (value === "bank_transfer" || value === "cash" || value === "pos" || value === "other") {
    return value;
  }
  return null;
}

function buildLines(lines: InvoiceLineInput[]) {
  if (lines.length < 1 || lines.length > 8) {
    throw new InvoiceError("Add between 1 and 8 line items.");
  }

  let subtotal = 0;
  const built = lines.map((line) => {
    const description = line.description.trim();
    const lineTotal = lineTotalKobo(line.quantity, line.unitAmountKobo);
    if (description.length < 2 || description.length > 200 || lineTotal === null) {
      throw new InvoiceError("Check each line description, quantity, and amount.");
    }
    subtotal += lineTotal;
    if (!Number.isSafeInteger(subtotal)) {
      throw new InvoiceError("The invoice total is too large.");
    }
    return {
      description,
      quantity: line.quantity,
      unitAmountKobo: line.unitAmountKobo,
      lineTotalKobo: lineTotal,
    };
  });

  return { subtotal, built };
}

function assertDates(issueDate: string, dueDate: string) {
  if (dueDate < issueDate) {
    throw new InvoiceError("The due date must be on or after the issue date.");
  }
}

function paidFromRows(rows: Array<{ kind: string; amountKobo: number }>): number {
  return rows.reduce((sum, row) => {
    if (row.kind === "reversal") return sum - row.amountKobo;
    return sum + row.amountKobo;
  }, 0);
}

function publicDbError(error: unknown): InvoiceError {
  const text = collectErrorText(error);
  if (text.includes("invoice_number_seq") || text.includes("relation") && text.includes("invoice")) {
    return new InvoiceError("Invoices are not available until the billing migration is applied.");
  }
  return new InvoiceError("The invoice could not be saved.");
}

function collectErrorText(error: unknown): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;

  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const record = current as { message?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof record.constraint === "string") parts.push(record.constraint);
    if (typeof record.message === "string") parts.push(record.message);
    current = record.cause;
  }

  return parts.join(" ");
}

function firstSequence(result: unknown): number {
  const rows = Array.isArray(result)
    ? result
    : result && typeof result === "object" && "rows" in result
      ? (result as { rows: unknown[] }).rows
      : [];
  const row = rows[0] as { n?: unknown } | undefined;
  const sequence = Number(row?.n);

  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new InvoiceError("The invoice number could not be reserved.");
  }

  return sequence;
}

async function paidKoboFor(db: Pick<ReturnType<typeof getDb>, "select">, invoiceId: string) {
  const rows = await db
    .select({ kind: invoicePayment.kind, amountKobo: invoicePayment.amountKobo })
    .from(invoicePayment)
    .where(eq(invoicePayment.invoiceId, invoiceId));

  return paidFromRows(rows);
}

function audit(
  tx: Pick<ReturnType<typeof getBillingDb>, "insert">,
  input: {
    invoiceId: string;
    paymentId?: string | null;
    actorUserId: string;
    action: string;
    before?: unknown;
    after?: unknown;
  },
) {
  return tx.insert(invoiceAudit).values({
    id: crypto.randomUUID(),
    invoiceId: input.invoiceId,
    paymentId: input.paymentId ?? null,
    actorUserId: input.actorUserId,
    action: input.action,
    before: input.before === undefined ? null : JSON.stringify(input.before),
    after: input.after === undefined ? null : JSON.stringify(input.after),
    createdAt: new Date(),
  });
}

export async function listInvoiceCustomers() {
  return getDb()
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.role, "customer"))
    .orderBy(user.name)
    .limit(200);
}

export async function listInvoices(input: {
  q?: string;
  category?: string;
  status?: string;
  page: number;
  ownerId?: string;
  includeDrafts: boolean;
}): Promise<{ invoices: InvoiceSummary[]; hasMore: boolean }> {
  const today = lagosToday();
  const filters = [];

  if (input.ownerId) filters.push(eq(invoice.customerUserId, input.ownerId));
  if (!input.includeDrafts) filters.push(sql`${invoice.status} <> 'draft'`);

  if (input.category === "service_fee" || input.category === "starlink_renewal") {
    filters.push(eq(invoice.category, input.category));
  }

  if (input.status === "overdue") {
    filters.push(inArray(invoice.status, ["issued", "partially_paid"]));
    filters.push(sql`${invoice.dueDate} < ${today}`);
  } else if (input.status === "issued" || input.status === "partially_paid") {
    filters.push(eq(invoice.status, input.status));
    filters.push(sql`${invoice.dueDate} >= ${today}`);
  } else if (
    input.status === "draft" ||
    input.status === "paid" ||
    input.status === "cancelled"
  ) {
    filters.push(eq(invoice.status, input.status));
  }

  const term = input.q?.trim();
  if (term) {
    const pattern = `%${term.replace(/[%_\\]/g, "")}%`;
    filters.push(or(ilike(invoice.number, pattern), ilike(user.name, pattern), ilike(user.email, pattern)));
  }

  const page = Number.isInteger(input.page) && input.page > 0 ? input.page : 1;
  const rows = await getDb()
    .select({
      id: invoice.id,
      number: invoice.number,
      customerUserId: invoice.customerUserId,
      customerName: user.name,
      category: invoice.category,
      description: invoice.description,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      totalKobo: invoice.totalKobo,
      status: invoice.status,
    })
    .from(invoice)
    .innerJoin(user, eq(invoice.customerUserId, user.id))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(invoice.createdAt))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);

  const pageRows = rows.slice(0, pageSize);
  const ids = pageRows.map((row) => row.id);
  const paymentRows =
    ids.length === 0
      ? []
      : await getDb()
          .select({
            invoiceId: invoicePayment.invoiceId,
            kind: invoicePayment.kind,
            amountKobo: invoicePayment.amountKobo,
          })
          .from(invoicePayment)
          .where(inArray(invoicePayment.invoiceId, ids));

  const invoices = pageRows.flatMap((row) => {
    const category = asCategory(row.category);
    const status = asStatus(row.status);
    if (!category || !status) return [];
    const paidKobo = paidFromRows(paymentRows.filter((payment) => payment.invoiceId === row.id));
    return [
      {
        id: row.id,
        number: row.number,
        customerUserId: row.customerUserId,
        customerName: row.customerName,
        category,
        description: row.description,
        issueDate: row.issueDate,
        dueDate: row.dueDate,
        totalKobo: row.totalKobo,
        paidKobo,
        outstandingKobo: row.totalKobo - paidKobo,
        status,
        displayStatus: displayInvoiceStatus(status, row.dueDate, today),
      },
    ];
  });

  return { invoices, hasMore: rows.length > pageSize };
}

async function loadDetail(invoiceId: string, ownerId?: string): Promise<InvoiceDetail | null> {
  const filters = [eq(invoice.id, invoiceId)];
  if (ownerId) {
    filters.push(eq(invoice.customerUserId, ownerId));
    filters.push(sql`${invoice.status} <> 'draft'`);
  }

  const [row] = await getDb()
    .select({
      id: invoice.id,
      number: invoice.number,
      customerUserId: invoice.customerUserId,
      customerName: user.name,
      customerEmail: user.email,
      category: invoice.category,
      description: invoice.description,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      totalKobo: invoice.totalKobo,
      status: invoice.status,
      staffNotes: invoice.staffNotes,
      cancellationReason: invoice.cancellationReason,
    })
    .from(invoice)
    .innerJoin(user, eq(invoice.customerUserId, user.id))
    .where(and(...filters))
    .limit(1);

  if (!row) return null;
  const category = asCategory(row.category);
  const status = asStatus(row.status);
  if (!category || !status) return null;

  const lines = await getDb()
    .select({
      id: invoiceLine.id,
      description: invoiceLine.description,
      quantity: invoiceLine.quantity,
      unitAmountKobo: invoiceLine.unitAmountKobo,
      lineTotalKobo: invoiceLine.lineTotalKobo,
    })
    .from(invoiceLine)
    .where(eq(invoiceLine.invoiceId, row.id));

  const payments = await getDb()
    .select({
      id: invoicePayment.id,
      amountKobo: invoicePayment.amountKobo,
      paidOn: invoicePayment.paidOn,
      method: invoicePayment.method,
      externalReference: invoicePayment.externalReference,
      notes: invoicePayment.notes,
      kind: invoicePayment.kind,
      reversesPaymentId: invoicePayment.reversesPaymentId,
    })
    .from(invoicePayment)
    .where(eq(invoicePayment.invoiceId, row.id))
    .orderBy(desc(invoicePayment.createdAt));

  const reversedIds = new Set(
    payments.flatMap((payment) => (payment.reversesPaymentId ? [payment.reversesPaymentId] : [])),
  );
  const paidKobo = paidFromRows(payments);
  const today = lagosToday();

  return {
    id: row.id,
    number: row.number,
    customerUserId: row.customerUserId,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    category,
    description: row.description,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    totalKobo: row.totalKobo,
    paidKobo,
    outstandingKobo: row.totalKobo - paidKobo,
    status,
    displayStatus: displayInvoiceStatus(status, row.dueDate, today),
    staffNotes: ownerId ? null : row.staffNotes,
    cancellationReason: row.cancellationReason,
    lines,
    payments: payments.flatMap((payment) => {
      const method = asMethod(payment.method);
      if (!method || (payment.kind !== "payment" && payment.kind !== "reversal")) return [];
      return [
        {
          ...payment,
          method,
          kind: payment.kind,
          reversed: reversedIds.has(payment.id),
        },
      ];
    }),
  };
}

export function getStaffInvoice(invoiceId: string) {
  return loadDetail(invoiceId);
}

export function getCustomerInvoice(invoiceId: string, customerUserId: string) {
  return loadDetail(invoiceId, customerUserId);
}

export async function createDraftInvoice(
  actorRole: PortalRole,
  actorId: string,
  input: {
    customerUserId: string;
    category: InvoiceCategory;
    description: string;
    issueDate: string;
    dueDate: string;
    staffNotes: string | null;
    lines: InvoiceLineInput[];
  },
) {
  assertStaff(actorRole);
  assertDates(input.issueDate, input.dueDate);
  const { subtotal, built } = buildLines(input.lines);
  const now = new Date();

  try {
    return await getBillingDb().transaction(async (tx) => {
      const [customer] = await tx
        .select({ id: user.id, role: user.role })
        .from(user)
        .where(eq(user.id, input.customerUserId))
        .limit(1);

      if (!customer || customer.role !== "customer") {
        throw new InvoiceError("That customer account could not be found.");
      }

      const sequence = firstSequence(
        await tx.execute(sql`select nextval('invoice_number_seq')::int as n`),
      );
      const invoiceId = crypto.randomUUID();
      const number = formatInvoiceNumber(sequence);

      await tx.insert(invoice).values({
        id: invoiceId,
        number,
        customerUserId: customer.id,
        category: input.category,
        description: input.description.trim(),
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        currency: "NGN",
        subtotalKobo: subtotal,
        totalKobo: subtotal,
        status: "draft",
        staffNotes: input.staffNotes,
        createdByUserId: actorId,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(invoiceLine).values(
        built.map((line) => ({
          id: crypto.randomUUID(),
          invoiceId,
          ...line,
          createdAt: now,
          updatedAt: now,
        })),
      );

      await audit(tx, {
        invoiceId,
        actorUserId: actorId,
        action: "invoice.created",
        after: { number, category: input.category, totalKobo: subtotal, status: "draft", lines: built },
      });

      return invoiceId;
    });
  } catch (error) {
    if (error instanceof InvoiceError) throw error;
    throw publicDbError(error);
  }
}

export async function updateDraftInvoice(
  actorRole: PortalRole,
  actorId: string,
  invoiceId: string,
  input: {
    category: InvoiceCategory;
    description: string;
    issueDate: string;
    dueDate: string;
    staffNotes: string | null;
    lines: InvoiceLineInput[];
  },
) {
  assertStaff(actorRole);
  assertDates(input.issueDate, input.dueDate);
  const { subtotal, built } = buildLines(input.lines);
  const now = new Date();

  try {
    await getBillingDb().transaction(async (tx) => {
      await tx.execute(sql`select ${invoice.id} from ${invoice} where ${invoice.id} = ${invoiceId} for update`);
      const current = await loadLocked(tx, invoiceId);
      if (current.status !== "draft") {
        throw new InvoiceError("Only a draft invoice can be edited.");
      }

      const before = {
        category: current.category,
        description: current.description,
        totalKobo: current.totalKobo,
        status: current.status,
      };

      await tx.delete(invoiceLine).where(eq(invoiceLine.invoiceId, invoiceId));
      await tx
        .update(invoice)
        .set({
          category: input.category,
          description: input.description.trim(),
          issueDate: input.issueDate,
          dueDate: input.dueDate,
          staffNotes: input.staffNotes,
          subtotalKobo: subtotal,
          totalKobo: subtotal,
          updatedAt: now,
        })
        .where(eq(invoice.id, invoiceId));
      await tx.insert(invoiceLine).values(
        built.map((line) => ({
          id: crypto.randomUUID(),
          invoiceId,
          ...line,
          createdAt: now,
          updatedAt: now,
        })),
      );
      await audit(tx, {
        invoiceId,
        actorUserId: actorId,
        action: "invoice.edited",
        before,
        after: { category: input.category, totalKobo: subtotal, status: "draft", lines: built },
      });
    });
  } catch (error) {
    if (error instanceof InvoiceError) throw error;
    throw publicDbError(error);
  }
}

export async function issueInvoice(actorRole: PortalRole, actorId: string, invoiceId: string) {
  assertStaff(actorRole);
  const now = new Date();

  try {
    await getBillingDb().transaction(async (tx) => {
      await tx.execute(sql`select ${invoice.id} from ${invoice} where ${invoice.id} = ${invoiceId} for update`);
      const current = await loadLocked(tx, invoiceId);
      if (current.status !== "draft") {
        throw new InvoiceError("Only a draft invoice can be issued.");
      }

      await tx
        .update(invoice)
        .set({ status: "issued", updatedAt: now })
        .where(eq(invoice.id, invoiceId));
      await audit(tx, {
        invoiceId,
        actorUserId: actorId,
        action: "invoice.issued",
        before: { status: "draft" },
        after: { status: "issued" },
      });
    });
  } catch (error) {
    if (error instanceof InvoiceError) throw error;
    throw publicDbError(error);
  }
}

export async function cancelInvoice(
  actorRole: PortalRole,
  actorId: string,
  invoiceId: string,
  reason: string,
) {
  assertStaff(actorRole);
  const trimmed = reason.trim();
  if (trimmed.length < 2 || trimmed.length > 500) {
    throw new InvoiceError("Enter a reason for cancelling the invoice.");
  }

  const now = new Date();

  try {
    await getBillingDb().transaction(async (tx) => {
      await tx.execute(sql`select ${invoice.id} from ${invoice} where ${invoice.id} = ${invoiceId} for update`);
      const current = await loadLocked(tx, invoiceId);
      const paid = await paidKoboFor(tx, invoiceId);
      if ((current.status !== "draft" && current.status !== "issued") || paid !== 0) {
        throw new InvoiceError("Only an unpaid draft or issued invoice can be cancelled.");
      }

      await tx
        .update(invoice)
        .set({ status: "cancelled", cancellationReason: trimmed, updatedAt: now })
        .where(eq(invoice.id, invoiceId));
      await audit(tx, {
        invoiceId,
        actorUserId: actorId,
        action: "invoice.cancelled",
        before: { status: current.status },
        after: { status: "cancelled", reason: trimmed },
      });
    });
  } catch (error) {
    if (error instanceof InvoiceError) throw error;
    throw publicDbError(error);
  }
}

export async function recordPayment(
  actorRole: PortalRole,
  actorId: string,
  input: {
    invoiceId: string;
    amountKobo: number;
    paidOn: string;
    method: PaymentMethod;
    externalReference: string | null;
    notes: string | null;
    idempotencyKey: string;
  },
) {
  assertStaff(actorRole);

  try {
    await getBillingDb().transaction(async (tx) => {
      await tx.execute(
        sql`select ${invoice.id} from ${invoice} where ${invoice.id} = ${input.invoiceId} for update`,
      );
      const current = await loadLocked(tx, input.invoiceId);
      const paid = await paidKoboFor(tx, input.invoiceId);
      const decision = applyPayment({
        status: current.status,
        totalKobo: current.totalKobo,
        paidKobo: paid,
        amountKobo: input.amountKobo,
        category: current.category,
      });

      if (!decision.ok) throw new InvoiceError(decision.error);

      const paymentId = crypto.randomUUID();
      await tx.insert(invoicePayment).values({
        id: paymentId,
        invoiceId: input.invoiceId,
        amountKobo: input.amountKobo,
        paidOn: input.paidOn,
        method: input.method,
        externalReference: input.externalReference,
        notes: input.notes,
        recordedByUserId: actorId,
        kind: "payment",
        idempotencyKey: input.idempotencyKey,
        createdAt: new Date(),
      });
      await tx
        .update(invoice)
        .set({ status: decision.position.status, updatedAt: new Date() })
        .where(eq(invoice.id, input.invoiceId));
      await audit(tx, {
        invoiceId: input.invoiceId,
        paymentId,
        actorUserId: actorId,
        action: "payment.recorded",
        before: { status: current.status, paidKobo: paid, category: current.category },
        after: {
          status: decision.position.status,
          paidKobo: decision.position.paidKobo,
          outstandingKobo: decision.position.outstandingKobo,
          category: decision.position.category,
          amountKobo: input.amountKobo,
        },
      });
    });
  } catch (error) {
    if (error instanceof InvoiceError) throw error;
    const text = collectErrorText(error);
    if (text.includes("invoice_payment_idempotency_unique")) {
      const [existing] = await getDb()
        .select({ amountKobo: invoicePayment.amountKobo, kind: invoicePayment.kind })
        .from(invoicePayment)
        .where(
          and(
            eq(invoicePayment.invoiceId, input.invoiceId),
            eq(invoicePayment.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);

      if (
        existing &&
        (existing.kind === "payment" || existing.kind === "reversal") &&
        sameSubmission(
          { amountKobo: existing.amountKobo, kind: existing.kind },
          { amountKobo: input.amountKobo, kind: "payment" },
        )
      ) {
        return;
      }

      throw new InvoiceError("That submission did not match the payment already recorded.");
    }

    if (text.includes("invoice_payment_reference_unique")) {
      throw new InvoiceError("A payment with that reference is already recorded for this invoice.");
    }

    throw publicDbError(error);
  }
}

export async function reversePayment(
  actorRole: PortalRole,
  actorId: string,
  input: {
    invoiceId: string;
    paymentId: string;
    reason: string;
    idempotencyKey: string;
  },
) {
  assertStaff(actorRole);
  const reason = input.reason.trim();
  if (reason.length < 2 || reason.length > 500) {
    throw new InvoiceError("Enter a reason for the reversal.");
  }

  try {
    await getBillingDb().transaction(async (tx) => {
      await tx.execute(
        sql`select ${invoice.id} from ${invoice} where ${invoice.id} = ${input.invoiceId} for update`,
      );
      const current = await loadLocked(tx, input.invoiceId);
      const [original] = await tx
        .select({
          id: invoicePayment.id,
          amountKobo: invoicePayment.amountKobo,
          kind: invoicePayment.kind,
          invoiceId: invoicePayment.invoiceId,
        })
        .from(invoicePayment)
        .where(eq(invoicePayment.id, input.paymentId))
        .limit(1);

      if (!original || original.invoiceId !== input.invoiceId || original.kind !== "payment") {
        throw new InvoiceError("That payment could not be found.");
      }

      const [existingReversal] = await tx
        .select({ id: invoicePayment.id })
        .from(invoicePayment)
        .where(eq(invoicePayment.reversesPaymentId, original.id))
        .limit(1);

      if (existingReversal) {
        throw new InvoiceError("That payment has already been reversed.");
      }

      const paid = await paidKoboFor(tx, input.invoiceId);
      const decision = applyReversal({
        status: current.status,
        totalKobo: current.totalKobo,
        paidKobo: paid,
        amountKobo: original.amountKobo,
        originalAmountKobo: original.amountKobo,
        category: current.category,
      });

      if (!decision.ok) throw new InvoiceError(decision.error);

      const reversalId = crypto.randomUUID();
      await tx.insert(invoicePayment).values({
        id: reversalId,
        invoiceId: input.invoiceId,
        amountKobo: original.amountKobo,
        paidOn: lagosToday(),
        method: "other",
        externalReference: null,
        notes: reason,
        recordedByUserId: actorId,
        kind: "reversal",
        reversesPaymentId: original.id,
        idempotencyKey: input.idempotencyKey,
        createdAt: new Date(),
      });
      await tx
        .update(invoice)
        .set({ status: decision.position.status, updatedAt: new Date() })
        .where(eq(invoice.id, input.invoiceId));
      await audit(tx, {
        invoiceId: input.invoiceId,
        paymentId: reversalId,
        actorUserId: actorId,
        action: "payment.reversed",
        before: { status: current.status, paidKobo: paid, paymentId: original.id },
        after: {
          status: decision.position.status,
          paidKobo: decision.position.paidKobo,
          outstandingKobo: decision.position.outstandingKobo,
          category: decision.position.category,
          reason,
        },
      });
    });
  } catch (error) {
    if (error instanceof InvoiceError) throw error;
    const text = collectErrorText(error);
    if (text.includes("invoice_payment_idempotency_unique") || text.includes("invoice_payment_reversal_unique")) {
      throw new InvoiceError("That reversal was already recorded.");
    }
    throw publicDbError(error);
  }
}

async function loadLocked(
  tx: Pick<ReturnType<typeof getBillingDb>, "select">,
  invoiceId: string,
) {
  const [current] = await tx
    .select({
      id: invoice.id,
      category: invoice.category,
      description: invoice.description,
      totalKobo: invoice.totalKobo,
      status: invoice.status,
    })
    .from(invoice)
    .where(eq(invoice.id, invoiceId))
    .limit(1);

  const category = current ? asCategory(current.category) : null;
  const status = current ? asStatus(current.status) : null;
  if (!current || !category || !status) {
    throw new InvoiceError("That invoice could not be found.");
  }

  return { ...current, category, status };
}
