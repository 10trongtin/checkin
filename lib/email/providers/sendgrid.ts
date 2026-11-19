import { SendEmailOptions, SendEmailResult } from "../types";
import {
  buildHttpFetchOptions,
  classifyHttpStatusError,
  handleHttpFetchException,
} from "./http-helper";

export async function sendViaSendGrid(
  options: SendEmailOptions,
  apiKey: string,
  fromDomain: string
): Promise<SendEmailResult> {
  try {
    const attachments = (options.attachments || []).map((att) => ({
      content: att.content.toString("base64"),
      type: att.contentType,
      filename: att.filename,
      disposition: att.disposition || (att.cid ? "inline" : "attachment"),
      content_id: att.cid,
    }));

    const content: Array<{ type: string; value: string }> = [];
    if (options.text) {
      content.push({ type: "text/plain", value: options.text });
    }
    content.push({ type: "text/html", value: options.html });

    const response = await fetch(
      "https://api.sendgrid.com/v3/mail/send",
      buildHttpFetchOptions({
        timeoutMs: options.timeoutMs,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: options.to }] }],
          from: {
            email: options.fromEmail,
            name: options.fromName,
          },
          reply_to: options.replyTo ? { email: options.replyTo } : undefined,
          subject: options.subject,
          content,
          attachments: attachments.length > 0 ? attachments : undefined,
        }),
      })
    );

    if (!response.ok) {
      const errorText = await response.text();
      const msg = `SendGrid API error (${response.status}): ${errorText}`;
      return {
        success: false,
        errorMessage: msg,
        errorCategory: classifyHttpStatusError(response.status, msg),
        provider: "SENDGRID",
        fromDomain,
      };
    }

    const messageId = response.headers.get("x-message-id") || `sg-${Date.now()}`;
    return {
      success: true,
      messageId,
      provider: "SENDGRID",
      fromDomain,
    };
  } catch (error: any) {
    return handleHttpFetchException(error, "SENDGRID", fromDomain, "Lỗi kết nối tới SendGrid API");
  }
}
