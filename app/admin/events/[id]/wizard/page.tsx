import React from "react";
import { EventWizard } from "@/components/admin/event-wizard";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ step?: string }>;
}

export const metadata = {
  title: "Cấu hình sự kiện | Check-in sự kiện",
};

export default async function EditEventWizardPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const resolvedSearch = searchParams ? await searchParams : {};
  const rawStep = Number(resolvedSearch?.step);
  const initialStep =
    Number.isInteger(rawStep) && rawStep >= 1 && rawStep <= 5 ? rawStep : undefined;

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Cấu hình sự kiện</h1>
        <p className="text-xs text-slate-500 mt-1">
          Chỉnh sửa thông tin, danh sách sàn phân phối, mẫu thiệp và các thiết lập đón tiếp
        </p>
      </div>
      <EventWizard initialEventId={id} initialStep={initialStep} />
    </div>
  );
}
