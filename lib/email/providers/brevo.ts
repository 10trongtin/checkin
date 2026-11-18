import { SendEmailOptions, SendEmailResult } from "../types";

/**
 * Sends transactional email via Brevo API v3 (/v3/smtp/email).
 */
export async function sendViaBrevo(
  options: SendEmailOptions,
  apiKey: string,
  fromDomain: string
): Promise<SendEmailResult> {
  if (!apiKey) {
    return {
      success: false,
      errorMessage: "Thiếu Brevo API key (api-key)",
      provider: "BREVO",
      fromDomain,
    };
  }

  try {
    const standardAttachments = (options.attachments || []).filter(
      (att) => att.disposition !== "inline"
    );
    const effectiveAttachments =
      standardAttachments.length > 0 ? standardAttachments : options.attachments || [];

    const formattedAttachments = effectiveAttachments.map((att) => ({
      name: att.filename,
      content: att.content.toString("base64"),
    }));

    const payload: Record<string, unknown> = {
      sender: {
        name: options.fromName.replace(/[<>"]/g, "").trim() || "Picity Events",
        email: options.fromEmail,
      },
      to: [{ email: options.to }],
      replyTo: { email: options.replyTo || options.fromEmail },
      subject: options.subject,
      htmlContent: options.html,
      textContent: options.text,
    };

    if (formattedAttachments.length > 0) {
      payload.attachment = formattedAttachments;
    }

    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return {
        success: false,
        errorMessage: data.message || `Brevo API error (${response.status})`,
        provider: "BREVO",
        fromDomain,
      };
    }

    return {
      success: true,
      messageId: data.messageId,
      provider: "BREVO",
      fromDomain,
    };
  } catch (error: any) {
    return {
      success: false,
      errorMessage: error.message || "Lỗi kết nối tới Brevo API",
      provider: "BREVO",
      fromDomain,
    };
  }
}
