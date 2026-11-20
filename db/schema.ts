import {
  pgTable,
  text,
  timestamp,
  uuid,
  boolean,
  integer,
  smallint,
  bigint,
  jsonb,
  pgEnum,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// -----------------------------------------------------------------------------
// Enums (§9.1, §25.1, §25.4, §25.6, §25.8, §25.9, §25.11)
// -----------------------------------------------------------------------------

export const tenantStatusEnum = pgEnum("tenant_status", ["ACTIVE", "SUSPENDED"]);
export const tenantPlanEnum = pgEnum("tenant_plan", [
  "INTERNAL",
  "STANDARD",
  "PREMIUM",
  "CUSTOM",
]);
export const domainTypeEnum = pgEnum("domain_type", ["CUSTOM"]);
export const domainStatusEnum = pgEnum("domain_status", [
  "PENDING_DNS",
  "PENDING_VERIFY",
  "SSL_PENDING",
  "ACTIVE",
  "FAILED",
  "DISABLED",
]);
export const eventStatusEnum = pgEnum("event_status", [
  "DRAFT",
  "OPEN",
  "CLOSED",
  "CANCELLED",
  "ARCHIVED",
  "DELETED",
]);
export const supportTicketStatusEnum = pgEnum("support_ticket_status", [
  "OPEN",
  "IN_PROGRESS",
  "RESOLVED",
]);
export const dataRequestTypeEnum = pgEnum("data_request_type", ["EXPORT", "DELETE"]);
export const dataRequestStatusEnum = pgEnum("data_request_status", [
  "PENDING",
  "APPROVED",
  "EXECUTED",
  "REJECTED",
]);
export const registrationStatusEnum = pgEnum("registration_status", [
  "PENDING_APPROVAL",
  "REGISTERED",
  "CHECKED_IN",
  "CANCELLED",
  "EXPIRED",
  "REJECTED",
]);
export const checkinMethodEnum = pgEnum("checkin_method", ["QR", "MANUAL", "ADMIN"]);
export const userRoleEnum = pgEnum("user_role", [
  "SUPER_ADMIN",
  "ADMIN",
  "EVENT_MANAGER",
  "RECEPTIONIST",
  "VIEWER",
]);
export const userInviteStateEnum = pgEnum("user_invite_state", [
  "PENDING",
  "ACCEPTED",
  "EXPIRED",
  "FAILED",
]);
export const authTokenPurposeEnum = pgEnum("auth_token_purpose", [
  "INVITE",
  "PASSWORD_RESET",
  "EMAIL_CHANGE",
]);
export const emailTypeEnum = pgEnum("email_type", ["INVITATION", "REMINDER", "THANK_YOU"]);
export const emailStatusEnum = pgEnum("email_status", [
  "QUEUED",
  "SENT",
  "FAILED",
  "BOUNCED",
  "UNKNOWN",
]);
export const emailSuppressionReasonEnum = pgEnum("email_suppression_reason", [
  "HARD_BOUNCE",
  "COMPLAINT",
  "UNSUBSCRIBED",
]);
export const emailSentByEnum = pgEnum("email_sent_by", ["SYSTEM", "USER_SELF", "ADMIN"]);
export const emailSettingsScopeEnum = pgEnum("email_settings_scope", [
  "SYSTEM",
  "TENANT",
  "DOMAIN",
]);
export const emailProviderTypeEnum = pgEnum("email_provider_type", [
  "SMTP",
  "RESEND",
  "SENDGRID",
  "SES",
  "BREVO",
]);
export const jobTypeEnum = pgEnum("job_type", [
  "RENDER_INVITATION",
  "SEND_EMAIL",
  "SEND_REMINDER",
  "PUSH_REGISTRATION",
  "IMPORT_INVITES",
]);
export const jobStatusEnum = pgEnum("job_status", [
  "QUEUED",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
]);

export const eventPresetKeyEnum = pgEnum("event_preset_key", [
  "LE_MO_BAN",
  "THAM_QUAN_NHA_MAU",
  "SU_KIEN_MO",
]);
export const registrationModeEnum = pgEnum("registration_mode", [
  "OPEN",
  "APPROVAL",
  "INVITE_ONLY",
]);
export const registrationSourceEnum = pgEnum("registration_source", [
  "PUBLIC",
  "WALK_IN",
  "ADMIN",
]);
export const inviteEntryStatusEnum = pgEnum("invite_entry_status", [
  "INVITED",
  "CLAIMED",
]);
export const integrationEventKindEnum = pgEnum("integration_event_kind", [
  "REGISTRATION_CREATED",
  "REGISTRATION_APPROVED",
  "CHECKED_IN",
  "TEST",
]);
export const integrationDeliveryStatusEnum = pgEnum("integration_delivery_status", [
  "QUEUED",
  "SENT",
  "FAILED",
]);
export const consentPurposeKeyEnum = pgEnum("consent_purpose_key", [
  "PRIVACY_POLICY",
]);
export const consentSourceEnum = pgEnum("consent_source", [
  "PUBLIC",
  "WALK_IN",
  "ADMIN_RECORD",
]);

// -----------------------------------------------------------------------------
// Tables (§9.1, §25.11)
// -----------------------------------------------------------------------------

// 1. tenants
export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    status: tenantStatusEnum("status").notNull().default("ACTIVE"),
    plan: tenantPlanEnum("plan").notNull().default("INTERNAL"),
    planKey: text("planKey"),
    planLimits: jsonb("planLimits"),
    featureFlags: jsonb("featureFlags").notNull().default({}),
    primaryDomain: text("primaryDomain"),
    contactName: text("contactName"),
    contactPhone: text("contactPhone"),
    contactEmail: text("contactEmail"),
    address: text("address"),
    notes: text("notes"),
    registrationSource: text("registrationSource").notNull().default("MANUAL"),
    planStartedAt: timestamp("planStartedAt", { withTimezone: true, mode: "string" }),
    planExpiresAt: timestamp("planExpiresAt", { withTimezone: true, mode: "string" }),
    allowCustomDomains: boolean("allowCustomDomains").notNull().default(true),
    maxCustomDomainsPerEvent: integer("maxCustomDomainsPerEvent"),
    suspendedAt: timestamp("suspendedAt", { withTimezone: true, mode: "string" }),
    suspendedBy: uuid("suspendedBy"),
    suspendedReason: text("suspendedReason"),
    brandConfig: jsonb("brandConfig").notNull().default({}),
    createdBy: uuid("createdBy"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("tenants_created_by_idx").on(table.createdBy),
    index("tenants_suspended_by_idx").on(table.suspendedBy),
    index("tenants_plan_expires_at_idx").on(table.planExpiresAt),
  ]
);

