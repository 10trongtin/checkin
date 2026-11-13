export type CheckinResultCode =
  | "SUCCESS"
  | "ALREADY_CHECKED_IN"
  | "INVALID"
  | "EXPIRED"
  | "WRONG_EVENT";

export interface AttendeeTypeSummary {
  id: string;
  code: string;
  name: string;
  colorHex: string;
  receptionNote?: string | null;
}

export interface VerifyCheckinInput {
  payload?: string;
  ticketCode?: string;
  eventId?: string;
  tenantId?: string;
  actualGuestCount?: number;
  checkedInBy?: string;
  checkinMethod?: "QR" | "MANUAL" | "ADMIN";
  ignoreExpiry?: boolean;
}

export interface VerifyCheckinResult {
  result: CheckinResultCode;
  message?: string;
  registrationId?: string;
  ticketCode?: string;
  fullName?: string;
  phoneMasked?: string;
  agencyName?: string;
  attendeeType?: AttendeeTypeSummary;
  avatarUrl?: string | null;
  plannedGuestCount?: number;
  actualGuestCount?: number;
  checkedInPartySize?: number;
  checkedInAt?: string;
  firstCheckedInAt?: string;
}

export interface ManualLookupInput {
  eventId: string;
  tenantId?: string;
  ticketCode?: string;
  phone?: string;
}

export interface ManualLookupResult {
  found: boolean;
  registration?: {
    id: string;
    ticketCode: string;
    fullName: string;
    phoneMasked: string;
    agencyName: string;
    attendeeType: AttendeeTypeSummary;
    avatarUrl?: string | null;
    status: string;
    checkedInAt?: string | null;
    plannedGuestCount: number;
    actualGuestCount?: number | null;
  };
  message?: string;
}

export interface WalkInRegistrationInput {
  eventId: string;
  fullName: string;
  phone: string;
  email?: string;
  agencyId: string;
  attendeeTypeId: string;
  timeSlotId?: string;
  plannedGuestCount?: number;
  actualGuestCount?: number;
  checkInNow?: boolean;
  consents?: Array<{
    purposeKey: "EVENT_PROCESSING" | "LCD_DISPLAY" | "MARKETING";
    granted: boolean;
  }>;
  customFields?: Record<string, any>;
  checkedInBy?: string;
  forceOverCapacity?: boolean;
  overrideReason?: string;
}

export interface FallbackListAttendee {
  id: string;
  ticketCode: string;
  fullName: string;
  phoneMasked: string;
  agencyName: string;
  attendeeTypeName: string;
  attendeeTypeColorHex: string;
  slotLabel?: string;
  plannedGuestCount: number;
  status: string;
  checkedInAt?: string | null;
}

export interface FallbackListResult {
  eventId: string;
  eventName: string;
  eventDate: string;
  location: string;
  snapshotAt: string;
  totalAttendees: number;
  groupedBy: "agency" | "slot" | "type";
  groups: Array<{
    groupKey: string;
    groupTitle: string;
    attendees: FallbackListAttendee[];
  }>;
}
