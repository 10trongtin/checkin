import fs from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import { nowIso, parseBillingDate } from "./clock";
import { planDisplayName } from "./plan-catalog";
import { getSystemSettings } from "@/lib/super/system-settings";

let cachedRegularFont: Uint8Array | null = null;
let cachedBoldFont: Uint8Array | null = null;

function loadReceiptFonts(): { regular: Uint8Array; bold: Uint8Array } {
  if (!cachedRegularFont) {
    cachedRegularFont = new Uint8Array(
      fs.readFileSync(path.resolve(process.cwd(), "assets", "fonts", "BeVietnamPro-Regular.ttf"))
    );
  }
  if (!cachedBoldFont) {
    cachedBoldFont = new Uint8Array(
      fs.readFileSync(path.resolve(process.cwd(), "assets", "fonts", "BeVietnamPro-Bold.ttf"))
    );
  }
  return { regular: cachedRegularFont, bold: cachedBoldFont };
}

export interface ReceiptSellerInfo {
  legalName: string;
  taxCode: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  disclaimer: string;
}

export interface OrderReceiptData {
  orderDisplayCode: string;
  kind: "SUBSCRIPTION" | "EVENT";
  plan?: string | null;
  cycle?: string | null;
  eventName?: string | null;
  validFrom?: string | null;
  validUntil?: string | null;
  tenantName: string;
  tenantEmail?: string | null;
  originalAmountVnd: number;
  upgradeCreditVnd?: number;
  discountAmountVnd?: number;
  amountVnd: number;
  paidAmount: number;
  paidAt: string;
  paymentMethodLabel: string;
  bankRef?: string | null;
}

export function formatVietnamDateTime(value: string | Date | null | undefined): string {
  const parsed = parseBillingDate(value);
  if (!parsed) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")} đ`;
}

export async function resolveReceiptSellerInfo(): Promise<ReceiptSellerInfo> {
  let ops: Record<string, any> = {};
  try {
    const sys = await getSystemSettings();
    ops = (sys.operational || {}) as unknown as Record<string, any>;
  } catch {
    // Fallback to env-only if settings table unavailable
  }

  const rawSeller = ops.sellerInfo && typeof ops.sellerInfo === "object" ? ops.sellerInfo : {};
  const legalName =
    (typeof rawSeller.legalName === "string" && rawSeller.legalName.trim()) ||
    process.env.SELLER_LEGAL_NAME?.trim() ||
    "Check-in sự kiện";
  const taxCode =
    (typeof rawSeller.taxCode === "string" && rawSeller.taxCode.trim()) ||
    process.env.SELLER_TAX_CODE?.trim() ||
    null;
  const address =
    (typeof rawSeller.address === "string" && rawSeller.address.trim()) ||
    process.env.SELLER_ADDRESS?.trim() ||
    null;
  const contactEmail =
    (typeof rawSeller.contactEmail === "string" && rawSeller.contactEmail.trim()) ||
    process.env.SALES_CONTACT_EMAIL?.trim() ||
    null;
  const contactPhone =
    (typeof rawSeller.contactPhone === "string" && rawSeller.contactPhone.trim()) ||
    process.env.SALES_CONTACT_PHONE?.trim() ||
    null;
  const disclaimer =
    (typeof rawSeller.disclaimer === "string" && rawSeller.disclaimer.trim()) ||
    "Đây là biên nhận xác nhận thanh toán dịch vụ — không phải hoá đơn giá trị gia tăng (VAT).";

  return {
    legalName,
    taxCode,
    address,
    contactEmail,
    contactPhone,
    disclaimer,
  };
}