// 2. users
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "restrict" }),
    authUserId: uuid("authUserId").unique(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    phone: text("phone"),
    avatarUrl: text("avatarUrl"),
    role: userRoleEnum("role").notNull(),
    isActive: boolean("isActive").notNull().default(true),
    inviteState: userInviteStateEnum("inviteState").notNull().default("ACCEPTED"),
    inviteExpiresAt: timestamp("inviteExpiresAt", { withTimezone: true, mode: "string" }),
    mustChangePassword: boolean("mustChangePassword").notNull().default(false),
    passwordChangedAt: timestamp("passwordChangedAt", { withTimezone: true, mode: "string" }),
    failedLoginCount: integer("failedLoginCount").notNull().default(0),
    lockedUntilAt: timestamp("lockedUntilAt", { withTimezone: true, mode: "string" }),
    lastLoginAt: timestamp("lastLoginAt", { withTimezone: true, mode: "string" }),
    totpEnabled: boolean("totpEnabled").notNull().default(false),
    totpSecret: text("totpSecret"),
    createdBy: uuid("createdBy"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("users_tenant_id_idx").on(table.tenantId),
    index("users_created_by_idx").on(table.createdBy),
    index("users_invite_state_idx").on(table.inviteState),
  ]
);

// 3. invitation_templates
export const invitationTemplates = pgTable(
  "invitation_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    layout: jsonb("layout").notNull().default({}),
    isSystem: boolean("isSystem").notNull().default(true),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "cascade" }),
    isActive: boolean("isActive").notNull().default(true),
    sortOrder: integer("sortOrder").notNull().default(0),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("invitation_templates_tenant_id_idx").on(table.tenantId),
  ]
);

// 4. events
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    startsAt: timestamp("startsAt", { withTimezone: true, mode: "string" }).notNull(),
    endsAt: timestamp("endsAt", { withTimezone: true, mode: "string" }).notNull(),
    location: text("location").notNull(),
    coverImageUrl: text("coverImageUrl"),
    capacity: integer("capacity"),
    registrationDeadline: timestamp("registrationDeadline", { withTimezone: true, mode: "string" }).notNull(),
    ticketPrefix: text("ticketPrefix").notNull().default("PCT"),
    ticketExpiresAt: timestamp("ticketExpiresAt", { withTimezone: true, mode: "string" }),
    status: eventStatusEnum("status").notNull().default("DRAFT"),
    formConfig: jsonb("formConfig").notNull().default({}),
    invitationConfig: jsonb("invitationConfig").notNull().default({}),
    landingConfig: jsonb("landingConfig").notNull().default({}),
    brandOverride: jsonb("brandOverride"),
    lcdConfig: jsonb("lcdConfig").notNull().default({ welcomeDurationSeconds: 10 }),
    createdBy: uuid("createdBy").notNull().references(() => users.id, { onDelete: "restrict" }),
    presetKey: eventPresetKeyEnum("presetKey"),
    registrationMode: registrationModeEnum("registrationMode").notNull().default("OPEN"),
    slotsEnabled: boolean("slotsEnabled").notNull().default(false),
    companionsEnabled: boolean("companionsEnabled").notNull().default(false),
    allowDuplicatePhone: boolean("allowDuplicatePhone").notNull().default(false),
    reminderConfig: jsonb("reminderConfig").notNull().default({ autoEnabled: false, offsetsHours: [] }),
    notifyOnRejection: boolean("notifyOnRejection").notNull().default(false),
    consentConfig: jsonb("consentConfig").notNull().default({
      textVersion: "2026-11-v1",
      checkboxLabel: "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư",
    }),
    embedConfig: jsonb("embedConfig").notNull().default({ enabled: false, allowedOrigins: [] }),
    deletedAt: timestamp("deletedAt", { withTimezone: true, mode: "string" }),
    deletedBy: uuid("deletedBy"),
    deleteReason: text("deleteReason"),
    restoreDeadlineAt: timestamp("restoreDeadlineAt", { withTimezone: true, mode: "string" }),
    preDeleteStatus: text("preDeleteStatus"),
    cancelledAt: timestamp("cancelledAt", { withTimezone: true, mode: "string" }),
    cancelReason: text("cancelReason"),
    cancelledReason: text("cancelledReason"),
    closedReason: text("closedReason"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("events_tenant_id_idx").on(table.tenantId),
    index("events_created_by_idx").on(table.createdBy),
    index("events_deleted_at_idx").on(table.deletedAt),
    index("events_restore_deadline_idx").on(table.restoreDeadlineAt),
  ]
);

// 5. event_domains
export const eventDomains = pgTable(
  "event_domains",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    hostname: text("hostname").notNull().unique(),
    type: domainTypeEnum("type").notNull().default("CUSTOM"),
    isPrimary: boolean("isPrimary").notNull().default(false),
    status: domainStatusEnum("status").notNull().default("PENDING_DNS"),
    txtToken: text("txtToken"),
    providerDomainId: text("providerDomainId"),
    sslStatus: text("sslStatus"),
    lastCheckedAt: timestamp("lastCheckedAt", { withTimezone: true, mode: "string" }),
    lastError: text("lastError"),
    verifiedAt: timestamp("verifiedAt", { withTimezone: true, mode: "string" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("event_domains_tenant_id_idx").on(table.tenantId),
    index("event_domains_event_id_idx").on(table.eventId),
  ]
);

// 6. event_assignments
export const eventAssignments = pgTable(
  "event_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    assignmentRole: userRoleEnum("assignmentRole").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("event_assignments_tenant_id_idx").on(table.tenantId),
    index("event_assignments_user_id_idx").on(table.userId),
  ]
);

// 7. agencies
export const agencies = pgTable(
  "agencies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    quota: integer("quota"),
    isActive: boolean("isActive").notNull().default(true),
    sortOrder: integer("sortOrder").notNull().default(0),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("agencies_tenant_id_idx").on(table.tenantId),
    index("agencies_event_id_idx").on(table.eventId),
  ]
);

// 8. attendee_types
export const attendeeTypes = pgTable(
  "attendee_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    colorHex: text("colorHex").notNull(),
    quota: integer("quota"),
    publicSelectable: boolean("publicSelectable").notNull().default(true),
    receptionNote: text("receptionNote"),
    sortOrder: integer("sortOrder").notNull().default(0),
    isActive: boolean("isActive").notNull().default(true),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("attendee_types_tenant_id_idx").on(table.tenantId),
    index("attendee_types_event_id_idx").on(table.eventId),
  ]
);

// 9. event_time_slots
export const eventTimeSlots = pgTable(
  "event_time_slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    startsAt: timestamp("startsAt", { withTimezone: true, mode: "string" }).notNull(),
    endsAt: timestamp("endsAt", { withTimezone: true, mode: "string" }).notNull(),
    capacity: integer("capacity"),
    sortOrder: integer("sortOrder").notNull().default(0),
    isActive: boolean("isActive").notNull().default(true),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("event_time_slots_tenant_id_idx").on(table.tenantId),
    index("event_time_slots_event_id_idx").on(table.eventId),
  ]
);

// 10. invite_imports
export const inviteImports = pgTable(
  "invite_imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    importedBy: uuid("importedBy").notNull().references(() => users.id, { onDelete: "restrict" }),
    totalRows: integer("totalRows").notNull().default(0),
    importedCount: integer("importedCount").notNull().default(0),
    duplicateCount: integer("duplicateCount").notNull().default(0),
    errorCount: integer("errorCount").notNull().default(0),
    errors: jsonb("errors").notNull().default([]),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("invite_imports_tenant_id_idx").on(table.tenantId),
    index("invite_imports_event_id_idx").on(table.eventId),
    index("invite_imports_imported_by_idx").on(table.importedBy),
  ]
);

