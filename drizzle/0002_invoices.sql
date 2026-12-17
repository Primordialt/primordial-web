CREATE TABLE "invoice" (
	"id" text PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"customerUserId" text NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"issueDate" date NOT NULL,
	"dueDate" date NOT NULL,
	"currency" text DEFAULT 'NGN' NOT NULL,
	"subtotalKobo" bigint NOT NULL,
	"totalKobo" bigint NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"staffNotes" text,
	"cancellationReason" text,
	"createdByUserId" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_number_unique" UNIQUE("number"),
	CONSTRAINT "invoice_category_check" CHECK ("invoice"."category" in ('service_fee', 'starlink_renewal')),
	CONSTRAINT "invoice_status_check" CHECK ("invoice"."status" in ('draft', 'issued', 'partially_paid', 'paid', 'cancelled')),
	CONSTRAINT "invoice_currency_check" CHECK ("invoice"."currency" = 'NGN'),
	CONSTRAINT "invoice_amounts_nonnegative" CHECK ("invoice"."subtotalKobo" >= 0 and "invoice"."totalKobo" >= 0),
	CONSTRAINT "invoice_total_matches_subtotal" CHECK ("invoice"."totalKobo" = "invoice"."subtotalKobo"),
	CONSTRAINT "invoice_due_on_or_after_issue" CHECK ("invoice"."dueDate" >= "invoice"."issueDate")
);
--> statement-breakpoint
CREATE TABLE "invoiceAudit" (
	"id" text PRIMARY KEY NOT NULL,
	"invoiceId" text NOT NULL,
	"paymentId" text,
	"actorUserId" text NOT NULL,
	"action" text NOT NULL,
	"before" text,
	"after" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoiceLine" (
	"id" text PRIMARY KEY NOT NULL,
	"invoiceId" text NOT NULL,
	"description" text NOT NULL,
	"quantity" integer NOT NULL,
	"unitAmountKobo" bigint NOT NULL,
	"lineTotalKobo" bigint NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_line_quantity_check" CHECK ("invoiceLine"."quantity" > 0),
	CONSTRAINT "invoice_line_unit_nonnegative" CHECK ("invoiceLine"."unitAmountKobo" >= 0),
	CONSTRAINT "invoice_line_total_check" CHECK ("invoiceLine"."lineTotalKobo" = "invoiceLine"."quantity" * "invoiceLine"."unitAmountKobo")
);
--> statement-breakpoint
CREATE TABLE "invoicePayment" (
	"id" text PRIMARY KEY NOT NULL,
	"invoiceId" text NOT NULL,
	"amountKobo" bigint NOT NULL,
	"paidOn" date NOT NULL,
	"method" text NOT NULL,
	"externalReference" text,
	"notes" text,
	"recordedByUserId" text NOT NULL,
	"kind" text NOT NULL,
	"reversesPaymentId" text,
	"idempotencyKey" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_payment_amount_positive" CHECK ("invoicePayment"."amountKobo" > 0),
	CONSTRAINT "invoice_payment_method_check" CHECK ("invoicePayment"."method" in ('bank_transfer', 'cash', 'pos', 'other')),
	CONSTRAINT "invoice_payment_kind_check" CHECK ("invoicePayment"."kind" in ('payment', 'reversal'))
);
--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_customerUserId_user_id_fk" FOREIGN KEY ("customerUserId") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_createdByUserId_user_id_fk" FOREIGN KEY ("createdByUserId") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoiceAudit" ADD CONSTRAINT "invoiceAudit_invoiceId_invoice_id_fk" FOREIGN KEY ("invoiceId") REFERENCES "public"."invoice"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoiceAudit" ADD CONSTRAINT "invoiceAudit_paymentId_invoicePayment_id_fk" FOREIGN KEY ("paymentId") REFERENCES "public"."invoicePayment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoiceAudit" ADD CONSTRAINT "invoiceAudit_actorUserId_user_id_fk" FOREIGN KEY ("actorUserId") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoiceLine" ADD CONSTRAINT "invoiceLine_invoiceId_invoice_id_fk" FOREIGN KEY ("invoiceId") REFERENCES "public"."invoice"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicePayment" ADD CONSTRAINT "invoicePayment_invoiceId_invoice_id_fk" FOREIGN KEY ("invoiceId") REFERENCES "public"."invoice"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicePayment" ADD CONSTRAINT "invoicePayment_recordedByUserId_user_id_fk" FOREIGN KEY ("recordedByUserId") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoicePayment" ADD CONSTRAINT "invoicePayment_reversesPaymentId_invoicePayment_id_fk" FOREIGN KEY ("reversesPaymentId") REFERENCES "public"."invoicePayment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoice_customer_user_id_idx" ON "invoice" USING btree ("customerUserId");--> statement-breakpoint
CREATE INDEX "invoice_status_idx" ON "invoice" USING btree ("status");--> statement-breakpoint
CREATE INDEX "invoice_category_idx" ON "invoice" USING btree ("category");--> statement-breakpoint
CREATE INDEX "invoice_audit_invoice_id_idx" ON "invoiceAudit" USING btree ("invoiceId");--> statement-breakpoint
CREATE INDEX "invoice_line_invoice_id_idx" ON "invoiceLine" USING btree ("invoiceId");--> statement-breakpoint
CREATE INDEX "invoice_payment_invoice_id_idx" ON "invoicePayment" USING btree ("invoiceId");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_payment_idempotency_unique" ON "invoicePayment" USING btree ("invoiceId","idempotencyKey");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_payment_reference_unique" ON "invoicePayment" USING btree ("invoiceId","externalReference") WHERE "invoicePayment"."externalReference" is not null and "invoicePayment"."kind" = 'payment';--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_payment_reversal_unique" ON "invoicePayment" USING btree ("reversesPaymentId") WHERE "invoicePayment"."reversesPaymentId" is not null;
--> statement-breakpoint
CREATE SEQUENCE "invoice_number_seq" START WITH 1 INCREMENT BY 1;