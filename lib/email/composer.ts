import { EmailAttachment, EmailType } from "./types";

export interface TemplateVariables {
  fullName: string;
  eventName: string;
  eventDateTime: string;
  eventLocation: string;
  ticketCode?: string;
  ticketUrl?: string;
  agencyName?: string;
  attendeeTypeName?: string;
  timeSlotLabel?: string;
  plannedGuestCount?: number;
  offsetHours?: number;
  rejectionReason?: string;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function renderTemplate(template: string, vars: TemplateVariables): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    const placeholder = new RegExp(`\\{\\{${key}\\}\\}`, "g");
    const safeValue = value !== undefined && value !== null ? escapeHtml(String(value)) : "";
    result = result.replace(placeholder, safeValue);
  }
  return result;
}

/**
 * Builds HTML and attachments for INVITATION email (§8.4, §19.1).
 * MANDATORY: 3 parts (§19.1):
 * 1. Text body (HTML + text)
 * 2. Real PNG attachment: Thiep-moi-<ticketCode>.png
 * 3. Inline preview image via CID: cid:invitation-preview
 */
export function composeInvitationEmail(
  vars: TemplateVariables,
  pngCardBuffer: Buffer,
  customSubject?: string,
  customBodyHtml?: string
): { subject: string; html: string; text: string; attachments: EmailAttachment[] } {
  const ticketCode = vars.ticketCode || "PCT-UNKNOWN";
  const defaultSubject = `Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}`;
  const subject = renderTemplate(customSubject || defaultSubject, vars);

  const defaultBody = `
<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0;">
  <div style="text-align: center; margin-bottom: 24px;">
    <h1 style="color: #0A2969; font-size: 24px; margin-bottom: 8px;">Thiệp Mời Tham Dự Sự Kiện</h1>
    <h2 style="color: #334155; font-size: 18px; font-weight: normal; margin-top: 0;">{{eventName}}</h2>
  </div>

  <p>Kính gửi <strong>{{fullName}}</strong>,</p>
  <p>Ban tổ chức trân trọng kính mời Quý khách tham dự sự kiện <strong>{{eventName}}</strong> với các thông tin chi tiết sau:</p>

  <div style="background-color: #f8fafc; padding: 16px; border-radius: 6px; margin: 20px 0; border-left: 4px solid #0A2969;">
    <p style="margin: 6px 0;"><strong>Thời gian:</strong> {{eventDateTime}}</p>
    <p style="margin: 6px 0;"><strong>Địa điểm:</strong> {{eventLocation}}</p>
    <p style="margin: 6px 0;"><strong>Mã vé cá nhân:</strong> <span style="font-family: monospace; font-size: 16px; font-weight: bold; color: #0A2969;">{{ticketCode}}</span></p>
    ${vars.timeSlotLabel ? `<p style="margin: 6px 0;"><strong>Khung giờ:</strong> {{timeSlotLabel}}</p>` : ""}
    ${vars.agencyName ? `<p style="margin: 6px 0;"><strong>Sàn / Đơn vị:</strong> {{agencyName}}</p>` : ""}
    ${vars.plannedGuestCount && vars.plannedGuestCount > 0 ? `<p style="margin: 6px 0;"><strong>Số người đi cùng dự kiến:</strong> {{plannedGuestCount}}</p>` : ""}
  </div>

  <p><strong>Hướng dẫn check-in:</strong> Vui lòng xuất trình mã QR trên thiệp mời bên dưới khi đến bàn đón tiếp tại sự kiện để được hỗ trợ thủ tục nhanh chóng nhất.</p>

  <!-- Inline Preview Image (§19.1 item 3) -->
  <div style="text-align: center; margin: 24px 0;">
    <img src="cid:invitation-preview" alt="Thiệp mời điện tử" style="max-width: 100%; height: auto; border-radius: 8px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #cbd5e1;" />
  </div>

  <div style="text-align: center; margin: 24px 0;">
    <a href="{{ticketUrl}}" target="_blank" style="display: inline-block; background-color: #0A2969; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 16px;">Xem thiệp mời trực tuyến</a>
  </div>

  <p style="font-size: 13px; color: #64748b; background-color: #f1f5f9; padding: 12px; border-radius: 6px;">
    <strong>Lưu ý:</strong> File thiệp mời gốc độ phân giải cao đã được đính kèm trực tiếp trong email này với tên file <code>Thiep-moi-{{ticketCode}}.png</code>. Quý khách có thể tải về điện thoại hoặc in ra giấy để sử dụng ngay cả khi không có kết nối Internet tại quầy lễ tân.
  </p>

  <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
  <p style="font-size: 12px; color: #94a3b8; text-align: center;">Email này được gửi tự động từ hệ thống quản lý sự kiện Picity Check-in.</p>
</div>
`;

  const html = renderTemplate(customBodyHtml || defaultBody, vars);

  const text = `
Kính gửi ${vars.fullName},

Ban tổ chức trân trọng kính mời Quý khách tham dự sự kiện ${vars.eventName}.

THÔNG TIN SỰ KIỆN:
- Thời gian: ${vars.eventDateTime}
- Địa điểm: ${vars.eventLocation}
- Mã vé cá nhân: ${ticketCode}
${vars.timeSlotLabel ? `- Khung giờ: ${vars.timeSlotLabel}\n` : ""}${vars.agencyName ? `- Sàn / Đơn vị: ${vars.agencyName}\n` : ""}${vars.plannedGuestCount ? `- Người đi cùng: ${vars.plannedGuestCount}\n` : ""}
Link xem thiệp trực tuyến: ${vars.ticketUrl || ""}

File thiệp mời PNG đã được đính kèm trong thư: Thiep-moi-${ticketCode}.png.
Vui lòng xuất trình mã QR trên thiệp khi đến bàn lễ tân.
`.trim();

  // 2 attachments: (1) inline CID preview, (2) actual attached PNG file
  const filename = `Thiep-moi-${ticketCode}.png`;
  const attachments: EmailAttachment[] = [
    {
      filename,
      content: pngCardBuffer,
      contentType: "image/png",
      disposition: "attachment",
    },
    {
      filename,
      content: pngCardBuffer,
      contentType: "image/png",
      cid: "invitation-preview",
      disposition: "inline",
    },
  ];

  return { subject, html, text, attachments };
}