// 11. invite_list_entries
export const inviteListEntries = pgTable(
  "invite_list_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    importId: uuid("importId").notNull().references(() => inviteImports.id, { onDelete: "cascade" }),
    fullName: text("fullName"),
    phone: text("phone").notNull(),
    email: text("email"),
    agencyId: uuid("agencyId").references(() => agencies.id, { onDelete: "set null" }),
    attendeeTypeId: uuid("attendeeTypeId").references(() => attendeeTypes.id, { onDelete: "set null" }),
    timeSlotId: uuid("timeSlotId").references(() => eventTimeSlots.id, { onDelete: "set null" }),
    status: inviteEntryStatusEnum("status").notNull().default("INVITED"),
    registrationId: uuid("registrationId"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("invite_list_entries_tenant_id_idx").on(table.tenantId),
    index("invite_list_entries_event_id_idx").on(table.eventId),
    index("invite_list_entries_import_id_idx").on(table.importId),
    index("invite_list_entries_agency_id_idx").on(table.agencyId),
    index("invite_list_entries_attendee_type_id_idx").on(table.attendeeTypeId),
    index("invite_list_entries_time_slot_id_idx").on(table.timeSlotId),
    index("invite_list_entries_registration_id_idx").on(table.registrationId),
  ]
);

// 12. registrations
export const registrations = pgTable(
  "registrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    agencyId: uuid("agencyId").notNull().references(() => agencies.id, { onDelete: "restrict" }),
    attendeeTypeId: uuid("attendeeTypeId").notNull().references(() => attendeeTypes.id, { onDelete: "restrict" }),
    timeSlotId: uuid("timeSlotId").references(() => eventTimeSlots.id, { onDelete: "restrict" }),
    fullName: text("fullName").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    avatarUrl: text("avatarUrl"),
    customFields: jsonb("customFields").notNull().default({}),
    status: registrationStatusEnum("status").notNull().default("REGISTERED"),
    plannedGuestCount: integer("plannedGuestCount").notNull().default(0),
    checkedInPartySize: integer("checkedInPartySize"),
    registrationSource: registrationSourceEnum("registrationSource").notNull().default("PUBLIC"),
    inviteEntryId: uuid("inviteEntryId").references(() => inviteListEntries.id, { onDelete: "set null" }),
    ticketCode: text("ticketCode").unique(),
    ticketSignature: text("ticketSignature"),
    ticketVersion: integer("ticketVersion").notNull().default(1),
    invitationImageUrl: text("invitationImageUrl"),
    checkedInAt: timestamp("checkedInAt", { withTimezone: true, mode: "string" }),
    checkedInBy: uuid("checkedInBy").references(() => users.id, { onDelete: "set null" }),
    checkinMethod: checkinMethodEnum("checkinMethod"),
    approvedBy: uuid("approvedBy").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approvedAt", { withTimezone: true, mode: "string" }),
    rejectionReason: text("rejectionReason"),
    sourceIp: text("sourceIp"),
    userAgent: text("userAgent"),
    deletedAt: timestamp("deletedAt", { withTimezone: true, mode: "string" }),
    deletedBy: uuid("deletedBy").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("registrations_tenant_id_idx").on(table.tenantId),
    index("registrations_event_id_idx").on(table.eventId),
    index("registrations_agency_id_idx").on(table.agencyId),
    index("registrations_attendee_type_id_idx").on(table.attendeeTypeId),
    index("registrations_time_slot_id_idx").on(table.timeSlotId),
    index("registrations_invite_entry_id_idx").on(table.inviteEntryId),
    index("registrations_checked_in_by_idx").on(table.checkedInBy),
    index("registrations_approved_by_idx").on(table.approvedBy),
    index("registrations_event_phone_idx").on(table.eventId, table.phone),
    index("registrations_deleted_at_idx").on(table.deletedAt),
    index("registrations_deleted_by_idx").on(table.deletedBy),
  ]
);

// 13. email_logs
export const emailLogs = pgTable(
  "email_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    registrationId: uuid("registrationId").references(() => registrations.id, { onDelete: "cascade" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    type: emailTypeEnum("type").notNull(),
    toEmail: text("toEmail").notNull(),
    fromDomain: text("fromDomain"),
    subject: text("subject").notNull(),
    status: emailStatusEnum("status").notNull().default("QUEUED"),
    route: text("route"), // "SYSTEM" | "TENANT" | "DOMAIN" | "FALLBACK"
    fallbackReason: text("fallbackReason"),
    providerMessageId: text("providerMessageId"),
    errorMessage: text("errorMessage"),
    sentBy: emailSentByEnum("sentBy").notNull().default("SYSTEM"),
    reminderOffsetHours: integer("reminderOffsetHours"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    sentAt: timestamp("sentAt", { withTimezone: true, mode: "string" }),
  },
  (table) => [
    index("email_logs_tenant_id_idx").on(table.tenantId),
    index("email_logs_event_id_idx").on(table.eventId),
    index("email_logs_registration_id_idx").on(table.registrationId),
    index("email_logs_route_idx").on(table.route),
  ]
);

// 14. email_settings
export const emailSettings = pgTable(
  "email_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "cascade" }),
    scope: emailSettingsScopeEnum("scope").notNull(),
    eventDomainId: uuid("eventDomainId").references(() => eventDomains.id, { onDelete: "cascade" }),
    providerType: emailProviderTypeEnum("providerType").notNull().default("SMTP"),
    fromName: text("fromName").notNull(),
    fromEmail: text("fromEmail").notNull(),
    smtpHost: text("smtpHost"),
    smtpPort: integer("smtpPort"),
    smtpUser: text("smtpUser"),
    smtpPassEncrypted: text("smtpPassEncrypted"),
    apiKeyEncrypted: text("apiKeyEncrypted"),
    replyTo: text("replyTo"),
    customEmailStatus: text("customEmailStatus").notNull().default("OFF"), // "OFF" | "UNVERIFIED" | "ACTIVE" | "DEGRADED"
    customEmailVerifiedAt: timestamp("customEmailVerifiedAt", { withTimezone: true, mode: "string" }),
    customEmailFailStreak: integer("customEmailFailStreak").notNull().default(0),
    customEmailLastErrorAt: timestamp("customEmailLastErrorAt", { withTimezone: true, mode: "string" }),
    fallbackToSystem: boolean("fallbackToSystem").notNull().default(true),
    invitationSubject: text("invitationSubject").notNull(),
    invitationBodyHtml: text("invitationBodyHtml").notNull(),
    reminderSubject: text("reminderSubject").notNull(),
    reminderBodyHtml: text("reminderBodyHtml").notNull(),
    thankYouSubject: text("thankYouSubject"),
    thankYouBodyHtml: text("thankYouBodyHtml"),
    updatedBy: uuid("updatedBy").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("email_settings_tenant_id_idx").on(table.tenantId),
    index("email_settings_updated_by_idx").on(table.updatedBy),
  ]
);

