"use client";

import { useActionState, useState } from "react";

import {
  cancelInvoiceAction,
  createInvoice,
  issueInvoiceAction,
  recordPaymentAction,
  reversePaymentAction,
  saveInvoiceDraft,
  type InvoiceActionState,
} from "@/app/internet/admin/invoices/actions";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { InvoiceCategory } from "@/lib/internet/billing";

const initialState: InvoiceActionState = {};

const selectClass =
  "flex h-10 w-full rounded-lg border border-input bg-background/80 px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Feedback({ state }: { state: InvoiceActionState }) {
  return (
    <>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <p role="status" className="text-sm text-brand-green">
          {state.success}
        </p>
      ) : null}
    </>
  );
}

type LineDefault = {
  description: string;
  quantity: number;
  unitAmount: string;
};

export function InvoiceDraftForm({
  customers,
  invoiceId,
  defaults,
}: {
  customers?: Array<{ id: string; name: string; email: string }>;
  invoiceId?: string;
  defaults?: {
    customerUserId?: string;
    category: InvoiceCategory;
    description: string;
    issueDate: string;
    dueDate: string;
    staffNotes: string;
    lines: LineDefault[];
  };
}) {
  const action = invoiceId ? saveInvoiceDraft : createInvoice;
  const [state, formAction, pending] = useActionState(action, initialState);
  const [lines, setLines] = useState<LineDefault[]>(
    defaults?.lines.length ? defaults.lines : [{ description: "", quantity: 1, unitAmount: "" }],
  );

  return (
    <form action={formAction} className="space-y-4">
      {invoiceId ? <input type="hidden" name="invoiceId" value={invoiceId} /> : null}
      {customers ? (
        <FormField label="Customer" htmlFor="invoice-customer" required>
          <select
            id="invoice-customer"
            name="customerUserId"
            defaultValue={defaults?.customerUserId ?? ""}
            className={selectClass}
            required
            disabled={pending}
          >
            <option value="">Select a customer</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name} ({customer.email})
              </option>
            ))}
          </select>
        </FormField>
      ) : null}
      <FormField label="Category" htmlFor="invoice-category" required>
        <select
          id="invoice-category"
          name="category"
          defaultValue={defaults?.category ?? "service_fee"}
          className={selectClass}
          disabled={pending}
        >
          <option value="service_fee">Service fee</option>
          <option value="starlink_renewal">Starlink renewal collection</option>
        </select>
      </FormField>
      <FormField label="Description" htmlFor="invoice-description" required>
        <Textarea
          id="invoice-description"
          name="description"
          defaultValue={defaults?.description ?? ""}
          className="min-h-20"
          required
          disabled={pending}
        />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Issue date" htmlFor="invoice-issue" required>
          <Input
            id="invoice-issue"
            name="issueDate"
            type="date"
            defaultValue={defaults?.issueDate ?? ""}
            required
            disabled={pending}
          />
        </FormField>
        <FormField label="Due date" htmlFor="invoice-due" required>
          <Input
            id="invoice-due"
            name="dueDate"
            type="date"
            defaultValue={defaults?.dueDate ?? ""}
            required
            disabled={pending}
          />
        </FormField>
      </div>
      <div className="space-y-3">
        <p className="text-sm font-medium">Line items</p>
        {lines.map((line, index) => (
          <div key={index} className="grid gap-3 sm:grid-cols-[1fr_6rem_8rem]">
            <Input
              name="lineDescription"
              aria-label={`Line ${index + 1} description`}
              defaultValue={line.description}
              placeholder="Description"
              disabled={pending}
            />
            <Input
              name="lineQuantity"
              aria-label={`Line ${index + 1} quantity`}
              type="number"
              min={1}
              max={10000}
              defaultValue={line.quantity}
              disabled={pending}
            />
            <Input
              name="lineUnit"
              aria-label={`Line ${index + 1} unit amount in naira`}
              inputMode="decimal"
              defaultValue={line.unitAmount}
              placeholder="Amount (NGN)"
              disabled={pending}
            />
          </div>
        ))}
        {lines.length < 8 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLines((current) => [...current, { description: "", quantity: 1, unitAmount: "" }])}
          >
            Add line
          </Button>
        ) : null}
      </div>
      <FormField label="Staff notes" htmlFor="invoice-notes" hint="Visible to staff only.">
        <Textarea
          id="invoice-notes"
          name="staffNotes"
          defaultValue={defaults?.staffNotes ?? ""}
          className="min-h-20"
          disabled={pending}
        />
      </FormField>
      <Feedback state={state} />
      <Button type="submit" variant="brand" disabled={pending}>
        {pending ? "Saving..." : invoiceId ? "Save draft" : "Create draft"}
      </Button>
    </form>
  );
}

