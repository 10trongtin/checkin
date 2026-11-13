import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import fs from "fs";
import path from "path";
import { buildQrPayload, generateQrDataUrl } from "./qr";
import { formatVietnamCardDateTime } from "@/lib/format/datetime";

export type InvitationTemplateKey =
  | "navy-sang-trong"
  | "hien-dai-cyan"
  | "toi-gian"
  | "le-hoi";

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
  brandOverride?: {
    logoUrl?: string;
    primaryColor?: string;
    secondaryColor?: string;
  };
  domain?: string;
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
    brandOverride,
    domain,
  } = params;

  const { fontRegularBuffer, fontBoldBuffer } = loadFonts();

  // 1. Build signed QR payload and Data URL (§7.2)
  const qrPayload = buildQrPayload({ ticketCode, signature, domain });
  const qrDataUrl = await generateQrDataUrl(qrPayload, {
    width: 480,
    margin: 3,
    errorCorrectionLevel: "M",
  });

  // 2. Resolve template styles (§19.2, §19.3)
  const isDark = templateKey === "navy-sang-trong" || templateKey === "le-hoi";
  const primaryColor =
    brandOverride?.primaryColor ||
    (templateKey === "hien-dai-cyan"
      ? "#0F172A"
      : templateKey === "toi-gian"
      ? "#18181B"
      : "#0A2969");
  const accentColor =
    brandOverride?.secondaryColor ||
    (templateKey === "hien-dai-cyan"
      ? "#06B6D4"
      : templateKey === "toi-gian"
      ? "#27272A"
      : templateKey === "le-hoi"
      ? "#F59E0B"
      : "#D4AF37");
  const textColor = isDark ? "#FFFFFF" : primaryColor;
  const subTextColor = isDark ? "#CBD5E1" : "#475569";
  const cardBg =
    templateKey === "le-hoi"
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
  const headerSubtitle =
    templateKey === "le-hoi"
      ? "TRÂN TRỌNG KÍNH MỜI • SỰ KIỆN ĐẶC BIỆT"
      : templateKey === "hien-dai-cyan"
      ? "E-TICKET • THIỆP MỜI ĐIỆN TỬ"
      : templateKey === "toi-gian"
      ? "INVITATION CARD"
      : "THIỆP MỜI THAM DỰ";
  const frameBorder =
    templateKey === "toi-gian"
      ? `1px solid ${accentColor}`
      : templateKey === "hien-dai-cyan"
      ? `4px solid ${accentColor}`
      : `2px solid ${accentColor}`;
  const frameRadius = templateKey === "toi-gian" ? "8px" : "24px";

  const formattedDateTime = formatDate(startsAt);
  const initials = getInitials(fullName);

  // 3. Construct Satori VNode tree
  // NOTE: Strictly NO phone or email included (§8.2)
  const vnode: any = {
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
