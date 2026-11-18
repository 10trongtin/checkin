# Đề xuất cải tiến UI/UX — Quản lý khách thuê (Super Admin, mục 2)

**Phạm vi:** Chỉ giao diện hiển thị (bố cục, chữ, nút, khoảng cách). Không đổi API, DB, luồng, quyền, logic lọc/sắp xếp/phân trang, không đổi dữ liệu. Mọi chức năng hiện có giữ nguyên, chỉ gọn và dễ nhìn hơn.

**Căn cứ:** Rà soát live ngày 18/11/2026 (Super Admin → Khách thuê → Danh sách tổ chức), 5 tenant, màn hình 1920px. Bằng chứng: 2 PDF trong `workspace/.hatch-browser/outputs/browser-task:1b34b3b2-b002-53f4-ae5a-1207b5a34bb8/` (f1 = trang danh sách, f2 = trang chi tiết 1 tenant).

**Vấn đề đã xác minh (tóm tắt):**
1. Bảng rộng hơn 1920px — cột THAO TÁC bị cắt ở mép phải, phải cuộn ngang mới thấy "+7d, Khoá".
2. Hàng cao 130–150px vì cột MỨC SỬ DỤNG ngắt 7–8 dòng, tên tenant dạng mã dài ngắt 4 dòng, cả 7 tiêu đề cột ngắt 2–3 dòng.
3. Phần đầu trang (breadcrumb + 2 tiêu đề + mô tả + 6 thẻ tổng hợp + thanh lọc) chiếm gần nửa màn hình; ở cao 889px chỉ thấy ~2,5 hàng nếu không cuộn.
4. Tenant sắp hết hạn duy nhất (Picity Central Park, INTERNAL, HSD 30/11/2026, còn 13d) chỉ khác bằng dòng chữ nhỏ màu cam/nâu nhạt dưới badge — không có badge "Sắp hết hạn", không tô nền hàng, không có icon cảnh báo. Không có số "sắp hết hạn" ở hàng thẻ tổng hợp.
5. Cột NGƯỜI LIÊN HỆ trống "— —" ở 3/5 hàng nhưng vẫn chiếm trọn một cột rộng. Cột ĐĂNG KÝ THÁNG NÀY lặp cùng một số 2 lần ("0" lớn + "Tổng: 0" nhỏ).
6. Mâu thuẫn số liệu ở trang Tổng quan (xem mục C) — cần kiểm tra code, không phải lỗi hiển thị.

---

## A. Bảng danh sách (trọng tâm)

### P0 — Bỏ cuộn ngang, gọn hàng
- **A1. Tiêu đề cột 1 dòng, không ngắt.** Dùng tên ngắn + `white-space: nowrap`: "TỔ CHỨC", "LIÊN HỆ", "GÓI", "MỨC DÙNG", "ĐK THÁNG", "TRẠNG THÁI", "THAO TÁC". Tooltip đầy đủ khi hover nếu cần.
- **A2. Cột MỨC SỬ DỤNG: 3 chỉ số, mỗi cái 1 dòng, nhãn ngắn, không ngắt.** Ví dụ: "SK 0/5" / "User 0/10" / "Domain 0/0" — mỗi chỉ số đúng 1 dòng. Không để 1 chỉ số ngắt thành 2–3 dòng.
- **A3. Tên tenant + slug: cắt ngắn có ellipsis.** Tên tối đa 2 dòng (ellipsis), slug 1 dòng (ellipsis) + tooltip đầy đủ khi hover. Không ngắt tên mã dài thành 4 dòng (ví dụ "Tenant B U7 / 1794993206578- / 961").
- **A4. Cột THAO TÁC: đổi 5 nút pill chữ thành nút icon (có tooltip).** Chi tiết (icon mắt), Flags (icon cờ), Đổi gói (icon thẻ/tag), +7d (icon lịch), Khoá (icon ổ khóa). Nút icon hẹp hơn nhiều, vừa đủ 1920px không cần cuộn ngang. Giữ nguyên thứ tự và chức năng từng nút. (Phương án khác nếu không muốn icon: gom Flags + "+7d" vào menu "⋯", giữ Chi tiết + Đổi gói + Khoá hiện ra — nhưng nút icon là nhẹ nhàng hơn.)
- **A5. Cột NGƯỜI LIÊN HỆ trống: chỉ hiện "—" 1 lần, chữ mờ.** Không hiện "— —" nhiều dòng.
- **A6. Cột ĐĂNG KÝ THÁNG NÀY: 1 dòng.** Số tháng này (lớn) + "Tổng n" (nhỏ, cùng dòng, chữ mờ). Không xếp 2 dòng.