export function IssueInvoiceButton({ invoiceId }: { invoiceId: string }) {
  const [state, action, pending] = useActionState(issueInvoiceAction, initialState);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <Feedback state={state} />
      <Button type="submit" variant="brand" disabled={pending}>
        {pending ? "Issuing..." : "Issue invoice"}
      </Button>
    </form>
  );
}

export function CancelInvoiceForm({ invoiceId }: { invoiceId: string }) {
  const [state, action, pending] = useActionState(cancelInvoiceAction, initialState);

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <FormField label="Cancellation reason" htmlFor={`cancel-${invoiceId}`} required>
        <Textarea id={`cancel-${invoiceId}`} name="reason" className="min-h-20" required disabled={pending} />
      </FormField>
      <Feedback state={state} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Cancelling..." : "Cancel invoice"}
      </Button>
    </form>
  );
}

export function RecordPaymentForm({ invoiceId }: { invoiceId: string }) {
  const [state, action, pending] = useActionState(recordPaymentAction, initialState);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <FormField label="Amount received (NGN)" htmlFor={`pay-amount-${invoiceId}`} required>
        <Input id={`pay-amount-${invoiceId}`} name="amount" inputMode="decimal" required disabled={pending} />
      </FormField>
      <FormField label="Payment date" htmlFor={`pay-date-${invoiceId}`} required>
        <Input id={`pay-date-${invoiceId}`} name="paidOn" type="date" required disabled={pending} />
      </FormField>
      <FormField label="Method" htmlFor={`pay-method-${invoiceId}`} required>
        <select id={`pay-method-${invoiceId}`} name="method" className={selectClass} disabled={pending}>
          <option value="bank_transfer">Bank transfer</option>
          <option value="cash">Cash</option>
          <option value="pos">POS</option>
          <option value="other">Other</option>
        </select>
      </FormField>
      <FormField label="Reference" htmlFor={`pay-reference-${invoiceId}`}>
        <Input id={`pay-reference-${invoiceId}`} name="externalReference" disabled={pending} />
      </FormField>
      <FormField label="Notes" htmlFor={`pay-notes-${invoiceId}`}>
        <Textarea id={`pay-notes-${invoiceId}`} name="notes" className="min-h-20" disabled={pending} />
      </FormField>
      <p className="text-xs text-muted-foreground">
        Recording a payment updates the financial balance only. It does not complete a Starlink renewal.
      </p>
      <Feedback state={state} />
      <Button type="submit" variant="brand" disabled={pending}>
        {pending ? "Recording..." : "Record payment"}
      </Button>
    </form>
  );
}

export function ReversePaymentForm({
  invoiceId,
  paymentId,
}: {
  invoiceId: string;
  paymentId: string;
}) {
  const [state, action, pending] = useActionState(reversePaymentAction, initialState);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="paymentId" value={paymentId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <FormField label="Reversal reason" htmlFor={`reverse-${paymentId}`} required>
        <Input id={`reverse-${paymentId}`} name="reason" required disabled={pending} />
      </FormField>
      <Feedback state={state} />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Reversing..." : "Reverse payment"}
      </Button>
    </form>
  );
}
