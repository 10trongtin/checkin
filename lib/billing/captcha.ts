/**
 * CAPTCHA verification slot (§12, §16 #7).
 * Provider is not yet finalized: when CAPTCHA_PROVIDER is unset, returns ok so the form
 * relies cleanly on persistent rate limits + email verification without vendor lock-in.
 */
export async function verifyTrialCaptcha(params: {
  token?: string | null;
  ip?: string;
}): Promise<{ ok: boolean; provider: string | null }> {
  const provider = process.env.CAPTCHA_PROVIDER?.trim().toLowerCase() || "";
  if (!provider) {
    return { ok: true, provider: null };
  }

  const secretKey = process.env.CAPTCHA_SECRET_KEY?.trim() || "";
  const token = params.token?.trim() || "";
  if (!token || !secretKey) {
    return { ok: false, provider };
  }

  try {
    if (provider === "turnstile") {
      const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: secretKey,
          response: token,
          ...(params.ip ? { remoteip: params.ip } : {}),
        }),
        signal: AbortSignal.timeout(3000),
      });
      const json = (await res.json()) as { success?: boolean };
      return { ok: Boolean(json?.success), provider };
    }

    if (provider === "recaptcha") {
      const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: secretKey,
          response: token,
          ...(params.ip ? { remoteip: params.ip } : {}),
        }),
        signal: AbortSignal.timeout(3000),
      });
      const json = (await res.json()) as { success?: boolean };
      return { ok: Boolean(json?.success), provider };
    }

    return { ok: false, provider };
  } catch {
    return { ok: false, provider };
  }
}
