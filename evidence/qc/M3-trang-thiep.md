# BÁO CÁO RÀ MÀN M3 — Trang thiệp (`/t/[ticketCode]`)

- Ngày rà: 2026-11-17 08:42–08:50 (+07). Môi trường: Staging https://checkin-one-beta.vercel.app.
- Người rà: skill ra-soat-man-hinh (browser task, không sửa mã; chỉ cấp lại đúng 1 vé test như giao).
- Viewport thực tế: 1920×945 (desktop). 390px chưa kiểm được (không đổi được viewport).

## Bảng kết quả

| Ca | Kết quả | Ghi chú |
|---|---|---|
| M3-01 | ✅ (phần lớn) | `/t/PCT-MAU-ZQW7BE` mở được sau khi check-in: đúng tên Nguyễn Thị Test, sự kiện, 20:26 • Thứ Năm 10/12/2026, địa điểm White Palace, 194 Hoàng Văn Thụ, Phường 9, Phú Nhuận, TP.HCM; mã vé PCT-MAU-ZQW7BE, loại Sale, Sàn Nam Long; banner "✓ Đã check-in thành công"; mã QR rõ, nền trắng. Có cả 2 nút: "Tải thiệp mời về máy (.PNG)" (đã thử, tải được file PNG 99 KB) và "Gửi lại thiệp qua Email" (chỉ xác nhận có mặt, không nhấn vì sẽ gửi email thật). Ảnh thiệp hiện ngay cả sau khi tải lại trang — **không tái hiện hiện tượng tải chậm/khung tối BT-13 của màn M1** (xem ghi chú BT-13 dưới). Lệch: avatar (xem "Đã giải thích" dưới) và không hiện giờ check-in → BT-24. |
| M3-02 | ✅ | Đăng nhập admin thành công; mở chi tiết vé PCT-MAU-M598CZ (Nguyễn Thị Test, 0912000127) và dùng "Cấp lại vé mới". Mã vé MỚI: **PCT-MAU-GBQ3C5** (danh sách admin hiện kèm nhãn "v2"). Mở `/t/PCT-MAU-M598CZ` (mã cũ) → 404 "Không tìm thấy trang yêu cầu" ✅. Mở `/t/PCT-MAU-GBQ3C5` (mã mới) → hiện thiệp mới đúng thông tin khách, QR rõ, không có banner check-in (đúng vì vé này chưa check-in) ✅. Lưu ý: không quan sát được UI hỏi gì khi cấp lại (lý do/xác nhận) — xem BT-23. |
| M3-03 | ✅ | `/t/PCT-MAU-ZQW7BF` (đổi 1 ký tự cuối) → 404 "Không tìm thấy trang yêu cầu", không hiện thiệp của người khác. |
| M3-04 | ⏳ | Không đổi được viewport xuống 390px. Ở desktop, bố cục cột đơn căn giữa, không tràn ngang hay thanh cuộn ngang (chỉ là quan sát desktop, không thay thế kiểm tra 390px). |

## Điểm lệch — BT-23, BT-24

- **BT-23** (M3-02): Nút "Cấp lại vé mới" — sau khi nhấn, tab mất kết nối điều khiển (không đọc/điều khiển tiếp được) cả 2 lần thử trên 2 tab khác nhau; phải bỏ tab kẹt và mở tab mới để kiểm tra kết quả. Việc cấp lại vẫn hoàn thành đúng 1 lần (mã mới + nhãn "v2", không bị cấp đôi). Chưa xác định được đây là lỗi trang (ví dụ hộp thoại xác nhận gốc của trình duyệt chặn trang) hay do tương tác với môi trường tự động — cần kiểm thêm bằng thao tác tay. Vì vậy nội dung hộp thoại xác nhận/lý do khi cấp lại cũng chưa quan sát được.
- **BT-24** (nhỏ, M3-01): Trang `/t/` của vé đã check-in chỉ hiện "✓ Đã check-in thành công", không hiện thời gian check-in 08:34:43 ngày 17/11/2026, dù thời gian này có trong danh sách admin. Lưu ý: spec không bắt buộc hiện giờ trên `/t/` (chỉ bắt buộc ở panel ALREADY_CHECKED_IN) — ghi nhận để chủ dự án quyết, mức nhẹ.

## Đã giải thích — KHÔNG phải lỗi

- **Avatar vòng tròn đỏ đặc (BT-M3-01 của task, huỷ):** avatar trên thiệp vé PCT-MAU-ZQW7BE là vòng tròn đỏ đặc, không hiện ảnh cũng không hiện initials. Đã kiểm file ảnh test dùng ở M1 (`avatar-hop-le.png`): đó là file PNG **1×1 pixel màu đỏ (RGBA 255,0,0,127)** — tạo nhanh chỉ để kiểm upload. Vòng tròn đỏ chính là ảnh 1×1 màu đỏ phóng to, và initials bị ẩn là đúng vì đã có ảnh. **Không phải lỗi sản phẩm.** Cần rà lại render avatar với ảnh thật (ảnh chân dung bình thường) để kết luận — file test 4 màu (600×600, 4 góc màu khác nhau) đã chuẩn bị ở `evidence/qc/test-files/avatar-that-4-mau.png` để dùng cho lần rà lại (M5 dùng file 1×1 nên kết quả avatar ở M5 cũng phải đọc với lưu ý này).

## Ghi chú thêm (chưa đủ bằng chứng thành BT)

- Lần nhấn đầu vào nút "Bảng điều khiển" ở danh sách sự kiện không chuyển trang, phải mở thẳng URL dashboard `/admin/events/fef96456-ca71-4a24-ad61-6b2a72f3e579/dashboard` mới vào được. Chỉ quan sát 1 lần, có thể do tải chậm — giao cho M7 kiểm lại điều hướng dashboard.
- Tổng số hồ sơ đăng ký trong lúc rà tăng từ 10 → 11 → 12: do màn M5 chạy song song tạo thêm đăng ký, không phải lệch của màn M3.
- Chưa nhấn nút "Gửi lại thiệp qua Email" (sẽ gửi email thật) và chưa kiểm tra nội dung file PNG đã tải (chỉ xác nhận tải được 99 KB).
- Hai tab admin bị kẹt sau khi nhấn "Cấp lại vé mới" vẫn còn mở trong cửa sổ nhưng không dùng tiếp được (xem BT-23).

## Chưa rà

1. M3-04 ở viewport 390px.
2. Nội dung hộp thoại xác nhận/lý do khi "Cấp lại vé mới" (xem BT-23).
3. Nhấn nút "Gửi lại thiệp qua Email" và kiểm tra nội dung file PNG đã tải.
4. Render avatar với ảnh chân dung thật (xem "Đã giải thích" — cần file ảnh thật, không dùng file 1×1).
