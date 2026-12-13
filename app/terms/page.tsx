import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_TERMS_VERSION } from "@/lib/legal";

// Điều khoản sử dụng dịch vụ SaaS (§4.3).

export const metadata: Metadata = {
  title: "Điều khoản sử dụng | Check-in sự kiện",
  description: "Điều khoản sử dụng dịch vụ Check-in sự kiện dành cho đơn vị tổ chức sự kiện.",
};

export default function TermsPage() {
  return (
    <main
      className="min-h-screen bg-slate-50 px-4 py-10 text-slate-800"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 shadow-xs space-y-6">
        <div className="border-b border-slate-200 pb-5 space-y-2">
          <div
            className="inline-block rounded-full px-3 py-1 text-[11px] font-bold tracking-wider text-white"
            style={{ backgroundColor: "#0A2969" }}
          >
            Thỏa thuận dịch vụ
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Điều khoản sử dụng dịch vụ
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Áp dụng cho tổ chức, doanh nghiệp đăng ký sử dụng nền tảng quản lý sự kiện và check-in
            Check-in sự kiện.
          </p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">1. Phạm vi cung cấp dịch vụ</h2>
          <p>
            Check-in sự kiện cung cấp hạ tầng tạo trang đăng ký sự kiện, phát hành thiệp mời QR, quét
            vé tại cổng và thống kê tham dự theo hạn mức của từng bậc sử dụng.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">2. Dùng thử và chuyển bậc dịch vụ</h2>
          <p>
            Tài khoản dùng thử miễn phí không yêu cầu thẻ thanh toán và không tự động trừ tiền. Khi
            kết thúc thời gian dùng thử mà chưa thanh toán, tài khoản tự động chuyển về bậc Miễn phí
            với toàn bộ dữ liệu được giữ nguyên.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">3. Trách nhiệm về dữ liệu khách mời</h2>
          <p>
            Đơn vị tổ chức sự kiện là bên kiểm soát dữ liệu đối với thông tin khách tham dự do mình
            thu thập và chịu trách nhiệm bảo đảm tuân thủ pháp luật bảo vệ dữ liệu cá nhân hiện hành.
          </p>
        </section>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>Phiên bản {DEFAULT_TERMS_VERSION}</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="underline hover:text-slate-800">
              Xem Chính sách quyền riêng tư
            </Link>
            <Link href="/trial" className="font-semibold text-blue-900 hover:underline">
              Về trang đăng ký thử
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
