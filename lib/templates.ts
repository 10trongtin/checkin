/**
 * 9 System Invitation Templates (§19.2, §22, GÓI U2)
 *
 * 4 mặc định:
 * - navy-sang-trong (Navy sang trọng) - default template
 * - hien-dai-cyan (Hiện đại Cyan)
 * - toi-gian (Tối giản)
 * - le-hoi (Lễ hội / Mở bán)
 *
 * 5 premium:
 * - vang-kim (Vàng kim)
 * - xanh-reu (Xanh rêu)
 * - trang-toi-gian (Trắng tối giản)
 * - gradient-hoang-hon (Gradient hoàng hôn)
 * - hong-pastel (Hồng pastel)
 */

export type InvitationTemplateMode = "SYSTEM" | "CUSTOM_IMAGE";

export type CustomRegionKey =
  | "fullName"
  | "agencyName"
  | "ticketCode"
  | "eventDateTime"
  | "avatar"
  | "qrCode";

export interface CustomRegionBox {
  /** % from left edge (0..100) */
  x: number;
  /** % from top edge (0..100) */
  y: number;
  /** % of 1080px width (1..100) */
  width: number;
  /** % of 1350px height (1..100) */
  height: number;
  enabled?: boolean;
  color?: string;
  align?: "left" | "center" | "right";
}

export type CustomInvitationLayout = Record<CustomRegionKey, CustomRegionBox>;

export interface EventInvitationConfig {
  templateId?: string | null;
  templateKey?: string;
  templateMode?: InvitationTemplateMode;
  customBackgroundUrl?: string | null;
  customLayout?: Partial<CustomInvitationLayout> | null;
  accentColor?: string;
}

export const CUSTOM_CARD_WIDTH = 1080;
export const CUSTOM_CARD_HEIGHT = 1350;
export const MIN_CUSTOM_QR_PX = 300;
export const MIN_CUSTOM_QR_WIDTH_PCT = Number(
  ((MIN_CUSTOM_QR_PX / CUSTOM_CARD_WIDTH) * 100).toFixed(1)
); // 27.8%
export const MIN_CUSTOM_QR_HEIGHT_PCT = Number(
  ((MIN_CUSTOM_QR_PX / CUSTOM_CARD_HEIGHT) * 100).toFixed(1)
); // 22.2%

export const CUSTOM_REGION_LABELS: Record<CustomRegionKey, string> = {
  fullName: "Họ tên khách",
  agencyName: "Tên Sàn",
  ticketCode: "Mã vé",
  eventDateTime: "Ngày giờ sự kiện",
  avatar: "Ảnh đại diện",
  qrCode: "Mã QR check-in",
};

export const DEFAULT_CUSTOM_INVITATION_LAYOUT: CustomInvitationLayout = {
  avatar: { x: 38, y: 12, width: 24, height: 19.2, enabled: true, align: "center" },
  fullName: { x: 10, y: 34, width: 80, height: 10, enabled: true, color: "#0A2969", align: "center" },
  agencyName: { x: 15, y: 45, width: 70, height: 5, enabled: true, color: "#334155", align: "center" },
  eventDateTime: { x: 12, y: 52, width: 76, height: 6, enabled: true, color: "#1E293B", align: "center" },
  qrCode: { x: 34, y: 62, width: 32, height: 25.6, enabled: true, align: "center" },
  ticketCode: { x: 25, y: 89.5, width: 50, height: 5, enabled: true, color: "#0A2969", align: "center" },
};

function clampPct(val: unknown, fallback: number, min: number, max: number): number {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Number(Math.min(max, Math.max(min, num)).toFixed(2));
}

export function normalizeCustomInvitationLayout(
  raw?: Partial<CustomInvitationLayout> | null
): CustomInvitationLayout {
  const result = {} as CustomInvitationLayout;
  const keys: CustomRegionKey[] = [
    "fullName",
    "agencyName",
    "ticketCode",
    "eventDateTime",
    "avatar",
    "qrCode",
  ];

  for (const key of keys) {
    const def = DEFAULT_CUSTOM_INVITATION_LAYOUT[key];
    const src = raw?.[key];
    const minW = key === "qrCode" ? MIN_CUSTOM_QR_WIDTH_PCT : 5;
    const minH = key === "qrCode" ? MIN_CUSTOM_QR_HEIGHT_PCT : 3;
    const width = clampPct(src?.width, def.width, minW, 100);
    const height = clampPct(src?.height, def.height, minH, 100);
    const x = clampPct(src?.x, def.x, 0, Math.max(0, 100 - width));
    const y = clampPct(src?.y, def.y, 0, Math.max(0, 100 - height));
    const color =
      typeof src?.color === "string" && /^#[0-9a-fA-F]{6}$/.test(src.color.trim())
        ? src.color.trim()
        : def.color;
    const align =
      src?.align === "left" || src?.align === "center" || src?.align === "right"
        ? src.align
        : def.align || "center";

    result[key] = {
      x,
      y,
      width,
      height,
      enabled: src?.enabled !== false,
      color,
      align,
    };
  }

  return result;
}

