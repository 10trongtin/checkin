import React from "react";
import { notFound } from "next/navigation";
import { getSuperAdminPageContext } from "@/lib/auth/context";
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
