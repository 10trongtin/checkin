# Lệnh Antigravity — Gọn UI Quản lý khách thuê (Super Admin, mục 2) — Các mục P0

**Bối cảnh (đã rà soát live 2026-11-18, màn hình 1920px, 5 tenant):** Bảng danh sách rộng hơn 1920px — cột THAO TÁC bị cắt ở mép phải, phải cuộn ngang mới thấy "+7d, Khoá". Hàng cao 130–150px vì cột MỨC SỬ DỤNG ngắt 7–8 dòng, tên tenant dạng mã dài ngắt 4 dòng, cả 7 tiêu đề cột ngắt 2–3 dòng. Phần đầu trang chiếm gần nửa màn hình, ở cao 889px chỉ thấy ~2,5 hàng. Tenant sắp hết hạn (Picity Central Park, HSD 30/11/2026, còn 13d) chỉ khác bằng chữ nhỏ màu cam, không có badge hay cảnh báo. Đề xuất chi tiết trong file `De_xuat_cai_tien_UI_UX_Quan_ly_Khach_thue_Super_Admin.md` (gốc repo) — làm theo file đó, mục P0.

**Phạm vi:** Chỉ giao diện hiển thị (bố cục, chữ, nút, khoảng cách). Không đổi API, DB, luồng, quyền (§11), logic lọc/sắp xếp/phân trang, không đổi dữ liệu. Mọi chức năng hiện có giữ nguyên, chỉ gọn và dễ nhìn hơn.

**Spec chính:** `spec-phase-1-website-check-in.md` (2.972 dòng) trong gốc repo. Không sửa spec trong gói này. Lệch spec thì ghi vào `DECISIONS-LOG.md` và báo.

**Quy tắc chung:** 1 gói = 1 commit + typecheck + tests + build + F.4. FAIL thì dừng. Không đổi thứ tự và chức năng của các nút (chỉ đổi cách hiển thị). Không hard-code giá/tên/email/SĐT. Không commit `.env` hay secret. Không đụng `email_provider_type`, INVITE_ONLY, `registrationMode`. Không đổi quy tắc hết hạn/quá hạn mức.

**Lưu ý ngoài phạm vi (không làm trong gói này):** Mâu thuẫn số "sắp hết hạn" ở trang Tổng quan (chỗ báo 0, chỗ "Cần xử lý ngay" báo 1) là lỗi đếm số liệu trong code, cần kiểm tra riêng — không sửa trong gói UI này.

---

## A. Bảng danh sách

### A1. Tiêu đề cột 1 dòng, không ngắt
- Dùng tên ngắn + `white-space: nowrap`: "TỔ CHỨC", "LIÊN HỆ", "GÓI", "MỨC DÙNG", "ĐK THÁNG", "TRẠNG THÁI", "THAO TÁC". Tooltip đầy đủ khi hover nếu cần.

### A2. Cột MỨC SỬ DỤNG: 3 chỉ số, mỗi cái 1 dòng, nhãn ngắn, không ngắt
- Ví dụ: "SK 0/5" / "User 0/10" / "Domain 0/0" — mỗi chỉ số đúng 1 dòng. Không để 1 chỉ số ngắt thành 2–3 dòng.

### A3. Tên tenant + slug: cắt ngắn có ellipsis
- Tên tối đa 2 dòng (ellipsis), slug 1 dòng (ellipsis) + tooltip đầy đủ khi hover. Không ngắt tên mã dài thành 4 dòng.

### A4. Cột THAO TÁC: đổi 5 nút pill chữ thành nút icon (có tooltip)
- Chi tiết (icon mắt), Flags (icon cờ), Đổi gói (icon thẻ/tag), +7d (icon lịch, tooltip "Gia hạn thêm 7 ngày"), Khoá (icon ổ khóa). Giữ nguyên thứ tự và chức năng từng nút. Nút icon hẹp hơn nhiều, phải vừa đủ 1920px không cần cuộn ngang. Riêng tenant có user chưa đặt mật khẩu thì nút "Gửi lại mời" cũng đổi thành icon (icon thư/email) với tooltip, giữ nguyên vị trí và chức năng.

