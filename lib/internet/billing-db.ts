import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";

import { readEnv } from "@/lib/env";
import { portalSchema } from "@/lib/internet/schema";

export type BillingDatabase = NeonDatabase<typeof portalSchema>;

let pool: Pool | undefined;
let billing: BillingDatabase | undefined;

function resetBilling(current: Pool) {
  if (pool !== current) return;
  pool = undefined;
  billing = undefined;
  void current.end().catch(() => undefined);
}

/**
 * Invoice writes need a transaction so a payment, balance, and audit row
 * commit together. The HTTP client used by the rest of the portal cannot
 * open a transaction, so billing uses Neon's WebSocket pool.
 * An idle Neon socket can close on its own. That error must not stick to
 * the process, or the next payment or cancellation stays broken.
 */
export function getBillingDb(): BillingDatabase {
  if (billing) return billing;

  const url = readEnv("MI_DATABASE_URL", "DATABASE_URL");

  if (!url) {
    throw new Error(
      "MI_DATABASE_URL is not set. Add the Neon pooled connection string before using the Internet portal.",
    );
  }

  const next = new Pool({
    connectionString: url,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  next.on("error", () => {
    resetBilling(next);
  });
  pool = next;
  billing = drizzle({ client: next, schema: portalSchema });
  return billing;
}
