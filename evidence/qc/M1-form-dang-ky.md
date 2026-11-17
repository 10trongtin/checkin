# BÁO CÁO RÀ MÀN M1 — Form đăng ký công khai (`/e/mau-picity-sky-park`)

- Ngày rà: 2026-11-17 08:14–08:29 (+07). Môi trường: Staging https://checkin-one-beta.vercel.app.
- Người rà: skill ra-soat-man-hinh (browser task, không đăng nhập, không sửa mã; chỉ dùng dữ liệu test).
- Sự kiện mẫu: "[MẪU] Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park", Thứ Năm 10/12/2026 20:26, Trung tâm Hội nghị White Palace, 194 Hoàng Văn Thụ, Phú Nhuận, TP.HCM.
- Commit đang chạy: không thấy được ở footer/trang.
- Hạn chế: không đặt được viewport đúng 1440px/390px; đã kiểm ở 1919px, 1082px và mô phỏng ~361px bằng zoom 300% (không tràn ngang).

## Ghi nhận trước khi kiểm

- Form đang mở, đếm ngược 23 ngày. Màn công khai không in chữ OPEN/APPROVAL/INVITE_ONLY; vì gửi xong cấp vé ngay nên suy luận chế độ OPEN, trạng thái REGISTERED.
- Khung giờ: không bật/không hiện. Người đi cùng: không bật/không hiện (không có `plannedGuestCount` 0–10).
- Sàn: Sàn Nam Long, Sàn Đất Xanh, Sàn Khải Hoàn, Khách Tự Do / Khách Mời Pi Group.
- Loại người tự đăng ký: chỉ "Sale" (không VIP, không Nhân sự). Ghi chú vòng trước nói `attendeeTypes` rỗng — nay đã có Sale, coi như đã khác.
- Logo đầu trang là logo VNExpress — **đã biết: do user cố tình đặt để thử tính năng đổi thương hiệu (16/11), KHÔNG phải lỗi.**

## Bảng kết quả

