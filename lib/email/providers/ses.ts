import { SendEmailOptions, SendEmailResult } from "../types";
import { sendViaSmtp, type SmtpTransportFactory } from "./smtp";
import { type SmtpDnsLookupFn, validateSesEndpoint } from "./smtp-security";

export interface SesConfig {
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  region?: string;
  timeoutMs?: number;
  dnsLookup?: SmtpDnsLookupFn;
  transportFactory?: SmtpTransportFactory;
}

export async function sendViaSes(
  options: SendEmailOptions,
  config: SesConfig,
  fromDomain: string
): Promise<SendEmailResult> {
  let host: string;
  try {
    host = validateSesEndpoint(config.smtpHost, config.region);
  } catch (err: any) {
    return {
      success: false,
      errorMessage: err?.message || "Cấu hình vùng Amazon SES không hợp lệ",
      errorCategory: "INVALID_CONFIG",
      provider: "SES",
      fromDomain,
    };
  }
  const port = config.smtpPort || 465;

  const result = await sendViaSmtp(
    options,
    {
      host,
      port,
      user: config.smtpUser,
      pass: config.smtpPass,
      secure: port === 465,
      timeoutMs: config.timeoutMs,
      dnsLookup: config.dnsLookup,
      transportFactory: config.transportFactory,
    },
    fromDomain
  );

  return {
    ...result,
    provider: "SES",
  };
}
