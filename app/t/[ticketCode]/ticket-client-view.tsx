"use client";

import React, { useState } from "react";
import { formatVietnamTicketDateTime, formatVietnamTimestamp } from "@/lib/format/datetime";

interface TicketData {
  ticketCode: string;
  fullName: string;
  agencyName: string;
  attendeeTypeName: string;
  attendeeTypeColorHex: string;
  timeSlotLabel: string | null;
  plannedGuestCount: number;
  status: string;
  checkedInAt: string | null;
  emailMasked: string;
  eventName: string;
  eventLocation: string;
  eventStartsAt: string;
  invitationImageUrl: string;
  downloadImageUrl: string;
  poweredBy?: {
    visible: boolean;
    text: string;
  };
}

export function TicketClientView({ ticketData }: { ticketData: TicketData }) {
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);

  const formattedDateTime = formatVietnamTicketDateTime(ticketData.eventStartsAt);

  const handleSendEmail = async () => {
    setIsSendingEmail(true);
    setEmailStatus(null);
    try {
      const res = await fetch(`/api/public/tickets/${ticketData.ticketCode}/send-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "INVITATION" }),
      });
      const data = await res.json();
      if (res.ok) {
        setEmailStatus("Đã gửi lại thiệp mời qua email của bạn!");
      } else {
        setEmailStatus(data.error?.message || "Không thể gửi email lúc này, vui lòng thử lại.");
      }
    } catch {
      setEmailStatus("Lỗi kết nối khi gửi email.");
    } finally {
      setIsSendingEmail(false);
    }
  };

  const isCheckedIn = ticketData.status === "CHECKED_IN";

  return (
    <div
      className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-4 sm:p-6"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      <div className="w-full max-w-md bg-slate-800 border border-slate-700 rounded-3xl p-6 sm:p-8 shadow-2xl">
        {/* Header */}
        <div className="text-center mb-6">
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-cyan-500/20 text-cyan-400 mb-3">
            Thiệp mời điện tử
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-white mb-1">
            {ticketData.eventName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">{formattedDateTime}</p>
        </div>

        {/* Check-in status badge if checked in */}
        {isCheckedIn && (
          <div className="mb-4 py-2 px-4 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-xs font-semibold text-center flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
            <span>✓</span>
            <span>Đã check-in thành công</span>
            {ticketData.checkedInAt && (
              <span className="text-emerald-200 font-normal">
                • lúc {formatVietnamTimestamp(ticketData.checkedInAt)}
              </span>
            )}
          </div>
        )}

        {/* Ticket PNG preview */}
        <div className="relative rounded-2xl overflow-hidden border border-slate-700 shadow-xl mb-6 bg-slate-950">
          <img
            src={ticketData.invitationImageUrl}
            alt={`Thiệp mời ${ticketData.ticketCode}`}
            width={1080}
            height={1350}
            className="w-full h-auto object-cover"
          />
        </div>

        {/* Attendee Details Card */}
        <div className="p-4 rounded-2xl bg-slate-700/50 border border-slate-600/50 mb-6 space-y-2.5 text-xs text-slate-300">
          <div className="flex justify-between items-center">
            <span className="text-slate-400">Khách mời:</span>
            <span className="font-semibold text-white text-sm">{ticketData.fullName}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-400">Mã vé:</span>
            <span className="font-mono font-bold text-cyan-400 text-sm">
              {ticketData.ticketCode}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-400">Loại tham dự:</span>
            <span
              className="px-2 py-0.5 rounded-md font-semibold text-white text-xs"
              style={{ backgroundColor: ticketData.attendeeTypeColorHex }}
            >
              {ticketData.attendeeTypeName}
            </span>
          </div>
          {ticketData.agencyName && (
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Sàn phân phối:</span>
              <span className="font-medium text-slate-200">{ticketData.agencyName}</span>
            </div>
          )}
          {ticketData.timeSlotLabel && (
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Khung giờ:</span>
              <span className="font-medium text-slate-200">{ticketData.timeSlotLabel}</span>
            </div>
          )}
          {ticketData.plannedGuestCount > 0 && (
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Người đi cùng dự kiến:</span>
              <span className="font-medium text-slate-200">{ticketData.plannedGuestCount} người</span>
            </div>
          )}
          <div className="flex justify-between items-center">
            <span className="text-slate-400">Địa điểm:</span>
            <span className="font-medium text-slate-200 text-right truncate max-w-[200px]">
              {ticketData.eventLocation}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-3">
          <a
            href={ticketData.downloadImageUrl}
            download={`Thiep-moi-${ticketData.ticketCode}.png`}
            className="w-full h-12 flex items-center justify-center rounded-xl font-bold text-sm bg-cyan-400 text-slate-900 shadow-lg hover:bg-cyan-300 transition-colors"
          >
            Tải thiệp mời về máy (.PNG)
          </a>
          <button
            type="button"
            disabled={isSendingEmail}
            onClick={handleSendEmail}
            className="w-full h-12 flex items-center justify-center rounded-xl font-medium text-sm border border-slate-600 text-slate-200 hover:bg-slate-700/60 transition-colors disabled:opacity-50"
          >
            {isSendingEmail ? "Đang gửi…" : "Gửi lại thiệp qua Email"}
          </button>
        </div>

        {emailStatus && (
          <p aria-live="polite" className="mt-3 text-center text-xs font-medium text-cyan-300">{emailStatus}</p>
        )}

        <div className="mt-6 text-center text-[11px] text-slate-500 space-y-1.5">
          <p>Vui lòng xuất trình mã QR trên thiệp này tại quầy tiếp đón khi đến sự kiện.</p>
          {ticketData.poweredBy?.visible && (
            <p data-testid="powered-by-branding" className="text-slate-400 font-medium">
              {ticketData.poweredBy.text}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
