import QRCode from "qrcode";

export interface BuildQrPayloadOptions {
  ticketCode: string;
  signature: string;
  domain?: string;
}

/**
 * Builds the standard signed QR URL payload (§7.2).
 * Format: https://<domain>/checkin/verify?t=<ticketCode>&s=<signature>
 *
 * CRITICAL PRIVACY RULE (§7.2): QR MUST NOT contain personal data (no fullName, no phone, no email).
 */
export function buildQrPayload(options: BuildQrPayloadOptions): string {
  const { ticketCode, signature } = options;
  if (!ticketCode || !signature) {
    throw new Error("ticketCode and signature are required to build QR payload");
  }

  const rawDomain = options.domain || process.env.APP_BASE_URL || "http://localhost:3000";
  // Ensure valid URL base without trailing slash
  const cleanBase = rawDomain.replace(/\/+$/, "");
  const base = /^https?:\/\//i.test(cleanBase) ? cleanBase : `https://${cleanBase}`;

  const url = new URL("/checkin/verify", base);
  url.searchParams.set("t", ticketCode.trim());
  url.searchParams.set("s", signature.trim());

  return url.toString();
}

/**
 * Parses and extracts parameters from a scanned QR payload or URL string.
 */
export function parseQrPayload(payloadOrUrl: string): {
  ticketCode: string | null;
  signature: string | null;
  isValidStructure: boolean;
} {
  try {
    const url = new URL(payloadOrUrl);
    const ticketCode = url.searchParams.get("t");
    const signature = url.searchParams.get("s");

    return {
      ticketCode,
      signature,
      isValidStructure: Boolean(ticketCode && signature),
    };
  } catch {
    return {
      ticketCode: null,
      signature: null,
      isValidStructure: false,
    };
  }
}

export interface GenerateQrOptions {
  errorCorrectionLevel?: "M" | "Q" | "L" | "H";
  margin?: number; // Quiet zone modules (default 4 per §7.2)
  width?: number;  // Default 480px per §7.2
  color?: {
    dark?: string;
    light?: string;
  };
}

/**
 * Generates an SVG string representation of the QR code.
 */
export async function generateQrSvg(
  payload: string,
  options?: GenerateQrOptions
): Promise<string> {
  return QRCode.toString(payload, {
    type: "svg",
    errorCorrectionLevel: options?.errorCorrectionLevel || "M",
    margin: options?.margin ?? 4,
    width: options?.width ?? 480,
    color: {
      dark: options?.color?.dark || "#000000",
      light: options?.color?.light || "#ffffff",
    },
  });
}

/**
 * Generates a PNG Data URL of the QR code (for embedding in SVG/HTML).
 */
export async function generateQrDataUrl(
  payload: string,
  options?: GenerateQrOptions
): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: options?.errorCorrectionLevel || "M",
    margin: options?.margin ?? 4,
    width: options?.width ?? 480,
    color: {
      dark: options?.color?.dark || "#000000",
      light: options?.color?.light || "#ffffff",
    },
  });
}

/**
 * Generates a raw PNG Buffer of the QR code.
 */
export async function generateQrBuffer(
  payload: string,
  options?: GenerateQrOptions
): Promise<Buffer> {
  return QRCode.toBuffer(payload, {
    errorCorrectionLevel: options?.errorCorrectionLevel || "M",
    margin: options?.margin ?? 4,
    width: options?.width ?? 480,
    color: {
      dark: options?.color?.dark || "#000000",
      light: options?.color?.light || "#ffffff",
    },
  });
}
