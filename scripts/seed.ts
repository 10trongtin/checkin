import { loadLocalEnvFiles } from "../lib/load-local-env";
import { db } from "@/lib/db";
import {
  tenants,
  users,
  invitationTemplates,
  events,
  attendeeTypes,
  eventTimeSlots,
  agencies,
} from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { createHash, randomBytes } from "crypto";
import { createClient } from "@supabase/supabase-js";
import { SYSTEM_INVITATION_TEMPLATES } from "@/lib/templates";
import { DEFAULT_ATTENDEE_TYPES, DEFAULT_CONSENT_TEXT_VERSION, EVENT_PRESETS } from "@/lib/presets";

async function runSeed() {
  loadLocalEnvFiles();
  console.log("============================================================");
  console.log("Picity Check-in Platform — Database Seeding (§22, §25)");
  console.log("============================================================");

  // Validate seed environment variables (§13, §22 mục 1)
  // Emails and passwords are read strictly from environment variables.
  // Mật khẩu KHÔNG được ghi cứng trong code/repo.
  const superAdminEmail = (process.env.SUPERADMIN_INIT_EMAIL || "superadmin@picity.vn").toLowerCase().trim();
  const adminEmail = (process.env.ADMIN_INIT_EMAIL || "admin@picity.vn").toLowerCase().trim();
  const superAdminPassword = process.env.SUPERADMIN_INIT_PASSWORD;
  const adminPassword = process.env.ADMIN_INIT_PASSWORD;

  // 1. Default Tenant (§17.3, §22 mục 1)
  console.log("\n[1/5] Upserting default tenant...");
  const defaultTenantSlug = "pi-group";
  const [existingTenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.slug, defaultTenantSlug))
    .limit(1);

  let defaultTenantId: string;
  if (!existingTenant) {
    const [inserted] = await db
      .insert(tenants)
      .values({
        name: "Tập đoàn Pi Group",
        slug: defaultTenantSlug,
        status: "ACTIVE",
        plan: "INTERNAL",
        planLimits: {
          maxActiveEvents: 10,
          maxAttendeesPerEvent: 5000,
          customDomainAllowed: true,
        },
        brandConfig: {
          logoUrl: "/images/picity-logo.png",
          primaryColor: "#0A2969",
          secondaryColor: "#00D2D3",
          accentColor: "#2E86DE",
          fontKey: "Be Vietnam Pro, sans-serif",
        },
      })
      .returning();
    defaultTenantId = inserted.id;
    console.log(`  -> Created default tenant: ${inserted.name} (${inserted.id})`);
  } else {
    defaultTenantId = existingTenant.id;
    await db
      .update(tenants)
      .set({
        brandConfig: {
          logoUrl: "/images/picity-logo.png",
          primaryColor: "#0A2969",
          secondaryColor: "#00D2D3",
          accentColor: "#2E86DE",
          fontKey: "Be Vietnam Pro, sans-serif",
        },
      })
      .where(eq(tenants.id, defaultTenantId));
    console.log(`  -> Default tenant already exists: ${existingTenant.name} (${existingTenant.id})`);
  }

  // 2. Initial Users (§13, §22 mục 1)
  console.log("\n[2/5] Upserting system initial users...");

  // Supabase Auth Admin Client (if SUPABASE_SERVICE_ROLE_KEY is provided in .env)
  let supabaseAdmin: ReturnType<typeof createClient> | null = null;
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    supabaseAdmin = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
  }

  async function provisionAuthUser(
    email: string,
    password: string | undefined,
    tenantId: string | null,
    role: string
  ): Promise<string | null> {
    if (!supabaseAdmin) {
      return null;
    }
    if (!password) {
      console.warn(`  [INFO] No password supplied in environment for ${email}. Skipping Supabase Auth creation.`);
      return null;
    }

    try {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: {
          tenantId,
          role,
        },
      });

      if (error) {
        // If user already exists in auth, retrieve by email
        if (error.message.includes("already registered") || error.status === 422) {
          const { data: listData } = await supabaseAdmin.auth.admin.listUsers();
          const found = listData.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
          return found?.id || null;
        }
        console.warn(`  [WARN] Supabase Auth provisioning warning for ${email}: ${error.message}`);
        return null;
      }

      return data.user.id;
    } catch (e: any) {
      console.warn(`  [WARN] Supabase Auth provisioning failed for ${email}: ${e.message}`);
      return null;
    }
  }

  // Super Admin (tenantId must be null for SUPER_ADMIN)
  const superAdminAuthId = await provisionAuthUser(superAdminEmail, superAdminPassword, null, "SUPER_ADMIN");

  const [existingSuperAdmin] = await db
    .select()
    .from(users)
    .where(eq(users.email, superAdminEmail))
    .limit(1);

  if (!existingSuperAdmin) {
    const [sa] = await db
      .insert(users)
      .values({
        name: "Hệ Thống Super Admin",
        email: superAdminEmail,
        role: "SUPER_ADMIN",
        tenantId: null,
        authUserId: superAdminAuthId,
        isActive: true,
      })
      .returning();
    console.log(`  -> Created Super Admin: ${sa.email} (${sa.id})`);
  } else {
    if (superAdminAuthId && !existingSuperAdmin.authUserId) {
      await db.update(users).set({ authUserId: superAdminAuthId }).where(eq(users.id, existingSuperAdmin.id));
    }
    console.log(`  -> Super Admin already exists: ${existingSuperAdmin.email} (${existingSuperAdmin.id})`);
  }

  // Tenant Admin (tenantId must be defaultTenantId)
  const adminAuthId = await provisionAuthUser(adminEmail, adminPassword, defaultTenantId, "ADMIN");

  const [existingAdmin] = await db
    .select()
    .from(users)
    .where(eq(users.email, adminEmail))
    .limit(1);

  let tenantAdminId: string;
  if (!existingAdmin) {
    const [ad] = await db
      .insert(users)
      .values({
        name: "Quản Trị Viên Pi Group",
        email: adminEmail,
        role: "ADMIN",
        tenantId: defaultTenantId,
        authUserId: adminAuthId,
        isActive: true,
      })
      .returning();
    tenantAdminId = ad.id;
    console.log(`  -> Created Tenant Admin: ${ad.email} (${ad.id})`);
  } else {
    tenantAdminId = existingAdmin.id;
    if (adminAuthId && !existingAdmin.authUserId) {
      await db.update(users).set({ authUserId: adminAuthId }).where(eq(users.id, existingAdmin.id));
    }
    console.log(`  -> Tenant Admin already exists: ${existingAdmin.email} (${existingAdmin.id})`);
  }

  // 3. Exactly 9 System Invitation Templates (§19.2, §22 mục 2, GÓI U2)
  console.log("\n[3/5] Upserting 9 system invitation templates...");
  for (const tpl of SYSTEM_INVITATION_TEMPLATES) {
    const [existing] = await db
      .select()
      .from(invitationTemplates)
      .where(eq(invitationTemplates.key, tpl.key))
      .limit(1);

    if (!existing) {
      await db.insert(invitationTemplates).values({
        key: tpl.key,
        name: tpl.name,
        layout: tpl.layout,
        isSystem: true,
        tenantId: null,
        isActive: true,
        sortOrder: tpl.sortOrder,
      });
      console.log(`  -> Created template: [${tpl.key}] ${tpl.name}`);
    } else {
      await db
        .update(invitationTemplates)
        .set({
          name: tpl.name,
          layout: tpl.layout,
          isSystem: true,
          isActive: true,
          sortOrder: tpl.sortOrder,
        })
        .where(eq(invitationTemplates.key, tpl.key));
      console.log(`  -> Updated template: [${tpl.key}] ${tpl.name}`);
    }
  }

  // 4. Sample Event (§18.4, §22 mục 4, §25.1)
  console.log("\n[4/5] Upserting sample event...");
  const sampleSlug = "mau-picity-sky-park";
  const [existingEvent] = await db
    .select()
    .from(events)
    .where(eq(events.slug, sampleSlug))
    .limit(1);

  const thamQuanPreset = EVENT_PRESETS.THAM_QUAN_NHA_MAU;
  let sampleEventId: string;

  if (!existingEvent) {
    const [ev] = await db
      .insert(events)
      .values({
        tenantId: defaultTenantId,
        createdBy: tenantAdminId,
        name: "[MẪU] Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park",
        slug: sampleSlug,
        description:
          "Sự kiện mẫu thực nghiệm toàn diện các quy trình: đăng ký, thiệp mời, chọn khung giờ tham dự, vé QR và màn hình chào sự kiện.",
        location: "Trung tâm Hội nghị White Palace, 194 Hoàng Văn Thụ, Phường 9, Phú Nhuận, TP.HCM",
        startsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000 + 4 * 3600 * 1000).toISOString(),
        registrationDeadline: new Date(Date.now() + 29 * 24 * 3600 * 1000).toISOString(),
        capacity: 500,
        ticketPrefix: "PCT-MAU",
        status: "OPEN",
        presetKey: "THAM_QUAN_NHA_MAU",
        registrationMode: thamQuanPreset.registrationMode,
        slotsEnabled: thamQuanPreset.slotsEnabled,
        companionsEnabled: thamQuanPreset.companionsEnabled,
        reminderConfig: thamQuanPreset.reminderConfig,
        formConfig: {
          isSample: true, // Marker to exclude from real aggregations (§18.4, §22)
          requireSaleCode: false,
          requireAgency: true,
          customFields: [],
        },
        embedConfig: {
          enabled: false, // Default off (§22 mục 7, §26)
          allowedOrigins: [],
        },
        consentConfig: {
          textVersion: DEFAULT_CONSENT_TEXT_VERSION, // chờ pháp chế duyệt trước mở sự kiện thật (§22 mục 5, §25.9)
          checkboxLabel: thamQuanPreset.consentConfig.checkboxLabel,
        },
        invitationConfig: {
          templateKey: "navy-sang-trong",
        },
        lcdConfig: {
          tokenHash: createHash("sha256")
            .update(randomBytes(24).toString("hex"))
            .digest("hex"),
          standbyMessage: "Chào mừng Quý khách đến với sự kiện",
          welcomeDurationSeconds: 10,
        },
      })
      .returning();
    sampleEventId = ev.id;
    console.log(`  -> Created sample event: ${ev.name} (${ev.slug})`);
  } else {
    sampleEventId = existingEvent.id;
    const prevLcd =
      typeof existingEvent.lcdConfig === "object" && existingEvent.lcdConfig
        ? (existingEvent.lcdConfig as Record<string, any>)
        : {};
    await db
      .update(events)
      .set({
        slotsEnabled: thamQuanPreset.slotsEnabled,
        companionsEnabled: thamQuanPreset.companionsEnabled,
        consentConfig: {
          textVersion: DEFAULT_CONSENT_TEXT_VERSION, // chờ pháp chế duyệt
          checkboxLabel: thamQuanPreset.consentConfig.checkboxLabel,
        },
        lcdConfig: {
          standbyMessage: "Chào mừng Quý khách đến với sự kiện",
          welcomeDurationSeconds: 10,
          ...prevLcd,
          ...(prevLcd.tokenHash
            ? {}
            : {
                tokenHash: createHash("sha256")
                  .update(randomBytes(24).toString("hex"))
                  .digest("hex"),
              }),
        },
      })
      .where(eq(events.id, sampleEventId));
    console.log(`  -> Updated existing sample event: ${existingEvent.name} (${existingEvent.id})`);
  }

  // 5. Default Attendee Types, Slots, Agencies for Sample Event (§25.2, §25.3, §25.5)
  console.log("\n[5/5] Upserting attendee types, slots & agencies for sample event...");

  // 5.1 Attendee Types (§25.2 - 5 types)
  for (const at of DEFAULT_ATTENDEE_TYPES) {
    const [existing] = await db
      .select()
      .from(attendeeTypes)
      .where(
        and(
          eq(attendeeTypes.eventId, sampleEventId),
          eq(attendeeTypes.code, at.code)
        )
      )
      .limit(1);

    if (!existing) {
      await db.insert(attendeeTypes).values({
        tenantId: defaultTenantId,
        eventId: sampleEventId,
        code: at.code,
        name: at.name,
        colorHex: at.colorHex,
        quota: at.quota,
        publicSelectable: at.publicSelectable,
        receptionNote: at.receptionNote,
        sortOrder: at.sortOrder,
        isActive: true,
      });
      console.log(`  -> Seeded attendee type: ${at.name} (${at.code})`);
    }
  }

  // 5.2 Time Slots (§25.3)
  const sampleSlots = [
    {
      label: "Ca sáng đợt 1 (08:30 - 10:00)",
      startsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000 + 8.5 * 3600 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000 + 10 * 3600 * 1000).toISOString(),
      capacity: 250,
      sortOrder: 1,
    },
    {
      label: "Ca sáng đợt 2 (10:00 - 11:30)",
      startsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000 + 10 * 3600 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000 + 11.5 * 3600 * 1000).toISOString(),
      capacity: 250,
      sortOrder: 2,
    },
  ];

  for (const slot of sampleSlots) {
    const [existing] = await db
      .select()
      .from(eventTimeSlots)
      .where(
        and(
          eq(eventTimeSlots.eventId, sampleEventId),
          eq(eventTimeSlots.label, slot.label)
        )
      )
      .limit(1);

    if (!existing) {
      await db.insert(eventTimeSlots).values({
        tenantId: defaultTenantId,
        eventId: sampleEventId,
        label: slot.label,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        capacity: slot.capacity,
        sortOrder: slot.sortOrder,
        isActive: true,
      });
      console.log(`  -> Seeded time slot: ${slot.label}`);
    }
  }

  // 5.3 Agencies (§9.1, §25.5)
  const sampleAgencies = [
    { name: "Sàn Nam Long", quota: 150, sortOrder: 1 },
    { name: "Sàn Đất Xanh", quota: 150, sortOrder: 2 },
    { name: "Sàn Khải Hoàn", quota: 100, sortOrder: 3 },
    { name: "Khách Tự Do / Khách Mời Pi Group", quota: 100, sortOrder: 4 },
  ];

  for (const ag of sampleAgencies) {
    const [existing] = await db
      .select()
      .from(agencies)
      .where(
        and(
          eq(agencies.eventId, sampleEventId),
          eq(agencies.name, ag.name)
        )
      )
      .limit(1);

    if (!existing) {
      await db.insert(agencies).values({
        tenantId: defaultTenantId,
        eventId: sampleEventId,
        name: ag.name,
        quota: ag.quota,
        sortOrder: ag.sortOrder,
        isActive: true,
      });
      console.log(`  -> Seeded agency: ${ag.name} (Quota: ${ag.quota})`);
    }
  }

  console.log("\n============================================================");
  console.log("Seeding completed successfully!");
  console.log("============================================================");
}

runSeed()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("Seed execution failed:", err);
    process.exit(1);
  });
