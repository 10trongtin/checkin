import React from "react";
import { EventWizard } from "@/components/admin/event-wizard";

export const metadata = {
  title: "Tạo sự kiện mới | Picity Check-in",
};

export default function NewEventPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Tạo sự kiện mới</h1>
        <p className="text-xs text-slate-500 mt-1">
          Hoàn thành 5 bước thiết lập nhanh trong ~15 phút để bắt đầu đón tiếp khách mời
        </p>
      </div>
      <EventWizard />
    </div>
  );
}