### P0 — Gọn phần đầu trang
- **A7. Gộp breadcrumb + 2 tiêu đề thành 1 hàng tiêu đề duy nhất.** Ví dụ: "Khách thuê — Danh sách tổ chức" + breadcrumb nhỏ. Bỏ dòng mô tả (hoặc đưa vào tooltip "?").
- **A8. 6 thẻ tổng hợp: thu nhỏ.** Giảm padding và cỡ số, thành 1 hàng thẻ gọn (giảm chiều cao ~40%). Mục tiêu: bảng bắt đầu ở ~1/3 màn hình thay vì ~1/2.
- **A9. Đưa nút "+ Tạo khách thuê" vào thanh lọc (góc phải thanh lọc), thay vì 1 hàng riêng.** Sửa placeholder ô tìm kiếm bị cắt (rút ngắn placeholder hoặc nới rộng ô tìm kiếm).

### P0 — Làm nổi bật tenant cần chú ý
- **A10. Tenant sắp hết hạn (≤30d): thêm badge "Sắp hết hạn" (màu hổ phách/cam) cạnh badge gói**, và/hoặc viền trái hàng màu hổ phách nhạt. Không đổi dữ liệu, chỉ hiển thị.
- **A11. Thêm thẻ "SẮP HẾT HẠN" vào hàng thẻ tổng hợp** (số tenant có gói hết hạn ≤30d), để nhìn 1 cái là biết có bao nhiêu.
- **A12. "Chưa đặt MK": đổi từ chữ nhỏ màu cam thành badge nhỏ màu cam** ("Chưa đặt MK"), đặt cạnh badge trạng thái.

### P1 — Lọc / sắp xếp (chỉ thêm lựa chọn, không đổi hành vi hiện có)
- **A13. Sắp xếp: thêm "Tên A–Z", "Hạn gói gần nhất", "Mức sử dụng cao nhất".** Giữ 2 lựa chọn hiện có ("Mới tạo nhất", "Đăng ký tháng nhiều nhất").
- **A14. Lọc: thêm "Quá hạn mức" và "Chưa đặt MK"** (checkbox hoặc dropdown). Giữ các lọc hiện có.
- **A15. Phân trang: thêm dòng chân bảng "Hiển thị 1–5 / 5"** (và phân trang 20/trang theo spec khi >20 tenant). Hiện tại không có dòng này.

### P1 — Gộp cột (tùy chọn, nếu muốn gọn hơn nữa)
- **A16. (Tùy chọn) Gộp cột NGƯỜI LIÊN HỆ vào cột TỔ CHỨC:** hiện tên + SĐT + email (chữ nhỏ, mờ) dưới tên tenant. Giải phóng 1 cột, bảng hẹp hơn. Chỉ làm nếu A1–A6 chưa đủ gọn.

---

## B. Trang chi tiết 1 tenant (phụ, vì đã mở xem)

- **B1. Nhật ký hoạt động: thay JSON thô bằng 1 dòng tóm tắt bằng lời** (ví dụ "Snapshot tự động — 0 sự kiện, 0 đăng ký"), JSON chỉ hiện khi bấm mở rộng. Thêm lọc theo loại hành động. (P1)
- **B2. Bảng Tài khoản nội bộ trống: hiện trạng thái trống thân thiện** ("Chưa có tài khoản nội bộ") thay vì chỉ tiêu đề cột trống. (P0, nhỏ)
- **B3. 5 thẻ Chỉ số tổng hợp: rút ngắn nhãn** (ví dụ "Sự kiện OPEN", "Đăng ký", "Tài khoản", "Tên miền", "ĐK tháng này") để không ngắt dòng. (P0, nhỏ)
- **B4. (Tùy chọn) Xếp 4 khối thành lưới 2 cột** (Thông tin + Chỉ số | Tài khoản + Nhật ký) để bớt cuộn dọc. (P2)

---

## C. Lưu ý dữ liệu (không phải UI — cần kiểm tra code riêng)

- **C1. Mâu thuẫn số "sắp hết hạn" ở trang Tổng quan.** Cùng lúc hiển thị "Gói sắp hết hạn / Quá hạn (0)" và "Không có tổ chức nào sắp hết hạn trong 30 ngày tới." nhưng mục "Cần xử lý ngay" lại báo 1 việc: "[Picity Central Park] Gói INTERNAL sắp hết hạn trong ≤ 30 ngày — 30/11/2026" và "Gói sắp hết hạn / Quá hạn (1) — Picity Central Park, Còn 13d, Gia hạn". Cần kiểm tra logic đếm ở 2 chỗ này (có thể 1 chỗ tính ≤30d, 1 chỗ tính khác, hoặc 1 chỗ loại INTERNAL). Đây là lỗi số liệu, không phải lỗi hiển thị. Đề xuất kiểm tra riêng, không nằm trong gói UI này.

---

## Không thay đổi

API, DB, luồng, quyền (§11), logic lọc/sắp xếp/phân trang, dữ liệu, thứ tự và chức năng của các nút (chỉ đổi cách hiển thị nút thành icon), quy tắc hết hạn/quá hạn mức.

## Ưu tiên thực hiện

P0 trước (A1–A12, B2, B3). P1 sau (A13–A15, B1). P2 tùy chọn (A16, B4). Mục C kiểm tra riêng.
