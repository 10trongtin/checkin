import dns from "node:dns";
import net from "node:net";

export const ALLOWED_SMTP_PORTS = [465, 587, 2525] as const;
export type AllowedSmtpPort = (typeof ALLOWED_SMTP_PORTS)[number];

export const ALLOWED_SES_REGIONS = [
  "ap-southeast-1",
  "ap-southeast-2",
  "ap-northeast-1",
  "us-east-1",
  "us-west-2",
  "eu-west-1",
  "eu-central-1",
] as const;

export const DEFAULT_SMTP_TIMEOUT_MS = 10_000;

export type SmtpSecurityErrorCode =
  | "SSRF_BLOCKED_HOST"
  | "INVALID_SMTP_PORT"
  | "INVALID_SMTP_HOST"
  | "INVALID_SES_REGION";

export class SmtpSecurityError extends Error {
  statusCode: number;
  code: SmtpSecurityErrorCode;

  constructor(message: string, code: SmtpSecurityErrorCode, statusCode = 422) {
    super(message);
    this.name = "SmtpSecurityError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface DnsAddressRecord {
  address: string;
  family: number;
}

export type SmtpDnsLookupFn = (hostname: string) => Promise<DnsAddressRecord[]>;

const defaultDnsLookup: SmtpDnsLookupFn = async (hostname: string) => {
  const results = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: r.family }));
};

function ipv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    num = (num * 256) + n;
  }
  return num >>> 0;
}

