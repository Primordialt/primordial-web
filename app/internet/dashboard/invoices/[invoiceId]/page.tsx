import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LogoutButton } from "@/components/internet/logout-button";
import { PortalFrame } from "@/components/internet/portal-frame";
import { MainContainer } from "@/components/layout/main-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryLabel, formatNgnKobo, methodLabel, statusLabel } from "@/lib/internet/billing";
import { getCustomerInvoice } from "@/lib/internet/invoices";
import { requireCustomer } from "@/lib/internet/session";

type CustomerInvoicePageProps = {
  params: Promise<{ invoiceId: string }>;
};

export const metadata: Metadata = {
  title: "Invoice",
  robots: { index: false, follow: false },
};

export default async function CustomerInvoicePage({ params }: CustomerInvoicePageProps) {
  const principal = await requireCustomer();
  const { invoiceId } = await params;
  const invoice = await getCustomerInvoice(invoiceId, principal.id);
  if (!invoice) notFound();

  return (
    <PortalFrame actions={<LogoutButton />}>
      <MainContainer className="space-y-8 py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-pink">
              {invoice.number}
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">
              {categoryLabel(invoice.category)}
            </h1>
          </div>
          <Button asChild variant="outline">
            <Link href="/internet/dashboard/invoices">Back to invoices</Link>
          </Button>
        </div>

        <Badge variant="outline">{statusLabel(invoice.displayStatus)}</Badge>

        {invoice.category === "service_fee" ? (
          <p className="max-w-2xl text-sm text-muted-foreground">
            This is a Primordial service charge. The amounts below are the bill, the payments
            Primordial has recorded, and the remaining balance.
          </p>
        ) : (
          <p className="max-w-2xl text-sm text-muted-foreground">
            This invoice concerns a Starlink renewal collection handled by Primordial. If it is
            paid, that describes the money recorded. It does not mean the Starlink renewal has
            been completed.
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
              Issued {invoice.issueDate}. Due {invoice.dueDate}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {invoice.lines.map((line) => (
              <p key={line.id}>
                {line.description} · {line.quantity} × {formatNgnKobo(line.unitAmountKobo)} ={" "}
                {formatNgnKobo(line.lineTotalKobo)}
              </p>
            ))}
            {invoice.cancellationReason ? <p>Cancellation: {invoice.cancellationReason}</p> : null}
          </CardContent>
        </Card>

        <Card variant="elevated">
          <CardHeader>
            <CardTitle>Payment history</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {invoice.payments.length === 0 ? (
              <p className="text-muted-foreground">No payments have been recorded.</p>
            ) : (
              invoice.payments.map((payment) => (
                <div key={payment.id}>
                  <p className="font-medium">
                    {payment.kind === "reversal" ? "Reversal" : "Payment"} {formatNgnKobo(payment.amountKobo)}
                  </p>
                  <p className="text-muted-foreground">
                    {payment.paidOn} · {methodLabel(payment.method)}
                    {payment.externalReference ? ` · ${payment.externalReference}` : ""}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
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
