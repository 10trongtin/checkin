import "dotenv/config";
import { db } from "../lib/db";
import * as schema from "../db/schema";
import { eq, like } from "drizzle-orm";

async function clean() {
  const tenants = await db
    .select({ id: schema.tenants.id, name: schema.tenants.name })
    .from(schema.tenants)
    .where(like(schema.tenants.name, "T8 Benchmark%"));

  console.log(`Found ${tenants.length} benchmark tenants to clean`);

  for (const t of tenants) {
    console.log(`Cleaning tenant ${t.id} (${t.name})...`);
    await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, t.id));
    await db.delete(schema.integrationDeliveries).where(eq(schema.integrationDeliveries.tenantId, t.id));
    await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, t.id));
    await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, t.id));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, t.id));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, t.id));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, t.id));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, t.id));
    await db.delete(schema.events).where(eq(schema.events.tenantId, t.id));
    await db.delete(schema.users).where(eq(schema.users.tenantId, t.id));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, t.id));
  }
  console.log("Cleanup complete!");
  process.exit(0);
}

clean().catch((e) => {
  console.error("Cleanup error:", e);
  process.exit(1);
});
