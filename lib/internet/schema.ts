import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("createdAt", { withTimezone: true, mode: "date" })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "date" })
    .defaultNow()
    .notNull(),
};

/**
 * Portal identity. The password hash lives on `account.password` for the
 * credential provider, never on this table and never in plaintext.
 */
export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("emailVerified").default(false).notNull(),
    image: text("image"),
    role: text("role").default("customer").notNull(),
    status: text("status").default("active").notNull(),
    lastLoginAt: timestamp("lastLoginAt", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (table) => [
    check(
      "user_email_normalized",
      sql`${table.email} = lower(${table.email})`,
    ),
    check(
      "user_role_check",
      sql`${table.role} in ('admin', 'staff', 'customer')`,
    ),
    check("user_status_check", sql`${table.status} in ('active', 'disabled')`),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "date" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ipAddress"),
    userAgent: text("userAgent"),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [
    index("session_user_id_idx").on(table.userId),
  ],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("accountId").notNull(),
    providerId: text("providerId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: timestamp("accessTokenExpiresAt", {
      withTimezone: true,
      mode: "date",
    }),
    refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", {
      withTimezone: true,
      mode: "date",
    }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("account_provider_account_unique").on(
      table.providerId,
      table.accountId,
    ),
    index("account_user_id_idx").on(table.userId),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "date" }).notNull(),
    ...timestamps,
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const rateLimit = pgTable(
  "rateLimit",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull().unique(),
    count: integer("count").notNull(),
    lastRequest: bigint("lastRequest", { mode: "number" }).notNull(),
  },
);

/**
 * Staff-maintained service file for a customer login.
 * Starlink account references are typed by staff. This app does not call Starlink.
 */
export const serviceProfile = pgTable("serviceProfile", {
  id: text("id").primaryKey(),
  userId: text("userId")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  phone: text("phone"),
  serviceAddress: text("serviceAddress"),
  starlinkAccountRef: text("starlinkAccountRef"),
  notes: text("notes"),
  ...timestamps,
});

