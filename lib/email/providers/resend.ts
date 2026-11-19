import { SendEmailOptions, SendEmailResult } from "../types";
import {
  buildHttpFetchOptions,
  classifyHttpStatusError,
  handleHttpFetchException,
} from "./http-helper";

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

    const response = await fetch(
      "https://api.resend.com/emails",
      buildHttpFetchOptions({
        timeoutMs: options.timeoutMs,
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
      })
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const msg = data.message || `Resend API error (${response.status})`;
      return {
        success: false,
        errorMessage: msg,
        errorCategory: classifyHttpStatusError(response.status, msg),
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
    return handleHttpFetchException(error, "RESEND", fromDomain, "Lỗi kết nối tới Resend API");
  }
}
