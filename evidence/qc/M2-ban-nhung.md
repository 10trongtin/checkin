# BÁO CÁO RÀ MÀN M2 — Bản nhúng form đăng ký (`/e/mau-picity-sky-park/embed`)

- Ngày rà: 2026-11-17 08:14–08:18 (+07). Môi trường: Staging https://checkin-one-beta.vercel.app.
- Người rà: skill ra-soat-man-hinh (browser task, không đăng nhập, không sửa mã, không tạo/sửa dữ liệu thật, không submit form nào).
- Commit đang chạy: không thấy được ở footer/trang (không có mã commit/version nào trên trang).
- Hạn chế của đợt rà: trình duyệt của task không mở được DevTools (Ctrl+Shift+I/J không tác dụng) và không đặt được viewport đúng 1440px/390px; đã kiểm ở 1920×889. Header đã kiểm bù bằng `curl -I` (xem M2-02).

## Kết quả ghi trước

Sự kiện mẫu **CHƯA BẬT NHÚNG**. Mở trực tiếp URL embed chỉ hiện 1 thẻ thông báo giữa trang, không có form, không có trường nhập/nút/link nào.

## Bảng kết quả

| Ca | Kết quả | Ghi chú |
|---|---|---|
| M2-01 | ❌ LỆCH (do chưa bật nhúng) | Không có form gọn để đối chiếu với form công khai. Form công khai làm mốc có: Họ và tên*, SĐT*, Email nhận thiệp mời*, Sàn (Nam Long, Đất Xanh, Khải Hoàn, Khách Tự Do / Khách Mời Pi Group), mục gập "Thêm thông tin (loại khách, ảnh đại diện…)", checkbox đồng ý, nút "Đăng ký ngay" đang disabled kèm "Tick vào ô đồng ý để gửi đăng ký". |
| M2-02 | ✅ ĐÚNG (trường hợp tắt) | `curl -I` trên URL embed: `Content-Security-Policy: frame-ancestors 'none'` + `X-Frame-Options: DENY` + HTTP 403. Đúng §26.3 cho trường hợp nhúng tắt. Chưa kiểm được trường hợp bật (xem BT-02). |
| M2-03 | ✅ ĐÚNG (phần chặn origin ngoài) | Nhúng từ trang khác origin (W3Schools TryIt) bị chặn: iframe chỉ hiện "checkin-one-beta.vercel.app đã từ chối kết nối". Đối chứng: trang công khai cũng bị chặn y hệt; example.com nhúng được bình thường → harness hoạt động, việc chặn là do staging. Lưu ý: sự kiện onload của iframe vẫn bắn ("IFRAME LOAD OK") dù bị chặn — không được dùng load event làm bằng chứng nhúng thành công. Chưa kiểm được origin trong danh sách phê duyệt có nhúng được không. |
| M2-04 | ⏳ CHƯA KIỂM ĐƯỢC | Không có form nên không submit, không có postMessage để quan sát (nội dung + targetOrigin). |
| M2-05 | ✅ ĐÚNG | Trang embed trả đúng thông báo "Form đăng ký này chưa được mở nhúng" + HTTP 403, đúng §26.3. Không có nút/link quay lại form công khai hay hướng dẫn bật nhúng. Trang chủ chỉ có 1 thẻ giới thiệu, không có danh sách sự kiện/footer/commit. |

## Điểm lệch (BT)

- **BT-01** — Sự kiện mẫu chưa bật nhúng nên không có form embed để rà. Hậu quả: M2-01 và M2-04 hoàn toàn không kiểm được (form gọn, validate, chống trùng, sức chứa, ô đồng ý, màn thành công, postMessage). Spec §6.7, §26. Hướng xử lý: bật nhúng cho một sự kiện test (dự kiến dùng sự kiện `[TEST]` tạo ở M6, allowlist origin test) rồi rà lại toàn bộ M2 — không động vào sự kiện mẫu.
- **BT-02** — Chưa kiểm được header `frame-ancestors` ở trường hợp nhúng BẬT. Hiện tại (nhúng tắt) header đúng §26.3 (`'none'` + XFO DENY + 403). Còn phải kiểm sau khi bật: `frame-ancestors` phải liệt kê đúng từng origin trong `allowedOrigins` đã chuẩn hoá, và **không được gửi kèm X-Frame-Options** (vì nó sẽ chặn cả trang hợp lệ). Spec §26.3.

## Chưa rà

1. Giá trị header `frame-ancestors` khi nhúng bật (BT-02).
2. Toàn bộ M2-01: trường/validate/chống trùng/sức chứa/ô đồng ý/màn thành công của form embed so với form công khai.
3. M2-04: nội dung và targetOrigin của postMessage sau submit thử.
4. Bố cục form embed ở đúng 1440px và 390px.
5. Origin trong danh sách phê duyệt có nhúng được không.
6. Có sự kiện nào khác đã bật nhúng không.