function isBlockedIpv4(ip: string): boolean {
  const n = ipv4ToUint32(ip);
  if (n === null) return true;

  const first = (n >>> 24) & 0xff;
  const second = (n >>> 16) & 0xff;
  const third = (n >>> 8) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8 ("this" network)
  if (first === 10) return true; // 10.0.0.0/8 RFC1918
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
  if (first === 127) return true; // 127.0.0.0/8 loopback
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 RFC1918
  if (first === 192 && second === 0 && third === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (first === 192 && second === 0 && third === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (first === 192 && second === 88 && third === 99) return true; // 192.88.99.0/24 deprecated 6to4
  if (first === 192 && second === 168) return true; // 192.168.0.0/16 RFC1918
  if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15 benchmarking
  if (first === 198 && second === 51 && third === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (first === 203 && second === 0 && third === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (first >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast

  return false;
}

function expandIpv6ToHextets(ip: string): number[] | null {
  const withoutZone = ip.split("%")[0].toLowerCase();
  const doubleColonParts = withoutZone.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.includes(".") && i === tokens.length - 1) {
        const v4 = ipv4ToUint32(t);
        if (v4 === null) return null;
        out.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(t)) return null;
        out.push(parseInt(t, 16));
      }
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const parsed = parseSide(doubleColonParts[0]);
    return parsed && parsed.length === 8 ? parsed : null;
  }

  const left = parseSide(doubleColonParts[0]);
  const right = parseSide(doubleColonParts[1]);
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6(ip: string): boolean {
  const hextets = expandIpv6ToHextets(ip);
  if (!hextets) return true;

  // Unspecified (::) and Loopback (::1)
  const isAllZeroPrefix =
    hextets[0] === 0 &&
    hextets[1] === 0 &&
    hextets[2] === 0 &&
    hextets[3] === 0 &&
    hextets[4] === 0 &&
    hextets[5] === 0;
  if (isAllZeroPrefix && hextets[6] === 0 && (hextets[7] === 0 || hextets[7] === 1)) {
    return true;
  }

  // IPv4-mapped IPv6 (::ffff:a.b.c.d) or IPv4-compatible / NAT64
  if (
    (isAllZeroPrefix && hextets[5] === 0xffff) ||
    (hextets[0] === 0 && hextets[1] === 0 && hextets[2] === 0 && hextets[3] === 0 && hextets[4] === 0 && hextets[5] === 0xffff) ||
    (hextets[0] === 0x0064 && hextets[1] === 0xff9b)
  ) {
    const v4Int = ((hextets[6] << 16) | hextets[7]) >>> 0;
    const v4Str = `${(v4Int >>> 24) & 255}.${(v4Int >>> 16) & 255}.${(v4Int >>> 8) & 255}.${v4Int & 255}`;
    if (isBlockedIpv4(v4Str)) return true;
  }

  const first = hextets[0];
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique Local (ULA)
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
  if ((first & 0xffc0) === 0xfec0) return true; // fec0::/10 Deprecated Site-Local
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 Multicast

  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const clean = String(rawIp || "").trim().replace(/^\[|\]$/g, "");
  const ipVersion = net.isIP(clean);
  if (ipVersion === 4) return isBlockedIpv4(clean);
  if (ipVersion === 6) return isBlockedIpv6(clean);
  return true;
}

export function normalizeAndValidateSmtpHostname(rawHost: string | null | undefined): string {
  const trimmed = String(rawHost || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!trimmed) {
    throw new SmtpSecurityError(
      "Thiếu địa chỉ máy chủ gửi email (Host).",
      "INVALID_SMTP_HOST"
    );
  }
  if (
    trimmed.includes("://") ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("@") ||
    /\s/.test(trimmed) ||
    (trimmed.includes(":") && net.isIP(trimmed) !== 6)
  ) {
    throw new SmtpSecurityError(
      "Tên máy chủ gửi email không hợp lệ (chỉ nhập tên miền hoặc IP công khai, không nhập đường dẫn/cổng).",
      "INVALID_SMTP_HOST"
    );
  }

  if (
    trimmed === "localhost" ||
    trimmed.endsWith(".localhost") ||
    trimmed.endsWith(".local") ||
    trimmed.endsWith(".internal") ||
    trimmed.endsWith(".localdomain")
  ) {
    throw new SmtpSecurityError(
      "Không được sử dụng địa chỉ máy chủ nội bộ hoặc localhost.",
      "SSRF_BLOCKED_HOST"
    );
  }

  if (net.isIP(trimmed) !== 0) {
    if (isPrivateOrReservedIp(trimmed)) {
      throw new SmtpSecurityError(
        "Địa chỉ IP máy chủ gửi email thuộc dải mạng nội bộ / riêng tư không được phép.",
        "SSRF_BLOCKED_HOST"
      );
    }
    return trimmed;
  }

  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(trimmed)) {
    throw new SmtpSecurityError(
      "Tên miền máy chủ gửi email không đúng định dạng.",
      "INVALID_SMTP_HOST"
    );
  }

  return trimmed;
}

export function validateAllowedSmtpPort(rawPort: number | string | null | undefined): AllowedSmtpPort {
  const num = typeof rawPort === "string" ? Number(rawPort.trim()) : Number(rawPort);
  if (
    !Number.isInteger(num) ||
    !(ALLOWED_SMTP_PORTS as readonly number[]).includes(num)
  ) {
    throw new SmtpSecurityError(
      `Cổng gửi thư không hợp lệ. Chỉ chấp nhận các cổng bảo mật: ${ALLOWED_SMTP_PORTS.join(", ")}.`,
      "INVALID_SMTP_PORT"
    );
  }
  return num as AllowedSmtpPort;
}

export function validateSesEndpoint(rawHost?: string | null, rawRegion?: string | null): string {
  const host = String(rawHost || "").trim().toLowerCase();
  if (host) {
    const m = /^email-smtp\.([a-z0-9-]+)\.amazonaws\.com$/.exec(host);
    if (!m || !(ALLOWED_SES_REGIONS as readonly string[]).includes(m[1])) {
      throw new SmtpSecurityError(
        `Máy chủ Amazon SES không thuộc vùng cho phép (${ALLOWED_SES_REGIONS.join(", ")}).`,
        "INVALID_SES_REGION"
      );
    }
    return host;
  }
  const region = String(rawRegion || "ap-southeast-1").trim().toLowerCase();
  if (!(ALLOWED_SES_REGIONS as readonly string[]).includes(region)) {
    throw new SmtpSecurityError(
      `Vùng Amazon SES không nằm trong danh sách cho phép (${ALLOWED_SES_REGIONS.join(", ")}).`,
      "INVALID_SES_REGION"
    );
  }
  return `email-smtp.${region}.amazonaws.com`;
}

export function clampSmtpTimeoutMs(rawMs?: number | null): number {
  const n = Number(rawMs);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_SMTP_TIMEOUT_MS;
  return Math.max(1_000, Math.min(10_000, Math.round(n)));
}

export interface PinnedSmtpEndpoint {
  hostname: string;
  resolvedIp: string;
  port: AllowedSmtpPort;
  secure: boolean;
  requireTLS: true;
  timeoutMs: number;
}

/**
 * Validates hostname + port, resolves ALL DNS records, rejects if ANY record is internal/private
 * (anti-DNS-rebinding C.5 / E-05..E-08), and returns a pinned public IP + TLS enforcement settings.
 */
export async function resolveSafePublicSmtpEndpoint(
  rawHost: string | null | undefined,
  rawPort: number | string | null | undefined,
  options?: {
    dnsLookup?: SmtpDnsLookupFn;
    timeoutMs?: number;
  }
): Promise<PinnedSmtpEndpoint> {
  const hostname = normalizeAndValidateSmtpHostname(rawHost);
  const port = validateAllowedSmtpPort(rawPort ?? 587);
  const timeoutMs = clampSmtpTimeoutMs(options?.timeoutMs);

  let resolvedIp: string;
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new SmtpSecurityError(
        "Địa chỉ IP máy chủ gửi email thuộc dải mạng nội bộ không được phép.",
        "SSRF_BLOCKED_HOST"
      );
    }
    resolvedIp = hostname;
  } else {
    const lookupFn = options?.dnsLookup || defaultDnsLookup;
    let records: DnsAddressRecord[];
    try {
      records = await lookupFn(hostname);
    } catch {
      throw new SmtpSecurityError(
        `Không phân giải được tên miền máy chủ gửi email (${hostname}).`,
        "INVALID_SMTP_HOST"
      );
    }

    if (!records || records.length === 0) {
      throw new SmtpSecurityError(
        `Tên miền máy chủ gửi email (${hostname}) không có bản ghi địa chỉ IP.`,
        "INVALID_SMTP_HOST"
      );
    }

    // Strict anti-rebinding check (E-07): if ANY returned address is private/internal, reject entirely
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new SmtpSecurityError(
          `Máy chủ ${hostname} trỏ tới địa chỉ mạng nội bộ (${rec.address}) nên bị từ chối vì lý do an toàn.`,
          "SSRF_BLOCKED_HOST"
        );
      }
    }

    const ipv4 = records.find((r) => net.isIP(r.address) === 4);
    resolvedIp = ipv4 ? ipv4.address : records[0].address;
  }

  return {
    hostname,
    resolvedIp,
    port,
    secure: port === 465,
    requireTLS: true,
    timeoutMs,
  };
}