### A5. Cột NGƯỜI LIÊN HỆ trống: chỉ hiện "—" 1 lần, chữ mờ
- Không hiện "— —" nhiều dòng.

### A6. Cột ĐĂNG KÝ THÁNG NÀY: 1 dòng
- Số tháng này (lớn) + "Tổng n" (nhỏ, cùng dòng, chữ mờ). Không xếp 2 dòng.

## B. Phần đầu trang

### A7. Gộp breadcrumb + 2 tiêu đề thành 1 hàng tiêu đề duy nhất
- Ví dụ: "Khách thuê — Danh sách tổ chức" + breadcrumb nhỏ. Bỏ dòng mô tả (hoặc đưa vào tooltip "?").

### A8. 6 thẻ tổng hợp: thu nhỏ
- Giảm padding và cỡ số, thành 1 hàng thẻ gọn (giảm chiều cao ~40%). Mục tiêu: bảng bắt đầu ở ~1/3 màn hình thay vì ~1/2.

### A9. Đưa nút "+ Tạo khách thuê" vào thanh lọc (góc phải thanh lọc)
- Thay vì 1 hàng riêng. Sửa placeholder ô tìm kiếm bị cắt (rút ngắn placeholder hoặc nới rộng ô tìm kiếm).

## C. Làm nổi bật tenant cần chú ý

### A10. Tenant sắp hết hạn (≤30d): thêm badge "Sắp hết hạn" (màu hổ phách/cam) cạnh badge gói
- Và/hoặc viền trái hàng màu hổ phách nhạt. Không đổi dữ liệu, chỉ hiển thị. Dùng đúng ngưỡng ≤30d như checkbox lọc "Sắp hết hạn (≤30d)" đang dùng.

### A11. Thêm thẻ "SẮP HẾT HẠN" vào hàng thẻ tổng hợp
- Số tenant có gói hết hạn ≤30d, để nhìn 1 cái là biết có bao nhiêu. Cùng ngưỡng ≤30d như A10.

### A12. "Chưa đặt MK": đổi từ chữ nhỏ màu cam thành badge nhỏ màu cam
- Badge "Chưa đặt MK", đặt cạnh badge trạng thái.

## D. Trang chi tiết 1 tenant (mục nhỏ)

### B2. Bảng Tài khoản nội bộ trống: hiện trạng thái trống thân thiện
- "Chưa có tài khoản nội bộ" thay vì chỉ tiêu đề cột trống.

### B3. 5 thẻ Chỉ số tổng hợp: rút ngắn nhãn
- Ví dụ "Sự kiện OPEN", "Đăng ký", "Tài khoản", "Tên miền", "ĐK tháng này" — để không ngắt dòng.

---

## Mẫu báo cáo F.4 (báo sau khi làm xong)

1. **Commit:** mã commit + link (nếu có).
2. **Typecheck:** PASS/FAIL (lệnh + kết quả).
3. **Tests:** số test PASS/TỔNG (lệnh + kết quả).
4. **Build:** PASS/FAIL (số trang build được, nếu có).
5. **Đã làm:** liệt kê từng mục A1–A12, B2, B3 + file đã đổi.
6. **Kiểm tra tay:** đã tự kiểm tra những gì trên Dev/Staging (màn hình 1920px không còn cuộn ngang, hàng gọn hơn, badge "Sắp hết hạn" hiện đúng với Picity Central Park, thẻ đếm đúng số).
7. **Lệch spec:** có/không — nếu có, ghi vào `DECISIONS-LOG.md` + nêu rõ ở đây.
8. **Còn mở:** việc gì chưa xong hoặc cần user quyết.
