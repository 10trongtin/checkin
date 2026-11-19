import { EmailAttachment, EmailType } from "./types";

export interface TemplateVariables {
  fullName: string;
  eventName: string;
  eventDateTime: string;
  eventLocation: string;
  mapUrl?: string;
  hotline?: string;
  ticketCode?: string;
  ticketUrl?: string;
  unsubscribeUrl?: string;
  agencyName?: string;
  attendeeTypeName?: string;
  timeSlotLabel?: string;
  plannedGuestCount?: number;
  offsetHours?: number;
  rejectionReason?: string;
}

export function buildDefaultMapUrl(location?: string | null, mapEmbedUrl?: string | null): string {
  const custom = typeof mapEmbedUrl === "string" ? mapEmbedUrl.trim() : "";
  if (custom && /^https?:\/\//i.test(custom)) {
    return custom;
  }
  const cleanLocation = typeof location === "string" ? location.trim() : "";
  if (!cleanLocation) return "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanLocation)}`;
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
 * Appends the uneditable fixed compliance footer required on every EVENT email (C.8).
 */
export function appendEventFooter(params: {
  html: string;
  text: string;
  eventName: string;
  unsubscribeUrl?: string | null;
}): { html: string; text: string } {
  const safeEvent = escapeHtml(params.eventName || "sự kiện");
  const unsubHref =
    typeof params.unsubscribeUrl === "string" && params.unsubscribeUrl.trim()
      ? escapeHtml(params.unsubscribeUrl.trim())
      : null;

  const footerMarker = 'data-picity-event-footer="1"';
  const html = params.html.includes(footerMarker)
    ? params.html
    : `${params.html}
<div ${footerMarker} style="max-width:600px;margin:12px auto 0;padding:12px 16px;font-family:Arial,sans-serif;font-size:12px;line-height:1.5;color:#64748b;text-align:center;border-top:1px solid #e2e8f0;">
  Bạn nhận thư này vì đã đăng ký sự kiện <strong>${safeEvent}</strong>. Không phải bạn? ${
    unsubHref
      ? `<a href="${unsubHref}" target="_blank" rel="noopener noreferrer" style="color:#0A2969;font-weight:600;text-decoration:underline;">Bấm đây để dừng nhận thư</a>.`
      : `Liên hệ Ban tổ chức để dừng nhận thư.`
  }
</div>`;

  const footerText = `Bạn nhận thư này vì đã đăng ký sự kiện ${params.eventName}. Không phải bạn? ${
    params.unsubscribeUrl
      ? `Dừng nhận thư tại: ${params.unsubscribeUrl}`
      : "Liên hệ Ban tổ chức để dừng nhận thư."
  }`;

  const text = params.text.includes("Không phải bạn?")
    ? params.text
    : `${params.text}\n\n---\n${footerText}`;

  return { html, text };
}

function removeInlineInvitationPreview(html: string): string {
  return html.replace(
    /<img\b(?=[^>]*\bsrc\s*=\s*["']cid:invitation-preview["'])[^>]*\/?>/gi,
    ""
  );
}

/**
 * Builds the invitation email body and its PNG attachment (§8.4, §19.1).
 */
export function composeInvitationEmail(
  vars: TemplateVariables,
  pngCardBuffer: Buffer,
  customSubject?: string,
  customBodyHtml?: string
): { subject: string; html: string; text: string; attachments: EmailAttachment[] } {
  const ticketCode = vars.ticketCode || "PCT-UNKNOWN";
  const resolvedMapUrl = buildDefaultMapUrl(vars.eventLocation, vars.mapUrl);
  const resolvedHotline =
    (typeof vars.hotline === "string" && vars.hotline.trim()) ||
    "Liên hệ Ban tổ chức tại quầy đón tiếp";
  const resolvedVars: TemplateVariables = {
    ...vars,
    ticketCode,
    mapUrl: resolvedMapUrl,
    hotline: resolvedHotline,
  };

  const defaultSubject = `Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}`;
  const subject = renderTemplate(customSubject || defaultSubject, resolvedVars);

  const trimmedCustomBody =
    typeof customBodyHtml === "string"
      ? removeInlineInvitationPreview(customBodyHtml.trim())
      : "";
  const isFullCustomLayout =
    trimmedCustomBody.includes("Thông tin sự kiện") &&
    trimmedCustomBody.includes("<table");

  const greetingBlock = trimmedCustomBody
    ? `<div style="margin: 12px 0; color: #334155;">${trimmedCustomBody}</div>`
    : `<p style="margin: 12px 0;">Ban tổ chức trân trọng kính mời Quý khách tham dự sự kiện <strong>{{eventName}}</strong> với các thông tin chi tiết dưới đây:</p>`;

  const eventInfoTableHtml = `
  <div style="margin: 20px 0; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background-color: #f8fafc;">
    <div style="background-color: #0A2969; color: #ffffff; padding: 10px 16px; font-weight: bold; font-size: 14px; letter-spacing: 0.3px;">
      Thông tin sự kiện
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; width: 100%; font-size: 14px; color: #1e293b;">
      <tr>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; width: 150px; vertical-align: top;">Tên sự kiện</td>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-weight: 700;">{{eventName}}</td>
      </tr>
      <tr>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; vertical-align: top;">Ngày giờ</td>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a;">{{eventDateTime}}</td>
      </tr>
      ${
        resolvedVars.timeSlotLabel
          ? `<tr>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; vertical-align: top;">Khung giờ</td>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-weight: 600;">{{timeSlotLabel}}</td>
      </tr>`
          : ""
      }
      <tr>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; vertical-align: top;">Địa điểm</td>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a;">
          {{eventLocation}}${
            resolvedMapUrl
              ? ` <a href="{{mapUrl}}" target="_blank" rel="noopener noreferrer" style="color: #0A2969; font-weight: 600; text-decoration: underline; white-space: nowrap;">Xem bản đồ →</a>`
              : ""
          }
        </td>
      </tr>
      <tr>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; vertical-align: top;">Mã vé</td>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0;"><span style="font-family: monospace; font-size: 16px; font-weight: bold; color: #0A2969; letter-spacing: 1px;">{{ticketCode}}</span></td>
      </tr>
      <tr>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; vertical-align: top;">Hotline BTC</td>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-weight: 600;">{{hotline}}</td>
      </tr>
      ${
        resolvedVars.agencyName
          ? `<tr>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; vertical-align: top;">Sàn / Đơn vị</td>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a;">{{agencyName}}</td>
      </tr>`
          : ""
      }
      ${
        resolvedVars.plannedGuestCount && resolvedVars.plannedGuestCount > 0
          ? `<tr>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; vertical-align: top;">Người đi cùng dự kiến</td>
        <td style="padding: 10px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a;">{{plannedGuestCount}} người</td>
      </tr>`
          : ""
      }
      <tr>
        <td style="padding: 10px 16px; color: #64748b; font-weight: 600; vertical-align: top;">Hướng dẫn check-in</td>
        <td style="padding: 10px 16px; color: #334155;">Quý khách vui lòng mang thiệp mời (hoặc mở ảnh thiệp đính kèm) và đưa <strong>mã QR</strong> cho lễ tân quét khi check-in tại quầy đón tiếp.</td>
      </tr>
    </table>
  </div>`;

  const defaultBody = `
<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0;">
  <div style="text-align: center; margin-bottom: 20px;">
    <h1 style="color: #0A2969; font-size: 24px; margin-bottom: 8px;">Thiệp Mời Tham Dự Sự Kiện</h1>
    <h2 style="color: #334155; font-size: 18px; font-weight: normal; margin-top: 0;">{{eventName}}</h2>
  </div>

  <p>Kính gửi <strong>{{fullName}}</strong>,</p>
  ${greetingBlock}

  ${eventInfoTableHtml}

  ${
    resolvedVars.ticketUrl
      ? `<div style="text-align: center; margin: 24px 0;">
    <a href="{{ticketUrl}}" target="_blank" style="display: inline-block; background-color: #0A2969; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 16px;">Xem thiệp mời</a>
  </div>`
      : ""
  }

  <p style="font-size: 13px; color: #64748b; background-color: #f1f5f9; padding: 12px; border-radius: 6px;">
    <strong>Lưu ý:</strong> File thiệp mời gốc độ phân giải cao đã được đính kèm trực tiếp trong email này với tên file <code>Thiep-moi-{{ticketCode}}.png</code>. Quý khách có thể tải về điện thoại hoặc in ra giấy để đưa mã QR khi check-in ngay cả khi không có kết nối Internet tại quầy lễ tân.
  </p>

  <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
  <p style="font-size: 12px; color: #94a3b8; text-align: center;">Email này được gửi tự động từ hệ thống quản lý sự kiện Picity Check-in.</p>
</div>
`;

  const rawHtml = renderTemplate(isFullCustomLayout ? trimmedCustomBody : defaultBody, resolvedVars);
  const rawText = `
Kính gửi ${vars.fullName},

Ban tổ chức trân trọng kính mời Quý khách tham dự sự kiện ${vars.eventName}.

THÔNG TIN SỰ KIỆN:
- Tên sự kiện: ${vars.eventName}
- Ngày giờ: ${vars.eventDateTime}
${vars.timeSlotLabel ? `- Khung giờ: ${vars.timeSlotLabel}\n` : ""}- Địa điểm: ${vars.eventLocation}${resolvedMapUrl ? ` (Bản đồ: ${resolvedMapUrl})` : ""}
- Mã vé cá nhân: ${ticketCode}
- Hotline BTC: ${resolvedHotline}
${vars.agencyName ? `- Sàn / Đơn vị: ${vars.agencyName}\n` : ""}${vars.plannedGuestCount ? `- Người đi cùng dự kiến: ${vars.plannedGuestCount}\n` : ""}- Hướng dẫn check-in: Vui lòng xuất trình mã QR trên thiệp tại quầy lễ tân khi tham dự.
${vars.ticketUrl ? `\nLink xem thiệp trực tuyến: ${vars.ticketUrl}` : ""}

File thiệp mời PNG đã được đính kèm trong thư: Thiep-moi-${ticketCode}.png.
`.trim();

  const withFooter = appendEventFooter({
    html: rawHtml,
    text: rawText,
    eventName: vars.eventName,
    unsubscribeUrl: vars.unsubscribeUrl,
  });

  const filename = `Thiep-moi-${ticketCode}.png`;
  const attachments: EmailAttachment[] = [{
    filename,
    content: pngCardBuffer,
    contentType: "image/png",
    disposition: "attachment",
  }];

  return { subject, html: withFooter.html, text: withFooter.text, attachments };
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

  <div style="text-align: center; margin: 24px 0;">
    <a href="{{ticketUrl}}" target="_blank" style="display: inline-block; background-color: #0A2969; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 16px;">Xem lại thiệp mời & QR</a>
  </div>
</div>
`;

  const rawHtml = renderTemplate(
    removeInlineInvitationPreview(customBodyHtml || defaultBody),
    vars
  );
  const rawText = `
Xin chào ${vars.fullName},
Sự kiện ${vars.eventName} sắp diễn ra.
Thời gian: ${vars.eventDateTime}
Địa điểm: ${vars.eventLocation}
Mã vé: ${ticketCode}
${vars.timeSlotLabel ? `Khung giờ: ${vars.timeSlotLabel}\n` : ""}
Link vé: ${vars.ticketUrl || ""}
`.trim();

  const withFooter = appendEventFooter({
    html: rawHtml,
    text: rawText,
    eventName: vars.eventName,
    unsubscribeUrl: vars.unsubscribeUrl,
  });

  const attachments: EmailAttachment[] = [];
  if (pngCardBuffer) {
    attachments.push({
      filename: `Thiep-moi-${ticketCode}.png`,
      content: pngCardBuffer,
      contentType: "image/png",
      disposition: "attachment",
    });
  }

  return { subject, html: withFooter.html, text: withFooter.text, attachments };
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
