import { SendEmailOptions, SendEmailResult } from "../types";

export async function sendViaResend(
  options: SendEmailOptions,
  apiKey: string,
  fromDomain: string
): Promise<SendEmailResult> {
  try {
    const formattedAttachments = (options.attachments || []).map((att) => ({
      filename: att.filename,
      content: att.content.toString("base64"),
      content_type: att.contentType,
    }));

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: `${options.fromName.replace(/[<>"]/g, "")} <${options.fromEmail}>`,
        to: [options.to],
        reply_to: options.replyTo || options.fromEmail,
        subject: options.subject,
        html: options.html,
        text: options.text,
        attachments: formattedAttachments.length > 0 ? formattedAttachments : undefined,
      }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return {
        success: false,
        errorMessage: data.message || `Resend API error (${response.status})`,
        provider: "RESEND",
        fromDomain,
      };
    }

    return {
      success: true,
      messageId: data.id,
      provider: "RESEND",
      fromDomain,
    };
  } catch (error: any) {
    return {
      success: false,
      errorMessage: error.message || "Lỗi kết nối tới Resend API",
      provider: "RESEND",
      fromDomain,
    };
  }
}
