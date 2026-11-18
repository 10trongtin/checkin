import React from "react";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSuperAdminPageContext } from "@/lib/auth/context";
import { getSuperAdmin2faStatus } from "@/lib/auth/totp";
import { SuperConsole } from "@/components/super/super-console";
import type { SuperTabKey } from "@/components/super/overview-section";

export const dynamic = "force-dynamic";

const VALID_SUPER_TABS: SuperTabKey[] = [
  "overview",
  "tenants",
  "plans",
  "accounts",
  "settings",
  "ops",
  "compliance",
  "support",
  "break-glass",
  "events",
];

interface SuperPageProps {
  searchParams?: Promise<{ tab?: string; tenantId?: string; status?: string }>;
}

export default async function SuperAdminPage({ searchParams }: SuperPageProps) {
  const ctx = await getSuperAdminPageContext();
  if (!ctx) {
    notFound();
  }

  const [saUser] = await db
    .select({
      totpEnabled: schema.users.totpEnabled,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(eq(schema.users.id, ctx.userId))
    .limit(1);

  if (saUser) {
    const twoFa = getSuperAdmin2faStatus(saUser.createdAt, Boolean(saUser.totpEnabled));
    if (twoFa.requiresSetupImmediately) {
      redirect("/profile?setup2fa=1");
    }
  }

  const resolved = searchParams ? await searchParams : {};
  const rawTab = resolved?.tab as SuperTabKey | undefined;
  const initialTab: SuperTabKey =
    rawTab && VALID_SUPER_TABS.includes(rawTab) ? rawTab : "overview";

  return (
    <SuperConsole
      initialTab={initialTab}
      initialTenantId={resolved?.tenantId || ""}
      initialStatus={resolved?.status || "ALL"}
    />
  );
}