export type SystemInvitationTemplateKey =
  | "navy-sang-trong"
  | "hien-dai-cyan"
  | "toi-gian"
  | "le-hoi"
  | "vang-kim"
  | "xanh-reu"
  | "trang-toi-gian"
  | "gradient-hoang-hon"
  | "hong-pastel";

export interface InvitationTemplateLayout {
  theme: string;
  isDark?: boolean;
  headerSubtitle?: string;
  dimensions: { width: number; height: number };
  backgroundColor: string;
  backgroundGradient?: string;
  textColor: string;
  secondaryTextColor: string;
  accentColor: string;
  fontFamily: string;
  borderStyle?: string;
  borderRadius?: string;
  header: {
    showLogo: boolean;
    position: "top-center" | "top-left" | "top-right";
    logoMaxHeight: number;
  };
  eventBlock: {
    showName: boolean;
    showDate: boolean;
    showLocation: boolean;
    fontSizeTitle: number;
  };
  guestBlock: {
    showName: boolean;
    showAttendeeType: boolean;
    showAgency: boolean;
    showTimeSlot: boolean;
    // Prohibited columns (§8.2, §19.2) - MUST always be false
    showPhone: false;
    showEmail: false;
  };
  qrBlock: {
    position: "bottom-center" | "bottom-right" | "center";
    size: number;
    backgroundColor: string;
    color: string;
  };
}

export interface InvitationTemplateDefinition {
  key: SystemInvitationTemplateKey;
  name: string;
  isSystem: boolean;
  sortOrder: number;
  layout: InvitationTemplateLayout;
}

