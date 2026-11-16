import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { eq, and, desc } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  createAdminEvent,
  getAdminEvent,
  updateAdminEvent,
  changeEventTemplate,
} from "@/lib/admin/events";
import { runEventDryRun } from "@/lib/admin/dryrun";
import { registerAttendee, getPublicEventData } from "@/lib/registration/service";
import { renderRegistrationInvitationCard } from "@/lib/ticket/render-service";
import { getLcdState } from "@/lib/lcd/service";
import { POST as postLcdTokenApi } from "@/app/api/admin/events/[id]/lcd-token/route";
import { lcdBus } from "@/lib/lcd/events";

// HTTP Route Handlers to verify RBAC, masking & API contracts end-to-end
import { GET as getRegistrationsApi } from "@/app/api/admin/events/[id]/registrations/route";
import { POST as cancelRegistrationApi } from "@/app/api/admin/registrations/[id]/cancel/route";
import { POST as reissueTicketApi } from "@/app/api/admin/registrations/[id]/reissue-ticket/route";
import { POST as manualCheckinApi } from "@/app/api/admin/registrations/[id]/manual-checkin/route";
import { POST as updatePartySizeApi } from "@/app/api/admin/registrations/[id]/update-party-size/route";
import { POST as verifyCheckinApi } from "@/app/api/checkin/verify/route";
import { POST as manualLookupCheckinApi } from "@/app/api/checkin/manual/route";
import { POST as resendEmailApi } from "@/app/api/admin/registrations/[id]/resend-email/route";
import { POST as withdrawConsentApi } from "@/app/api/admin/registrations/[id]/consents/route";
import {
  GET as getAgenciesApi,
  POST as postAgencyApi,
  PATCH as patchAgencyApi,
} from "@/app/api/admin/events/[id]/agencies/route";
import { POST as changeTemplateApi } from "@/app/api/admin/events/[id]/change-template/route";
import { GET as getInvitationTemplatesApi } from "@/app/api/admin/invitation-templates/route";

