import { SendEmailOptions, SendEmailResult } from "../types";
import { sendViaSmtp } from "./smtp";

export interface SesConfig {
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  region?: string;
}

export async function sendViaSes(
  options: SendEmailOptions,
  config: SesConfig,
  fromDomain: string
): Promise<SendEmailResult> {
  const host =
    config.smtpHost ||
    (config.region
      ? `email-smtp.${config.region}.amazonaws.com`
      : "email-smtp.ap-southeast-1.amazonaws.com");
  const port = config.smtpPort || 465;

  const result = await sendViaSmtp(
    options,
    {
      host,
      port,
      user: config.smtpUser,
      pass: config.smtpPass,
      secure: port === 465,
    },
    fromDomain
  );

  return {
    ...result,
    provider: "SES",
  };
}
