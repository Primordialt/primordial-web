import type { Metadata } from "next";
import Link from "next/link";

import { LogoutButton } from "@/components/internet/logout-button";
import { PortalFrame } from "@/components/internet/portal-frame";
import { MainContainer } from "@/components/layout/main-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryLabel, formatNgnKobo, statusLabel } from "@/lib/internet/billing";
import { listInvoices } from "@/lib/internet/invoices";
import { requireCustomer } from "@/lib/internet/session";

export const metadata: Metadata = {
  title: "Your invoices",
  robots: { index: false, follow: false },
};

type CustomerInvoiceListProps = {
  searchParams: Promise<{ page?: string }>;
};

export default async function CustomerInvoiceListPage({ searchParams }: CustomerInvoiceListProps) {
  const principal = await requireCustomer();
  const params = await searchParams;
  const page = Number(params.page ?? "1");
  const currentPage = Number.isInteger(page) && page > 0 ? page : 1;
  const { invoices, hasMore } = await listInvoices({
    page: currentPage,
    ownerId: principal.id,
    includeDrafts: false,
  });

  return (
    <PortalFrame actions={<LogoutButton />}>
      <MainContainer className="space-y-8 py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight">Your invoices</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Service fees are charges from Primordial. Starlink renewal invoices show money
              recorded for a renewal collection. Payment does not mean the renewal is complete.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/internet/dashboard">Back to dashboard</Link>
          </Button>
        </div>

        {invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Primordial has not issued any invoices for your account yet.
          </p>
        ) : (
          <Card variant="elevated">
            <CardHeader>
              <CardTitle>Invoices</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Number</th>
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Total</th>
                    <th className="py-2 font-medium">Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((item) => (
                    <tr key={item.id} className="border-t border-border/70">
                      <td className="py-3 pr-3">
                        <Link
                          href={`/internet/dashboard/invoices/${item.id}`}
                          className="text-brand-pink hover:underline"
                        >
                          {item.number}
                        </Link>
                      </td>
                      <td className="py-3 pr-3">{categoryLabel(item.category)}</td>
                      <td className="py-3 pr-3">
                        <Badge variant="outline">{statusLabel(item.displayStatus)}</Badge>
                      </td>
                      <td className="py-3 pr-3">{formatNgnKobo(item.totalKobo)}</td>
                      <td className="py-3">{formatNgnKobo(item.outstandingKobo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        <div className="flex gap-3">
          {currentPage > 1 ? (
            <Button asChild variant="outline">
              <Link href={`/internet/dashboard/invoices?page=${currentPage - 1}`}>Previous</Link>
            </Button>
          ) : null}
          {hasMore ? (
            <Button asChild variant="outline">
              <Link href={`/internet/dashboard/invoices?page=${currentPage + 1}`}>Next</Link>
            </Button>
          ) : null}
        </div>
      </MainContainer>
    </PortalFrame>
  );
}