// 15. jobs
export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    type: jobTypeEnum("type").notNull(),
    priority: smallint("priority").notNull().default(0),
    payload: jsonb("payload").notNull().default({}),
    dedupeKey: text("dedupeKey").unique(),
    status: jobStatusEnum("status").notNull().default("QUEUED"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("lastError"),
    runAfter: timestamp("runAfter", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("jobs_tenant_id_idx").on(table.tenantId),
    index("jobs_status_run_after_idx").on(table.status, table.runAfter),
    index("jobs_priority_run_after_idx").on(table.status, table.priority, table.runAfter, table.createdAt),
  ]
);

// 16. audit_logs
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "set null" }),
    actorUserId: uuid("actorUserId").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entityType").notNull(),
    entityId: uuid("entityId"),
    detail: jsonb("detail").notNull().default({}),
    ip: text("ip"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_tenant_id_idx").on(table.tenantId),
    index("audit_logs_actor_user_id_idx").on(table.actorUserId),
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
  ]
);

// 17. event_integrations
export const eventIntegrations = pgTable(
  "event_integrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().unique().references(() => events.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    destinationUrl: text("destinationUrl").notNull().default(""),
    signingSecretEncrypted: text("signingSecretEncrypted"),
    events: jsonb("events").notNull().default([]),
    updatedBy: uuid("updatedBy").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("event_integrations_tenant_id_idx").on(table.tenantId),
    index("event_integrations_updated_by_idx").on(table.updatedBy),
  ]
);

// 18. integration_deliveries
export const integrationDeliveries = pgTable(
  "integration_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    eventId: uuid("eventId").notNull().references(() => events.id, { onDelete: "cascade" }),
    integrationId: uuid("integrationId").notNull().references(() => eventIntegrations.id, { onDelete: "cascade" }),
    registrationId: uuid("registrationId").references(() => registrations.id, { onDelete: "set null" }),
    eventKind: integrationEventKindEnum("eventKind").notNull(),
    dedupeKey: text("dedupeKey").notNull().unique(),
    status: integrationDeliveryStatusEnum("status").notNull().default("QUEUED"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("lastError"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    sentAt: timestamp("sentAt", { withTimezone: true, mode: "string" }),
  },
  (table) => [
    index("integration_deliveries_tenant_id_idx").on(table.tenantId),
    index("integration_deliveries_event_id_idx").on(table.eventId),
    index("integration_deliveries_integration_id_idx").on(table.integrationId),
    index("integration_deliveries_registration_id_idx").on(table.registrationId),
  ]
);

// 19. registration_consents
export const registrationConsents = pgTable(
  "registration_consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").notNull().references(() => tenants.id, { onDelete: "restrict" }),
    registrationId: uuid("registrationId").references(() => registrations.id, { onDelete: "set null" }),
    purposeKey: consentPurposeKeyEnum("purposeKey").notNull(),
    granted: boolean("granted").notNull(),
    textVersion: text("textVersion").notNull(),
    textHash: text("textHash").notNull(),
    source: consentSourceEnum("source").notNull(),
    ip: text("ip"),
    userAgent: text("userAgent"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("registration_consents_tenant_id_idx").on(table.tenantId),
  ]
);

// 20. platform_settings (API #33, §10.6, §17.4/§17.6)
export const platformSettings = pgTable(
  "platform_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique().default("default"),
    allowNewTenantCustomDomains: boolean("allowNewTenantCustomDomains").notNull().default(true),
    defaultMaxCustomDomainsPerEvent: integer("defaultMaxCustomDomainsPerEvent"),
    defaultPlan: tenantPlanEnum("defaultPlan").notNull().default("STANDARD"),
    wildcardSubdomainConfigured: boolean("wildcardSubdomainConfigured").notNull().default(false),
    securityPolicy: jsonb("securityPolicy").notNull().default({
      inviteExpiryHours: 48,
      resetPasswordExpiryHours: 1,
      maxFailedLogins: 5,
      lockoutMinutes: 15,
      sessionHours: 12,
      passwordRemindDays: 180,
    }),
    operationalDefaults: jsonb("operationalDefaults").notNull().default({
      defaultLcdWelcomeSeconds: 10,
      defaultTicketExpiresHoursAfterEnd: 12,
      maintenanceMode: false,
    }),
    systemEmailTemplates: jsonb("systemEmailTemplates").notNull().default({}),
    systemBranding: jsonb("systemBranding").notNull().default({
      primaryColor: "#0A2969",
      secondaryColor: "#00D2D3",
      fontKey: "be-vietnam-pro",
    }),
    cronHealth: jsonb("cronHealth").notNull().default({}),
    updatedBy: uuid("updatedBy").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [index("platform_settings_updated_by_idx").on(table.updatedBy)]
);

// 21. user_sessions (§11.2, §12.3, §17.8)
export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "cascade" }),
    userAgent: text("userAgent"),
    ip: text("ip"),
    lastActiveAt: timestamp("lastActiveAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "string" }).notNull(),
    revokedAt: timestamp("revokedAt", { withTimezone: true, mode: "string" }),
    revokeReason: text("revokeReason"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("user_sessions_user_id_idx").on(table.userId),
    index("user_sessions_tenant_id_idx").on(table.tenantId),
    index("user_sessions_expires_at_idx").on(table.expiresAt),
  ]
);

// 22. auth_tokens (48h invite, 1h password reset, 24h email change)
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    purpose: authTokenPurposeEnum("purpose").notNull(),
    tokenHash: text("tokenHash").notNull().unique(),
    targetEmail: text("targetEmail"),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "string" }).notNull(),
    usedAt: timestamp("usedAt", { withTimezone: true, mode: "string" }),
    revokedAt: timestamp("revokedAt", { withTimezone: true, mode: "string" }),
    createdBy: uuid("createdBy").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("auth_tokens_user_id_idx").on(table.userId),
    index("auth_tokens_created_by_idx").on(table.createdBy),
    index("auth_tokens_purpose_idx").on(table.purpose),
  ]
);

