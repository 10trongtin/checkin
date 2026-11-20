import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listTenantsWithStats } from "@/lib/super/tenants";

describe("Gọn UI Quản lý khách thuê P0 (A1–A12, B2, B3)", () => {
  it("kiểm tra cấu trúc P0 trong super-console.tsx và trang chi tiết tenant", () => {
    const consoleSrc = fs.readFileSync(
      path.join(process.cwd(), "components/super/super-console.tsx"),
      "utf8"
    );
    const detailSrc = fs.readFileSync(
      path.join(process.cwd(), "app/super/tenants/[id]/page.tsx"),
      "utf8"
    );

    // A1: 7 tiêu đề cột ngắn 1 dòng
    for (const col of [
      "TỔ CHỨC",
      "LIÊN HỆ",
      "GÓI",
      "MỨC DÙNG",
      "ĐK THÁNG",
      "TRẠNG THÁI",
      "THAO TÁC",
    ]) {
      expect(consoleSrc).toContain(col);
    }

    // A2: 3 chỉ số 1 dòng ngắn gọn
    expect(consoleSrc).toContain("SK {t.stats.openEvents}/{formatLimit(t.effectiveLimits.maxOpenEvents)}");
    expect(consoleSrc).toContain("User {t.stats.usersActive}/{formatLimit(t.effectiveLimits.maxUsers)}");
    expect(consoleSrc).toContain(
      "Domain {t.stats.customDomainsCount}/{formatLimit(t.effectiveLimits.maxCustomDomainsPerEvent)}"
    );

    // A3: cắt ngắn ellipsis tên 2 dòng + slug 1 dòng
    expect(consoleSrc).toContain("line-clamp-2");
    expect(consoleSrc).toContain("truncate max-w-[220px]");

    // A4: nút thao tác dạng icon có tooltip + aria-label
    for (const label of [
      'title="Chi tiết"',
      'title="Gửi lại mời"',
      'title="Flags"',
      'title="Đổi gói"',
      'title="Gia hạn thêm 7 ngày"',
      'title="Khoá"',
      'title="Mở lại"',
    ]) {
      expect(consoleSrc).toContain(label);
    }

    // A5 & A6: LIÊN HỆ trống 1 dấu "—" và ĐK THÁNG 1 dòng
    expect(consoleSrc).toContain("!hasAnyContact ?");
    expect(consoleSrc).toContain("Tổng {t.stats.registrationsTotal}");

    // A7 & A9: tiêu đề breadcrumb gọn + giữ tiêu đề section 2 theo BT-70 (§10.8) + đưa nút Tạo khách thuê vào thanh lọc
    expect(consoleSrc).toContain("Khách thuê — Danh sách tổ chức");
    expect(consoleSrc).toContain("2. Quản lý khách thuê");
    expect(consoleSrc).toContain('activeTab !== "tenants"');
    expect(consoleSrc).toContain('placeholder="Tìm tên, slug, SĐT, email…"');

    // A8, A10, A11, A12: 7 thẻ gọn có thẻ Sắp hết hạn + badge Sắp hết hạn + badge Chưa đặt MK
    expect(consoleSrc).toContain("lg:grid-cols-7");
    expect(consoleSrc).toContain("{summary.expiringTenants}");
    expect(consoleSrc).toContain("border-l-4 border-l-amber-400 bg-amber-50/35");
    expect(consoleSrc).toContain('t.expiryAlert.level === "EXPIRED" ? "Quá hạn" : "Sắp hết hạn"');
    expect(consoleSrc).toContain("Chưa đặt MK");

    // B2 & B3: trang chi tiết tenant
    expect(detailSrc).toContain("Chưa có tài khoản nội bộ");
    for (const label of ["Sự kiện OPEN", "ĐK tháng này", "Đã đến", "Email tháng", "Tài khoản"]) {
      expect(detailSrc).toContain(label);
    }
  });

  it("kiểm tra số liệu thực Dev DB: thẻ Sắp hết hạn khớp đúng tập lọc expiringSoon=true (A10, A11)", async () => {
    const allRes = await listTenantsWithStats({ page: 1, pageSize: 100 });
    const expRes = await listTenantsWithStats({ expiringSoon: true, page: 1, pageSize: 100 });

    expect(allRes.summary.expiringTenants).toBe(expRes.total);
    const picity = allRes.items.find((t) => t.slug === "picity-central-park");
    expect(picity).toBeDefined();
    expect(picity!.expiryAlert.level).not.toBe("NONE");
    expect(picity!.expiryAlert.daysRemaining).not.toBeNull();
    expect(picity!.expiryAlert.daysRemaining!).toBeLessThanOrEqual(30);
  });
});
