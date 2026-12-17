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
import { requireStaff } from "@/lib/internet/session";

export const metadata: Metadata = {
  title: "Invoices",
  robots: { index: false, follow: false },
};

type InvoiceListPageProps = {
  searchParams: Promise<{ q?: string; category?: string; status?: string; page?: string }>;
};

export default async function InvoiceListPage({ searchParams }: InvoiceListPageProps) {
  await requireStaff();
  const params = await searchParams;
  const page = Number(params.page ?? "1");
  const { invoices, hasMore } = await listInvoices({
    q: params.q,
    category: params.category,
    status: params.status,
    page: Number.isInteger(page) ? page : 1,
    includeDrafts: true,
  });
  const currentPage = Number.isInteger(page) && page > 0 ? page : 1;

  return (
    <PortalFrame actions={<LogoutButton />}>
      <MainContainer className="space-y-8 py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight">Invoices</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Service fees and Starlink renewal collections are billed separately. Recording a
              payment does not complete a Starlink renewal.
            </p>
          </div>
          <Button asChild variant="brand">
            <Link href="/internet/admin/invoices/new">New invoice</Link>
          </Button>
        </div>

        <form className="grid gap-3 sm:grid-cols-4" method="get">
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Number or customer"
            className="h-10 rounded-lg border border-input bg-background/80 px-3 text-sm"
          />
          <select name="category" defaultValue={params.category ?? ""} className="h-10 rounded-lg border border-input bg-background/80 px-3 text-sm">
            <option value="">All categories</option>
            <option value="service_fee">Service fee</option>
            <option value="starlink_renewal">Starlink renewal collection</option>
          </select>
          <select name="status" defaultValue={params.status ?? ""} className="h-10 rounded-lg border border-input bg-background/80 px-3 text-sm">
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="issued">Issued</option>
            <option value="partially_paid">Partially paid</option>
            <option value="paid">Paid</option>
            <option value="overdue">Overdue</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <Button type="submit" variant="outline">Filter</Button>
        </form>

        {invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground">No invoices match this filter.</p>
        ) : (
          <Card variant="elevated">
            <CardHeader>
              <CardTitle>Invoice list</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Number</th>
                    <th className="py-2 pr-3 font-medium">Customer</th>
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
                        <Link href={`/internet/admin/invoices/${item.id}`} className="text-brand-pink hover:underline">
                          {item.number}
                        </Link>
                      </td>
                      <td className="py-3 pr-3">{item.customerName}</td>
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
              <Link href={pageHref(params, currentPage - 1)}>Previous</Link>
            </Button>
          ) : null}
          {hasMore ? (
            <Button asChild variant="outline">
              <Link href={pageHref(params, currentPage + 1)}>Next</Link>
            </Button>
          ) : null}
        </div>
      </MainContainer>
    </PortalFrame>
  );
}

function pageHref(
  params: { q?: string; category?: string; status?: string },
  page: number,
): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.category) search.set("category", params.category);
  if (params.status) search.set("status", params.status);
  search.set("page", String(page));
  return `/internet/admin/invoices?${search.toString()}`;
}
