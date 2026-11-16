import React from "react";
import { EventTabsBar } from "@/components/admin/event-tabs-bar";

export default async function AdminEventDetailLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div>
      <EventTabsBar eventId={id} />
      {children}
    </div>
  );
}
