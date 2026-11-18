"use client";

import React from "react";

interface EmailProviderQuotaWarningProps {
  providerType: string;
}

/**
 * Displays clear, practical sending-limit warnings for self-configured email providers
 * (especially Resend & Brevo free tiers) so organizers do not stall invitations mid-event.
 */
export function EmailProviderQuotaWarning({
  providerType,
}: EmailProviderQuotaWarningProps) {
  const normalized = (providerType || "").toUpperCase();

  if (normalized === "RESEND") {
    return (
      <div
        role="note"
        className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1.5"
      >
        <div className="font-bold text-amber-900">
          ⚠️ Lưu ý giới hạn gói miễn phí của Resend
        </div>
        <ul className="list-disc pl-4 space-y-1 text-[11px] leading-relaxed">
          <li>
            <strong>Giới hạn gửi gói miễn phí:</strong> Tối đa{" "}
            <strong>100 email/ngày</strong> và <strong>3.000 email/tháng</strong>{" "}
            (hỗ trợ tối đa 3 tên miền xác thực).
          </li>
          <li>
            <strong>Điều gì xảy ra nếu vượt ngưỡng:</strong> Resend{" "}
            <strong>không cho gửi vượt hạn mức</strong> trên gói miễn phí — từ email
            thứ 101 trong ngày (tính cả vé mời, thư nhắc lịch tự động và thư gửi lại),
            hệ thống sẽ bị từ chối gửi ngay cho tới khi sang ngày/tháng mới.
          </li>
          <li>
            <strong>Khuyến nghị:</strong> Chỉ dùng gói miễn phí khi sự kiện dưới ~80
            khách/ngày. Nếu sự kiện đông khách hơn, cần nâng cấp gói trả phí trên Resend
            trước khi mở đăng ký.
          </li>
        </ul>
      </div>
    );
  }

  if (normalized === "BREVO") {
    return (
      <div
        role="note"
        className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1.5"
      >
        <div className="font-bold text-amber-900">
          ⚠️ Lưu ý giới hạn gói miễn phí của Brevo
        </div>
        <ul className="list-disc pl-4 space-y-1 text-[11px] leading-relaxed">
          <li>
            <strong>Giới hạn gửi gói miễn phí:</strong> Tối đa{" "}
            <strong>300 email/ngày</strong> (phần chưa dùng không cộng dồn sang ngày
            hôm sau; thư gửi ở gói miễn phí có gắn dòng <em>&quot;Sent with Brevo&quot;</em> ở
            cuối thư).
          </li>
          <li>
            <strong>Điều gì xảy ra nếu vượt ngưỡng:</strong> Khi tổng số email trong ngày
            (vé mời khi khách đăng ký + nhắc lịch 24h/3h + gửi lại vé) vượt quá 300 thư,
            các thư vượt ngưỡng sẽ bị hoãn sang hàng chờ thử lại hoặc gửi trễ sang hôm
            sau, không kịp đến tay khách trước giờ sự kiện.
          </li>
          <li>
            <strong>Khuyến nghị:</strong> Phù hợp cho sự kiện nhỏ dưới ~200–250 thư/ngày.
            Với sự kiện đông khách hoặc cần gửi nhắc lịch đồng loạt, hãy nâng cấp gói trả
            phí trên Brevo trước ngày mở bán.
          </li>
        </ul>
      </div>
    );
  }

  if (normalized === "SMTP") {
    return (
      <div
        role="note"
        className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700 leading-relaxed"
      >
        <strong>Lưu ý khi tự cấu hình SMTP:</strong> Không nên dùng tài khoản Gmail/email cá
        nhân miễn phí vì giới hạn gửi thấp và dễ bị khóa gửi hoặc đưa vào mục Spam khi gửi vé
        hàng loạt. Hãy ưu tiên máy chủ mail doanh nghiệp hoặc dịch vụ gửi thư chuyên dụng.
      </div>
    );
  }

  return null;
}
