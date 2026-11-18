import crypto from "node:crypto";

export const PAYOS_MIN_AMOUNT_VND = 2000;
export const PAYOS_API_BASE_URL = "https://api-merchant.payos.vn";

export class PayosError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface CreatePayosLinkInput {
  orderCode: number;
  amount: number;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  expiredAtUnix?: number;
  buyerName?: string | null;
  buyerEmail?: string | null;
  buyerPhone?: string | null;
  items?: Array<{ name: string; quantity: number; price: number }>;
}

export interface CreatePayosLinkResult {
  paymentLinkId: string;
  checkoutUrl: string;
  qrCode: string;
  orderCode: number;
  amount: number;
  status: string;
}

export interface PayosTransactionItem {
  reference: string;
  amount: number;
  transactionDateTime?: string;
  description?: string;
}

export interface PayosPaymentLinkInfo {
  id: string;
  orderCode: number;
  amount: number;
  amountPaid: number;
  amountRemaining: number;
  status: string;
  transactions: PayosTransactionItem[];
}

export interface PayosAdapter {
  createPaymentLink(input: CreatePayosLinkInput): Promise<CreatePayosLinkResult>;
  getPaymentLinkInformation(orderCode: number): Promise<PayosPaymentLinkInfo>;
}

let testPayosAdapter: PayosAdapter | null = null;

export function setPayosAdapterForTests(adapter: PayosAdapter | null): void {
  testPayosAdapter = adapter;
}

/**
 * Generates a random positive 52-bit integer (< Number.MAX_SAFE_INTEGER) for payOS orderCode (§6.1, P2-06).
 * Never uses timestamps.
 */
export function generatePayosOrderCode(): number {
  for (let attempt = 0; attempt < 8; attempt++) {
    const buf = crypto.randomBytes(7);
    const high = buf.readUIntBE(0, 6);
    const lowNibble = buf[6] & 0x0f;
    const candidate = high * 16 + lowNibble;
    if (candidate >= 100_000_000 && Number.isSafeInteger(candidate)) {
      return candidate;
    }
  }
  return 100_000_000 + crypto.randomInt(1, 899_999_999);
}

/**
 * Formats a compact <= 9-character alphanumeric bank memo description for payOS compatibility (§6.1, P2-06).
 * Example: PICITY-20261118-0042 -> 611180042 (9 chars: YMMDDNNNN).
 */
export function buildPayosDescription(orderDisplayCode: string): string {
  const alnum = orderDisplayCode.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (!alnum) {
    return "PC0000001";
  }
  return alnum.slice(-9);
}

function sortObjDataByKey<T extends Record<string, unknown>>(object: T): Record<string, unknown> {
  const ordered: Record<string, unknown> = {};
  for (const key of Object.keys(object).sort()) {
    ordered[key] = object[key];
  }
  return ordered;
}