| Ca | Kết quả | Ghi chú |
|---|---|---|
| M1-01 | ❌ | 1 cột, nhãn trên ô nhập, ô ~48px, không tràn ngang. Nhưng đầu trang KHÔNG có ảnh bìa (chỉ nền màu trơn + logo) và không hiển thị số chỗ còn → BT-05. |
| M1-02 | ❌ | Thứ tự trường khớp, nhưng Loại người + Ảnh nằm trong mục "Thêm thông tin" thu gọn mặc định, không hiện ngay theo thứ tự; không có khung giờ/số người đi cùng/trường tuỳ biến để đối chiếu; nút gửi là "Đăng ký ngay" → BT-03. |
| M1-03 | ✅ | Dropdown Sàn bắt đầu bằng "— Chọn sàn —", không chọn sẵn sàn nào. |
| M1-04 | ✅ (có lưu ý) | Loại người là trường riêng, không nằm trong dropdown Sàn; chỉ có "Sale", không VIP/Nhân sự. Lưu ý BT-10: nút "Sale" hiện chấm xanh như đã chọn nhưng `checked=false`; gửi rỗng không báo lỗi bắt buộc loại người. |
| M1-05 | ❌ | Nhãn "Thêm thông tin (loại khách, ảnh đại diện…)" khớp nội dung mở ra, nhưng KHÔNG có `plannedGuestCount` 0–10 và không có trường tuỳ biến nào → BT-06. |
| M1-06 | ❌ | Chỉ có 1 ô đồng ý duy nhất thay vì 3 ô riêng từng mục đích → BT-04 (FAIL nghiệm thu §15, xem dưới). Phần đúng: ô không tích sẵn; bỏ tick thì nút khoá + dòng "Tick vào ô đồng ý để gửi đăng ký" ngay dưới nút. |
| M1-07 | ✅ | Gửi rỗng hiện lỗi tiếng Việt ngay dưới từng trường, không tạo đăng ký. |
| M1-08 | ✅ | SĐT 9 số (091200012) → lỗi "Số điện thoại chưa đúng định dạng 10 số (ví dụ: 0901234567)", không submit. |
| M1-09 | ✅ | SĐT "+84 912 000 124" được chấp nhận, tạo vé PCT-MAU-ZY46FH; gửi lại 0912000124 ra màn trùng SĐT → xác nhận đã lưu chuẩn hoá về 0912000124. |
| M1-10 | ❌ (chữ) | Email "khonghople" bị chặn, lỗi hiện ngay tại trường, nhưng câu chữ là "Vui lòng nhập địa chỉ email hợp lệ để nhận thiệp mời" thay vì "Email chưa đúng định dạng" → BT-07. |
| M1-11 | ✅ | Tên `<script>alert(1)</script>` không chạy alert; tạo vé PCT-MAU-M93A3W, tên hiển thị đã loại bỏ thẻ script, chỉ còn "alert(1)". |
| M1-12 | ✅ | Tên `"><img src=x onerror=alert(1)>` không chạy alert; tạo vé PCT-MAU-3ZZQPQ, tên hiển thị chỉ còn `"> ` (thẻ img đã bị loại bỏ). |
| M1-13 | ✅ | Đăng ký hợp lệ → màn "Đăng ký thành công!" ngay trong phiên, ticketCode PCT-MAU-ZQW7BE, mở được `/t/PCT-MAU-ZQW7BE` (hiện thiệp, ảnh đại diện đã upload, mã QR). Không yêu cầu tài khoản/OTP. |
| M1-14 | ✅ | Bấm đôi nút gửi → chỉ 1 vé PCT-MAU-M598CZ (0912000127); lúc gửi nút hiện "Đang xử lý đăng ký…" và bị khoá. Lưu ý: lần bấm đôi đầu tiên (08:20) bị chặn bởi rate-limit "Bạn đã gửi quá 5 lượt đăng ký trong 10 phút từ địa chỉ mạng này" (đúng §6.4), phải chờ 7 phút thử lại mới tạo vé. |
| M1-15 | ❌ (nhãn nút; hành vi đúng) | Gửi lại SĐT 0912000123 → màn riêng "Số điện thoại này đã đăng ký cho sự kiện", tên che "Nguyễn T** T***", không lộ full tên/email, không tạo vé mới ("Tải thiệp về" dẫn về đúng vé gốc PCT-MAU-ZQW7BE). Nhưng nút là "Tải thiệp về" / "Gửi qua Email" → BT-08. |
| M1-16 | ✅ | Upload avatar-hop-le.png hợp lệ → nhận, hiện xem trước + nút "Xoá ảnh". |
| M1-17 | ✅ | Upload avatar-gia-anh.png (text, đuôi .png) → từ chối rõ ràng "Định dạng file không được hỗ trợ. Vui lòng tải file ảnh JPG, PNG hoặc WebP.", các trường giữ nguyên, không tạo đăng ký (0912000128). |
| M1-18 | ✅ | Upload avatar-qua-5mb.png (> 5 MB) → từ chối ngay dưới trường ảnh "Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.", các trường giữ nguyên. |
| M1-19 | ❌ | Không có "zalo"/"zns"/"mailto". Nhưng có từ kỹ thuật ở phần giới thiệu/FAQ: "vé QR", "màn hình chào LCD", "duyệt khung giờ", "mã QR" → BT-09. |
| M1-20 | ✅ | Nút cuộn đầu trang "Điền thông tin đăng ký ↓", khác tên nút gửi form "Đăng ký ngay". |

## Đăng ký test đã tạo (dữ liệu test, dùng tiếp cho M3/M4/M5/M8)

- Vé chính: **PCT-MAU-ZQW7BE** — Nguyễn Thị Test, 0912000123, test0912000123@example.com, Sàn Nam Long, Sale, có ảnh đại diện; REGISTERED (suy luận).
- PCT-MAU-ZY46FH (0912000124, từ +84) · PCT-MAU-M93A3W (0912000125, tên XSS script) · PCT-MAU-3ZZQPQ (0912000126, tên XSS img) · PCT-MAU-M598CZ (0912000127, bấm đôi). SĐT 0912000128 không tạo đăng ký (ảnh giả bị chặn).
- 2 vé tên XSS (M93A3W, 3ZZQPQ) dùng tiếp để kiểm escape trên LCD (M5) và Admin (M8).

## Điểm lệch — BT-03..BT-13 (đánh số nối tiếp BT-01/BT-02 của M2)