// 23. auth_rate_limits (persistent rate limit for forgot-password / auth endpoints)
export const authRateLimits = pgTable("auth_rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(1),
  resetAt: timestamp("resetAt", { withTimezone: true, mode: "string" }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

// 24. plan_catalog (Nhóm 3 §10.8 — Quản lý gói dịch vụ)
export const planCatalog = pgTable(
  "plan_catalog",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    maxOpenEvents: integer("maxOpenEvents"),
    maxRegistrationsPerEvent: integer("maxRegistrationsPerEvent"),
    maxCustomDomainsPerEvent: integer("maxCustomDomainsPerEvent"),
    maxUsers: integer("maxUsers"),
    isActive: boolean("isActive").notNull().default(true),
    isSystem: boolean("isSystem").notNull().default(false),
    sortOrder: integer("sortOrder").notNull().default(0),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [index("plan_catalog_is_active_idx").on(table.isActive)]
);

// 25. tenant_announcements (Nhóm 8 §10.8 — Thông báo toàn hệ thống / theo gói / theo tenant)
export const tenantAnnouncements = pgTable(
  "tenant_announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    targetScope: text("targetScope").notNull().default("ALL"),
    targetPlanKey: text("targetPlanKey"),
    targetTenantId: uuid("targetTenantId").references(() => tenants.id, { onDelete: "cascade" }),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "cascade" }),
    planTarget: text("planTarget"),
    title: text("title").notNull(),
    content: text("content").notNull(),
    body: text("body"),
    severity: text("severity").notNull().default("INFO"),
    isActive: boolean("isActive").notNull().default(true),
    startsAt: timestamp("startsAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "string" }),
    createdBy: uuid("createdBy").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("tenant_announcements_target_tenant_idx").on(table.targetTenantId),
    index("tenant_announcements_created_by_idx").on(table.createdBy),
  ]
);

// 26. support_requests (Nhóm 8 §10.8 — Theo dõi yêu cầu hỗ trợ ngoài hệ thống)
export const supportRequests = pgTable(
  "support_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    subject: text("subject").notNull(),
    description: text("description").notNull(),
    channel: text("channel").notNull().default("EMAIL"),
    priority: text("priority").notNull().default("NORMAL"),
    status: text("status").notNull().default("OPEN"),
    internalNotes: text("internalNotes"),
    createdBy: uuid("createdBy").references(() => users.id, { onDelete: "set null" }),
    updatedBy: uuid("updatedBy").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolvedAt", { withTimezone: true, mode: "string" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("support_requests_tenant_id_idx").on(table.tenantId),
    index("support_requests_created_by_idx").on(table.createdBy),
  ]
);

// 27. break_glass_sessions (Nhóm 9 §10.8 — Truy cập hỗ trợ khẩn cấp tối đa 30 phút)
export const breakGlassSessions = pgTable(
  "break_glass_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    superAdminId: uuid("superAdminId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    scopeNote: text("scopeNote"),
    notifiedEmails: jsonb("notifiedEmails").notNull().default([]),
    startedAt: timestamp("startedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "string" }).notNull(),
    endedAt: timestamp("endedAt", { withTimezone: true, mode: "string" }),
    endedBy: uuid("endedBy").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("break_glass_sessions_super_admin_idx").on(table.superAdminId),
    index("break_glass_sessions_tenant_id_idx").on(table.tenantId),
    index("break_glass_sessions_expires_at_idx").on(table.expiresAt),
  ]
);

// -----------------------------------------------------------------------------
// Relations
// -----------------------------------------------------------------------------

export const tenantsRelations = relations(tenants, ({ many, one }) => ({
  users: many(users),
  events: many(events),
  invitationTemplates: many(invitationTemplates),
  emailSettings: many(emailSettings),
  createdByUser: one(users, {
    fields: [tenants.createdBy],
    references: [users.id],
  }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [users.tenantId],
    references: [tenants.id],
  }),
  assignments: many(eventAssignments),
  createdEvents: many(events),
  sessions: many(userSessions),
  authTokens: many(authTokens),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, {
    fields: [userSessions.userId],
    references: [users.id],
  }),
  tenant: one(tenants, {
    fields: [userSessions.tenantId],
    references: [tenants.id],
  }),
}));

export const authTokensRelations = relations(authTokens, ({ one }) => ({
  user: one(users, {
    fields: [authTokens.userId],
    references: [users.id],
  }),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [events.tenantId],
    references: [tenants.id],
  }),
  createdByUser: one(users, {
    fields: [events.createdBy],
    references: [users.id],
  }),
  domains: many(eventDomains),
  assignments: many(eventAssignments),
  agencies: many(agencies),
  attendeeTypes: many(attendeeTypes),
  timeSlots: many(eventTimeSlots),
  inviteImports: many(inviteImports),
  inviteListEntries: many(inviteListEntries),
  registrations: many(registrations),
  integration: one(eventIntegrations, {
    fields: [events.id],
    references: [eventIntegrations.eventId],
  }),
}));

export const agenciesRelations = relations(agencies, ({ one, many }) => ({
  event: one(events, {
    fields: [agencies.eventId],
    references: [events.id],
  }),
  registrations: many(registrations),
}));

export const attendeeTypesRelations = relations(attendeeTypes, ({ one, many }) => ({
  event: one(events, {
    fields: [attendeeTypes.eventId],
    references: [events.id],
  }),
  registrations: many(registrations),
}));

export const eventTimeSlotsRelations = relations(eventTimeSlots, ({ one, many }) => ({
  event: one(events, {
    fields: [eventTimeSlots.eventId],
    references: [events.id],
  }),
  registrations: many(registrations),
}));

export const registrationsRelations = relations(registrations, ({ one, many }) => ({
  event: one(events, {
    fields: [registrations.eventId],
    references: [events.id],
  }),
  agency: one(agencies, {
    fields: [registrations.agencyId],
    references: [agencies.id],
  }),
  attendeeType: one(attendeeTypes, {
    fields: [registrations.attendeeTypeId],
    references: [attendeeTypes.id],
  }),
  timeSlot: one(eventTimeSlots, {
    fields: [registrations.timeSlotId],
    references: [eventTimeSlots.id],
  }),
  checkedInByUser: one(users, {
    fields: [registrations.checkedInBy],
    references: [users.id],
  }),
  approvedByUser: one(users, {
    fields: [registrations.approvedBy],
    references: [users.id],
  }),
  emailLogs: many(emailLogs),
  consents: many(registrationConsents),
}));

// 28. support_tickets (SPEC v3 §9.1 / §10.8 Nhóm 8)
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    content: text("content").notNull(),
    status: supportTicketStatusEnum("status").notNull().default("OPEN"),
    createdBy: uuid("createdBy").references(() => users.id, { onDelete: "set null" }),
    resolvedBy: uuid("resolvedBy").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolvedAt", { withTimezone: true, mode: "string" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("support_tickets_tenant_id_idx").on(table.tenantId),
    index("support_tickets_created_by_idx").on(table.createdBy),
    index("support_tickets_resolved_by_idx").on(table.resolvedBy),
  ]
);

// 29. login_history (SPEC v3 §9.1 / §10.8 Nhóm 7 — 90-day retention)
export const loginHistory = pgTable(
  "login_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("userId").references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "cascade" }),
    ip: text("ip"),
    userAgent: text("userAgent"),
    success: boolean("success").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("login_history_user_id_idx").on(table.userId),
    index("login_history_tenant_id_idx").on(table.tenantId),
    index("login_history_created_at_idx").on(table.createdAt),
  ]
);

// 30. feature_flags (SPEC v3 §9.1 / §10.8 Nhóm 5 — per-tenant toggle)
export const featureFlags = pgTable(
  "feature_flags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    featureKey: text("featureKey").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    updatedBy: uuid("updatedBy").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("feature_flags_tenant_feature_unique").on(table.tenantId, table.featureKey),
    index("feature_flags_tenant_id_idx").on(table.tenantId),
    index("feature_flags_updated_by_idx").on(table.updatedBy),
  ]
);

