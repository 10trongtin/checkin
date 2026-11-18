/**
 * Registration Types & Contracts (§6, §9.3, §25.2-§25.5, §25.9, §26)
 */

export interface ConsentChoice {
  purposeKey: "PRIVACY_POLICY";
  granted: boolean;
}

export interface RegistrationInput {
  fullName: string;
  phone: string;
  email: string;
  agencyId: string;
  attendeeTypeId: string;
  timeSlotId?: string | null;
  plannedGuestCount?: number;
  avatarUrl?: string | null;
  customFields?: Record<string, any>;
  consents: ConsentChoice[];
  // Anti-spam (§6.4)
  honeypot?: string;
  formStartedAt?: number;
  sourceIp?: string | null;
  userAgent?: string | null;
}

export interface ResolvedBranding {
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  fontKey: string;
}

export interface PublicAttendeeType {
  id: string;
  code: string;
  name: string;
  colorHex: string;
}

export interface PublicTimeSlot {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  capacityLeft: number | null;
}

export interface PublicAgency {
  id: string;
  name: string;
}

export interface PublicConsentPurpose {
  key: "PRIVACY_POLICY";
  label: string;
  required: boolean;
  text: string;
  textVersion: string;
}

export interface PublicConsentConfig {
  textVersion: string;
  checkboxLabel: string;
}

export interface PublicEventData {
  tenantId?: string;
  tenantStatus?: "ACTIVE" | "SUSPENDED";
  event: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    startsAt: string;
    endsAt: string;
    location: string;
    coverImageUrl: string | null;
    capacityLeft: number | null;
    status: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
    registrationDeadline: string;
  };
  formConfig: Record<string, any>;
  agencies: PublicAgency[];
  attendeeTypes: PublicAttendeeType[];
  timeSlots: PublicTimeSlot[];
  registrationMode: "OPEN" | "APPROVAL" | "INVITE_ONLY";
  companionsEnabled: boolean;
  slotsEnabled: boolean;
  allowDuplicatePhone?: boolean;
  consentConfig: PublicConsentConfig;
  consentPurposes: PublicConsentPurpose[];
  landingConfig: Record<string, any>;
  branding: ResolvedBranding;
  invitationTemplateKey: string;
  embedConfig: {
    enabled: boolean;
    allowedOrigins: string[];
  };
  poweredBy?: {
    visible: boolean;
    text: string;
  };
}

export type RegistrationOutcome = "REGISTERED" | "PENDING_APPROVAL";

export type RegistrationSubmitResult =
  | {
      success: true;
      statusCode: 201;
      registrationId: string;
      status: "REGISTERED";
      ticketCode: string;
      ticketUrl: string;
      invitationImageUrl: string;
    }
  | {
      success: true;
      statusCode: 202;
      registrationId: string;
      status: "PENDING_APPROVAL";
    }
  | {
      success: false;
      statusCode: 409;
      code: "DUPLICATE_PHONE";
      message: string;
      existing: {
        maskedFullName: string;
        status: string;
        ticketCode: string | null;
        existingTicketUrl: string | null;
      };
    }
  | {
      success: false;
      statusCode: 400 | 403 | 404 | 409 | 422 | 429 | 500;
      code: string;
      message: string;
      fields?: Record<string, string>;
    };