/**
 * Builds HTML for REMINDER email (§8.4, §25.7).
 */
export function composeReminderEmail(
  vars: TemplateVariables,
  pngCardBuffer?: Buffer,
  customSubject?: string,
  customBodyHtml?: string
): { subject: string; html: string; text: string; attachments: EmailAttachment[] } {
  const ticketCode = vars.ticketCode || "PCT-UNKNOWN";
  const defaultSubject = `Nhắc lịch: {{eventName}} — Sắp diễn ra`;
  const subject = renderTemplate(customSubject || defaultSubject, vars);

  const defaultBody = `
<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0;">
  <div style="text-align: center; margin-bottom: 24px;">
    <h1 style="color: #0A2969; font-size: 24px; margin-bottom: 8px;">Nhắc Lịch Sự Kiện</h1>
    <h2 style="color: #334155; font-size: 18px; font-weight: normal; margin-top: 0;">{{eventName}}</h2>
  </div>

  <p>Xin chào <strong>{{fullName}}</strong>,</p>
  <p>Sự kiện <strong>{{eventName}}</strong> mà Quý khách đã đăng ký sắp diễn ra. Ban tổ chức xin nhắc lịch và gửi lại thông tin tham dự:</p>

  <div style="background-color: #f8fafc; padding: 16px; border-radius: 6px; margin: 20px 0; border-left: 4px solid #0A2969;">
    <p style="margin: 6px 0;"><strong>Thời gian:</strong> {{eventDateTime}}</p>
    <p style="margin: 6px 0;"><strong>Địa điểm:</strong> {{eventLocation}}</p>
    <p style="margin: 6px 0;"><strong>Mã vé:</strong> <span style="font-family: monospace; font-size: 16px; font-weight: bold; color: #0A2969;">{{ticketCode}}</span></p>
    ${vars.timeSlotLabel ? `<p style="margin: 6px 0;"><strong>Khung giờ đã chọn:</strong> {{timeSlotLabel}}</p>` : ""}
    ${vars.plannedGuestCount && vars.plannedGuestCount > 0 ? `<p style="margin: 6px 0;"><strong>Số người đi cùng dự kiến:</strong> {{plannedGuestCount}}</p>` : ""}
  </div>

  <p>Quý khách vui lòng chuẩn bị sẵn mã QR trên thiệp mời để thủ tục check-in tại quầy được thuận tiện.</p>

  ${
    pngCardBuffer
      ? `<div style="text-align: center; margin: 24px 0;">
           <img src="cid:invitation-preview" alt="Thiệp mời" style="max-width: 100%; height: auto; border-radius: 8px; border: 1px solid #cbd5e1;" />
         </div>`
      : ""
  }

  <div style="text-align: center; margin: 24px 0;">
    <a href="{{ticketUrl}}" target="_blank" style="display: inline-block; background-color: #0A2969; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 16px;">Xem lại thiệp mời & QR</a>
  </div>
</div>
`;

  const html = renderTemplate(customBodyHtml || defaultBody, vars);
  const text = `
Xin chào ${vars.fullName},
Sự kiện ${vars.eventName} sắp diễn ra.
Thời gian: ${vars.eventDateTime}
Địa điểm: ${vars.eventLocation}
Mã vé: ${ticketCode}
${vars.timeSlotLabel ? `Khung giờ: ${vars.timeSlotLabel}\n` : ""}
Link vé: ${vars.ticketUrl || ""}
`.trim();

  const attachments: EmailAttachment[] = [];
  if (pngCardBuffer) {
    attachments.push(
      {
        filename: `Thiep-moi-${ticketCode}.png`,
        content: pngCardBuffer,
        contentType: "image/png",
        disposition: "attachment",
      },
      {
        filename: `Thiep-moi-${ticketCode}.png`,
        content: pngCardBuffer,
        contentType: "image/png",
        cid: "invitation-preview",
        disposition: "inline",
      }
    );
  }

  return { subject, html, text, attachments };
}