- **BT-03** (M1-02): Nút gửi là "Đăng ký ngay" thay vì "Đăng ký & Nhận thiệp mời" (§6.2: nhãn mặc định, Admin sửa được). Cần xác nhận: Admin đã đổi nhãn hay code mặc định sai — nếu Admin đổi thì không phải lỗi.
- **BT-04** (M1-06) — **NẶNG NHẤT**: Chỉ 1 ô đồng ý chung thay vì 3 ô riêng từng mục đích (EVENT_PROCESSING bắt buộc / LCD_DISPLAY tuỳ chọn / MARKETING tuỳ chọn). §25.9: "form thiếu ô đồng ý hoặc gộp 3 mục đích làm 1 ô là **FAIL nghiệm thu (§15)**". Hậu quả: không thu được sự đồng ý phân biệt theo từng mục đích; khách không thể từ chối từng mục đích; bằng chứng đồng ý (§25.11) không đủ 3 dòng. Khung pháp lý: Luật 91/2025/QH15 + NĐ 356/2025/NĐ-CP.
- **BT-05** (M1-01): Đầu trang không có ảnh bìa, không hiển thị số chỗ còn. Chưa rõ do sự kiện mẫu không cấu hình hay màn không hiển thị — cần đối chiếu cấu hình sự kiện mẫu ở M7/M8 (đã tải ảnh bìa? đã bật hiển thị sức chứa?). §6.2: ảnh bìa "nếu Admin có tải", số chỗ "nếu Admin bật hiển thị".
- **BT-06** (M1-05): Không có khung giờ và không có số người đi cùng. Sự kiện mẫu thuộc preset tham quan nhà mẫu (§25.1: có khung giờ + người đi cùng) nhưng form không hiện. Cần đối chiếu cấu hình sự kiện mẫu ở M7/M8: chế độ đăng ký, khung giờ, người đi cùng đang bật hay tắt.
- **BT-07** (M1-10): Câu lỗi email khác chữ trong spec ("Vui lòng nhập địa chỉ email hợp lệ để nhận thiệp mời" thay vì "Email chưa đúng định dạng"). Lưu ý: §6.2 ghi các câu lỗi sau chữ "ví dụ:" nên có thể chấp nhận — chủ dự án quyết có cần khớp nguyên văn không. Mức nhẹ.
- **BT-08** (M1-15): Nhãn nút màn trùng SĐT là "Tải thiệp về" / "Gửi qua Email" thay vì "Xem thiệp của tôi" / "Gửi lại thiệp qua Email" (§6.5 ghi tên nút, không có chữ "ví dụ"). Hành vi đúng.
- **BT-09** (M1-19): Từ kỹ thuật trên màn (phần giới thiệu/FAQ): "màn hình chào LCD", "duyệt khung giờ" là từ nội bộ rõ ràng; "vé QR"/"mã QR" ở mức ranh giới (vé của khách đúng là mã QR). §18.2.
- **BT-10** (M1-04): Nút "Sale" hiện chấm xanh như đã chọn nhưng `checked=false`; gửi rỗng không báo lỗi bắt buộc loại người. Chưa rõ loại người có bị mặc định ngầm hay không bắt buộc — cần dev xác nhận (§6.1: loại người là bắt buộc).
- **BT-11** (nhỏ): Lỗi validation dưới trường không tự xoá khi người dùng sửa trường, chỉ xoá khi gửi lại.
- **BT-12** (nhỏ): Thông báo lỗi file ở đầu form (xa trường ảnh), không tự xoá sau khi xoá ảnh lỗi hoặc chọn ảnh hợp lệ; xem trước lỗi + nút "Xoá ảnh" vẫn còn sau khi từ chối.
- **BT-13** (nhỏ): Ảnh thiệp trên màn thành công tải chậm, lúc chụp còn khung tối; trên trang `/t/` ảnh hiển thị bình thường. Có thể là tải chậm nhất thời — kiểm lại ở M3.

## Chưa rà

- 1440px và 390px đúng kích thước thật (hạn chế trình duyệt của task).
- Trạng thái/chế độ đăng ký dạng chữ (OPEN/APPROVAL/INVITE_ONLY) và trạng thái đăng ký dạng chữ (REGISTERED/PENDING_APPROVAL): không in trên trang công khai.
- Khung giờ + số người đi cùng + trường tuỳ biến: không xuất hiện nên chưa đối chiếu được thứ tự đầy đủ; cần sự kiện mẫu bật các tính năng này để kiểm lại (xem BT-06).
- Nút "Gửi qua Email" trên màn trùng SĐT: chưa bấm thử nên chưa xác nhận email gửi lại có đi thật không.
- Số chỗ còn: chưa xác nhận là cấu hình tắt hay màn thiếu (xem BT-05).
- Hành vi khoá nút theo từng mục đích đồng ý bắt buộc: không kiểm được vì chỉ có 1 ô (xem BT-04).
