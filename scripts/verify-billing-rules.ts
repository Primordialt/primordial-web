import assert from "node:assert/strict";

import { canManageInvoices } from "../lib/internet/access";
import {
  applyPayment,
  applyReversal,
  customerCanViewInvoice,
  canRecordInvoicePayment,
  displayInvoiceStatus,
  formatInvoiceNumber,
  formatNgnKobo,
  koboToNairaInput,
  lineTotalKobo,
  nairaToKobo,
  sameSubmission,
} from "../lib/internet/billing";

assert.equal(nairaToKobo("10"), 1000);
assert.equal(nairaToKobo("10.5"), 1050);
assert.equal(nairaToKobo("10.50"), 1050);
assert.equal(nairaToKobo("-1"), null);
assert.equal(nairaToKobo("10.555"), null);
assert.equal(lineTotalKobo(2, 1050), 2100);
assert.equal(lineTotalKobo(0, 100), null);
assert.equal(formatNgnKobo(1050), "₦10.50");
assert.equal(koboToNairaInput(1050), "10.50");
assert.equal(koboToNairaInput(1000), "10");

const numbers = new Set([1, 2, 3].map((value) => formatInvoiceNumber(value)));
assert.equal(numbers.size, 3);
assert.equal(formatInvoiceNumber(1), "INV-000001");

assert.equal(canManageInvoices("customer"), false);
assert.equal(canRecordInvoicePayment("customer"), false);
assert.equal(canRecordInvoicePayment("staff"), true);
assert.equal(customerCanViewInvoice("customer-a", "customer-b", "issued"), false);
assert.equal(customerCanViewInvoice("customer-a", "customer-a", "draft"), false);
assert.equal(customerCanViewInvoice("customer-a", "customer-a", "issued"), true);

const serviceFee = applyPayment({
  status: "issued",
  totalKobo: 10_000,
  paidKobo: 0,
  amountKobo: 4_000,
  category: "service_fee",
});
assert.equal(serviceFee.ok, true);
if (serviceFee.ok) {
  assert.equal(serviceFee.position.paidKobo, 4_000);
  assert.equal(serviceFee.position.outstandingKobo, 6_000);
  assert.equal(serviceFee.position.status, "partially_paid");
  assert.equal(serviceFee.position.category, "service_fee");
}

const renewal = applyPayment({
  status: "partially_paid",
  totalKobo: 10_000,
  paidKobo: 4_000,
  amountKobo: 6_000,
  category: "starlink_renewal",
});
assert.equal(renewal.ok, true);
if (renewal.ok) {
  assert.equal(renewal.position.outstandingKobo, 0);
  assert.equal(renewal.position.status, "paid");
  assert.equal(renewal.position.category, "starlink_renewal");
  assert.equal("renewalCompleted" in renewal.position, false);
}

assert.equal(
  applyPayment({
    status: "issued",
    totalKobo: 1000,
    paidKobo: 0,
    amountKobo: 1001,
    category: "service_fee",
  }).ok,
  false,
);
assert.equal(
  applyPayment({
    status: "issued",
    totalKobo: 1000,
    paidKobo: 0,
    amountKobo: -1,
    category: "service_fee",
  }).ok,
  false,
);
assert.equal(
  applyPayment({
    status: "cancelled",
    totalKobo: 1000,
    paidKobo: 0,
    amountKobo: 100,
    category: "starlink_renewal",
  }).ok,
  false,
);
assert.equal(
  applyPayment({
    status: "draft",
    totalKobo: 1000,
    paidKobo: 0,
    amountKobo: 100,
    category: "service_fee",
  }).ok,
  false,
);

const reversal = applyReversal({
  status: "paid",
  totalKobo: 1000,
  paidKobo: 1000,
  amountKobo: 1000,
  originalAmountKobo: 1000,
  category: "starlink_renewal",
});
assert.equal(reversal.ok, true);
if (reversal.ok) {
  assert.equal(reversal.position.status, "issued");
  assert.equal(reversal.position.paidKobo, 0);
  assert.equal(reversal.position.category, "starlink_renewal");
  assert.equal("renewalCompleted" in reversal.position, false);
}

assert.equal(
  sameSubmission({ amountKobo: 500, kind: "payment" }, { amountKobo: 500, kind: "payment" }),
  true,
);
assert.equal(
  sameSubmission({ amountKobo: 500, kind: "payment" }, { amountKobo: 700, kind: "payment" }),
  false,
);

assert.equal(displayInvoiceStatus("issued", "2026-01-01", "2026-01-02"), "overdue");
assert.equal(displayInvoiceStatus("issued", "2026-01-03", "2026-01-02"), "issued");
assert.equal(displayInvoiceStatus("paid", "2026-01-01", "2026-01-02"), "paid");

console.log("Billing rules passed.");