/**
 * Builds HTML for REJECTION notice email (§25.4).
 */
export function composeRejectionEmail(vars: TemplateVariables): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = `Thông báo kết quả đăng ký: ${vars.eventName}`;
  const html = `
<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0;">
  <h2 style="color: #b91c1c;">Thông Báo Đăng Ký</h2>
  <p>Kính gửi <strong>${escapeHtml(vars.fullName)}</strong>,</p>
  <p>Ban tổ chức sự kiện <strong>${escapeHtml(vars.eventName)}</strong> rất tiếc phải thông báo rằng yêu cầu đăng ký của Quý khách chưa được chấp thuận vào thời điểm này.</p>
  ${
    vars.rejectionReason
      ? `<div style="background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 12px; margin: 16px 0; color: #991b1b;">
           <strong>Lý do:</strong> ${escapeHtml(vars.rejectionReason)}
         </div>`
      : ""
  }
  <p>Nếu có thắc mắc hoặc cần thêm thông tin, Quý khách vui lòng liên hệ Ban tổ chức sự kiện để được hỗ trợ.</p>
  <p>Trân trọng cảm ơn sự quan tâm của Quý khách.</p>
</div>
`;
  const text = `
Kính gửi ${vars.fullName},
Ban tổ chức sự kiện ${vars.eventName} rất tiếc thông báo yêu cầu đăng ký của Quý khách chưa được chấp thuận.
${vars.rejectionReason ? `Lý do: ${vars.rejectionReason}\n` : ""}
Vui lòng liên hệ Ban tổ chức nếu cần thêm hỗ trợ.
`.trim();

  return { subject, html, text };
}