// 31. tenant_data_requests (SPEC v3 §9.1 / §10.8 Nhóm 7)
export const tenantDataRequests = pgTable(
  "tenant_data_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    type: dataRequestTypeEnum("type").notNull(),
    status: dataRequestStatusEnum("status").notNull().default("PENDING"),
    requestedBy: uuid("requestedBy").references(() => users.id, { onDelete: "set null" }),
    decidedBy: uuid("decidedBy").references(() => users.id, { onDelete: "set null" }),
    reason: text("reason").notNull(),
    executedAt: timestamp("executedAt", { withTimezone: true, mode: "string" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("tenant_data_requests_tenant_id_idx").on(table.tenantId),
    index("tenant_data_requests_requested_by_idx").on(table.requestedBy),
    index("tenant_data_requests_decided_by_idx").on(table.decidedBy),
  ]
);

// 32. totp_backup_codes (§28.4, §28.13 — 10 single-use hashed backup codes per user)
export const totpBackupCodes = pgTable(
  "totp_backup_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("codeHash").notNull(),
    usedAt: timestamp("usedAt", { withTimezone: true, mode: "string" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [index("totp_backup_codes_user_id_idx").on(table.userId)]
);

// --- U7 Enums (§28.10, §28.11, §28.13) ---
export const snapshotTypeEnum = pgEnum("snapshot_type", ["AUTO", "MANUAL"]);
export const restoreScopeEnum = pgEnum("restore_scope", ["TENANT", "EVENT"]);
export const restoreRequestStatusEnum = pgEnum("restore_request_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "DONE",
]);
export const dsrTypeEnum = pgEnum("dsr_type", ["DELETE", "CORRECT", "EXPORT"]);
export const dsrStatusEnum = pgEnum("dsr_status", [
  "PENDING",
  "IN_PROGRESS",
  "DONE",
  "REJECTED",
]);

// 33. data_snapshots (§28.10, §28.13)
export const dataSnapshots = pgTable(
  "data_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    type: snapshotTypeEnum("type").notNull().default("AUTO"),
    storagePath: text("storagePath").notNull(),
    sizeBytes: integer("sizeBytes").notNull().default(0),
    registrationCount: integer("registrationCount").notNull().default(0),
    eventCount: integer("eventCount").notNull().default(0),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("data_snapshots_tenant_id_idx").on(table.tenantId),
    index("data_snapshots_created_at_idx").on(table.createdAt),
  ]
);

// 34. restore_requests (§28.10, §28.13, §28.14)
export const restoreRequests = pgTable(
  "restore_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    requestedBy: uuid("requestedBy").references(() => users.id, { onDelete: "set null" }),
    scope: restoreScopeEnum("scope").notNull().default("TENANT"),
    eventId: uuid("eventId").references(() => events.id, { onDelete: "set null" }),
    snapshotId: uuid("snapshotId").references(() => dataSnapshots.id, { onDelete: "set null" }),
    reason: text("reason").notNull(),
    status: restoreRequestStatusEnum("status").notNull().default("PENDING"),
    handledBy: uuid("handledBy").references(() => users.id, { onDelete: "set null" }),
    handledAt: timestamp("handledAt", { withTimezone: true, mode: "string" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("restore_requests_tenant_id_idx").on(table.tenantId),
    index("restore_requests_requested_by_idx").on(table.requestedBy),
    index("restore_requests_handled_by_idx").on(table.handledBy),
  ]
);

// 35. data_subject_requests (§28.11, §28.13, §28.14)
export const dataSubjectRequests = pgTable(
  "data_subject_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    registrationId: uuid("registrationId").references(() => registrations.id, { onDelete: "set null" }),
    requesterName: text("requesterName").notNull(),
    requesterContact: text("requesterContact").notNull(),
    type: dsrTypeEnum("type").notNull().default("DELETE"),
    detail: text("detail").notNull().default(""),
    status: dsrStatusEnum("status").notNull().default("PENDING"),
    dueAt: timestamp("dueAt", { withTimezone: true, mode: "string" }).notNull(),
    handledBy: uuid("handledBy").references(() => users.id, { onDelete: "set null" }),
    handledAt: timestamp("handledAt", { withTimezone: true, mode: "string" }),
    note: text("note"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("data_subject_requests_tenant_id_idx").on(table.tenantId),
    index("data_subject_requests_registration_id_idx").on(table.registrationId),
    index("data_subject_requests_handled_by_idx").on(table.handledBy),
  ]
);

// 36. plan_prices (Phase 2 Batch 2 §9.1 — Giá gói tháng/năm, không phải bảng gói)
export const planPrices = pgTable(
  "plan_prices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    plan: tenantPlanEnum("plan").notNull(),
    cycle: text("cycle").notNull(), // "MONTHLY" | "YEARLY"
    priceVnd: integer("priceVnd").notNull(),
    effectiveFrom: timestamp("effectiveFrom", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    isActive: boolean("isActive").notNull().default(true),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("plan_prices_plan_cycle_key").on(table.plan, table.cycle),
    index("plan_prices_is_active_idx").on(table.isActive),
  ]
);

// 37. event_tier_prices (Phase 2 Batch 2 §2.6, §9.1 — Giá gói lẻ theo sự kiện, 1 mức SINGLE duy nhất)
export const eventTierPrices = pgTable(
  "event_tier_prices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tier: text("tier").notNull().unique().default("SINGLE"),
    displayName: text("displayName").notNull().default("Lẻ 1 sự kiện"),
    priceVnd: integer("priceVnd").notNull(),
    guestCap: integer("guestCap").notNull().default(100),
    isActive: boolean("isActive").notNull().default(true),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [index("event_tier_prices_is_active_idx").on(table.isActive)]
);

// 38. trial_signups (Phase 2 Batch 2 §4, §9.1 — Đăng ký dùng thử công khai, chưa có tenantId lúc tạo)
export const trialSignups = pgTable(
  "trial_signups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    normalizedEmail: text("normalizedEmail").notNull(),
    companyName: text("companyName").notNull(),
    contactName: text("contactName").notNull(),
    phone: text("phone").notNull(),
    normalizedPhone: text("normalizedPhone").notNull(),
    tokenHash: text("tokenHash").notNull().unique(),
    tokenExpiresAt: timestamp("tokenExpiresAt", { withTimezone: true, mode: "string" }).notNull(),
    status: text("status").notNull().default("PENDING"), // "PENDING" | "VERIFIED" | "EXPIRED"
    ipHash: text("ipHash").notNull(),
    utmSource: text("utmSource"),
    utmMedium: text("utmMedium"),
    utmCampaign: text("utmCampaign"),
    resendCount: integer("resendCount").notNull().default(0),
    lastResentAt: timestamp("lastResentAt", { withTimezone: true, mode: "string" }),
    termsVersion: text("termsVersion").notNull().default("2026-11-v1"),
    privacyVersion: text("privacyVersion").notNull().default("2026-11-v1"),
    consentedAt: timestamp("consentedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "set null" }),
    verifiedAt: timestamp("verifiedAt", { withTimezone: true, mode: "string" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("trial_signups_normalized_email_idx").on(table.normalizedEmail),
    index("trial_signups_normalized_phone_idx").on(table.normalizedPhone),
    index("trial_signups_ip_hash_idx").on(table.ipHash),
    index("trial_signups_status_idx").on(table.status),
    index("trial_signups_tenant_id_idx").on(table.tenantId),
  ]
);

// 39. promo_codes (Phase 2 Batch 2 §2.5, §7.5, §9.1 — Mã khuyến mãi do Super Admin quản lý)
export const promoCodes = pgTable(
  "promo_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull().unique(),
    discountType: text("discountType").notNull(), // "PERCENT" | "FIXED_VND"
    discountValue: integer("discountValue").notNull(),
    appliesToPlan: text("appliesToPlan").notNull().default("ALL"), // "STANDARD" | "PREMIUM" | "EVENT" | "ALL"
    appliesToCycle: text("appliesToCycle").notNull().default("ALL"), // "MONTHLY" | "YEARLY" | "ALL"
    validFrom: timestamp("validFrom", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    validTo: timestamp("validTo", { withTimezone: true, mode: "string" }),
    maxUses: integer("maxUses"),
    maxUsesPerTenant: integer("maxUsesPerTenant").notNull().default(1),
    isActive: boolean("isActive").notNull().default(true),
    createdBy: uuid("createdBy").references(() => users.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("promo_codes_is_active_idx").on(table.isActive),
    index("promo_codes_created_by_idx").on(table.createdBy),
  ]
);

// 40. order_counters (Phase 2 Batch 2 §6.1, §9.1 — Bộ đếm có khoá cho mã hiển thị PICITY-YYYYMMDD-NNNN)
export const orderCounters = pgTable("order_counters", {
  date: text("date").primaryKey(), // "YYYY-MM-DD" (Asia/Ho_Chi_Minh)
  nextSeq: integer("nextSeq").notNull().default(1),
  updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

// 41. orders (Phase 2 Batch 2 §2.5, §2.6, §5.5, §6.1, §6.2, §9.1 — Đơn nâng cấp gói hoặc gói lẻ 1 sự kiện)
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    createdBy: uuid("createdBy").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind").notNull().default("SUBSCRIPTION"), // "SUBSCRIPTION" | "EVENT"
    eventId: uuid("eventId").references(() => events.id, { onDelete: "set null" }),
    tier: text("tier"), // "SINGLE" | null (chỉ dùng cho đơn EVENT)
    validUntil: timestamp("validUntil", { withTimezone: true, mode: "string" }),
    payosOrderCode: bigint("payosOrderCode", { mode: "number" }).notNull().unique(),
    orderDisplayCode: text("orderDisplayCode").notNull().unique(),
    plan: tenantPlanEnum("plan"), // nullable cho đơn EVENT
    cycle: text("cycle"), // "MONTHLY" | "YEARLY" | null
    originalAmountVnd: integer("originalAmountVnd").notNull(),
    discountAmountVnd: integer("discountAmountVnd").notNull().default(0),
    upgradeCreditVnd: integer("upgradeCreditVnd").notNull().default(0),
    amountVnd: integer("amountVnd").notNull(),
    paidAmount: integer("paidAmount").notNull().default(0),
    promoCodeId: uuid("promoCodeId").references(() => promoCodes.id, { onDelete: "set null" }),
    status: text("status").notNull().default("PENDING"), // "PENDING" | "PARTIALLY_PAID" | "PAID" | "PAID_MANUAL" | "EXPIRED" | "CANCELLED"
    expiredAt: timestamp("expiredAt", { withTimezone: true, mode: "string" }).notNull(),
    paidAt: timestamp("paidAt", { withTimezone: true, mode: "string" }),
    payosPaymentLinkId: text("payosPaymentLinkId"),
    payosCheckoutUrl: text("payosCheckoutUrl"),
    payosQrCode: text("payosQrCode"),
    utmSource: text("utmSource"),
    utmMedium: text("utmMedium"),
    utmCampaign: text("utmCampaign"),
    conversionSent: boolean("conversionSent").notNull().default(false),
    metadata: jsonb("metadata").notNull().default({}),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("orders_tenant_id_idx").on(table.tenantId),
    index("orders_status_idx").on(table.status),
    index("orders_event_id_idx").on(table.eventId),
    index("orders_promo_code_id_idx").on(table.promoCodeId),
    index("orders_created_by_idx").on(table.createdBy),
    index("orders_expired_at_idx").on(table.expiredAt),
  ]
);

// 42. payments (Phase 2 Batch 2 §6.3, §6.4, §9.1 — Ghi nhận giao dịch thanh toán theo đơn)
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("orderId")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    amountVnd: integer("amountVnd").notNull(),
    bankRef: text("bankRef"), // nullable cho đơn 0đ PROMO_FREE
    paidAt: timestamp("paidAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    kind: text("kind").notNull(), // "FULL" | "PARTIAL" | "OVERPAID" | "MANUAL" | "PROMO_FREE"
    note: text("note"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("payments_order_id_idx").on(table.orderId),
    // Partial unique index payments_order_bank_ref_kind_key is defined in migration 0022
  ]
);

// 43. payment_webhook_events (Phase 2 Batch 2 §6.4, §9.1 — Chống trùng payosRef + audit webhook)
export const paymentWebhookEvents = pgTable(
  "payment_webhook_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    payosRef: text("payosRef").notNull().unique(),
    eventType: text("eventType").notNull(),
    payload: jsonb("payload").notNull().default({}),
    receivedAt: timestamp("receivedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    processedAt: timestamp("processedAt", { withTimezone: true, mode: "string" }),
    orderId: uuid("orderId").references(() => orders.id, { onDelete: "set null" }),
    ignoredReason: text("ignoredReason"), // "ORDER_ALREADY_PAID" | "ORDER_EXPIRED" | "ORDER_CANCELLED" | "UNKNOWN_ORDER" | null
  },
  (table) => [
    index("payment_webhook_events_order_id_idx").on(table.orderId),
    index("payment_webhook_events_received_at_idx").on(table.receivedAt),
  ]
);

// 44. promo_redemptions (Phase 2 Batch 2 §2.5, §9.1 — Lịch sử dùng mã khi đơn PAID)
export const promoRedemptions = pgTable(
  "promo_redemptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    promoCodeId: uuid("promoCodeId")
      .notNull()
      .references(() => promoCodes.id, { onDelete: "restrict" }),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("orderId")
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: "cascade" }),
    discountAmountVnd: integer("discountAmountVnd").notNull(),
    redeemedAt: timestamp("redeemedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("promo_redemptions_promo_code_id_idx").on(table.promoCodeId),
    index("promo_redemptions_tenant_id_idx").on(table.tenantId),
  ]
);

// 45. subscriptions (Phase 2 Batch 2 §3.1, §6.4, §9.1 — Lịch sử kỳ gói đã thanh toán)
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    plan: tenantPlanEnum("plan").notNull(),
    cycle: text("cycle").notNull(), // "MONTHLY" | "YEARLY"
    startedAt: timestamp("startedAt", { withTimezone: true, mode: "string" }).notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "string" }).notNull(),
    orderId: uuid("orderId")
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("ACTIVE"), // "ACTIVE" | "ENDED"
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("subscriptions_tenant_id_idx").on(table.tenantId),
    index("subscriptions_status_idx").on(table.status),
  ]
);