function serializePayosValue(value: unknown): string {
  if (value === null || value === undefined || value === "null" || value === "undefined") {
    return "";
  }
  if (Array.isArray(value)) {
    const sortedItems = value.map((item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? sortObjDataByKey(item as Record<string, unknown>)
        : item
    );
    return JSON.stringify(sortedItems);
  }
  if (typeof value === "object") {
    return JSON.stringify(sortObjDataByKey(value as Record<string, unknown>));
  }
  return String(value);
}

export function buildPayosSignatureQueryString(data: Record<string, unknown>): string {
  return Object.keys(data)
    .sort()
    .map((key) => `${key}=${serializePayosValue(data[key])}`)
    .join("&");
}

function getPayosCredentials(): {
  clientId: string;
  apiKey: string;
  checksumKey: string;
} {
  const clientId = process.env.PAYOS_CLIENT_ID?.trim() || "";
  const apiKey = process.env.PAYOS_API_KEY?.trim() || "";
  const checksumKey = process.env.PAYOS_CHECKSUM_KEY?.trim() || "";
  if (!clientId || !apiKey || !checksumKey) {
    throw new PayosError(
      "Cổng thanh toán trực tuyến chưa được cấu hình.",
      503,
      "PAYMENT_PROVIDER_UNCONFIGURED"
    );
  }
  return { clientId, apiKey, checksumKey };
}

export function signPayosWebhookData(
  data: Record<string, unknown>,
  checksumKeyOverride?: string
): string {
  const checksumKey = checksumKeyOverride?.trim() || process.env.PAYOS_CHECKSUM_KEY?.trim() || "";
  if (!checksumKey) {
    throw new PayosError(
      "Thiếu khoá kiểm tra chữ ký thanh toán.",
      503,
      "PAYMENT_PROVIDER_UNCONFIGURED"
    );
  }
  const canonical = buildPayosSignatureQueryString(data);
  return crypto.createHmac("sha256", checksumKey).update(canonical, "utf8").digest("hex");
}

export function signPayosCreateRequest(
  params: {
    amount: number;
    cancelUrl: string;
    description: string;
    orderCode: number;
    returnUrl: string;
  },
  checksumKey: string
): string {
  const canonical = buildPayosSignatureQueryString({
    amount: params.amount,
    cancelUrl: params.cancelUrl,
    description: params.description,
    orderCode: params.orderCode,
    returnUrl: params.returnUrl,
  });
  return crypto.createHmac("sha256", checksumKey).update(canonical, "utf8").digest("hex");
}

export function verifyPayosWebhookSignature(
  payload: { data?: Record<string, unknown> | null; signature?: unknown },
  checksumKeyOverride?: string
): boolean {
  const checksumKey = checksumKeyOverride?.trim() || process.env.PAYOS_CHECKSUM_KEY?.trim() || "";
  if (!checksumKey) return false;
  if (!payload || !payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)) {
    return false;
  }
  if (typeof payload.signature !== "string" || !/^[0-9a-fA-F]{64}$/.test(payload.signature.trim())) {
    return false;
  }

  const expectedHex = signPayosWebhookData(payload.data, checksumKey).toLowerCase();
  const actualHex = payload.signature.trim().toLowerCase();
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const actualBuf = Buffer.from(actualHex, "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

const livePayosAdapter: PayosAdapter = {
  async createPaymentLink(input) {
    const creds = getPayosCredentials();
    const signature = signPayosCreateRequest(
      {
        amount: input.amount,
        cancelUrl: input.cancelUrl,
        description: input.description,
        orderCode: input.orderCode,
        returnUrl: input.returnUrl,
      },
      creds.checksumKey
    );

    const requestBody: Record<string, unknown> = {
      orderCode: input.orderCode,
      amount: input.amount,
      description: input.description,
      returnUrl: input.returnUrl,
      cancelUrl: input.cancelUrl,
      signature,
    };
    if (input.expiredAtUnix) requestBody.expiredAt = input.expiredAtUnix;
    if (input.buyerName) requestBody.buyerName = input.buyerName;
    if (input.buyerEmail) requestBody.buyerEmail = input.buyerEmail;
    if (input.buyerPhone) requestBody.buyerPhone = input.buyerPhone;
    if (input.items?.length) requestBody.items = input.items;

    const res = await fetch(`${PAYOS_API_BASE_URL}/v2/payment-requests`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-client-id": creds.clientId,
        "x-api-key": creds.apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(8000),
    });

    const json = (await res.json().catch(() => null)) as
      | { code?: string; desc?: string; data?: Record<string, any> }
      | null;

    if (!res.ok || !json || json.code !== "00" || !json.data?.checkoutUrl) {
      throw new PayosError(
        json?.desc || "Không thể khởi tạo liên kết thanh toán. Vui lòng thử lại sau.",
        502,
        "PAYMENT_PROVIDER_ERROR"
      );
    }

    return {
      paymentLinkId: String(json.data.paymentLinkId || ""),
      checkoutUrl: String(json.data.checkoutUrl),
      qrCode: String(json.data.qrCode || ""),
      orderCode: Number(json.data.orderCode ?? input.orderCode),
      amount: Number(json.data.amount ?? input.amount),
      status: String(json.data.status || "PENDING"),
    };
  },

  async getPaymentLinkInformation(orderCode) {
    const creds = getPayosCredentials();
    const res = await fetch(`${PAYOS_API_BASE_URL}/v2/payment-requests/${orderCode}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-client-id": creds.clientId,
        "x-api-key": creds.apiKey,
      },
      signal: AbortSignal.timeout(8000),
    });

    const json = (await res.json().catch(() => null)) as
      | { code?: string; desc?: string; data?: Record<string, any> }
      | null;

    if (!res.ok || !json || json.code !== "00" || !json.data) {
      throw new PayosError(
        json?.desc || "Không thể đối chiếu giao dịch thanh toán.",
        502,
        "PAYMENT_PROVIDER_ERROR"
      );
    }

    const rawTxs = Array.isArray(json.data.transactions) ? json.data.transactions : [];
    return {
      id: String(json.data.id || ""),
      orderCode: Number(json.data.orderCode ?? orderCode),
      amount: Number(json.data.amount ?? 0),
      amountPaid: Number(json.data.amountPaid ?? 0),
      amountRemaining: Number(json.data.amountRemaining ?? 0),
      status: String(json.data.status || "PENDING"),
      transactions: rawTxs.map((tx: any) => ({
        reference: String(tx?.reference || ""),
        amount: Number(tx?.amount ?? 0),
        transactionDateTime: tx?.transactionDateTime ? String(tx.transactionDateTime) : undefined,
        description: tx?.description ? String(tx.description) : undefined,
      })),
    };
  },
};

export function createPayosPaymentLink(input: CreatePayosLinkInput): Promise<CreatePayosLinkResult> {
  const adapter = testPayosAdapter || livePayosAdapter;
  return adapter.createPaymentLink(input);
}

export function getPaymentLinkInformation(orderCode: number): Promise<PayosPaymentLinkInfo> {
  const adapter = testPayosAdapter || livePayosAdapter;
  return adapter.getPaymentLinkInformation(orderCode);
}