export const SYSTEM_INVITATION_TEMPLATES: InvitationTemplateDefinition[] = [
  {
    key: "navy-sang-trong",
    name: "Navy sang trọng",
    isSystem: true,
    sortOrder: 1,
    layout: {
      theme: "navy",
      dimensions: { width: 800, height: 1200 },
      backgroundColor: "#0A2969",
      backgroundGradient: "linear-gradient(180deg, #0A2969 0%, #071C49 100%)",
      textColor: "#FFFFFF",
      secondaryTextColor: "#94A3B8",
      accentColor: "#F59E0B",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "1px solid rgba(212, 175, 55, 0.4)",
      header: {
        showLogo: true,
        position: "top-center",
        logoMaxHeight: 60,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 28,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 200,
        backgroundColor: "#FFFFFF",
        color: "#0A2969",
      },
    },
  },

  {
    key: "hien-dai-cyan",
    name: "Hiện đại Cyan",
    isSystem: true,
    sortOrder: 2,
    layout: {
      theme: "cyan",
      dimensions: { width: 800, height: 1200 },
      backgroundColor: "#F8FAFC",
      backgroundGradient: "linear-gradient(180deg, #F8FAFC 0%, #EDF2F7 100%)",
      textColor: "#0F172A",
      secondaryTextColor: "#475569",
      accentColor: "#06B6D4",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "1px solid rgba(6, 182, 212, 0.3)",
      header: {
        showLogo: true,
        position: "top-left",
        logoMaxHeight: 50,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 26,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 200,
        backgroundColor: "#FFFFFF",
        color: "#0F172A",
      },
    },
  },

  {
    key: "toi-gian",
    name: "Tối giản",
    isSystem: true,
    sortOrder: 3,
    layout: {
      theme: "minimal",
      dimensions: { width: 800, height: 1200 },
      backgroundColor: "#FFFFFF",
      textColor: "#18181B",
      secondaryTextColor: "#71717A",
      accentColor: "#27272A",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "1px solid #E4E4E7",
      header: {
        showLogo: true,
        position: "top-center",
        logoMaxHeight: 48,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 24,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 210,
        backgroundColor: "#FAFAFA",
        color: "#18181B",
      },
    },
  },

  {
    key: "le-hoi",
    name: "Lễ hội / Mở bán",
    isSystem: true,
    sortOrder: 4,
    layout: {
      theme: "festive",
      dimensions: { width: 800, height: 1200 },
      backgroundColor: "#0A2969",
      backgroundGradient: "radial-gradient(circle at top right, #1E3A8A 0%, #0A2969 60%, #061536 100%)",
      textColor: "#FFFFFF",
      secondaryTextColor: "#CBD5E1",
      accentColor: "#F59E0B",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "2px solid #F59E0B",
      header: {
        showLogo: true,
        position: "top-center",
        logoMaxHeight: 65,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 30,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 200,
        backgroundColor: "#FFFFFF",
        color: "#0A2969",
      },
    },
  },

  {
    key: "vang-kim",
    name: "Vàng kim",
    isSystem: true,
    sortOrder: 5,
    layout: {
      theme: "royal-gold",
      isDark: true,
      headerSubtitle: "THIỆP MỜI VIP • LỄ MỞ BÁN",
      dimensions: { width: 1080, height: 1350 },
      backgroundColor: "#071A3E",
      backgroundGradient: "linear-gradient(180deg, #0A224E 0%, #05122C 100%)",
      textColor: "#F5D061",
      secondaryTextColor: "#E2E8F0",
      accentColor: "#D4AF37",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "2px solid #D4AF37",
      borderRadius: "24px",
      header: {
        showLogo: true,
        position: "top-center",
        logoMaxHeight: 60,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 36,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 240,
        backgroundColor: "#FFFFFF",
        color: "#071A3E",
      },
    },
  },

  {
    key: "xanh-reu",
    name: "Xanh rêu",
    isSystem: true,
    sortOrder: 6,
    layout: {
      theme: "emerald",
      isDark: true,
      headerSubtitle: "TRÂN TRỌNG KÍNH MỜI",
      dimensions: { width: 1080, height: 1350 },
      backgroundColor: "#062C22",
      backgroundGradient: "linear-gradient(180deg, #0B3B2E 0%, #052019 100%)",
      textColor: "#F8FAFC",
      secondaryTextColor: "#CBD5E1",
      accentColor: "#D4AF37",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "2px solid #D4AF37",
      borderRadius: "24px",
      header: {
        showLogo: true,
        position: "top-center",
        logoMaxHeight: 60,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 36,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 240,
        backgroundColor: "#FFFFFF",
        color: "#062C22",
      },
    },
  },

  {
    key: "trang-toi-gian",
    name: "Trắng tối giản",
    isSystem: true,
    sortOrder: 7,
    layout: {
      theme: "white-minimal",
      isDark: false,
      headerSubtitle: "E-INVITATION • THIỆP MỜI",
      dimensions: { width: 1080, height: 1350 },
      backgroundColor: "#FFFFFF",
      textColor: "#0F172A",
      secondaryTextColor: "#475569",
      accentColor: "#0A2969",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "1px solid #CBD5E1",
      borderRadius: "12px",
      header: {
        showLogo: true,
        position: "top-center",
        logoMaxHeight: 52,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 34,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 240,
        backgroundColor: "#FFFFFF",
        color: "#0F172A",
      },
    },
  },

  {
    key: "gradient-hoang-hon",
    name: "Gradient hoàng hôn",
    isSystem: true,
    sortOrder: 8,
    layout: {
      theme: "sunset-gradient",
      isDark: true,
      headerSubtitle: "SPECIAL INVITATION",
      dimensions: { width: 1080, height: 1350 },
      backgroundColor: "#2E1A47",
      backgroundGradient: "linear-gradient(160deg, #1E1B4B 0%, #4C1D4F 55%, #7C2D12 100%)",
      textColor: "#FFFBEB",
      secondaryTextColor: "#FDE68A",
      accentColor: "#F59E0B",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "2px solid #F59E0B",
      borderRadius: "24px",
      header: {
        showLogo: true,
        position: "top-center",
        logoMaxHeight: 60,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 36,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 240,
        backgroundColor: "#FFFFFF",
        color: "#2E1A47",
      },
    },
  },

  {
    key: "hong-pastel",
    name: "Hồng pastel",
    isSystem: true,
    sortOrder: 9,
    layout: {
      theme: "pastel-rose",
      isDark: false,
      headerSubtitle: "THIỆP MỜI THAM DỰ",
      dimensions: { width: 1080, height: 1350 },
      backgroundColor: "#FFF5F7",
      backgroundGradient: "linear-gradient(180deg, #FFF5F7 0%, #FCE7F3 100%)",
      textColor: "#4A1D34",
      secondaryTextColor: "#702446",
      accentColor: "#9D4E5A",
      fontFamily: "Be Vietnam Pro, sans-serif",
      borderStyle: "1.5px solid #D8A7B1",
      borderRadius: "24px",
      header: {
        showLogo: true,
        position: "top-center",
        logoMaxHeight: 56,
      },
      eventBlock: {
        showName: true,
        showDate: true,
        showLocation: true,
        fontSizeTitle: 34,
      },
      guestBlock: {
        showName: true,
        showAttendeeType: true,
        showAgency: true,
        showTimeSlot: true,
        showPhone: false,
        showEmail: false,
      },
      qrBlock: {
        position: "bottom-center",
        size: 240,
        backgroundColor: "#FFFFFF",
        color: "#4A1D34",
      },
    },
  },
];

export function getSystemTemplateByKey(
  key?: string | null
): InvitationTemplateDefinition | undefined {
  if (!key) return undefined;
  return SYSTEM_INVITATION_TEMPLATES.find((t) => t.key === key);
}