// 46. unmatched_payments (Phase 2 Batch 2 §6.3, §7.3, §9.1 — Tiền nhận trễ/giữ/thừa chưa khớp)
export const unmatchedPayments = pgTable(
  "unmatched_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    amountVnd: integer("amountVnd").notNull(),
    bankRef: text("bankRef"),
    receivedAt: timestamp("receivedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    status: text("status").notNull().default("UNRESOLVED"), // "UNRESOLVED" | "RESOLVED_APPLIED" | "RESOLVED_REFUNDED"
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "set null" }),
    orderId: uuid("orderId").references(() => orders.id, { onDelete: "set null" }),
    resolvedBy: uuid("resolvedBy").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolvedAt", { withTimezone: true, mode: "string" }),
    note: text("note"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("unmatched_payments_status_idx").on(table.status),
    index("unmatched_payments_tenant_id_idx").on(table.tenantId),
    index("unmatched_payments_order_id_idx").on(table.orderId),
    index("unmatched_payments_resolved_by_idx").on(table.resolvedBy),
  ]
);

// 47. system_email_logs (Phase 2 Batch 2 §9.1, §11 — Nhật ký email hệ thống scope SYSTEM, tách khỏi email_logs sự kiện)
export const systemEmailLogs = pgTable(
  "system_email_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scope: text("scope").notNull().default("SYSTEM"),
    kind: text("kind").notNull().default("NOTICE"), // "CRITICAL" | "NOTICE"
    route: text("route").notNull().default("SYSTEM"),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "set null" }),
    template: text("template").notNull(),
    toEmail: text("toEmail").notNull(),
    status: text("status").notNull(), // "QUEUED" | "SENT" | "FAILED" | "BOUNCED"
    providerMessageId: text("providerMessageId"),
    sentAt: timestamp("sentAt", { withTimezone: true, mode: "string" }),
    error: text("error"),
    idempotencyKey: text("idempotencyKey").notNull().unique(),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("system_email_logs_status_idx").on(table.status),
    index("system_email_logs_template_idx").on(table.template),
    index("system_email_logs_kind_idx").on(table.kind),
    index("system_email_logs_tenant_id_idx").on(table.tenantId),
    index("system_email_logs_created_at_idx").on(table.createdAt),
    index("system_email_logs_provider_msg_id_idx").on(table.providerMessageId),
  ]
);

