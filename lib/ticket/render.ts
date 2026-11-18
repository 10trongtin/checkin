import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import fs from "fs";
import path from "path";
import { buildQrPayload, generateQrDataUrl } from "./qr";
import { formatVietnamCardDateTime } from "@/lib/format/datetime";
import {
  CUSTOM_CARD_HEIGHT,
  CUSTOM_CARD_WIDTH,
  CustomInvitationLayout,
  EventInvitationConfig,
  getSystemTemplateByKey,
  InvitationTemplateLayout,
  MIN_CUSTOM_QR_PX,
  normalizeCustomInvitationLayout,
  SystemInvitationTemplateKey,
} from "@/lib/templates";

export type InvitationTemplateKey = SystemInvitationTemplateKey | "custom-image";

export interface RenderInvitationParams {
  ticketCode: string;
  signature: string;
  eventName: string;
  startsAt: string | Date;
  location: string;
  fullName: string;
  attendeeTypeName?: string;
  agencyName?: string;
  timeSlotLabel?: string;
  avatarUrl?: string | null;
  templateKey?: InvitationTemplateKey;
  templateLayout?: Partial<InvitationTemplateLayout> | null;
  templateMode?: "SYSTEM" | "CUSTOM_IMAGE";
  customBackgroundUrl?: string | null;
  customLayout?: Partial<CustomInvitationLayout> | null;
  brandOverride?: {
    logoUrl?: string;
    primaryColor?: string;
    secondaryColor?: string;
  };
  domain?: string;
  poweredByText?: string | null;
}

export function getInvitationFilename(ticketCode: string): string {
  const cleanCode = (ticketCode || "PCT").trim().toUpperCase();
  return `Thiep-moi-${cleanCode}.png`;
}

// Cached font buffers
let fontRegularBuffer: Buffer | null = null;
let fontBoldBuffer: Buffer | null = null;

function loadFonts() {
  if (!fontRegularBuffer) {
    const regularPath = path.resolve("assets/fonts/BeVietnamPro-Regular.ttf");
    if (fs.existsSync(regularPath)) {
      fontRegularBuffer = fs.readFileSync(regularPath);
    } else {
      throw new Error(`Font file not found at ${regularPath}`);
    }
  }

  if (!fontBoldBuffer) {
    const boldPath = path.resolve("assets/fonts/BeVietnamPro-Bold.ttf");
    if (fs.existsSync(boldPath)) {
      fontBoldBuffer = fs.readFileSync(boldPath);
    } else {
      // Fallback to regular if bold missing
      fontBoldBuffer = fontRegularBuffer;
    }
  }

  return { fontRegularBuffer, fontBoldBuffer };
}

