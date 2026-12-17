import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  CancelInvoiceForm,
  InvoiceDraftForm,
  IssueInvoiceButton,
  RecordPaymentForm,
  ReversePaymentForm,
} from "@/components/internet/invoice-forms";
import { LogoutButton } from "@/components/internet/logout-button";
import { PortalFrame } from "@/components/internet/portal-frame";
import { MainContainer } from "@/components/layout/main-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryLabel, formatNgnKobo, koboToNairaInput, methodLabel, statusLabel } from "@/lib/internet/billing";
import { getStaffInvoice } from "@/lib/internet/invoices";
import { requireStaff } from "@/lib/internet/session";

type InvoiceDetailPageProps = {
  params: Promise<{ invoiceId: string }>;
};

export const metadata: Metadata = {
  title: "Invoice",
  robots: { index: false, follow: false },
};

export default async function StaffInvoicePage({ params }: InvoiceDetailPageProps) {
  await requireStaff();
  const { invoiceId } = await params;
  const invoice = await getStaffInvoice(invoiceId);
  if (!invoice) notFound();

  const payable = invoice.status === "issued" || invoice.status === "partially_paid";
  const cancellable = (invoice.status === "draft" || invoice.status === "issued") && invoice.paidKobo === 0;

  return (
    <PortalFrame actions={<LogoutButton />}>
      <MainContainer className="space-y-8 py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-pink">
              {invoice.number}
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">
              {invoice.customerName}
            </h1>
          </div>
          <Button asChild variant="outline">
            <Link href="/internet/admin/invoices">Back to invoices</Link>
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Badge variant="brand">{categoryLabel(invoice.category)}</Badge>
          <Badge variant="outline">{statusLabel(invoice.displayStatus)}</Badge>
        </div>

        {invoice.category === "starlink_renewal" ? (
          <p className="max-w-2xl text-sm text-muted-foreground">
            This invoice collects money for Primordial to arrange a Starlink renewal. A paid
            status means the money was recorded. It does not mean the renewal was completed.
          </p>
        ) : (
          <p className="max-w-2xl text-sm text-muted-foreground">
            This invoice is a Primordial service charge for {invoice.customerEmail}.
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Money label="Total" value={formatNgnKobo(invoice.totalKobo)} />
          <Money label="Paid" value={formatNgnKobo(invoice.paidKobo)} />
          <Money label="Outstanding" value={formatNgnKobo(invoice.outstandingKobo)} />
        </div>

        <Card variant="elevated">
          <CardHeader>
            <CardTitle>{invoice.description}</CardTitle>
            <CardDescription>
              Issued {invoice.issueDate}. Due {invoice.dueDate}. Currency NGN.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {invoice.lines.map((line) => (
              <p key={line.id}>
                {line.description} · {line.quantity} × {formatNgnKobo(line.unitAmountKobo)} ={" "}
                {formatNgnKobo(line.lineTotalKobo)}
              </p>
            ))}
            {invoice.staffNotes ? <p className="text-muted-foreground">Notes: {invoice.staffNotes}</p> : null}
            {invoice.cancellationReason ? <p>Cancellation: {invoice.cancellationReason}</p> : null}
          </CardContent>
        </Card>

        {invoice.status === "draft" ? (
          <Card variant="elevated">
            <CardHeader>
              <CardTitle>Edit draft</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <InvoiceDraftForm
                invoiceId={invoice.id}
                defaults={{
                  category: invoice.category,
                  description: invoice.description,
                  issueDate: invoice.issueDate,
                  dueDate: invoice.dueDate,
                  staffNotes: invoice.staffNotes ?? "",
                  lines: invoice.lines.map((line) => ({
                    description: line.description,
                    quantity: line.quantity,
                    unitAmount: koboToNairaInput(line.unitAmountKobo),
                  })),
                }}
              />
              <IssueInvoiceButton invoiceId={invoice.id} />
            </CardContent>
          </Card>
        ) : null}

        <Card variant="elevated">
          <CardHeader>
            <CardTitle>Payments</CardTitle>
            <CardDescription>Manual records entered by staff. These are not bank verifications.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {invoice.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No payments recorded.</p>
            ) : (
              invoice.payments.map((payment) => (
                <div key={payment.id} className="rounded-lg border border-border p-3 text-sm">
                  <p className="font-medium">
                    {payment.kind === "reversal" ? "Reversal" : "Payment"} {formatNgnKobo(payment.amountKobo)}
                  </p>
                  <p className="text-muted-foreground">
                    {payment.paidOn} · {methodLabel(payment.method)}
                    {payment.externalReference ? ` · ${payment.externalReference}` : ""}
                  </p>
                  {payment.notes ? <p className="mt-1">{payment.notes}</p> : null}
                  {payment.kind === "payment" && !payment.reversed ? (
                    <div className="mt-3">
                      <ReversePaymentForm invoiceId={invoice.id} paymentId={payment.id} />
                    </div>
                  ) : null}
                  {payment.reversed ? <p className="mt-2 text-muted-foreground">Reversed</p> : null}
                </div>
              ))
            )}
            {payable ? (
              <RecordPaymentForm key={`${invoice.id}-${invoice.paidKobo}-${invoice.status}`} invoiceId={invoice.id} />
            ) : null}
          </CardContent>
        </Card>

        {cancellable ? (
          <Card variant="elevated">
            <CardHeader>
              <CardTitle>Cancel invoice</CardTitle>
            </CardHeader>
            <CardContent>
              <CancelInvoiceForm invoiceId={invoice.id} />
            </CardContent>
          </Card>
        ) : null}
      </MainContainer>
    </PortalFrame>
  );
}

function Money({ label, value }: { label: string; value: string }) {
  return (
    <Card variant="elevated">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle>{value}</CardTitle>
      </CardHeader>
    </Card>
  );
}
