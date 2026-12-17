import type { Metadata } from "next";
import Link from "next/link";

import { InvoiceDraftForm } from "@/components/internet/invoice-forms";
import { LogoutButton } from "@/components/internet/logout-button";
import { PortalFrame } from "@/components/internet/portal-frame";
import { MainContainer } from "@/components/layout/main-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listInvoiceCustomers } from "@/lib/internet/invoices";
import { requireStaff } from "@/lib/internet/session";

export const metadata: Metadata = {
  title: "New invoice",
  robots: { index: false, follow: false },
};

export default async function NewInvoicePage() {
  await requireStaff();
  const customers = await listInvoiceCustomers();

  return (
    <PortalFrame actions={<LogoutButton />}>
      <MainContainer className="space-y-8 py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl font-semibold tracking-tight">New invoice</h1>
          <Button asChild variant="outline">
            <Link href="/internet/admin/invoices">Back to invoices</Link>
          </Button>
        </div>
        <Card variant="elevated" className="max-w-3xl">
          <CardHeader>
            <CardTitle>Draft</CardTitle>
            <CardDescription>
              Choose service fee or Starlink renewal collection. The category is stored on the
              invoice and is not inferred from the description.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InvoiceDraftForm customers={customers} />
          </CardContent>
        </Card>
      </MainContainer>
    </PortalFrame>
  );
}
