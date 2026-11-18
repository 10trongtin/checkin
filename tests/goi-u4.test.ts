import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { stripBracketPrefixes } from "@/components/admin/event-wizard";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

describe("GÓI U4 — Tinh chỉnh UI/UX Wizard 5 bước & Dashboard", () => {
  const wizardExampleBarSrc = readRepoFile("components/admin/wizard-example-bar.tsx");
  const wizardSrc = readRepoFile("components/admin/event-wizard.tsx");
  const step2Src = readRepoFile("components/admin/wizard-step2-setup.tsx");
  const step3Src = readRepoFile("components/admin/wizard-step3-templates.tsx");
  const customEditorSrc = readRepoFile("components/admin/custom-invitation-editor.tsx");
  const eventsDashboardSrc = readRepoFile("app/admin/events/page.tsx");

  it("U4.5 helper stripBracketPrefixes strips [TEST] / [MẪU] prefixes while keeping event name readable", () => {
    expect(stripBracketPrefixes("[TEST] Lễ mở bán Picity Sky Park")).toBe(
      "Lễ mở bán Picity Sky Park"
    );
    expect(stripBracketPrefixes("[MẪU] [VIP] Hội nghị khách hàng")).toBe(
      "Hội nghị khách hàng"
    );
    expect(stripBracketPrefixes("Sự kiện tham quan nhà mẫu [TEST]")).toBe(
      "Sự kiện tham quan nhà mẫu"
    );
    expect(stripBracketPrefixes("Lễ ra quân 2026")).toBe("Lễ ra quân 2026");
  });

  it("U4.1 shared chrome: sticky footers on steps 1–5, progress bar scroll fix, and example banner", () => {
    expect(wizardExampleBarSrc).toContain(
      "Đang dùng dữ liệu ví dụ — sửa lại thành thông tin thật trước khi mở đăng ký"
    );
    expect(wizardExampleBarSrc).toContain("Xoá dữ liệu ví dụ");
    expect(wizardExampleBarSrc).toContain("Ví dụ");

    expect(wizardSrc).toContain('data-testid="wizard-sticky-footer-step1"');
    expect(step2Src).toContain('data-testid="wizard-sticky-footer-step2"');
    expect(step3Src).toContain('data-testid="wizard-sticky-footer-step3"');
    expect(wizardSrc).toContain('data-testid="wizard-sticky-footer-step4"');
    expect(wizardSrc).toContain('data-testid="wizard-sticky-footer-step5"');

    // Progress bar uses non-truncated compact labels and scroll offset past sticky header
    expect(wizardSrc).toContain("scroll-mt-24");
    expect(wizardSrc).toContain("scrollIntoView");
    expect(wizardSrc).toContain('title: "Thông tin"');
    expect(wizardSrc).toContain('title: "Trường & Khách"');
    expect(wizardSrc).toContain('title: "Thiệp & Nhắc"');
    expect(wizardSrc).toContain('title: "Màn hình & Lễ tân"');
    expect(wizardSrc).toContain('title: "Kiểm tra & Mở"');
  });

  it("U4.2 Step 1: 1-row date range, upfront hotline, collapsible advanced options, and upload buttons", () => {
    expect(wizardSrc).toContain('data-testid="step1-more-options"');
    expect(wizardSrc).toContain("Thông tin thêm (tùy chọn)");
    expect(wizardSrc).toContain('handleWizardImageUpload("cover"');
    expect(wizardSrc).toContain('handleWizardImageUpload("hero"');
    expect(wizardSrc).toContain('handleWizardImageUpload("logo"');
    expect(wizardSrc).toContain("/api/uploads/avatar");
    expect(wizardSrc).toContain("json.avatarUrl || json.url");
  });

  it("U4.3 Step 2: shows disabled reason near top and footer, collapses empty invite preview into 1 line", () => {
    const blockerText =
      "Cần tải danh sách mời hoặc tick 'Nhập danh sách sau' để tiếp tục.";
    expect(step2Src).toContain(blockerText);
    expect(step2Src).toContain('data-testid="step2-invite-blocker-top"');
    expect(step2Src).toContain('data-testid="step2-footer-blocker"');
    expect(step2Src).toContain("Chưa có dữ liệu — tải file Excel để xem trước.");
    expect(step2Src).toContain('data-testid="step2-invites-empty-preview"');
    expect(step2Src).toContain('data-testid="step2-invites-summary-columns"');
    expect(step2Src).toContain("Dữ liệu hợp lệ");
    expect(step2Src).toContain("Cần xác nhận");
    expect(step2Src).toContain("Dữ liệu lỗi");
  });

  it("U4.4 Step 3: 4-col grid, style filters, large preview modal, custom CTA, neutral email badge, 160-char reminder", () => {
    expect(step3Src).toContain("lg:grid-cols-4");
    expect(step3Src).toContain('data-testid="step3-template-style-filters"');
    for (const cat of ["Tất cả", "Sang trọng", "Hiện đại", "Tối giản", "Lễ hội"]) {
      expect(step3Src).toContain(cat);
    }
    expect(step3Src).toContain('data-testid="step3-template-full-preview-modal"');
    expect(step3Src).toContain("Dùng thiệp do bạn tự thiết kế");
    expect(step3Src).toContain('data-testid="step3-custom-template-cta"');
    expect(step3Src).toContain("Nên gửi thử 1 email trước khi mở đăng ký");
    expect(step3Src).not.toContain("Chưa kiểm tra gửi email");
    expect(step3Src).toContain("maxLength={160}");
    expect(step3Src).toContain("/160");
    expect(step3Src).toContain('data-testid="step3-reminder-preset-select"');
    expect(step3Src).toContain("Mẫu lời nhắc");
    expect(step3Src).toContain('data-testid="step3-reminder-phone-preview"');
    expect(customEditorSrc).toContain("data.avatarUrl || data.url");
  });

  it("U4.5 Step 4 & U4.6 Step 5: welcome image modes, receptionist empty-state, and dry-run cluster", () => {
    expect(wizardSrc).toContain('data-testid="step4-welcome-image-section"');
    expect(wizardSrc).toContain("Dùng ảnh bìa sự kiện");
    expect(wizardSrc).toContain("Tải ảnh khác lên");
    expect(wizardSrc).toContain("Không dùng ảnh (chỉ chữ)");
    expect(wizardSrc).toContain('data-testid="step4-welcome-image-preview"');

    expect(wizardSrc).toContain('data-testid="step4-receptionist-empty"');
    expect(wizardSrc).toContain("Chưa có tài khoản lễ tân");
    expect(wizardSrc).toContain("Tạo tài khoản lễ tân");
    expect(wizardSrc).toContain("Tôi sẽ gán tài khoản lễ tân sau");

    expect(wizardSrc).toContain('data-testid="step5-primary-actions"');
    expect(wizardSrc).toContain(
      "Chạy thử 1 lượt để kiểm tra form đăng ký, email thiệp và quét vé hoạt động đúng — chỉ mất ~1 phút. Dữ liệu thử được đánh dấu riêng, không tính vào số liệu thật."
    );
  });

  it("U4.7 Events Dashboard: copy public link + toast and capacity progress bar", () => {
    expect(eventsDashboardSrc).toContain("capacity?: number | null;");
    expect(eventsDashboardSrc).toContain('data-testid={`copy-public-link-${ev.id}`}');
    expect(eventsDashboardSrc).toContain('"Đã sao chép link"');
    expect(eventsDashboardSrc).toContain('data-testid="events-copy-toast"');
    expect(eventsDashboardSrc).toContain('data-testid={`capacity-progress-${ev.id}`}');
    expect(eventsDashboardSrc).toContain("{ev.stats.registered}/{ev.capacity}");
  });

  it("Guard: Wizard U4 files do not use browser alert()", () => {
    for (const src of [wizardExampleBarSrc, wizardSrc, step2Src, step3Src]) {
      expect(src).not.toContain("alert(");
    }
    expect(eventsDashboardSrc).toContain('setCopiedToast("Đã sao chép link")');
  });
});
