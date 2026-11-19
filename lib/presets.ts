import { DEFAULT_PRIVACY_VERSION } from "./legal";

/**
 * System Presets & Default Configuration (§25.1, §25.2, §25.9, §25.11)
 *
 * One code path principle: Events store their active configuration copied from
 * these presets at creation time. Business logic reads configuration columns,
 * NEVER branching on `presetKey`.
 */

export interface EventPresetConfig {
  presetKey: "LE_MO_BAN" | "THAM_QUAN_NHA_MAU" | "SU_KIEN_MO";
  name: string;
  description: string;
  registrationMode: "OPEN" | "APPROVAL" | "INVITE_ONLY";
  slotsEnabled: boolean;
  companionsEnabled: boolean;
  reminderConfig: {
    autoEnabled: boolean;
    offsetsHours: number[];
  };
  formConfig: {
    requireSaleCode?: boolean;
    requireAgency?: boolean;
    isSample?: boolean;
    customFields?: Array<{
      key: string;
      label: string;
      type: "text" | "number" | "select";
      required: boolean;
    }>;
  };
  embedConfig: {
    enabled: boolean;
    allowedOrigins: string[];
  };
  consentConfig: {
    textVersion: string;
    checkboxLabel: string;
  };
}

export const DEFAULT_CONSENT_TEXT_VERSION = DEFAULT_PRIVACY_VERSION; // Bản hiện hành Staging — chờ pháp chế duyệt trước mở sự kiện Production (§22 mục 5, §25.9)
export const DEFAULT_CONSENT_CHECKBOX_LABEL =
  "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư";

export const DEFAULT_CONSENT_CONFIG: EventPresetConfig["consentConfig"] = {
  textVersion: DEFAULT_CONSENT_TEXT_VERSION, // chờ pháp chế duyệt
  checkboxLabel: DEFAULT_CONSENT_CHECKBOX_LABEL,
};

export const DEFAULT_CONSENT_PURPOSES: Array<{
  purposeKey: "PRIVACY_POLICY";
  label: string;
  required: boolean;
}> = [
  {
    purposeKey: "PRIVACY_POLICY",
    label: DEFAULT_CONSENT_CHECKBOX_LABEL,
    required: true,
  },
];

export const EVENT_PRESETS: Record<string, EventPresetConfig> = {
  LE_MO_BAN: {
    presetKey: "LE_MO_BAN",
    name: "Lễ mở bán",
    description: "Chỉ khách trong danh sách mời và cần ban tổ chức duyệt trước khi cấp vé QR.",
    registrationMode: "INVITE_ONLY",
    slotsEnabled: false,
    companionsEnabled: false,
    reminderConfig: {
      autoEnabled: true,
      offsetsHours: [24],
    },
    formConfig: {
      requireSaleCode: true,
      requireAgency: true,
      customFields: [],
    },
    embedConfig: {
      enabled: false,
      allowedOrigins: [],
    },
    consentConfig: {
      textVersion: DEFAULT_CONSENT_TEXT_VERSION, // chờ pháp chế duyệt
      checkboxLabel: DEFAULT_CONSENT_CHECKBOX_LABEL,
    },
  },

  THAM_QUAN_NHA_MAU: {
    presetKey: "THAM_QUAN_NHA_MAU",
    name: "Tham quan nhà mẫu",
    description: "Khách chọn khung giờ tham quan, khai báo người đi cùng, duyệt qua ban tổ chức.",
    registrationMode: "APPROVAL",
    slotsEnabled: true,
    companionsEnabled: true,
    reminderConfig: {
      autoEnabled: true,
      offsetsHours: [24, 3],
    },
    formConfig: {
      requireSaleCode: false,
      requireAgency: true,
      customFields: [],
    },
    embedConfig: {
      enabled: false,
      allowedOrigins: [],
    },
    consentConfig: {
      textVersion: DEFAULT_CONSENT_TEXT_VERSION, // chờ pháp chế duyệt
      checkboxLabel: DEFAULT_CONSENT_CHECKBOX_LABEL,
    },
  },

  SU_KIEN_MO: {
    presetKey: "SU_KIEN_MO",
    name: "Sự kiện mở",
    description: "Đăng ký tự do, cấp vé điện tử tức thì không cần duyệt.",
    registrationMode: "OPEN",
    slotsEnabled: false,
    companionsEnabled: false,
    reminderConfig: {
      autoEnabled: false,
      offsetsHours: [],
    },
    formConfig: {
      requireSaleCode: false,
      requireAgency: false,
      customFields: [],
    },
    embedConfig: {
      enabled: false,
      allowedOrigins: [],
    },
    consentConfig: {
      textVersion: DEFAULT_CONSENT_TEXT_VERSION, // chờ pháp chế duyệt
      checkboxLabel: DEFAULT_CONSENT_CHECKBOX_LABEL,
    },
  },
};

/**
 * 5 default attendee types (§25.2) copied into new events.
 */
export const DEFAULT_ATTENDEE_TYPES = [
  {
    code: "SALE",
    name: "Sale",
    colorHex: "#2563EB",
    quota: null,
    publicSelectable: true,
    sortOrder: 1,
    receptionNote: "Kiểm tra thẻ chuyên viên kinh doanh / sàn phân phối",
  },
  {
    code: "KHACH",
    name: "Khách",
    colorHex: "#64748B",
    quota: null,
    publicSelectable: true,
    sortOrder: 2,
    receptionNote: "Khách hàng tham quan / mua dự án",
  },
  {
    code: "VIP",
    name: "VIP",
    colorHex: "#7C3AED",
    quota: 50,
    publicSelectable: false, // Không cho tự chọn trên form công khai (§25.2)
    sortOrder: 3,
    receptionNote: "Hướng dẫn vào sảnh VIP và bàn tiếp khách đặc biệt",
  },
  {
    code: "NHAN_SU",
    name: "Nhân sự",
    colorHex: "#16A34A",
    quota: null,
    publicSelectable: false, // Chỉ nội bộ gán (§25.2)
    sortOrder: 4,
    receptionNote: "Ban tổ chức / Ban tiếp đón",
  },
  {
    code: "DOI_TAC",
    name: "Đối tác",
    colorHex: "#EA580C",
    quota: null,
    publicSelectable: true,
    sortOrder: 5,
    receptionNote: "Đại diện ngân hàng đối tác / nhà thầu",
  },
];