describe("Segment 2 Fixes (#4, #5, #6, #7)", () => {
  const tenantSlug = `seg2-tenant-${Date.now()}`;
  let tenantId: string;
  let adminUserId: string;
  let managerUserId: string;
  let receptionistUserId: string;
  let viewerUserId: string;
  let templates: Array<{ id: string; key: string; name: string }> = [];

  beforeAll(async () => {
    const [t] = await db
      .insert(schema.tenants)
      .values({
        name: "Segment 2 Test Tenant",
        slug: tenantSlug,
        plan: "INTERNAL",
      })
      .returning();
    tenantId = t.id;

    const [uAdmin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `admin-seg2-${Date.now()}@picity.vn`,
        name: "Admin Seg2",
        role: "ADMIN",
        isActive: true,
      })
      .returning();
    adminUserId = uAdmin.id;

    const [uManager] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `manager-seg2-${Date.now()}@picity.vn`,
        name: "BTC Seg2",
        role: "EVENT_MANAGER",
        isActive: true,
      })
      .returning();
    managerUserId = uManager.id;

    const [uRec] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `rec-seg2-${Date.now()}@picity.vn`,
        name: "Receptionist Seg2",
        role: "RECEPTIONIST",
        isActive: true,
      })
      .returning();
    receptionistUserId = uRec.id;

    const [uViewer] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `viewer-seg2-${Date.now()}@picity.vn`,
        name: "Viewer Seg2",
        role: "VIEWER",
        isActive: true,
      })
      .returning();
    viewerUserId = uViewer.id;

    const dbTmpls = await db
      .select({
        id: schema.invitationTemplates.id,
        key: schema.invitationTemplates.key,
        name: schema.invitationTemplates.name,
      })
      .from(schema.invitationTemplates)
      .where(eq(schema.invitationTemplates.isActive, true))
      .orderBy(schema.invitationTemplates.sortOrder);

    templates = dbTmpls;
    expect(templates.length).toBeGreaterThanOrEqual(2);
  });

  afterAll(async () => {
    if (tenantId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db
        .delete(schema.registrationConsents)
        .where(eq(schema.registrationConsents.tenantId, tenantId));
      await db
        .delete(schema.integrationDeliveries)
        .where(eq(schema.integrationDeliveries.tenantId, tenantId));
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
      await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
      await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
      await db
        .delete(schema.inviteListEntries)
        .where(eq(schema.inviteListEntries.tenantId, tenantId));
      await db
        .delete(schema.eventAssignments)
        .where(eq(schema.eventAssignments.tenantId, tenantId));
      await db.delete(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.tenantId, tenantId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  function authHeaders(userId: string) {
    return {
      "x-user-id": userId,
      "x-tenant-id": tenantId,
      "Content-Type": "application/json",
    };
  }

  // =========================================================================
  // #4: /admin/events/[id]/registrations APIs #11 & #12 + §25.9 Consent Withdrawal
  // =========================================================================
  describe("#4: Registrations Management APIs #11, #12 & Consent Withdrawal (§25.9)", () => {
    let eventId: string;
    let eventSlug: string;
    let eventLcdToken: string;
    let agencyId: string;
    let vipTypeId: string;
    let regIdA: string;
    let regIdB: string;
    let regIdDelete: string;
    let originalTicketCodeA: string;

    beforeAll(async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 4 * 3600000).toISOString();
      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện #4 Quản Lý Đăng Ký",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity Hub",
        capacity: 50,
      });
      eventId = ev.id;
      eventSlug = ev.slug;
      const lcdTokRes = await postLcdTokenApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${eventId}/lcd-token`, {
          method: "POST",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ rotate: true }),
        }),
        { params: Promise.resolve({ id: eventId }) }
      );
      eventLcdToken = (await lcdTokRes.json()).lcdToken;
      await updateAdminEvent(tenantId, adminUserId, eventId, { status: "OPEN" });

      await db.insert(schema.eventAssignments).values([
        { tenantId, eventId, userId: managerUserId, assignmentRole: "EVENT_MANAGER" },
        { tenantId, eventId, userId: receptionistUserId, assignmentRole: "RECEPTIONIST" },
        { tenantId, eventId, userId: viewerUserId, assignmentRole: "VIEWER" },
      ]);

      const detail = await getAdminEvent(tenantId, eventId);
      agencyId = detail!.agencies[0].id;
      vipTypeId =
        detail!.attendeeTypes.find((t) => t.publicSelectable)?.id || detail!.attendeeTypes[0].id;

      const rA = await registerAttendee(
        eventSlug,
        {
          fullName: "Nguyễn Văn An",
          phone: "0901234567",
          email: "nguyenan@picity.vn",
          agencyId,
          attendeeTypeId: vipTypeId,
          avatarUrl: "https://cdn.example.com/an-avatar.jpg",
          consents: [
            { purposeKey: "EVENT_PROCESSING", granted: true },
            { purposeKey: "LCD_DISPLAY", granted: true },
            { purposeKey: "MARKETING", granted: true },
          ],
        },
        { skipApproval: true }
      );
      if (!rA.success || rA.statusCode !== 201) {
        throw new Error(`Expected reg A created, got ${JSON.stringify(rA)}`);
      }
      regIdA = rA.registrationId;
      originalTicketCodeA = rA.ticketCode;

      const rB = await registerAttendee(
        eventSlug,
        {
          fullName: "Trần Thị Bình",
          phone: "0912345678",
          email: "tranbinh@picity.vn",
          agencyId,
          attendeeTypeId: vipTypeId,
          consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
        },
        { skipApproval: true }
      );
      if (!rB.success) {
        throw new Error(`Expected reg B created, got ${JSON.stringify(rB)}`);
      }
      regIdB = rB.registrationId;

      const rDel = await registerAttendee(
        eventSlug,
        {
          fullName: "Lê Rút Đồng Ý",
          phone: "0933445566",
          email: "lerut@picity.vn",
          agencyId,
          attendeeTypeId: vipTypeId,
          consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
        },
        { skipApproval: true }
      );
      if (!rDel.success) {
        throw new Error(`Expected regDel created, got ${JSON.stringify(rDel)}`);
      }
      regIdDelete = rDel.registrationId;
    });

    it("API #11 paginates & filters, gives full phone/email to BTC+/VIEWER and masks for RECEPTIONIST", async () => {
      // VIEWER receives UNMASKED phone & email (§11 line 1217)
      const viewerReq = new NextRequest(
        `http://localhost:3000/api/admin/events/${eventId}/registrations?search=Nguyễn`,
        { headers: authHeaders(viewerUserId) }
      );
      const viewerRes = await getRegistrationsApi(viewerReq, {
        params: Promise.resolve({ id: eventId }),
      });
      expect(viewerRes.status).toBe(200);
      const viewerJson = await viewerRes.json();
      expect(viewerJson.total).toBe(1);
      expect(viewerJson.items[0].phone).toBe("0901234567");
      expect(viewerJson.items[0].email).toBe("nguyenan@picity.vn");

      // RECEPTIONIST receives MASKED phone & email
      const recReq = new NextRequest(
        `http://localhost:3000/api/admin/events/${eventId}/registrations?page=1&pageSize=2`,
        { headers: authHeaders(receptionistUserId) }
      );
      const recRes = await getRegistrationsApi(recReq, {
        params: Promise.resolve({ id: eventId }),
      });
      expect(recRes.status).toBe(200);
      const recJson = await recRes.json();
      expect(recJson.total).toBe(3);
      expect(recJson.items.length).toBe(2);
      expect(recJson.items[0].phone).toMatch(/^\d{3}\*+\d{3}$/);
      expect(recJson.items[0].email).toContain("***");
    });

    it("API #12 reissues ticket (increments version & changes code), resends email, cancels registration", async () => {
      // 1. Reissue ticket as EVENT_MANAGER
      const reissueReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/reissue-ticket`,
        { method: "POST", headers: authHeaders(managerUserId) }
      );
      const reissueRes = await reissueTicketApi(reissueReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(reissueRes.status).toBe(200);
      const reissueJson = await reissueRes.json();
      expect(reissueJson.registration.ticketVersion).toBe(2);
      expect(reissueJson.registration.ticketCode).not.toBe(originalTicketCodeA);

      // 2. Resend INVITATION email as EVENT_MANAGER
      const resendReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/resend-email`,
        {
          method: "POST",
          headers: authHeaders(managerUserId),
          body: JSON.stringify({ type: "INVITATION" }),
        }
      );
      const resendRes = await resendEmailApi(resendReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(resendRes.status).toBe(200);
      const resendJson = await resendRes.json();
      expect(resendJson.success).toBe(true);

      // 3. Cancel registration B as EVENT_MANAGER -> status = CANCELLED
      const cancelReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdB}/cancel`,
        {
          method: "POST",
          headers: authHeaders(managerUserId),
          body: JSON.stringify({ reason: "Khách báo bận đột xuất" }),
        }
      );
      const cancelRes = await cancelRegistrationApi(cancelReq, {
        params: Promise.resolve({ id: regIdB }),
      });
      expect(cancelRes.status).toBe(200);
      const cancelJson = await cancelRes.json();
      expect(cancelJson.registration.status).toBe("CANCELLED");
    });

    it("API #12 manual-checkin restricts to ADMIN only (rejects EVENT_MANAGER 403), ignores actualGuestCount, and computes checkedInPartySize = 1 + plannedGuestCount", async () => {
      const mgrReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/manual-checkin`,
        {
          method: "POST",
          headers: authHeaders(managerUserId),
          body: JSON.stringify({ note: "BTC thử" }),
        }
      );
      const mgrRes = await manualCheckinApi(mgrReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(mgrRes.status).toBe(403);

      const adminReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/manual-checkin`,
        {
          method: "POST",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ actualGuestCount: 99, note: "Đối soát giấy" }),
        }
      );
      const adminRes = await manualCheckinApi(adminReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(adminRes.status).toBe(200);
      const adminJson = await adminRes.json();
      expect(adminJson.checkin.result).toBe("SUCCESS");
      expect(adminJson.checkin.checkedInPartySize).toBe(1);

      const [checkedRow] = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.id, regIdA))
        .limit(1);
      expect(checkedRow.status).toBe("CHECKED_IN");
      expect(checkedRow.checkinMethod).toBe("ADMIN");
      expect(checkedRow.checkedInPartySize).toBe(1);
    });

    it("API #12 POST /update-party-size enforces RBAC, CHECKED_IN status, required reason, >= 1, and writes audit registration.party_size.change (§25.6)", async () => {
      // 1. RECEPTIONIST & VIEWER rejected (403)
      const recReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/update-party-size`,
        {
          method: "POST",
          headers: authHeaders(receptionistUserId),
          body: JSON.stringify({ checkedInPartySize: 4, reason: "Lễ tân thử sửa" }),
        }
      );
      const recRes = await updatePartySizeApi(recReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(recRes.status).toBe(403);

      // 2. Non-CHECKED_IN (cancelled regIdB) rejected (422)
      const nonCheckedReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdB}/update-party-size`,
        {
          method: "POST",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ checkedInPartySize: 3, reason: "Chưa check-in" }),
        }
      );
      const nonCheckedRes = await updatePartySizeApi(nonCheckedReq, {
        params: Promise.resolve({ id: regIdB }),
      });
      expect(nonCheckedRes.status).toBe(422);

      // 3. Missing/empty reason rejected (422)
      const noReasonReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/update-party-size`,
        {
          method: "POST",
          headers: authHeaders(managerUserId),
          body: JSON.stringify({ checkedInPartySize: 3, reason: "   " }),
        }
      );
      const noReasonRes = await updatePartySizeApi(noReasonReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(noReasonRes.status).toBe(422);

      // 4. Invalid checkedInPartySize (< 1 or non-integer) rejected (422)
      const invalidSizeReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/update-party-size`,
        {
          method: "POST",
          headers: authHeaders(managerUserId),
          body: JSON.stringify({ checkedInPartySize: 0, reason: "Test số 0" }),
        }
      );
      const invalidSizeRes = await updatePartySizeApi(invalidSizeReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(invalidSizeRes.status).toBe(422);

      // 5. Valid update by assigned EVENT_MANAGER succeeds (200) & writes audit log
      const okReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/update-party-size`,
        {
          method: "POST",
          headers: authHeaders(managerUserId),
          body: JSON.stringify({
            checkedInPartySize: 4,
            reason: "Đối soát thực tế tại cửa có thêm 3 người đi cùng",
          }),
        }
      );
      const okRes = await updatePartySizeApi(okReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.registration.checkedInPartySize).toBe(4);

      const [updatedReg] = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.id, regIdA))
        .limit(1);
      expect(updatedReg.checkedInPartySize).toBe(4);

      const [audit] = await db
        .select()
        .from(schema.auditLogs)
        .where(
          and(
            eq(schema.auditLogs.tenantId, tenantId),
            eq(schema.auditLogs.entityId, regIdA),
            eq(schema.auditLogs.action, "registration.party_size.change")
          )
        )
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(1);
      expect(audit).toBeTruthy();
      expect(audit.actorUserId).toBe(managerUserId);
      expect((audit.detail as any).oldCheckedInPartySize).toBe(1);
      expect((audit.detail as any).newCheckedInPartySize).toBe(4);
      expect((audit.detail as any).reason).toBe(
        "Đối soát thực tế tại cửa có thêm 3 người đi cùng"
      );
    });

    it("§25.9 withdraws LCD_DISPLAY / MARKETING / EVENT_PROCESSING with immutable ADMIN_RECORD rows", async () => {
      const lcdBefore = await getLcdState(eventId, eventLcdToken);
      expect(lcdBefore?.activeWelcome?.registrationId).toBe(regIdA);
      expect(lcdBefore?.activeWelcome?.avatarUrl).toBe("https://cdn.example.com/an-avatar.jpg");

      // 1. Withdraw LCD_DISPLAY consent -> inserts new ADMIN_RECORD row & scrubs LCD avatar immediately
      const withdrawLcdReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/consents`,
        {
          method: "POST",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ purposeKey: "LCD_DISPLAY", reason: "Khách yêu cầu tắt ảnh" }),
        }
      );
      const withdrawLcdRes = await withdrawConsentApi(withdrawLcdReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(withdrawLcdRes.status).toBe(200);

      const lcdRows = await db
        .select()
        .from(schema.registrationConsents)
        .where(
          and(
            eq(schema.registrationConsents.registrationId, regIdA),
            eq(schema.registrationConsents.purposeKey, "LCD_DISPLAY")
          )
        )
        .orderBy(desc(schema.registrationConsents.createdAt));
      expect(lcdRows.length).toBe(2);
      expect(lcdRows[0].granted).toBe(false);
      expect(lcdRows[0].source).toBe("ADMIN_RECORD");
      expect(lcdRows[1].granted).toBe(true);

      const lcdAfter = await getLcdState(eventId, eventLcdToken);
      expect(lcdAfter?.activeWelcome?.avatarUrl).toBeNull();

      // 2. Withdraw MARKETING consent -> blocks THANK_YOU resend
      const withdrawMktReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/consents`,
        {
          method: "POST",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ purposeKey: "MARKETING" }),
        }
      );
      const withdrawMktRes = await withdrawConsentApi(withdrawMktReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(withdrawMktRes.status).toBe(200);

      const resendThankYouReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdA}/resend-email`,
        {
          method: "POST",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ type: "THANK_YOU" }),
        }
      );
      const resendThankYouRes = await resendEmailApi(resendThankYouReq, {
        params: Promise.resolve({ id: regIdA }),
      });
      expect(resendThankYouRes.status).toBe(422);
      const resendThankYouJson = await resendThankYouRes.json();
      expect(resendThankYouJson.error.code).toBe("MARKETING_CONSENT_WITHDRAWN");

      // 3. Withdraw EVENT_PROCESSING on regIdDelete -> deletes registration & preserves withdrawal proof
      const withdrawEvReq = new NextRequest(
        `http://localhost:3000/api/admin/registrations/${regIdDelete}/consents`,
        {
          method: "POST",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ purposeKey: "EVENT_PROCESSING" }),
        }
      );
      const withdrawEvRes = await withdrawConsentApi(withdrawEvReq, {
        params: Promise.resolve({ id: regIdDelete }),
      });
      expect(withdrawEvRes.status).toBe(200);
      const withdrawEvJson = await withdrawEvRes.json();
      expect(withdrawEvJson.deletedPersonalData).toBe(true);

      const deletedRegCheck = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.id, regIdDelete));
      expect(deletedRegCheck.length).toBe(0);

      const consentProof = await db
        .select()
        .from(schema.registrationConsents)
        .where(eq(schema.registrationConsents.id, withdrawEvJson.consent.id));
      expect(consentProof.length).toBe(1);
      expect(consentProof[0].granted).toBe(false);
      expect(consentProof[0].source).toBe("ADMIN_RECORD");

      lcdBus.clearWelcome(eventId, regIdA);
    });

    it("API #6 & #7 ignore actualGuestCount in request body and compute checkedInPartySize = 1 + plannedGuestCount", async () => {
      await updateAdminEvent(tenantId, adminUserId, eventId, { companionsEnabled: true });

      // Seed a new registration with plannedGuestCount = 2
      const regRes = await registerAttendee(
        eventSlug,
        {
          fullName: "Phạm Đi Cùng",
          phone: "0908887766",
          email: "dicung@picity.vn",
          agencyId,
          attendeeTypeId: vipTypeId,
          plannedGuestCount: 2,
          consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
        },
        { skipApproval: true }
      );
      if (!regRes.success || regRes.statusCode !== 201) {
        throw new Error(`Expected regRes 201, got ${JSON.stringify(regRes)}`);
      }

      // Call API #6 (/api/checkin/verify) with spurious actualGuestCount: 9 -> server ignores it
      const verifyReq = new NextRequest("http://localhost:3000/api/checkin/verify", {
        method: "POST",
        headers: authHeaders(receptionistUserId),
        body: JSON.stringify({
          ticketCode: regRes.ticketCode,
          eventId,
          actualGuestCount: 9,
        }),
      });
      const verifyRes = await verifyCheckinApi(verifyReq);
      expect(verifyRes.status).toBe(200);
      const verifyJson = await verifyRes.json();
      expect(verifyJson.result).toBe("SUCCESS");
      expect(verifyJson.plannedGuestCount).toBe(2);
      expect(verifyJson.checkedInPartySize).toBe(3);

      // Seed another registration with plannedGuestCount = 3 and check in via API #7 (/api/checkin/manual)
      const regRes2 = await registerAttendee(
        eventSlug,
        {
          fullName: "Trần Tra Tay",
          phone: "0908887755",
          email: "tratay@picity.vn",
          agencyId,
          attendeeTypeId: vipTypeId,
          plannedGuestCount: 3,
          consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
        },
        { skipApproval: true }
      );
      if (!regRes2.success || regRes2.statusCode !== 201) {
        throw new Error(`Expected regRes2 201, got ${JSON.stringify(regRes2)}`);
      }

      const manualReq = new NextRequest("http://localhost:3000/api/checkin/manual", {
        method: "POST",
        headers: authHeaders(receptionistUserId),
        body: JSON.stringify({
          eventId,
          ticketCode: regRes2.ticketCode,
          confirm: true,
          actualGuestCount: 0,
        }),
      });
      const manualRes = await manualLookupCheckinApi(manualReq);
      expect(manualRes.status).toBe(200);
      const manualJson = await manualRes.json();
      expect(manualJson.result).toBe("SUCCESS");
      expect(manualJson.plannedGuestCount).toBe(3);
      expect(manualJson.checkedInPartySize).toBe(4);
    });
  });

  // =========================================================================
  // #5: THAM_QUAN_NHA_MAU Time Slots Seed + Agencies Quota API
  // =========================================================================
  describe("#5: THAM_QUAN_NHA_MAU Slots & Agencies CRUD", () => {
    it("creates THAM_QUAN_NHA_MAU with auto-seeded editable time slots and opens without 422 MISSING_TIME_SLOT", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 4 * 3600000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Tham Quan Nhà Mẫu Seg2",
        presetKey: "THAM_QUAN_NHA_MAU",
        startsAt,
        endsAt,
        location: "Nhà mẫu Picity",
      });

      const detail = await getAdminEvent(tenantId, ev.id);
      expect(detail).not.toBeNull();
      expect(detail!.timeSlots.length).toBe(2);
      expect(detail!.timeSlots.every((s) => s.isActive)).toBe(true);

      const opened = await updateAdminEvent(tenantId, adminUserId, ev.id, { status: "OPEN" });
      expect(opened.status).toBe("OPEN");

      const evBlocked = await createAdminEvent(tenantId, adminUserId, {
        name: "Slotted Không Ca",
        presetKey: "SU_KIEN_MO",
        slotsEnabled: true,
        startsAt,
        endsAt,
        location: "Nhà mẫu Picity",
      });
      await db
        .update(schema.eventTimeSlots)
        .set({ isActive: false })
        .where(eq(schema.eventTimeSlots.eventId, evBlocked.id));

      await expect(
        updateAdminEvent(tenantId, adminUserId, evBlocked.id, { status: "OPEN" })
      ).rejects.toMatchObject({
        statusCode: 422,
        code: "MISSING_TIME_SLOT",
      });
    });

    it("supports Agencies + Quotas CRUD via /api/admin/events/[id]/agencies and guards last active agency", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 3 * 3600000).toISOString();
      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Test Agencies CRUD",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity",
        agencies: ["Sàn Duy Nhất"],
      });

      const listRes = await getAgenciesApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${ev.id}/agencies`, {
          headers: authHeaders(adminUserId),
        }),
        { params: Promise.resolve({ id: ev.id }) }
      );
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      expect(listJson.agencies.length).toBe(1);
      const firstId = listJson.agencies[0].id;

      const badDeactRes = await patchAgencyApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${ev.id}/agencies`, {
          method: "PATCH",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ agencyId: firstId, isActive: false }),
        }),
        { params: Promise.resolve({ id: ev.id }) }
      );
      expect(badDeactRes.status).toBe(422);

      const createRes = await postAgencyApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${ev.id}/agencies`, {
          method: "POST",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ name: "Sàn Mới Quota 25", quota: 25 }),
        }),
        { params: Promise.resolve({ id: ev.id }) }
      );
      expect(createRes.status).toBe(201);
      const createdJson = await createRes.json();
      expect(createdJson.agency.quota).toBe(25);
    });
  });

  // =========================================================================
  // #6: Invitation Templates Pipeline, Render Differentiation & 4-Step Change
  // =========================================================================
  describe("#6: Invitation Templates Wiring, Lock & 4-Step Change Workflow", () => {
    it("API #24 returns active templates and renderRegistrationInvitationCard produces distinct PNGs per templateId", async () => {
      const apiRes = await getInvitationTemplatesApi(
        new NextRequest("http://localhost:3000/api/admin/invitation-templates", {
          headers: authHeaders(adminUserId),
        })
      );
      expect(apiRes.status).toBe(200);
      const apiJson = await apiRes.json();
      expect(apiJson.templates.length).toBeGreaterThanOrEqual(2);

      const navyTmpl = templates.find((t) => t.key === "navy-sang-trong") || templates[0];
      const cyanTmpl = templates.find((t) => t.key === "hien-dai-cyan") || templates[1];

      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 3 * 3600000).toISOString();
      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Test Render Template",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Trung tâm Hội nghị Picity",
        invitationConfig: { templateId: navyTmpl.id },
      });
      await updateAdminEvent(tenantId, adminUserId, ev.id, { status: "OPEN" });

      const pub = await getPublicEventData(ev.slug);
      expect(pub!.invitationTemplateKey).toBe(navyTmpl.key);

      const detail = await getAdminEvent(tenantId, ev.id);
      const regRes = await registerAttendee(
        ev.slug,
        {
          fullName: "Khách Render Template",
          phone: "0945111222",
          email: "render@picity.vn",
          agencyId: detail!.agencies[0].id,
          attendeeTypeId: detail!.attendeeTypes.find((t) => t.publicSelectable)!.id,
          consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
        },
        { skipApproval: true }
      );
      if (!regRes.success) {
        throw new Error(`Expected regRes created, got ${JSON.stringify(regRes)}`);
      }

      const [regRow] = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.id, regRes.registrationId))
        .limit(1);

      const renderedNavy = await renderRegistrationInvitationCard({
        registration: regRow,
        event: ev,
        upload: false,
      });
      expect(renderedNavy.templateKey).toBe(navyTmpl.key);

      const renderedCyan = await renderRegistrationInvitationCard({
        registration: regRow,
        event: { ...ev, invitationConfig: { templateId: cyanTmpl.id } },
        upload: false,
      });
      expect(renderedCyan.templateKey).toBe(cyanTmpl.key);
      expect(Buffer.compare(renderedNavy.buffer, renderedCyan.buffer)).not.toBe(0);
    });

    it("locks templateId on OPEN & CLOSED events via regular PATCH (422) and runs 4-step change/revert + RBAC", async () => {
      const tmpl1 = templates[0];
      const tmpl2 = templates[1];
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 3 * 3600000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Đổi Mẫu 4 Bước",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity Square",
        invitationConfig: { templateId: tmpl1.id },
      });
      await updateAdminEvent(tenantId, adminUserId, ev.id, { status: "OPEN" });
      await db.insert(schema.eventAssignments).values({
        tenantId,
        eventId: ev.id,
        userId: managerUserId,
        assignmentRole: "EVENT_MANAGER",
      });

      const detail = await getAdminEvent(tenantId, ev.id);
      const regRes = await registerAttendee(
        ev.slug,
        {
          fullName: "Khách Đổi Mẫu",
          phone: "0945333444",
          email: "doimau@picity.vn",
          agencyId: detail!.agencies[0].id,
          attendeeTypeId: detail!.attendeeTypes.find((t) => t.publicSelectable)!.id,
          consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
        },
        { skipApproval: true }
      );
      expect(regRes.success).toBe(true);

      await expect(
        updateAdminEvent(tenantId, adminUserId, ev.id, {
          invitationConfig: { templateId: tmpl2.id },
        })
      ).rejects.toMatchObject({ statusCode: 422, code: "TEMPLATE_LOCKED" });

      await updateAdminEvent(tenantId, adminUserId, ev.id, { status: "CLOSED" });
      await expect(
        updateAdminEvent(tenantId, adminUserId, ev.id, {
          invitationConfig: { templateId: tmpl2.id },
        })
      ).rejects.toMatchObject({ statusCode: 422, code: "TEMPLATE_LOCKED" });
      await updateAdminEvent(tenantId, adminUserId, ev.id, { status: "OPEN" });

      const mgrChangeRes = await changeTemplateApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${ev.id}/change-template`, {
          method: "POST",
          headers: authHeaders(managerUserId),
          body: JSON.stringify({ templateId: tmpl2.id, resendEmails: true }),
        }),
        { params: Promise.resolve({ id: ev.id }) }
      );
      expect(mgrChangeRes.status).toBe(403);

      const changeRes = await changeEventTemplate({
        tenantId,
        userId: adminUserId,
        eventId: ev.id,
        templateId: tmpl2.id,
        resendEmails: true,
      });
      expect(changeRes.previousTemplateId).toBe(tmpl1.id);
      expect(changeRes.newTemplateId).toBe(tmpl2.id);
      expect(changeRes.reRenderedCount).toBe(1);
      expect(changeRes.queuedEmailCount).toBe(1);

      const detailAfter = await getAdminEvent(tenantId, ev.id);
      expect((detailAfter!.event.invitationConfig as any).templateId).toBe(tmpl2.id);
      expect(detailAfter!.invitationTemplateKey).toBe(tmpl2.key);
      expect(detailAfter!.isTemplateLocked).toBe(true);

      const revertRes = await changeEventTemplate({
        tenantId,
        userId: adminUserId,
        eventId: ev.id,
        templateId: tmpl1.id,
        resendEmails: false,
        isRevert: true,
      });
      expect(revertRes.newTemplateId).toBe(tmpl1.id);
      expect(revertRes.reRenderedCount).toBe(1);
      expect(revertRes.queuedEmailCount).toBe(0);

      const audits = await db
        .select()
        .from(schema.auditLogs)
        .where(eq(schema.auditLogs.entityId, ev.id));
      const actions = audits.map((a) => a.action);
      expect(actions).toContain("invitation.template.change");
      expect(actions).toContain("invitation.template.revert");
    });
  });

  // =========================================================================
  // #7: Real Dry-Run (Real Email SENT + Real LCD <= 2000ms + Time Slots + Cleanup)
  // =========================================================================
  describe("#7: Real Dry-Run Pipeline", () => {
    it("verifies real email SENT log, real LCD bus reception <= 2000ms on slotted event, and full cleanup", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 3 * 3600000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Dry Run Thật",
        presetKey: "THAM_QUAN_NHA_MAU",
        startsAt,
        endsAt,
        location: "Picity Sky Park",
      });

      const res = await runEventDryRun(tenantId, ev.id, "dryrun-admin@picity.vn");
      expect(res.ready).toBe(true);
      expect(res.checks.registration).toBe(true);
      expect(res.checks.email).toBe(true);
      expect(res.checks.checkin).toBe(true);
      expect(res.checks.lcd).toBe(true);
      expect(res.metrics?.emailLogStatus).toBe("SENT");
      expect(typeof res.metrics?.lcdElapsedMs).toBe("number");
      expect(res.metrics!.lcdElapsedMs!).toBeLessThanOrEqual(2000);

      const leftRegs = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.eventId, ev.id));
      expect(leftRegs.length).toBe(0);

      const lcdAfter = await getLcdState(ev.id, undefined, ev);
      expect(lcdAfter).not.toBeNull();
      expect(lcdAfter?.activeWelcome).toBeNull();
    });

    it("fails cleanly if slotsEnabled=true but no active time slot exists", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 3 * 3600000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Dry Run Thiếu Slot",
        presetKey: "SU_KIEN_MO",
        slotsEnabled: true,
        startsAt,
        endsAt,
        location: "Picity Sky Park",
      });

      await db
        .update(schema.eventTimeSlots)
        .set({ isActive: false })
        .where(eq(schema.eventTimeSlots.eventId, ev.id));

      const res = await runEventDryRun(tenantId, ev.id, "dryrun-admin@picity.vn");
      expect(res.ready).toBe(false);
      expect(res.checks.registration).toBe(false);
    });
  });
});