function wrapLine(text: string, maxChars: number): string[] {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Renders an official Vietnamese PDF receipt using embedded Be Vietnam Pro TTF fonts (§8, P2-18).
 * Preserves full Vietnamese diacritics and contains no VAT red-invoice claims or internal plan codes.
 */
export async function renderOrderReceiptPdfBuffer(
  data: OrderReceiptData,
  sellerOverride?: ReceiptSellerInfo
): Promise<Buffer> {
  const seller = sellerOverride || (await resolveReceiptSellerInfo());
  const { regular: regularBytes, bold: boldBytes } = loadReceiptFonts();

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const fontRegular = await pdfDoc.embedFont(regularBytes, { subset: true });
  const fontBold = await pdfDoc.embedFont(boldBytes, { subset: true });

  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const pageWidth = page.getWidth();
  const margin = 48;
  const navy = rgb(10 / 255, 41 / 255, 105 / 255); // #0A2969
  const slate900 = rgb(15 / 255, 23 / 255, 42 / 255);
  const slate600 = rgb(71 / 255, 85 / 255, 105 / 255);
  const borderGray = rgb(203 / 255, 213 / 255, 225 / 255);
  const lightBg = rgb(248 / 255, 250 / 255, 252 / 255);

  let y = 792;

  // Header band
  page.drawText("BIÊN NHẬN THANH TOÁN", {
    x: margin,
    y,
    size: 20,
    font: fontBold,
    color: navy,
  });
  y -= 20;
  page.drawText(`Mã đơn: ${data.orderDisplayCode}`, {
    x: margin,
    y,
    size: 11,
    font: fontBold,
    color: slate900,
  });
  page.drawText(`Ngày thanh toán: ${formatVietnamDateTime(data.paidAt)}`, {
    x: margin + 230,
    y,
    size: 10,
    font: fontRegular,
    color: slate600,
  });

  y -= 16;
  page.drawLine({
    start: { x: margin, y },
    end: { x: pageWidth - margin, y },
    thickness: 1.5,
    color: navy,
  });

  // Seller & Buyer columns
  y -= 24;
  const leftX = margin;
  const rightX = margin + 255;
  page.drawText("ĐƠN VỊ PHÁT HÀNH", { x: leftX, y, size: 9, font: fontBold, color: navy });
  page.drawText("KHÁCH HÀNG / TỔ CHỨC", { x: rightX, y, size: 9, font: fontBold, color: navy });

  let sellerY = y - 16;
  page.drawText(seller.legalName, { x: leftX, y: sellerY, size: 10.5, font: fontBold, color: slate900 });
  sellerY -= 14;
  if (seller.taxCode) {
    page.drawText(`Mã số thuế: ${seller.taxCode}`, { x: leftX, y: sellerY, size: 9.5, font: fontRegular, color: slate600 });
    sellerY -= 13;
  }
  if (seller.address) {
    for (const line of wrapLine(`Địa chỉ: ${seller.address}`, 36)) {
      page.drawText(line, { x: leftX, y: sellerY, size: 9.5, font: fontRegular, color: slate600 });
      sellerY -= 13;
    }
  }
  if (seller.contactEmail) {
    page.drawText(`Email: ${seller.contactEmail}`, { x: leftX, y: sellerY, size: 9.5, font: fontRegular, color: slate600 });
    sellerY -= 13;
  }
  if (seller.contactPhone) {
    page.drawText(`Điện thoại: ${seller.contactPhone}`, { x: leftX, y: sellerY, size: 9.5, font: fontRegular, color: slate600 });
    sellerY -= 13;
  }

  let buyerY = y - 16;
  for (const line of wrapLine(data.tenantName, 34)) {
    page.drawText(line, { x: rightX, y: buyerY, size: 10.5, font: fontBold, color: slate900 });
    buyerY -= 14;
  }
  if (data.tenantEmail) {
    page.drawText(`Email: ${data.tenantEmail}`, { x: rightX, y: buyerY, size: 9.5, font: fontRegular, color: slate600 });
    buyerY -= 13;
  }

  y = Math.min(sellerY, buyerY) - 18;

  // Service item box
  page.drawRectangle({
    x: margin,
    y: y - 92,
    width: pageWidth - margin * 2,
    height: 92,
    color: lightBg,
    borderColor: borderGray,
    borderWidth: 1,
  });

  const serviceTitle =
    data.kind === "EVENT"
      ? `Gói lẻ 1 sự kiện${data.eventName ? ` — ${data.eventName}` : ""}`
      : `Gói ${planDisplayName(data.plan)} (${data.cycle === "YEARLY" ? "Chu kỳ 1 năm" : "Chu kỳ 1 tháng"})`;

  let boxY = y - 22;
  page.drawText("CHI TIẾT DỊCH VỤ", { x: margin + 14, y: boxY, size: 9, font: fontBold, color: navy });
  boxY -= 18;
  for (const line of wrapLine(serviceTitle, 64).slice(0, 2)) {
    page.drawText(line, { x: margin + 14, y: boxY, size: 11, font: fontBold, color: slate900 });
    boxY -= 15;
  }
  const validityText =
    data.kind === "EVENT"
      ? `Hiệu lực: Tới hết ngày ${formatVietnamDateTime(data.validUntil)}`
      : `Thời hạn: ${formatVietnamDateTime(data.validFrom)} đến ${formatVietnamDateTime(data.validUntil)}`;
  page.drawText(validityText, { x: margin + 14, y: boxY - 2, size: 9.5, font: fontRegular, color: slate600 });

  y -= 118;

  // Financial breakdown rows
  const drawRow = (label: string, value: string, bold = false) => {
    const f = bold ? fontBold : fontRegular;
    const sz = bold ? 11.5 : 10;
    const col = bold ? navy : slate900;
    page.drawText(label, { x: margin, y, size: sz, font: f, color: col });
    const valWidth = f.widthOfTextAtSize(value, sz);
    page.drawText(value, { x: pageWidth - margin - valWidth, y, size: sz, font: f, color: col });
    y -= 20;
  };

  drawRow("Giá dịch vụ gốc", formatVnd(data.originalAmountVnd));
  if ((data.upgradeCreditVnd ?? 0) > 0) {
    drawRow("Khấu trừ từ gói lẻ sự kiện", `-${formatVnd(data.upgradeCreditVnd ?? 0)}`);
  }
  if ((data.discountAmountVnd ?? 0) > 0) {
    drawRow("Giảm giá khuyến mãi", `-${formatVnd(data.discountAmountVnd ?? 0)}`);
  }

  page.drawLine({
    start: { x: margin, y: y + 8 },
    end: { x: pageWidth - margin, y: y + 8 },
    thickness: 1,
    color: borderGray,
  });
  y -= 6;
  drawRow("Tổng giá trị đơn hàng", formatVnd(data.amountVnd), true);
  drawRow("Số tiền đã thanh toán", formatVnd(data.paidAmount), true);

  y -= 8;
  page.drawText(`Phương thức thanh toán: ${data.paymentMethodLabel}`, {
    x: margin,
    y,
    size: 9.5,
    font: fontRegular,
    color: slate600,
  });
  y -= 15;
  if (data.bankRef) {
    page.drawText(`Mã tham chiếu giao dịch: ${data.bankRef}`, {
      x: margin,
      y,
      size: 9.5,
      font: fontRegular,
      color: slate600,
    });
    y -= 15;
  }

  // Disclaimer at footer
  let footerY = Math.min(y - 24, 110);
  page.drawLine({
    start: { x: margin, y: footerY + 18 },
    end: { x: pageWidth - margin, y: footerY + 18 },
    thickness: 0.75,
    color: borderGray,
  });
  for (const line of wrapLine(seller.disclaimer, 78)) {
    page.drawText(line, { x: margin, y: footerY, size: 9, font: fontRegular, color: slate600 });
    footerY -= 13;
  }

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}

/**
 * Shared receipt PDF builder given order + tenant + payment + optional event/sub details.
 * Reused by both PAYMENT_RECEIPT emails and `GET /api/billing/receipts/[orderId]` (§8, B2-10).
 */
export async function buildOrderReceiptPdfFromRecords(params: {
  order: {
    id: string;
    orderDisplayCode: string;
    kind: string;
    plan: string | null;
    cycle: string | null;
    status?: string;
    validUntil: string | null;
    originalAmountVnd: number;
    upgradeCreditVnd: number;
    discountAmountVnd: number;
    amountVnd: number;
    paidAmount: number;
    paidAt: string | null;
  };
  tenant: {
    name: string;
    contactEmail: string | null;
    planStartedAt: string | null;
    planExpiresAt: string | null;
  };
  eventName?: string | null;
  latestPayment?: {
    kind: string;
    bankRef: string | null;
    paidAt: string | null;
  } | null;
  subscription?: {
    startedAt: string;
    expiresAt: string;
  } | null;
  toEmail?: string | null;
  bankRefOverride?: string | null;
}): Promise<{ buffer: Buffer; filename: string; paidAtIso: string }> {
  const { order, tenant, latestPayment, subscription } = params;
  const methodLabel =
    latestPayment?.kind === "PROMO_FREE"
      ? "Miễn phí 100% (mã khuyến mãi)"
      : "status" in order && (order as any).status === "PAID_MANUAL"
        ? "Xác nhận thanh toán thủ công"
        : "payOS — Chuyển khoản QR";

  const paidAtIso = order.paidAt || latestPayment?.paidAt || nowIso();
  const buffer = await renderOrderReceiptPdfBuffer({
    orderDisplayCode: order.orderDisplayCode,
    kind: order.kind as "SUBSCRIPTION" | "EVENT",
    plan: order.plan,
    cycle: order.cycle,
    eventName: params.eventName || null,
    validFrom: subscription?.startedAt || tenant.planStartedAt || paidAtIso,
    validUntil:
      order.kind === "EVENT"
        ? order.validUntil
        : subscription?.expiresAt || tenant.planExpiresAt || paidAtIso,
    tenantName: tenant.name,
    tenantEmail: params.toEmail || tenant.contactEmail,
    originalAmountVnd: order.originalAmountVnd,
    upgradeCreditVnd: order.upgradeCreditVnd,
    discountAmountVnd: order.discountAmountVnd,
    amountVnd: order.amountVnd,
    paidAmount: order.paidAmount,
    paidAt: paidAtIso,
    paymentMethodLabel: methodLabel,
    bankRef: params.bankRefOverride ?? latestPayment?.bankRef ?? null,
  });

  return {
    buffer,
    filename: `bien-nhan-${order.orderDisplayCode}.pdf`,
    paidAtIso,
  };
}