// 48. tenant_feature_grants (Phase 2 Batch 2 §3.5, §9.1 — Tương thích ngược & cấp/thu hồi tính năng)
export const tenantFeatureGrants = pgTable(
  "tenant_feature_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    feature: text("feature").notNull(), // "WEBHOOK" | "EMBED" | "CUSTOM_EMAIL"
    grantedAt: timestamp("grantedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
    grantedBy: text("grantedBy").notNull(), // userId hoặc "SYSTEM_BACKFILL"
    reason: text("reason").notNull().default(""),
    revokedAt: timestamp("revokedAt", { withTimezone: true, mode: "string" }),
    revokedBy: uuid("revokedBy").references(() => users.id, { onDelete: "set null" }),
    revokeReason: text("revokeReason"),
  },
  (table) => [
    index("tenant_feature_grants_tenant_id_idx").on(table.tenantId),
    index("tenant_feature_grants_feature_idx").on(table.feature),
  ]
);

// 49. refunds (Phase 2 Batch 2 §7.6, §9.1 — Append-only quy trình hoàn tiền 4 bước)
export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("orderId").references(() => orders.id, { onDelete: "restrict" }),
    unmatchedPaymentId: uuid("unmatchedPaymentId").references(() => unmatchedPayments.id, {
      onDelete: "restrict",
    }),
    amountVnd: integer("amountVnd").notNull(),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("REQUESTED"), // "REQUESTED" | "APPROVED" | "REJECTED" | "COMPLETED"
    requestedBy: uuid("requestedBy")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    requestedAt: timestamp("requestedAt", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
    approvedBy: uuid("approvedBy").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approvedAt", { withTimezone: true, mode: "string" }),
    rejectedReason: text("rejectedReason"),
    completedBy: uuid("completedBy").references(() => users.id, { onDelete: "set null" }),
    completedAt: timestamp("completedAt", { withTimezone: true, mode: "string" }),
    refundRef: text("refundRef"),
    evidenceUrl: text("evidenceUrl"),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("refunds_order_id_idx").on(table.orderId),
    index("refunds_unmatched_payment_id_idx").on(table.unmatchedPaymentId),
    index("refunds_status_idx").on(table.status),
    index("refunds_requested_by_idx").on(table.requestedBy),
  ]
);

// 50. event_rejection_counts (Phase 2 Batch 2 §3.6, §5.6, §9.1 — Chỉ đếm số lượt từ chối hết chỗ, không PII)
export const eventRejectionCounts = pgTable("event_rejection_counts", {
  eventId: uuid("eventId")
    .primaryKey()
    .references(() => events.id, { onDelete: "cascade" }),
  rejectedCount: integer("rejectedCount").notNull().default(0),
  lastRejectedAt: timestamp("lastRejectedAt", { withTimezone: true, mode: "string" })
    .notNull()
    .defaultNow(),
});

// 51. trial_abuse_records (Phase 2 Batch 2 §9.1, §12 — Ghi nhớ vĩnh viễn hash email/SĐT/IP khi xoá tenant)
export const trialAbuseRecords = pgTable(
  "trial_abuse_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    emailHash: text("emailHash").notNull(),
    phoneHash: text("phoneHash"),
    ipHash: text("ipHash"),
    tenantId: uuid("tenantId"),
    reason: text("reason").notNull(),
    recordedAt: timestamp("recordedAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [
    index("trial_abuse_records_email_hash_idx").on(table.emailHash),
    index("trial_abuse_records_phone_hash_idx").on(table.phoneHash),
    index("trial_abuse_records_ip_hash_idx").on(table.ipHash),
    index("trial_abuse_records_tenant_id_idx").on(table.tenantId),
  ]
);

// 52. email_suppressions (Gói E2 — Danh sách email loại trừ khi hard bounce / complaint / unsubscribe, C.8)
export const emailSuppressions = pgTable(
  "email_suppressions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenantId").references(() => tenants.id, { onDelete: "cascade" }),
    emailNormalized: text("emailNormalized").notNull(),
    reason: emailSuppressionReasonEnum("reason").notNull(),
    provider: text("provider"),
    rawCode: text("rawCode"),
    lastEventAt: timestamp("lastEventAt", { withTimezone: true, mode: "string" }),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (table) => [index("email_suppressions_email_idx").on(table.emailNormalized)]
);
