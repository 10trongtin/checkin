import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { sanitizePublicEventCopy } from "@/lib/format/public-copy";
import { validateImageBuffer } from "@/lib/storage";
import { maskPhone } from "@/lib/checkin/service";

function readSource(...segments: string[]): string {
  return fs.readFileSync(path.join(process.cwd(), ...segments), "utf8");
}

describe("GÓI S4 — Nhãn, thông báo, bố cục (20 BT)", () => {
  it("BT-07 & BT-08 & BT-11 & BT-12 & BT-13: registration form & register API validations, loading frame, and duplicate CTA labels", () => {
    const formSrc = readSource("components", "registration-form.tsx");
    const routeSrc = readSource("app", "api", "public", "events", "[slug]", "register", "route.ts");

    // BT-07
    expect(formSrc).toContain('clientErrors.email = "Email chưa đúng định dạng"');
    expect(formSrc).not.toContain("Vui lòng nhập địa chỉ email hợp lệ để nhận thiệp mời");

    // BT-08
    expect(formSrc).toContain("Xem thiệp của tôi");
    expect(formSrc).toContain("Gửi lại thiệp qua Email");

    // BT-11: clearing per-field error immediately on change
    expect(formSrc).toContain('clearFieldError("fullName")');
    expect(formSrc).toContain('clearFieldError("phone")');
    expect(formSrc).toContain('clearFieldError("email")');
    expect(formSrc).toContain('clearFieldError("agencyId")');
    expect(formSrc).toContain('clearFieldError("timeSlotId")');
    expect(formSrc).toContain("clearFieldError(`customFields.${cf.key}`)");

    // BT-12: client-side MIME check + input reset + server validation mapping to fields.avatar
    expect(formSrc).toContain("Định dạng ảnh chưa hỗ trợ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.");
    expect(formSrc).toContain("avatarInputRef.current.value");
    expect(formSrc).toContain('clearFieldError("avatar")');
    expect(routeSrc).toContain("validateImageBuffer(buffer)");
    expect(routeSrc).toContain('code: "INVALID_AVATAR"');
    expect(routeSrc).toContain("fields: { avatar:");

    // BT-12 runtime proof on non-image buffer
    const fakePdf = Buffer.from("%PDF-1.4 fake document content");
    const invalidRes = validateImageBuffer(fakePdf);
    expect(invalidRes.valid).toBe(false);

    // BT-13: replace dark bg-slate-900 card wrapper with light bg-slate-50 + loading indicator
    expect(formSrc).not.toContain("border-slate-200 shadow-md bg-slate-900");
    expect(formSrc).toContain("Đang hiển thị thiệp mời của bạn…");
    expect(formSrc).toContain("Thử tải lại ảnh");
  });

  it("BT-09: sanitizes LCD and admin wording on public event landing and seed copy while keeping QR terms", () => {
    const landingSrc = readSource("app", "e", "[eventSlug]", "page.tsx");
    const seedSrc = readSource("scripts", "seed.ts");

    const sample =
      "Sự kiện mẫu thực nghiệm toàn diện các quy trình: đăng ký, thiệp mời, duyệt khung giờ, vé QR và màn hình chào LCD.";
    const cleaned = sanitizePublicEventCopy(sample);
    expect(cleaned).not.toContain("LCD");
    expect(cleaned).not.toContain("duyệt khung giờ");
    expect(cleaned).toContain("màn hình chào sự kiện");
    expect(cleaned).toContain("chọn khung giờ tham dự");
    expect(cleaned).toContain("vé QR");

    expect(landingSrc).toContain("sanitizePublicEventCopy");
    expect(seedSrc).not.toContain("duyệt khung giờ, vé QR và màn hình chào LCD");
  });

  it("BT-21 & BT-22 & BT-24: shows check-in timestamp and ticketCode on check-in overlay and ticket page", () => {
    const checkinSrc = readSource("app", "checkin", "[eventId]", "page.tsx");
    const ticketViewSrc = readSource("app", "t", "[ticketCode]", "ticket-client-view.tsx");

    // BT-21
    expect(checkinSrc).toContain("Giờ check-in: {formatVietnamTimestamp(lastResult.checkedInAt)}");
    // BT-22
    expect(checkinSrc).toContain("Mã vé: {lastResult.ticketCode}");
    // BT-24
    expect(ticketViewSrc).toContain("Đã check-in thành công");
    expect(ticketViewSrc).toContain("formatVietnamTimestamp(ticketData.checkedInAt)");
  });

  it("BT-31: prevents disabling the last active agency with inline feedback in Wizard Step 2 and 422 API", () => {
    const wizardStep2Src = readSource("components", "admin", "wizard-step2-setup.tsx");
    const agenciesRouteSrc = readSource(
      "app",
      "api",
      "admin",
      "events",
      "[id]",
      "agencies",
      "route.ts"
    );

    expect(wizardStep2Src).toContain(
      "Không thể tắt Sàn cuối cùng — Sự kiện phải giữ ít nhất 1 Sàn hoạt động."
    );
    expect(wizardStep2Src).toContain("agencyInlineNotice");
    expect(agenciesRouteSrc).toContain('code: "LAST_AGENCY"');
    expect(agenciesRouteSrc).toContain("{ status: 422 }");
  });

  it("BT-61 & BT-62: unifies dashboard phone visibility with registrations and cleanly separates ticketVersion badge", () => {
    const adminEventsSrc = readSource("lib", "admin", "events.ts");
    const statsRouteSrc = readSource("app", "api", "admin", "events", "[id]", "stats", "route.ts");
    const regListSrc = readSource("app", "admin", "events", "[id]", "registrations", "page.tsx");

    // BT-61: removed ad-hoc 3-star mask in lib/admin/events.ts and delegates masking to role + maskPhone()
    expect(adminEventsSrc).not.toContain('`${cleanPhone.slice(0, 3)}***${cleanPhone.slice(-3)}`');
    expect(adminEventsSrc).toContain('import { maskPhone } from "@/lib/checkin/service"');
    expect(statsRouteSrc).toContain('maskPhones: ctx.role === "RECEPTIONIST"');
    expect(maskPhone("0901234899")).toBe("090****899");

    // BT-62: ticketVersion is rendered in a separated pill instead of gluing v3 onto ticketCode
    expect(regListSrc).toContain("Lần cấp v{item.ticketVersion}");
    expect(regListSrc).toContain("Vé đã được cấp lại (lần cấp thứ ${item.ticketVersion})");
  });

  it("BT-42 & BT-43 & BT-44 & BT-67 & BT-74 & BT-76 & BT-78: Super Admin & Profile clarity and layout fixes", () => {
    const superSrc = readSource("components", "super", "super-console.tsx");
    const opsCompSrc = readSource("components", "super", "ops-compliance-sections.tsx");
    const plansAccountsSrc = readSource("components", "super", "plans-accounts-sections.tsx");
    const eventsSecSrc = readSource("components", "super", "events-section.tsx");
    const profileSrc = readSource("components", "auth", "profile-panel.tsx");

    // BT-42: dedicated "Tất cả cảnh báo vận hành" modal triggered by "Xem tất cả cảnh báo"
    expect(superSrc).toContain("setAllAlertsModalOpen(true)");
    expect(superSrc).toContain("Tất cả cảnh báo vận hành");

    // BT-43 & BT-44: unified navigation labels & breadcrumb trail
    expect(superSrc).toContain('aria-label="Breadcrumb"');
    expect(superSrc).toContain('label: "Giám sát vận hành"');
    expect(superSrc).toContain("Người dùng theo tổ chức");
    expect(superSrc).toContain("Danh sách tổ chức ({total})");

    // BT-67: disambiguated temp lock card, zero-count loading message, per-device session revoke labels
    expect(superSrc).toContain("Khoá tạm (sai MK)");
    expect(superSrc).not.toContain(">Đang khoá tạm<");
    expect(plansAccountsSrc).toContain("Đang tải danh sách tài khoản…");
    expect(plansAccountsSrc).not.toContain("Đang tải {total} tài khoản…");
    expect(profileSrc).toContain("Đăng xuất thiết bị #${idx + 1}");
    expect(profileSrc).not.toContain('"Đăng xuất khỏi thiết bị này"');

    // BT-74: quick help modal states 6 setting groups matching Tab 5
    expect(superSrc).toContain("Cấu hình (6 nhóm)");
    expect(superSrc).not.toContain("Cấu hình (4 nhóm)");

    // BT-76: abnormal login IP badge wraps cleanly without overflow
    expect(opsCompSrc).toContain("flex-wrap items-start justify-between gap-2");
    expect(opsCompSrc).toContain("inline-flex max-w-full break-words px-1.5 py-0.5 rounded bg-rose-700");

    // BT-78: nowrap headers/stats and clean word wrapping on tenant names
    expect(eventsSecSrc).toContain("whitespace-nowrap\">Đăng ký / Đã đến");
    expect(eventsSecSrc).toContain("Sức chứa: {ev.capacity");
    expect(eventsSecSrc).toContain("whitespace-nowrap");
    expect(superSrc).toContain("whitespace-nowrap shrink-0");
    expect(superSrc).toContain("break-words max-w-[240px]");
  });

  it("BT-77 & S4 rules: no placeholder 'Gia hạn gói nhé' hardcoded in source and decisions logged", () => {
    const decisionsSrc = readSource("DECISIONS-LOG.md");
    const commsSrc = readSource("components", "super", "comms-breakglass-sections.tsx");

    expect(commsSrc).not.toContain("Gia hạn gói nhé");
    expect(decisionsSrc).toContain("## 18. Quyết định chốt tại GÓI S4");
    expect(decisionsSrc).toContain("BT-61");
    expect(decisionsSrc).toContain("BT-62");
    expect(decisionsSrc).toContain("BT-77");
  });
});
