import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Chính sách quyền riêng tư | Picity Check-in",
  description: "Thông tin thu thập, sử dụng và bảo vệ dữ liệu cá nhân khi đăng ký tham dự sự kiện.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-800">
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-5">
        <div className="border-b border-slate-100 pb-4">
          <h1 className="text-xl font-bold text-slate-900">Chính sách quyền riêng tư</h1>
          <p className="mt-1 text-xs text-slate-500">
            Áp dụng cho hoạt động đăng ký tham dự sự kiện, cấp thiệp mời QR và đón tiếp tại quầy.
          </p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="font-bold text-slate-900">1. Dữ liệu thu thập</h2>
          <p>
            Ban tổ chức chỉ thu thập các thông tin bạn chủ động nhập trên biểu mẫu đăng ký (họ tên,
            số điện thoại, email, Sàn phân phối, ảnh đại diện nếu tải lên và các thông tin bổ sung
            theo yêu cầu của từng sự kiện).
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="font-bold text-slate-900">2. Mục đích sử dụng</h2>
          <p>
            Thông tin được dùng để xác nhận đăng ký, phát hành và gửi thiệp mời có mã QR qua email,
            làm thủ tục check-in tại sự kiện và phục vụ công tác thống kê, chăm sóc khách tham dự
            của Ban tổ chức.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="font-bold text-slate-900">3. Lưu trữ và quyền của bạn</h2>
          <p>
            Dữ liệu được lưu trữ an toàn và chỉ Ban tổ chức sự kiện cùng nhân sự được phân quyền mới
            được phép truy cập. Bạn có quyền yêu cầu xem lại, chỉnh sửa hoặc xoá dữ liệu cá nhân bất
            kỳ lúc nào bằng cách liên hệ trực tiếp Ban tổ chức sự kiện.
          </p>
        </section>

        <div className="pt-2 border-t border-slate-100">
          <Link
            href="/"
            className="inline-flex items-center text-xs font-bold hover:underline"
            style={{ color: "#0A2969" }}
          >
            ← Quay lại trang chính
          </Link>
        </div>
      </div>
    </main>
  );
}
