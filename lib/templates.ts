/**
 * 4 System Invitation Templates (§19.2, §22)
 *
 * navy-sang-trong (Navy sang trọng) - default template
 * hien-dai-cyan (Hiện đại Cyan)
 * toi-gian (Tối giản)
 * le-hoi (Lễ hội / Mở bán)
 */

export interface InvitationTemplateDefinition {
  key: "navy-sang-trong" | "hien-dai-cyan" | "toi-gian" | "le-hoi";
  name: string;
  isSystem: boolean;
  sortOrder: number;
  layout: {
    theme: string;
    dimensions: { width: number; height: number };
    backgroundColor: string;
    backgroundGradient?: string;
    textColor: string;
    secondaryTextColor: string;
    accentColor: string;
    fontFamily: string;
    borderStyle?: string;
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
  };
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
];