function formatDate(dateInput: string | Date): string {
  try {
    return formatVietnamCardDateTime(dateInput);
  } catch {
    return String(dateInput);
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return "PC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function fitTextFontSize(
  text: string,
  boxWidthPx: number,
  boxHeightPx: number,
  minSize: number,
  maxSize: number
): number {
  const safeLen = Math.max(6, text.trim().length);
  const byHeight = Math.floor(boxHeightPx * 0.44);
  // Estimate 2 lines comfortably inside width
  const byWidthTwoLines = Math.floor((boxWidthPx * 1.9) / safeLen);
  return Math.max(minSize, Math.min(maxSize, byHeight, byWidthTwoLines));
}

function buildCustomImageVnode(params: {
  customBackgroundUrl?: string | null;
  customLayout?: Partial<CustomInvitationLayout> | null;
  fullName: string;
  agencyName?: string;
  ticketCode: string;
  formattedDateTime: string;
  avatarUrl?: string | null;
  qrDataUrl: string;
  accentColor: string;
  initials: string;
  poweredByText?: string | null;
}) {
  const layout = normalizeCustomInvitationLayout(params.customLayout);
  const toPxX = (pct: number) => Math.round((pct / 100) * CUSTOM_CARD_WIDTH);
  const toPxY = (pct: number) => Math.round((pct / 100) * CUSTOM_CARD_HEIGHT);
  const justifyFromAlign = (align?: "left" | "center" | "right") =>
    align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center";

  const children: any[] = [];

  // 1. Background Layer (1080x1350 white canvas fallback when no image uploaded yet)
  if (params.customBackgroundUrl && params.customBackgroundUrl.startsWith("data:")) {
    children.push({
      type: "img",
      props: {
        src: params.customBackgroundUrl,
        style: {
          position: "absolute",
          top: "0px",
          left: "0px",
          width: `${CUSTOM_CARD_WIDTH}px`,
          height: `${CUSTOM_CARD_HEIGHT}px`,
          objectFit: "cover",
        },
      },
    });
  } else {
    children.push({
      type: "div",
      props: {
        style: {
          position: "absolute",
          top: "0px",
          left: "0px",
          width: `${CUSTOM_CARD_WIDTH}px`,
          height: `${CUSTOM_CARD_HEIGHT}px`,
          backgroundColor: "#FFFFFF",
          border: "2px solid #E2E8F0",
          boxSizing: "border-box",
        },
      },
    });
  }

  // 2. Avatar Region
  if (layout.avatar.enabled !== false) {
    const left = toPxX(layout.avatar.x);
    const top = toPxY(layout.avatar.y);
    const w = toPxX(layout.avatar.width);
    const h = toPxY(layout.avatar.height);
    const size = Math.max(64, Math.min(w, h));
    const radius = Math.round(size / 2);

    children.push({
      type: "div",
      props: {
        style: {
          position: "absolute",
          left: `${left}px`,
          top: `${top}px`,
          width: `${w}px`,
          height: `${h}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: justifyFromAlign(layout.avatar.align),
          overflow: "hidden",
        },
        children: [
          params.avatarUrl && params.avatarUrl.startsWith("data:")
            ? {
                type: "img",
                props: {
                  src: params.avatarUrl,
                  style: {
                    width: `${size}px`,
                    height: `${size}px`,
                    borderRadius: `${radius}px`,
                    border: `4px solid ${params.accentColor}`,
                    objectFit: "cover",
                  },
                },
              }
            : {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: `${size}px`,
                    height: `${size}px`,
                    borderRadius: `${radius}px`,
                    backgroundColor: "#EEF2FF",
                    border: `4px solid ${params.accentColor}`,
                    fontSize: `${Math.max(22, Math.floor(size * 0.34))}px`,
                    fontWeight: 700,
                    color: "#0A2969",
                  },
                  children: params.initials,
                },
              },
        ],
      },
    });
  }

  // 3. Full Name Region (auto-shrink & wrap inside frame, never overflow)
  if (layout.fullName.enabled !== false) {
    const left = toPxX(layout.fullName.x);
    const top = toPxY(layout.fullName.y);
    const w = Math.max(120, toPxX(layout.fullName.width));
    const h = Math.max(44, toPxY(layout.fullName.height));
    const fontSize = fitTextFontSize(params.fullName, w, h, 18, 48);

    children.push({
      type: "div",
      props: {
        style: {
          position: "absolute",
          left: `${left}px`,
          top: `${top}px`,
          width: `${w}px`,
          height: `${h}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: justifyFromAlign(layout.fullName.align),
          overflow: "hidden",
          padding: "4px 8px",
          boxSizing: "border-box",
        },
        children: [
          {
            type: "div",
            props: {
              style: {
                width: "100%",
                fontSize: `${fontSize}px`,
                fontWeight: 700,
                lineHeight: 1.2,
                color: layout.fullName.color || "#0A2969",
                textAlign: layout.fullName.align || "center",
                wordBreak: "break-word",
              },
              children: params.fullName,
            },
          },
        ],
      },
    });
  }

  // 4. Agency Name Region
  if (layout.agencyName.enabled !== false && params.agencyName) {
    const left = toPxX(layout.agencyName.x);
    const top = toPxY(layout.agencyName.y);
    const w = Math.max(100, toPxX(layout.agencyName.width));
    const h = Math.max(32, toPxY(layout.agencyName.height));
    const fontSize = fitTextFontSize(params.agencyName, w, h, 14, 28);

    children.push({
      type: "div",
      props: {
        style: {
          position: "absolute",
          left: `${left}px`,
          top: `${top}px`,
          width: `${w}px`,
          height: `${h}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: justifyFromAlign(layout.agencyName.align),
          overflow: "hidden",
          padding: "2px 6px",
          boxSizing: "border-box",
        },
        children: [
          {
            type: "div",
            props: {
              style: {
                width: "100%",
                fontSize: `${fontSize}px`,
                fontWeight: 700,
                lineHeight: 1.2,
                color: layout.agencyName.color || "#334155",
                textAlign: layout.agencyName.align || "center",
                wordBreak: "break-word",
              },
              children: params.agencyName,
            },
          },
        ],
      },
    });
  }

  // 5. Event DateTime Region
  if (layout.eventDateTime.enabled !== false) {
    const left = toPxX(layout.eventDateTime.x);
    const top = toPxY(layout.eventDateTime.y);
    const w = Math.max(120, toPxX(layout.eventDateTime.width));
    const h = Math.max(32, toPxY(layout.eventDateTime.height));
    const fontSize = fitTextFontSize(params.formattedDateTime, w, h, 14, 28);

    children.push({
      type: "div",
      props: {
        style: {
          position: "absolute",
          left: `${left}px`,
          top: `${top}px`,
          width: `${w}px`,
          height: `${h}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: justifyFromAlign(layout.eventDateTime.align),
          overflow: "hidden",
          padding: "2px 6px",
          boxSizing: "border-box",
        },
        children: [
          {
            type: "div",
            props: {
              style: {
                width: "100%",
                fontSize: `${fontSize}px`,
                fontWeight: 700,
                lineHeight: 1.2,
                color: layout.eventDateTime.color || "#1E293B",
                textAlign: layout.eventDateTime.align || "center",
                wordBreak: "break-word",
              },
              children: params.formattedDateTime,
            },
          },
        ],
      },
    });
  }

  // 6. QR Code Region — guaranteed >= 300x300px on light background with white quiet zone
  if (layout.qrCode.enabled !== false) {
    const rawW = toPxX(layout.qrCode.width);
    const rawH = toPxY(layout.qrCode.height);
    const qrSide = Math.max(MIN_CUSTOM_QR_PX, Math.min(rawW, rawH));
    const pad = 16;
    const containerSide = qrSide + pad * 2;
    const left = Math.min(
      CUSTOM_CARD_WIDTH - containerSide,
      Math.max(0, toPxX(layout.qrCode.x) + Math.round((rawW - containerSide) / 2))
    );
    const top = Math.min(
      CUSTOM_CARD_HEIGHT - containerSide,
      Math.max(0, toPxY(layout.qrCode.y) + Math.round((rawH - containerSide) / 2))
    );

    children.push({
      type: "div",
      props: {
        style: {
          position: "absolute",
          left: `${left}px`,
          top: `${top}px`,
          width: `${containerSide}px`,
          height: `${containerSide}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#FFFFFF",
          borderRadius: "16px",
          padding: `${pad}px`,
          boxSizing: "border-box",
          boxShadow: "0 4px 16px rgba(15, 23, 42, 0.10)",
        },
        children: [
          {
            type: "img",
            props: {
              src: params.qrDataUrl,
              style: {
                width: `${qrSide}px`,
                height: `${qrSide}px`,
              },
            },
          },
        ],
      },
    });
  }

  // 7. Ticket Code Region
  if (layout.ticketCode.enabled !== false) {
    const left = toPxX(layout.ticketCode.x);
    const top = toPxY(layout.ticketCode.y);
    const w = Math.max(100, toPxX(layout.ticketCode.width));
    const h = Math.max(30, toPxY(layout.ticketCode.height));
    const fontSize = fitTextFontSize(params.ticketCode, w, h, 16, 32);

    children.push({
      type: "div",
      props: {
        style: {
          position: "absolute",
          left: `${left}px`,
          top: `${top}px`,
          width: `${w}px`,
          height: `${h}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: justifyFromAlign(layout.ticketCode.align),
          overflow: "hidden",
        },
        children: [
          {
            type: "span",
            props: {
              style: {
                fontSize: `${fontSize}px`,
                fontFamily: "monospace",
                fontWeight: 700,
                letterSpacing: "3px",
                color: layout.ticketCode.color || "#0A2969",
                textAlign: layout.ticketCode.align || "center",
              },
              children: params.ticketCode,
            },
          },
        ],
      },
    });
  }

  if (params.poweredByText?.trim()) {
    children.push({
      type: "div",
      props: {
        style: {
          position: "absolute",
          bottom: "14px",
          left: "0px",
          width: `${CUSTOM_CARD_WIDTH}px`,
          display: "flex",
          justifyContent: "center",
        },
        children: [
          {
            type: "div",
            props: {
              style: {
                padding: "4px 12px",
                borderRadius: "9999px",
                backgroundColor: "rgba(255, 255, 255, 0.88)",
                border: "1px solid rgba(148, 163, 184, 0.35)",
                fontSize: "12px",
                fontWeight: 600,
                color: "#64748B",
              },
              children: params.poweredByText.trim(),
            },
          },
        ],
      },
    });
  }

  return {
    type: "div",
    props: {
      style: {
        position: "relative",
        display: "flex",
        width: `${CUSTOM_CARD_WIDTH}px`,
        height: `${CUSTOM_CARD_HEIGHT}px`,
        backgroundColor: "#FFFFFF",
        fontFamily: "Be Vietnam Pro",
        overflow: "hidden",
      },
      children,
    },
  };
}

/**
 * Server-side Ticket PNG Renderer (§8.2)
 * Dimensions: 1080 x 1350 px (4:5 ratio)
 * Format: PNG Buffer
 */
export async function renderInvitationCard(
  params: RenderInvitationParams
): Promise<Buffer> {
  const {
    ticketCode,
    signature,
    eventName,
    startsAt,
    location,
    fullName,
    attendeeTypeName,
    agencyName,
    timeSlotLabel,
    avatarUrl,
    templateKey = "navy-sang-trong",
    templateLayout,
    templateMode,
    customBackgroundUrl,
    customLayout,
    brandOverride,
    domain,
    poweredByText,
  } = params;

  const { fontRegularBuffer, fontBoldBuffer } = loadFonts();

  // 1. Build signed QR payload and Data URL (§7.2)
  const qrPayload = buildQrPayload({ ticketCode, signature, domain });
  const qrDataUrl = await generateQrDataUrl(qrPayload, {
    width: 480,
    margin: 4,
    errorCorrectionLevel: "M",
  });

  const formattedDateTime = formatDate(startsAt);
  const initials = getInitials(fullName);
  const isCustomImage = templateMode === "CUSTOM_IMAGE" || templateKey === "custom-image";

  // 2. Resolve template styles (§19.2, §19.3, GÓI U2)
  // Preserve exact legacy styling for the 4 original templates; read data-driven layout for new/premium templates.
  const isLegacyTemplate =
    templateKey === "navy-sang-trong" ||
    templateKey === "hien-dai-cyan" ||
    templateKey === "toi-gian" ||
    templateKey === "le-hoi";
  const resolvedLayout = isLegacyTemplate
    ? null
    : templateLayout || getSystemTemplateByKey(templateKey)?.layout || null;

  const isDark = resolvedLayout
    ? resolvedLayout.isDark !== undefined
      ? Boolean(resolvedLayout.isDark)
      : true
    : templateKey === "navy-sang-trong" || templateKey === "le-hoi";
  const primaryColor = resolvedLayout
    ? brandOverride?.primaryColor ||
      (isDark
        ? resolvedLayout.backgroundColor || "#0A2969"
        : resolvedLayout.textColor || "#0F172A")
    : brandOverride?.primaryColor ||
      (templateKey === "hien-dai-cyan"
        ? "#0F172A"
        : templateKey === "toi-gian"
        ? "#18181B"
        : "#0A2969");
  const accentColor = resolvedLayout
    ? brandOverride?.secondaryColor || resolvedLayout.accentColor || "#D4AF37"
    : brandOverride?.secondaryColor ||
      (templateKey === "hien-dai-cyan"
        ? "#06B6D4"
        : templateKey === "toi-gian"
        ? "#27272A"
        : templateKey === "le-hoi"
        ? "#F59E0B"
        : "#D4AF37");
  const textColor = resolvedLayout
    ? isDark
      ? resolvedLayout.textColor || "#FFFFFF"
      : primaryColor
    : isDark
    ? "#FFFFFF"
    : primaryColor;
  const subTextColor = resolvedLayout
    ? resolvedLayout.secondaryTextColor || (isDark ? "#CBD5E1" : "#475569")
    : isDark
    ? "#CBD5E1"
    : "#475569";
  const cardBg = resolvedLayout
    ? isDark && brandOverride?.primaryColor
      ? `linear-gradient(180deg, ${brandOverride.primaryColor} 0%, ${resolvedLayout.backgroundColor || "#0F172A"} 100%)`
      : resolvedLayout.backgroundGradient || resolvedLayout.backgroundColor || "#0A2969"
    : templateKey === "le-hoi"
    ? brandOverride?.primaryColor
      ? `linear-gradient(145deg, ${brandOverride.primaryColor} 0%, #0F172A 100%)`
      : "linear-gradient(145deg, #1E3A8A 0%, #0A2969 50%, #061536 100%)"
    : templateKey === "navy-sang-trong"
    ? brandOverride?.primaryColor
      ? `linear-gradient(180deg, ${brandOverride.primaryColor} 0%, #071C49 100%)`
      : "linear-gradient(180deg, #0A2969 0%, #071C49 100%)"
    : templateKey === "toi-gian"
    ? "#FFFFFF"
    : "linear-gradient(180deg, #F8FAFC 0%, #EDF2F7 100%)";
  const headerSubtitle = resolvedLayout
    ? resolvedLayout.headerSubtitle || "THIỆP MỜI THAM DỰ"
    : templateKey === "le-hoi"
    ? "TRÂN TRỌNG KÍNH MỜI • SỰ KIỆN ĐẶC BIỆT"
    : templateKey === "hien-dai-cyan"
    ? "E-TICKET • THIỆP MỜI ĐIỆN TỬ"
    : templateKey === "toi-gian"
    ? "INVITATION CARD"
    : "THIỆP MỜI THAM DỰ";
  const frameBorder = resolvedLayout
    ? isDark
      ? `2px solid ${accentColor}`
      : resolvedLayout.borderStyle || `1px solid ${accentColor}`
    : templateKey === "toi-gian"
    ? `1px solid ${accentColor}`
    : templateKey === "hien-dai-cyan"
    ? `4px solid ${accentColor}`
    : `2px solid ${accentColor}`;
  const frameRadius = resolvedLayout
    ? resolvedLayout.borderRadius || "24px"
    : templateKey === "toi-gian"
    ? "8px"
    : "24px";

  // 3. Construct Satori VNode tree
  // NOTE: Strictly NO phone or email included (§8.2)
  const vnode: any = isCustomImage
    ? buildCustomImageVnode({
        customBackgroundUrl,
        customLayout,
        fullName,
        agencyName,
        ticketCode,
        formattedDateTime,
        avatarUrl,
        qrDataUrl,
        accentColor: brandOverride?.secondaryColor || "#00D2D3",
        initials,
        poweredByText: params.poweredByText,
      })
    : {
    type: "div",
    props: {
      style: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        width: "1080px",
        height: "1350px",
        padding: "60px 70px",
        background: cardBg,
        fontFamily: "Be Vietnam Pro",
        color: textColor,
        boxSizing: "border-box",
      },
      children: [
        // Outer decorative frame
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              height: "100%",
              border: frameBorder,
              borderRadius: frameRadius,
              padding: "48px 40px",
              boxSizing: "border-box",
              position: "relative",
            },
            children: [
              // Header: Brand / Project
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "8px",
                  },
                  children: [
                    brandOverride?.logoUrl && brandOverride.logoUrl.startsWith("data:")
                      ? {
                          type: "img",
                          props: {
                            src: brandOverride.logoUrl,
                            style: {
                              height: "48px",
                              objectFit: "contain",
                              marginBottom: "4px",
                            },
                          },
                        }
                      : null,
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "20px",
                          letterSpacing: "4px",
                          textTransform: "uppercase",
                          color: accentColor,
                          fontWeight: 700,
                        },
                        children: headerSubtitle,
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "36px",
                          fontWeight: 700,
                          textAlign: "center",
                          color: textColor,
                          maxWidth: "880px",
                          lineHeight: 1.3,
                        },
                        children: eventName,
                      },
                    },
                  ].filter(Boolean),
                },
              },

              // Guest Profile Block (Circular Avatar + Full Name + Agency)
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "14px",
                    marginTop: "10px",
                    marginBottom: "10px",
                  },
                  children: [
                    // Avatar / Initials Circle
                    avatarUrl && avatarUrl.startsWith("data:")
                      ? {
                          type: "img",
                          props: {
                            src: avatarUrl,
                            style: {
                              width: "130px",
                              height: "130px",
                              borderRadius: "65px",
                              border: `3px solid ${accentColor}`,
                              objectFit: "cover",
                            },
                          },
                        }
                      : {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              width: "130px",
                              height: "130px",
                              borderRadius: "65px",
                              background: isDark ? "rgba(255,255,255,0.12)" : "rgba(10,41,105,0.08)",
                              border: `3px solid ${accentColor}`,
                              fontSize: "44px",
                              fontWeight: 700,
                              color: accentColor,
                            },
                            children: initials,
                          },
                        },
                    // Guest Full Name
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "34px",
                          fontWeight: 700,
                          color: textColor,
                        },
                        children: fullName,
                      },
                    },
                    // Attendee Badge / Agency Name
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                        },
                        children: [
                          attendeeTypeName
                            ? {
                                type: "span",
                                props: {
                                  style: {
                                    fontSize: "18px",
                                    padding: "6px 18px",
                                    borderRadius: "16px",
                                    backgroundColor: accentColor,
                                    color: isDark ? "#0A2969" : "#FFFFFF",
                                    fontWeight: 700,
                                  },
                                  children: attendeeTypeName.toUpperCase(),
                                },
                              }
                            : null,
                          agencyName
                            ? {
                                type: "span",
                                props: {
                                  style: {
                                    fontSize: "20px",
                                    color: subTextColor,
                                    fontWeight: 500,
                                  },
                                  children: agencyName,
                                },
                              }
                            : null,
                        ].filter(Boolean),
                      },
                    },
                  ],
                },
              },

              // Event Details (Date, Time Slot, Location)
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "8px",
                    textAlign: "center",
                    padding: "16px 24px",
                    borderRadius: "16px",
                    backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.04)",
                    width: "820px",
                    boxSizing: "border-box",
                  },
                  children: [
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "22px",
                          fontWeight: 700,
                          color: textColor,
                        },
                        children: `Thời gian: ${formattedDateTime}`,
                      },
                    },
                    timeSlotLabel
                      ? {
                          type: "span",
                          props: {
                            style: {
                              fontSize: "20px",
                              color: accentColor,
                              fontWeight: 600,
                            },
                            children: `Khung giờ: ${timeSlotLabel}`,
                          },
                        }
                      : null,
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "19px",
                          color: subTextColor,
                          lineHeight: 1.4,
                          maxWidth: "760px",
                        },
                        children: `Địa điểm: ${location}`,
                      },
                    },
                  ].filter(Boolean),
                },
              },

              // QR Code Block (§7.2, §8.2)
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "12px",
                    marginTop: "8px",
                  },
                  children: [
                    // QR Image container
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: "16px",
                          backgroundColor: "#FFFFFF",
                          borderRadius: "20px",
                          boxShadow: "0 8px 24px rgba(0,0,0,0.15)",
                        },
                        children: [
                          {
                            type: "img",
                            props: {
                              src: qrDataUrl,
                              style: {
                                width: "240px",
                                height: "240px",
                              },
                            },
                          },
                        ],
                      },
                    },
                    // Ticket Code Text
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "26px",
                          fontFamily: "monospace",
                          fontWeight: 700,
                          letterSpacing: "4px",
                          color: textColor,
                        },
                        children: ticketCode,
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "16px",
                          color: subTextColor,
                        },
                        children: "Vui lòng xuất trình mã này tại quầy lễ tân để check-in",
                      },
                    },
                    poweredByText
                      ? {
                          type: "span",
                          props: {
                            style: {
                              marginTop: "6px",
                              fontSize: "14px",
                              fontWeight: 600,
                              color: subTextColor,
                              opacity: 0.85,
                            },
                            children: poweredByText,
                          },
                        }
                      : null,
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  };

  // 4. Render SVG via Satori
  const svg = await satori(vnode, {
    width: 1080,
    height: 1350,
    fonts: [
      {
        name: "Be Vietnam Pro",
        data: fontRegularBuffer,
        weight: 400,
        style: "normal",
      },
      {
        name: "Be Vietnam Pro",
        data: fontBoldBuffer,
        weight: 700,
        style: "normal",
      },
    ],
  });

  // 5. Convert SVG to high-quality PNG via Resvg
  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: 1080,
    },
  });

  const pngData = resvg.render();
  return pngData.asPng();
}