export const installation = pgTable(
  "installation",
  {
    id: text("id").primaryKey(),
    customerUserId: text("customerUserId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    siteName: text("siteName").notNull(),
    address: text("address").notNull(),
    kitSerial: text("kitSerial"),
    installedOn: date("installedOn", { mode: "string" }),
    status: text("status").default("planned").notNull(),
    notes: text("notes"),
    ...timestamps,
  },
  (table) => [
    index("installation_customer_user_id_idx").on(table.customerUserId),
    check(
      "installation_status_check",
      sql`${table.status} in ('planned', 'installed', 'inactive')`,
    ),
  ],
);

export const serviceRecord = pgTable(
  "serviceRecord",
  {
    id: text("id").primaryKey(),
    installationId: text("installationId")
      .notNull()
      .references(() => installation.id, { onDelete: "cascade" }),
    performedOn: date("performedOn", { mode: "string" }).notNull(),
    summary: text("summary").notNull(),
    details: text("details"),
    recordedByUserId: text("recordedByUserId").references(() => user.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (table) => [index("service_record_installation_id_idx").on(table.installationId)],
);

export const userRelations = relations(user, ({ many, one }) => ({
  sessions: many(session),
  accounts: many(account),
  serviceProfile: one(serviceProfile, {
    fields: [user.id],
    references: [serviceProfile.userId],
  }),
  installations: many(installation),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const serviceProfileRelations = relations(serviceProfile, ({ one }) => ({
  user: one(user, {
    fields: [serviceProfile.userId],
    references: [user.id],
  }),
}));

export const installationRelations = relations(installation, ({ one, many }) => ({
  customer: one(user, {
    fields: [installation.customerUserId],
    references: [user.id],
  }),
  records: many(serviceRecord),
}));

export const serviceRecordRelations = relations(serviceRecord, ({ one }) => ({
  installation: one(installation, {
    fields: [serviceRecord.installationId],
    references: [installation.id],
  }),
  recordedBy: one(user, {
    fields: [serviceRecord.recordedByUserId],
    references: [user.id],
  }),
}));

export const invoiceCategories = ["service_fee", "starlink_renewal"] as const;
export const invoiceStatuses = ["draft", "issued", "partially_paid", "paid", "cancelled"] as const;
export const paymentMethods = ["bank_transfer", "cash", "pos", "other"] as const;
export const paymentKinds = ["payment", "reversal"] as const;

/**
 * Financial documents. Deleting a customer or staff account is restricted
 * while invoices exist so payment history is preserved.
 * A paid starlink_renewal invoice records money only. It does not record
 * that a Starlink renewal was carried out.
 */
export const invoice = pgTable(
  "invoice",
  {
    id: text("id").primaryKey(),
    number: text("number").notNull().unique(),
    customerUserId: text("customerUserId")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    category: text("category").notNull(),
    description: text("description").notNull(),
    issueDate: date("issueDate", { mode: "string" }).notNull(),
    dueDate: date("dueDate", { mode: "string" }).notNull(),
    currency: text("currency").default("NGN").notNull(),
    subtotalKobo: bigint("subtotalKobo", { mode: "number" }).notNull(),
    totalKobo: bigint("totalKobo", { mode: "number" }).notNull(),
    status: text("status").default("draft").notNull(),
    staffNotes: text("staffNotes"),
    cancellationReason: text("cancellationReason"),
    createdByUserId: text("createdByUserId")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (table) => [
    index("invoice_customer_user_id_idx").on(table.customerUserId),
    index("invoice_status_idx").on(table.status),
    index("invoice_category_idx").on(table.category),
    check("invoice_category_check", sql`${table.category} in ('service_fee', 'starlink_renewal')`),
    check(
      "invoice_status_check",
      sql`${table.status} in ('draft', 'issued', 'partially_paid', 'paid', 'cancelled')`,
    ),
    check("invoice_currency_check", sql`${table.currency} = 'NGN'`),
    check("invoice_amounts_nonnegative", sql`${table.subtotalKobo} >= 0 and ${table.totalKobo} >= 0`),
    check("invoice_total_matches_subtotal", sql`${table.totalKobo} = ${table.subtotalKobo}`),
    check("invoice_due_on_or_after_issue", sql`${table.dueDate} >= ${table.issueDate}`),
  ],
);

export const invoiceLine = pgTable(
  "invoiceLine",
  {
    id: text("id").primaryKey(),
    invoiceId: text("invoiceId")
      .notNull()
      .references(() => invoice.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull(),
    unitAmountKobo: bigint("unitAmountKobo", { mode: "number" }).notNull(),
    lineTotalKobo: bigint("lineTotalKobo", { mode: "number" }).notNull(),
    ...timestamps,
  },
  (table) => [
    index("invoice_line_invoice_id_idx").on(table.invoiceId),
    check("invoice_line_quantity_check", sql`${table.quantity} > 0`),
    check("invoice_line_unit_nonnegative", sql`${table.unitAmountKobo} >= 0`),
    check(
      "invoice_line_total_check",
      sql`${table.lineTotalKobo} = ${table.quantity} * ${table.unitAmountKobo}`,
    ),
  ],
);

export const invoicePayment = pgTable(
  "invoicePayment",
  {
    id: text("id").primaryKey(),
    invoiceId: text("invoiceId")
      .notNull()
      .references(() => invoice.id, { onDelete: "restrict" }),
    amountKobo: bigint("amountKobo", { mode: "number" }).notNull(),
    paidOn: date("paidOn", { mode: "string" }).notNull(),
    method: text("method").notNull(),
    externalReference: text("externalReference"),
    notes: text("notes"),
    recordedByUserId: text("recordedByUserId")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(),
    reversesPaymentId: text("reversesPaymentId").references((): AnyPgColumn => invoicePayment.id, {
      onDelete: "restrict",
    }),
    idempotencyKey: text("idempotencyKey").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "date" }).defaultNow().notNull(),
  },
  (table) => [
    index("invoice_payment_invoice_id_idx").on(table.invoiceId),
    uniqueIndex("invoice_payment_idempotency_unique").on(table.invoiceId, table.idempotencyKey),
    uniqueIndex("invoice_payment_reference_unique")
      .on(table.invoiceId, table.externalReference)
      .where(sql`${table.externalReference} is not null and ${table.kind} = 'payment'`),
    uniqueIndex("invoice_payment_reversal_unique")
      .on(table.reversesPaymentId)
      .where(sql`${table.reversesPaymentId} is not null`),
    check("invoice_payment_amount_positive", sql`${table.amountKobo} > 0`),
    check("invoice_payment_method_check", sql`${table.method} in ('bank_transfer', 'cash', 'pos', 'other')`),
    check("invoice_payment_kind_check", sql`${table.kind} in ('payment', 'reversal')`),
  ],
);

export const invoiceAudit = pgTable(
  "invoiceAudit",
  {
    id: text("id").primaryKey(),
    invoiceId: text("invoiceId")
      .notNull()
      .references(() => invoice.id, { onDelete: "restrict" }),
    paymentId: text("paymentId").references(() => invoicePayment.id, { onDelete: "restrict" }),
    actorUserId: text("actorUserId")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    before: text("before"),
    after: text("after"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "date" }).defaultNow().notNull(),
  },
  (table) => [index("invoice_audit_invoice_id_idx").on(table.invoiceId)],
);

export const authSchema = {
  user,
  session,
  account,
  verification,
  rateLimit,
  userRelations,
  sessionRelations,
  accountRelations,
};

export const portalSchema = {
  ...authSchema,
  serviceProfile,
  installation,
  serviceRecord,
  serviceProfileRelations,
  installationRelations,
  serviceRecordRelations,
  invoice,
  invoiceLine,
  invoicePayment,
  invoiceAudit,
};
