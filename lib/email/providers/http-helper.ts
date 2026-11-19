import { EmailProviderErrorCategory, EmailProviderType, SendEmailResult } from "../types";
import { clampSmtpTimeoutMs } from "./smtp-security";

export function buildHttpFetchOptions(options: {
  timeoutMs?: number;
  headers: Record<string, string>;
  body: string;
}): RequestInit {
  const timeoutMs = clampSmtpTimeoutMs(options.timeoutMs);
  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  return {
    method: "POST",
    headers: options.headers,
    body: options.body,
    redirect: "error",
    ...(signal ? { signal } : {}),
  };
}

export function classifyHttpStatusError(status: number, message: string): EmailProviderErrorCategory {
  if (status === 401 || status === 403) return "AUTH_REJECTED";
  if (status === 408 || status === 504) return "TIMEOUT";
  if (message.toLowerCase().includes("timeout") || message.toLowerCase().includes("timed out")) {
    return "TIMEOUT";
  }
  return "HARD_ERROR";
}

export function handleHttpFetchException(
  error: any,
  provider: EmailProviderType,
  fromDomain: string,
  fallbackMessage: string
): SendEmailResult {
  const isTimeout =
    error?.name === "TimeoutError" ||
    error?.name === "AbortError" ||
    String(error?.message || "").toLowerCase().includes("timeout");

  return {
    success: false,
    errorMessage: error?.message || fallbackMessage,
    errorCategory: isTimeout ? "TIMEOUT" : "HARD_ERROR",
    provider,
    fromDomain,
  };
}
