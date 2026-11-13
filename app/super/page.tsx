import React from "react";
import { notFound } from "next/navigation";
import { getSuperAdminPageContext } from "@/lib/auth/context";
import { SuperConsole } from "@/components/super/super-console";

export default async function SuperAdminPage() {
  const ctx = await getSuperAdminPageContext();
  if (!ctx) {
    notFound();
  }

  return <SuperConsole />;
}
