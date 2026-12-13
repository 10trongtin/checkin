import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_PRIVACY_VERSION } from "@/lib/legal";

// Chính sách quyền riêng tư (§25.9, §22 mục 5, F.7).
// Không hiển thị chữ "bản nháp" hay "chờ pháp chế duyệt" ra giao diện công khai của khách tham dự.

export const metadata: Metadata = {
  title: "Chính sách quyền riêng tư | Check-in sự kiện",
  description:
    "Chính sách bảo vệ và xử lý dữ liệu cá nhân áp dụng cho người đăng ký và tham dự sự kiện theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-800">
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 shadow-xs space-y-6">
        <div className="border-b border-slate-200 pb-5 space-y-2">
          <div
            className="inline-block rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white"
            style={{ backgroundColor: "#0A2969" }}
          >
            Bảo vệ dữ liệu cá nhân
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Chính sách quyền riêng tư
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Chính sách này giải thích rõ cách thức thu thập, sử dụng, lưu trữ và bảo vệ dữ liệu cá
            nhân của Quý khách khi đăng ký trực tuyến, đăng ký tại quầy lễ tân, nhận thiệp mời QR và
            check-in tham dự sự kiện.
          </p>
        </div>

        {/* 1. Đơn vị kiểm soát dữ liệu */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            1. Đơn vị kiểm soát dữ liệu cá nhân
          </h2>
          <p>
            Đơn vị tổ chức sự kiện (Ban tổ chức sự kiện được nêu tên trên trang giới thiệu và thiệp
            mời của từng sự kiện) là <strong>Bên Kiểm soát dữ liệu cá nhân</strong> đối với thông
            tin của người đăng ký tham dự sự kiện đó. Thông tin liên hệ và đường dây nóng (Hotline)
            của Ban tổ chức được niêm yết công khai ở phần chân trang của từng sự kiện và trên email
            thiệp mời.
          </p>
        </section>

        {/* 2. Dữ liệu cá nhân thu thập */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            2. Các dữ liệu cá nhân được thu thập
          </h2>
          <p>
            Hệ thống chỉ thu thập những thông tin cần thiết do Quý khách chủ động cung cấp khi đăng
            ký hoặc đối chiếu tại quầy đón tiếp, bao gồm:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-700">
            <li>
              <strong>Thông tin định danh và liên hệ:</strong> Họ và tên, Số điện thoại, Địa chỉ
              Email.
            </li>
            <li>
              <strong>Thông tin tham dự sự kiện:</strong> Sàn / Đại lý phân phối đồng hành, Loại
              khách tham dự, Khung giờ tham quan (nếu sự kiện chia ca), Số người đi cùng dự kiến và
              các thông tin bổ sung theo cấu hình riêng của từng sự kiện (như Mã chuyên viên kinh
              doanh hoặc ghi chú).
            </li>
            <li>
              <strong>Hình ảnh cá nhân (không bắt buộc):</strong> Ảnh đại diện do Quý khách tự
              nguyện tải lên để phục vụ nhận diện và chào đón tại sảnh sự kiện.
            </li>
            <li>
              <strong>Dữ liệu kỹ thuật và bằng chứng đồng ý:</strong> Địa chỉ IP, thông tin trình
              duyệt/thiết bị (User-Agent), thời điểm xác nhận đồng ý, phiên bản văn bản chính sách,
              mã vé QR và thời điểm check-in thực tế tại sự kiện.
            </li>
          </ul>
        </section>

        {/* 3. Từng mục đích xử lý dữ liệu */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            3. Mục đích xử lý dữ liệu cá nhân
          </h2>
          <p>Dữ liệu cá nhân của Quý khách được xử lý cho các mục đích cụ thể sau đây:</p>
          <ul className="list-disc pl-5 space-y-1 text-slate-700">
            <li>
              <strong>Tiếp nhận đăng ký và cấp vé:</strong> Kiểm tra tính hợp lệ, đối chiếu danh
              sách khách mời hoặc phê duyệt đăng ký, khởi tạo mã vé điện tử QR duy nhất và thiệp
              mời tham dự.
            </li>
            <li>
              <strong>Gửi thiệp mời và thông báo sự kiện:</strong> Gửi email đính kèm thiệp mời QR,
              gửi email nhắc lịch tự động trước giờ mở cửa sự kiện và thư cảm ơn sau sự kiện.
            </li>
            <li>
              <strong>Đón tiếp, check-in và hiển thị màn hình chào (LCD):</strong> Quét mã QR hoặc
              tra cứu xác thực tại quầy lễ tân; hiển thị lời chào mừng kèm họ tên, Sàn phân phối và
              ảnh đại diện trên màn hình chào đón tại sảnh sự kiện (trường hợp Quý khách có tải ảnh
              đại diện lên; nếu không tải ảnh, màn hình chỉ hiển thị chữ cái viết tắt tên).
            </li>
            <li>
              <strong>Thống kê vận hành và chăm sóc sau sự kiện:</strong> Tổng hợp số liệu tham dự
              theo Sàn phân phối, khung giờ và hỗ trợ giải quyết các yêu cầu phát sinh của người
              tham dự.
            </li>
          </ul>
        </section>

        {/* 4. Cơ sở pháp lý */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">4. Cơ sở pháp lý áp dụng</h2>
          <p>
            Việc thu thập và xử lý dữ liệu cá nhân tuân thủ quy định của{" "}
            <strong>Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15</strong> và{" "}
            <strong>Nghị định số 356/2025/NĐ-CP</strong> quy định chi tiết một số điều của Luật Bảo
            vệ dữ liệu cá nhân (thay thế Nghị định 13/2023/NĐ-CP từ ngày 01/01/2026). Cơ sở pháp lý
            trực tiếp là sự đồng ý tự nguyện, rõ ràng, không đánh dấu sẵn của Quý khách khi tích chọn
            ô xác nhận đồng ý trên biểu mẫu đăng ký hoặc tại quầy lễ tân.
          </p>
        </section>

        {/* 5. Xử lý bởi BTC + Đơn vị vận hành nền tảng */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            5. Các bên tham gia xử lý: Ban tổ chức sự kiện và Đơn vị vận hành nền tảng
          </h2>
          <p>
            Dữ liệu đăng ký được xử lý trực tiếp bởi <strong>Ban tổ chức sự kiện</strong> (Quản trị
            viên, bộ phận vận hành sự kiện và nhân sự lễ tân được phân quyền theo từng sự kiện) và{" "}
            <strong>Đơn vị vận hành nền tảng kỹ thuật</strong>.
          </p>
          <p>
            Để duy trì hoạt động ổn định, bảo đảm an toàn hệ thống và hỗ trợ xử lý sự cố kỹ thuật
            theo yêu cầu của Ban tổ chức, quản trị viên cấp cao (Super Admin) của Đơn vị vận hành
            nền tảng có thể truy cập dữ liệu đăng ký trong phạm vi công việc cần thiết. Mọi thao tác
            truy cập, tra cứu hoặc hỗ trợ kỹ thuật trên hệ thống đều được ghi nhận tự động vào nhật
            ký kiểm toán (Audit Log) không thể chỉnh sửa hay xoá bỏ.
          </p>
        </section>

        {/* 6. Thời hạn lưu giữ và cách thức xoá dữ liệu */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            6. Thời hạn lưu giữ và cách thức xoá dữ liệu
          </h2>
          <p>
            Dữ liệu cá nhân của người tham dự được lưu trữ từ thời điểm đăng ký cho đến khi hoàn tất
            công tác tổ chức, đối soát báo cáo sau sự kiện và hết thời hạn lưu trữ theo quy định nội
            bộ của Ban tổ chức hoặc cho đến khi có yêu cầu xoá dữ liệu hợp lệ từ Quý khách.
          </p>
          <p>
            Khi thực hiện xoá dữ liệu theo yêu cầu hoặc khi kết thúc thời hạn lưu giữ, hệ thống sẽ
            xoá vĩnh viễn không thể khôi phục hồ sơ đăng ký (họ tên, số điện thoại, email, thông tin
            bổ sung) cũng như xoá toàn bộ tệp ảnh đại diện và ảnh thiệp mời trên kho lưu trữ đám
            mây. Riêng bản ghi bằng chứng lịch sử đồng ý/rút đồng ý được giữ ở dạng tối thiểu đã gỡ
            bỏ liên kết tới thông tin định danh cá nhân nhằm phục vụ nghĩa vụ chứng minh tuân thủ
            pháp luật.
          </p>
        </section>

        {/* 7. Quyền của người tham dự và cách thức thực hiện */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            7. Quyền của người tham dự và cách thức thực hiện
          </h2>
          <p>
            Theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15, Quý khách có đầy đủ các quyền của chủ
            thể dữ liệu, bao gồm:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-700">
            <li>
              <strong>Quyền được biết và quyền truy cập:</strong> Xem lại thông tin đăng ký, trạng
              thái vé QR và nội dung chính sách quyền riêng tư đang áp dụng.
            </li>
            <li>
              <strong>Quyền chỉnh sửa dữ liệu:</strong> Yêu cầu Ban tổ chức hoặc quầy lễ tân cập
              nhật, đính chính họ tên, email, Sàn phân phối hoặc số người đi cùng khi có sai sót.
            </li>
            <li>
              <strong>Quyền rút lại sự đồng ý và quyền yêu cầu xoá dữ liệu:</strong> Quý khách có
              quyền rút lại sự đồng ý hoặc yêu cầu xoá dữ liệu cá nhân bất kỳ lúc nào. Việc rút lại
              sự đồng ý không làm ảnh hưởng đến tính hợp pháp của việc xử lý dữ liệu đã thực hiện
              trước khi rút lại, nhưng sẽ dẫn đến việc huỷ vé tham dự và xoá hồ sơ đăng ký của sự
              kiện đó.
            </li>
            <li>
              <strong>Quyền hạn chế xử lý, phản đối xử lý và khiếu nại:</strong> Theo trình tự quy
              định của pháp luật Việt Nam.
            </li>
          </ul>
          <p>
            <strong>Cách thức thực hiện quyền:</strong> Quý khách liên hệ trực tiếp với Ban tổ chức
            qua số Hotline/Email hiển thị ở chân trang sự kiện, trong email thiệp mời hoặc thông báo
            trực tiếp cho nhân sự tại quầy lễ tân sự kiện để được tiếp nhận và thực hiện ngay trên
            hệ thống.
          </p>
        </section>

        {/* 8. Chia sẻ dữ liệu với ai */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            8. Phạm vi chia sẻ và chuyển giao dữ liệu
          </h2>
          <p>
            Ban tổ chức cam kết <strong>không bán, trao đổi hoặc chia sẻ trái phép</strong> dữ liệu
            cá nhân của Quý khách cho bất kỳ bên thứ ba nào vì mục đích thương mại độc lập. Dữ liệu
            chỉ được truy cập hoặc chuyển giao trong các phạm vi sau:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-700">
            <li>
              Bộ phận chuyên môn của Ban tổ chức sự kiện và Sàn / Đại lý phân phối mà Quý khách đã
              lựa chọn khi đăng ký để phối hợp đón tiếp.
            </li>
            <li>
              Đơn vị vận hành nền tảng kỹ thuật, hạ tầng cơ sở dữ liệu, lưu trữ tệp và dịch vụ gửi
              email giao dịch phục vụ trực tiếp cho việc phát hành thiệp mời.
            </li>
            <li>
              Hệ thống quản trị khách hàng hoặc bảng tính đối soát nội bộ của Ban tổ chức (khi Ban
              tổ chức chủ động bật tính năng đẩy dữ liệu tích hợp bảo mật có chữ ký số).
            </li>
            <li>Cơ quan nhà nước có thẩm quyền khi có yêu cầu pháp lý hợp lệ bằng văn bản.</li>
          </ul>
        </section>

        {/* 9. Biện pháp bảo mật */}
        <section className="space-y-2 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            9. Biện pháp bảo mật và an toàn dữ liệu
          </h2>
          <p>
            Hệ thống áp dụng đồng bộ các biện pháp kỹ thuật và tổ chức để bảo vệ dữ liệu cá nhân
            khỏi việc truy cập, tiết lộ hoặc phá huỷ trái phép:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-700">
            <li>
              Toàn bộ kết nối truyền tải dữ liệu được mã hoá qua giao thức an toàn HTTPS/TLS; mật
              khẩu và khoá kết nối tích hợp được mã hoá chuẩn AES-256-GCM.
            </li>
            <li>
              Cách ly dữ liệu nghiêm ngặt theo từng đơn vị tổ chức (Multi-tenant Isolation) kết hợp
              phân quyền theo vai trò: nhân sự lễ tân tại quầy chỉ nhìn thấy số điện thoại đã được
              che bớt ký tự, không hiển thị số điện thoại hoặc email trên ảnh thiệp mời PNG.
            </li>
            <li>
              Tệp ảnh đại diện và thiệp mời được lưu trữ trong kho riêng tư (Private Storage), mã QR
              trên vé được ký số chống giả mạo HMAC-SHA256 và mọi hành động nhạy cảm đều được lưu
              vết kiểm toán.
            </li>
          </ul>
        </section>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            Phiên bản {DEFAULT_PRIVACY_VERSION} · Áp dụng theo Luật Bảo vệ dữ liệu cá nhân số
            91/2025/QH15 &amp; NĐ 356/2025/NĐ-CP
          </span>
          <Link
            href="/"
            className="inline-flex items-center font-bold hover:underline"
            style={{ color: "#0A2969" }}
          >
            ← Quay lại trang chính
          </Link>
        </div>
      </div>
    </main>
  );
}
