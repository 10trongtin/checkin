# Đề xuất cải tiến UI/UX — Wizard 5 bước + Form đăng ký khách

**Ngày:** 18/11/2026
**Phạm vi:** Hệ thống check-in staging — https://checkin-one-beta.vercel.app
**Nguyên tắc:** Chỉ đổi giao diện (bố cục, chữ, nút, mẫu). **Không đổi chức năng kỹ thuật** — không đổi API, không đổi DB, không đổi luồng, không đổi quy tắc (kể cả việc Bước 5 bắt buộc chạy thử 1 lượt trước khi mở đăng ký).
**Cách rà:** Đi tay trên trình duyệt thật, đăng nhập Super Admin, đi đủ 5 bước Wizard (dừng ở Bước 5, không bấm Mở đăng ký), xem form khách ở link `/e/mau-picity-sky-park`. Ảnh chụp ở 1920px (chưa có bản mobile 390px — cần rà thêm mobile trước khi chốt).

**Thứ tự ưu tiên:** P0 = làm ngay (khách/admin bị kẹt hoặc hiểu sai) · P1 = nên làm (rõ ràng, đẹp hơn) · P2 = làm sau (nâng cấp thẩm mỹ).

---

## 1. Form đăng ký khách — mục Ảnh đại diện (P0, quan trọng nhất)

**Hiện trạng (đã thấy tận mắt):** Mục "Thêm thông tin" mặc định thu gọn, tiêu đề là "Thêm thông tin (ảnh đại diện…)" — đính chính 18/11: dấu "…" là một phần của nhãn, không phải bị cắt (vẫn đổi tên thành "Ảnh đại diện của bạn" cho rõ). Bên trong chỉ có 1 vòng tròn xem trước rất nhỏ (~48px, icon người màu tím) + nút "Chọn ảnh tải lên" bên cạnh. Không có vùng kéo-thả, không ghi định dạng/kích thước/dung lượng, không có xem trước lớn, không giải thích vì sao cần tải ảnh.

**Đề xuất:**
- **P0 — Luôn mở sẵn, không thu gọn.** Đổi tên mục thành **"Ảnh đại diện của bạn"** (bỏ chữ "Thêm thông tin (ảnh đại diện…)" bị cắt). Mục này là lý do khách tải ảnh lên — phải thấy ngay, không được giấu sau 1 lần bấm.
- **P0 — Vùng tải ảnh to, rõ.** 1 khung kéo-thả full chiều rộng form, cao ~160px, viền đứt nét, icon máy ảnh lớn ở giữa + dòng chữ: **"Tải ảnh đại diện lên — kéo thả ảnh vào đây hoặc bấm để chọn"**. Bên dưới ghi rõ: "Ảnh vuông, rõ mặt. JPG/PNG, tối đa 5MB."
- **P0 — Giải thích lợi ích (1 câu):** "Ảnh của bạn sẽ hiện trên màn hình chào đón khi check-in — giúp lễ tân nhận ra bạn nhanh hơn." Khách chỉ tải ảnh khi hiểu ảnh dùng để làm gì.
- **P1 — Xem trước lớn sau khi tải:** ảnh đã chọn hiện thành vòng tròn lớn (~120px) + nút "Đổi ảnh" / "Xoá ảnh". Cho cắt/xoay đơn giản nếu được (không bắt buộc).
- **P1 — Sửa lỗi dấu \* lẻ:** ô đồng ý xử lý dữ liệu có dấu "\*" màu đỏ rơi xuống dòng riêng sau link "Chính sách quyền riêng tư" — trông như ký tự thừa. Đặt "\*" ngay sau chữ "Tôi đồng ý…" (hoặc bỏ "\*" vì form đã chặn gửi khi chưa tick).
- **P2 — "Loại người tham dự" chỉ có 1 lựa chọn ("Sale"):** đừng hiện dạng radio 1 lựa chọn (khách tưởng còn lựa chọn khác bị ẩn). Hiện thành dòng chữ thường: "Loại người tham dự: Sale" — hoặc ẩn hẳn nếu chỉ có 1 loại.

---

## 2. Wizard — cải tiến chung cho cả 5 bước (P0–P1)

**Hiện trạng:** Thanh tiến trình 5 bước ở trên cùng, nhãn bước bị cắt ("Trường & Khách…", "Kiểm tra & Mở đ…"). Nút "Lưu & Tiếp tục" nằm ở cuối trang dài — phải cuộn xuống mới thấy. Nút "Điền ví dụ sẵn" điền dữ liệu mẫu vào các trường, sau đó khó phân biệt đâu là dữ liệu thật, đâu là ví dụ. Ở Bước 5, header dính (sticky) che lấp 1 phần thanh tiến trình.

**Đề xuất:**
- **P0 — Thanh nút dính dưới cùng (sticky footer):** nút "← Quay lại" + "Lưu & Tiếp tục →" luôn hiện ở đáy màn hình, không cần cuộn xuống cuối trang mới bấm được. Đây là cải tiến lớn nhất cho Wizard dài.
- **P0 — Sửa header che thanh tiến trình (Bước 5):** header dính đang đè lên thanh tiến trình 5 bước — sửa khoảng cách để thanh tiến trình luôn thấy đủ, không bị cắt.
- **P1 — Nhãn bước đầy đủ:** rút gọn nhãn cho vừa ("Thông tin", "Trường & Khách", "Thiệp & Nhắc", "Màn hình & Lễ tân", "Kiểm tra & Mở") thay vì để bị cắt bằng "…".
- **P1 — Dữ liệu ví dụ phải nhận biết được:** khi bấm "Điền ví dụ sẵn", hiện banner rõ ở đầu bước: "Đang dùng dữ liệu ví dụ — sửa lại thành thông tin thật trước khi mở đăng ký" + nút "Xoá dữ liệu ví dụ". Các trường đang chứa ví dụ gắn tag nhỏ "Ví dụ" để admin không nhầm với dữ liệu thật.
- **P1 — Nhóm trường bắt buộc / tùy chọn:** trong mỗi bước, đặt nhóm "Bắt buộc" lên trước, nhóm "Tùy chọn — nâng cao" thu gọn ở dưới (mở khi cần). Hiện tại trường bắt buộc và tùy chọn trộn lẫn trong 1 danh sách dài.

---

## 3. Wizard Bước 1 — Thông tin cơ bản (P1)

**Hiện trạng:** Trang dài, trộn trường bắt buộc (tên, thời gian) với trường tùy chọn (FAQ, màu thương hiệu). Ảnh bìa / banner / logo chỉ có ô dán URL, không có nút tải lên. Chọn loại hình sự kiện bằng 3 thẻ (Lễ mở bán / Tham quan nhà mẫu / Sự kiện mở) — phần này đã tốt, giữ nguyên.

**Đề xuất:**
- **P1 — Ảnh bìa / banner / logo: thêm nút "Tải lên" bên cạnh ô dán URL.** Bấm tải lên → chọn file từ máy → hệ thống lưu vào kho ảnh và tự điền URL vào ô. Ô vẫn lưu URL như cũ (không đổi dữ liệu) — chỉ thêm cách nhập tiện hơn. Hiện xem trước ảnh ngay dưới ô (thumbnail) để admin biết ảnh nào đang dùng.
- **P1 — Thu gọn nhóm tùy chọn:** "Mô tả sự kiện", "Giới thiệu trên trang công khai", "Câu hỏi thường gặp", "Thương hiệu (logo + màu)" cho vào mục thu gọn "Thông tin thêm (tùy chọn)". Bước 1 chỉ hiện: loại hình, tên, thời gian, địa điểm, sức chứa, hotline.
- **P2 — Ngày & giờ bắt đầu/kết thúc:** đặt 2 ô trên cùng 1 hàng, nối bằng dấu "→" để thấy rõ là 1 khoảng thời gian, không phải 2 trường rời nhau.

---

## 4. Wizard Bước 2 — Trường đăng ký, Sàn & Khách mời (P0–P1)

**Hiện trạng:** 3 chế độ tiếp nhận (Mở tự do / Cần BTC duyệt / Theo danh sách mời) hiển thị dạng thẻ — đã tốt. Nút "Lưu & Tiếp tục Bước 3" bị vô hiệu cho tới khi tải danh sách hoặc tick "Xác nhận sẽ nhập danh sách mời sau", nhưng lý do chỉ hiện bằng 1 dòng cảnh báo màu cam ở cuối trang — người ở đầu trang không thấy. 3 cột xem trước (Dữ liệu hợp lệ / Cần xác nhận / Dữ liệu lỗi) đều 0 người nhưng vẫn chiếm diện tích lớn.

**Đề xuất:**
- **P0 — Lý do nút bị vô hiệu phải thấy ngay:** đặt dòng giải thích ngay dưới nút "Lưu & Tiếp tục" (và 1 dòng nhắc ở đầu bước): "Cần tải danh sách mời hoặc tick 'Nhập danh sách sau' để tiếp tục." Đừng để lý do chỉ nằm ở cuối trang.
- **P1 — Cột xem trước gọn khi chưa có dữ liệu:** khi chưa tải file, thu 3 cột thành 1 dòng tóm tắt: "Chưa có dữ liệu — tải file Excel để xem trước." Chỉ mở thành 3 cột khi đã có file.
- **P1 — Cài đặt "Ảnh đại diện khách mời" (Không bắt buộc / Bắt buộc):** hiện tại là 2 lựa chọn nhỏ, khó hiểu nó ảnh hưởng gì. Đổi thành 1 thẻ rõ: "Ảnh đại diện khách mời — [Bắt buộc / Không bắt buộc]" + 1 dòng giải thích: "Bắt buộc = khách phải tải ảnh mới đăng ký được (ảnh hiện trên màn hình chào). Không bắt buộc = mục ảnh chỉ hiện ở phần 'Thêm thông tin'." Nối logic với mục ảnh ở form khách (mục 1).

---

## 5. Wizard Bước 3 — Thiệp mời, Email & Nhắc lịch (P0–P1)

**Hiện trạng:** 4 mẫu thiệp hiển thị dạng lưới 2×2 (Navy sang trọng — đang chọn, Hiện đại Cyan, Tối giản trắng, Lễ hội). Tiêu đề ghi "Chọn mẫu thiệp mời điện tử (#24)" — có 24 mẫu nhưng chỉ thấy 4 ở màn đầu. Ô tải khung thiệp riêng (1080×1350) và mục "Hình thiết kế sẵn" (tải file thiết kế + kéo-thả vị trí tên/Sàn/QR) nằm bên dưới. Mục Email nhắc lịch có ô tick 24 giờ / 3 giờ, xem trước email kèm thiệp mẫu, nút "Gửi thử cho tôi" + "Bỏ qua — dùng cấu hình Email hiện tại". Badge đỏ "Chưa kiểm tra gửi email" gây cảm giác bắt buộc dù gửi thử là tùy chọn.

**Đề xuất — Thiệp mời (P0, theo yêu cầu: nhiều mẫu premium hơn):**
- **P0 — Thư viện mẫu dạng lưới lớn, có lọc theo phong cách:** hiện 8–12 mẫu/trang (lưới 4 cột), lọc theo: Sang trọng / Hiện đại / Tối giản / Lễ hội. Mỗi mẫu hiện ảnh xem trước lớn, đọc được tên khách mẫu + tiêu đề. Bấm vào mẫu → mở xem trước full-size (modal) với tên khách thật của sự kiện, để admin đọc được chữ trong thiệp trước khi chọn.
- **P0 — Thêm mẫu premium mới (việc thiết kế, không phải code):** đề xuất thêm các phong cách: **Vàng kim** (nền navy + chữ vàng kim, cho lễ mở bán cao cấp), **Xanh rêu Emerald** (sang trọng, trầm), **Trắng tối giản viền mảnh** (hiện đại), **Gradient hoàng hôn** (trẻ trung), **Hồng pastel** (cho dự án High Park / sự kiện nhẹ nhàng). Mỗi phong cách làm 1 mẫu dọc 1080×1350, chữ lớn, đọc được, tên khách + mã vé + QR rõ.
- **P1 — Ô tải khung thiệp riêng (1080×1350) làm nổi bật hơn:** hiện tại là khung đứt nét nhỏ, dễ bỏ qua. Đặt tiêu đề rõ: "Dùng thiệp do bạn tự thiết kế" + nút tải lên lớn. Mục "Hình thiết kế sẵn" (kéo-thả vị trí tên/Sàn/QR) giữ nguyên — đây là tính năng cao cấp, chỉ cần làm rõ tiêu đề và thêm xem trước sau khi tải.

**Đề xuất — Email & Nhắc lịch (P1):**
- **P1 — Badge "Chưa kiểm tra gửi email":** đổi từ đỏ (cảm giác lỗi/bắt buộc) sang trung tính: "Nên gửi thử 1 email trước khi mở đăng ký". Gửi thử là tùy chọn — đừng để badge đỏ làm admin tưởng bắt buộc.
- **P1 — Văn bản lời nhắc (≤160 ký tự):** thêm bộ đếm ký tự "0/160" và xem trước dạng tin nhắn (khung điện thoại nhỏ) để admin thấy tin nhắc sẽ hiện ra sao trên điện thoại khách.
- **P1 — Thêm mẫu lời nhắc sẵn:** nút "Mẫu lời nhắc" mở danh sách 3–4 câu mẫu (trang trọng / thân mật / ngắn gọn) — admin bấm là điền sẵn, sửa lại nếu muốn, thay vì phải tự viết từ đầu.
- **P2 — Chỉ giữ 1 nút "Lưu & Tiếp tục":** nếu đang có 2 nút (1 ở giữa trang, 1 ở cuối) thì giữ 1 nút duy nhất ở thanh dính dưới cùng (mục 2) để không gây nhầm lẫn.

---

## 6. Wizard Bước 4 — Màn hình chào & Lễ tân (P0–P1)

**Hiện trạng:** Tiêu đề bước ghi "Chọn ảnh chào, câu chào mừng & tài khoản lễ tân" nhưng trong bước không có chỗ chọn/tải ảnh chào nào — chỉ có thanh trượt thời lượng (10 giây), ô câu chào, các ô tick hiển thị, ô chọn lễ tân (trống, "Chưa có tài khoản lễ tân khả dụng"), ô "Mã chào đón" (WELCOME), mục in dự phòng (tải QR/mã chào đón PDF). Câu chào tự điền sẵn mang theo tiền tố "[TEST]" từ tên sự kiện ("Chào mừng Quý khách đến với [TEST] Lễ Ra Mắt…").

**Đề xuất:**
- **P0 — Thêm chỗ chọn ảnh chào (khớp với tiêu đề bước):** 1 ô chọn ảnh chào trên màn hình LCD với 3 lựa chọn: "Dùng ảnh bìa sự kiện" (mặc định) / "Tải ảnh khác lên" / "Không dùng ảnh (chỉ chữ)". Kèm xem trước nhỏ (ảnh sẽ hiện thế nào trên màn chào). Không đổi logic hiển thị LCD — chỉ cho admin chọn ảnh nào được dùng.
- **P0 — Câu chào tự điền không mang tiền tố [TEST]:** khi tự sinh câu chào từ tên sự kiện, bỏ các tiền tố trong ngoặc vuông ([TEST], [MẪU]) để câu chào hiện cho khách không bị lẫn chữ thử nghiệm. (Chỉ áp dụng cho câu chào tự sinh; tên sự kiện trong DB giữ nguyên.)
- **P1 — Lễ tân chưa có tài khoản:** thay dòng "Chưa có tài khoản lễ tân khả dụng" bằng empty-state rõ: "Chưa có tài khoản lễ tân — [Tạo tài khoản lễ tân] (mở trang Người dùng)" + giữ ô tick "Tôi sẽ gán tài khoản lễ tân sau". Admin bấm là làm được ngay, không phải tự đi tìm.

---

## 7. Wizard Bước 5 — Kiểm tra & Mở đăng ký (P1)

**Hiện trạng:** Bảng tóm tắt 4 bước, mỗi bước có nút "Sửa" để quay lại sửa nhanh — phần này đã tốt (sửa nhanh có sẵn, không cần quay lại từng bước thủ công). Nút chính "Mở đăng ký sự kiện" bị vô hiệu cho tới khi chạy thử 1 lượt ("Chạy thử 1 lượt" ở cuối trang). Header dính che lấp 1 phần thanh tiến trình (lỗi hiển thị).

**Đề xuất:**
- **P1 — Sửa header che thanh tiến trình:** (đã nêu ở mục 2 — sửa khoảng cách để thanh tiến trình luôn thấy đủ).
- **P1 — Nút "Sửa" ở mỗi thẻ tóm tắt làm rõ hơn:** hiện tại là nút viền nhỏ ở góc phải mỗi thẻ — tăng độ tương phản 1 chút để admin thấy ngay có thể sửa từng bước tại đây.
- **P1 — Giải thích rõ vì sao phải chạy thử (không bỏ yêu cầu này):** đặt 1 dòng giải thích ngay trên nút "Chạy thử 1 lượt": "Chạy thử 1 lượt để kiểm tra form đăng ký, email thiệp và quét vé hoạt động đúng — chỉ mất ~1 phút. Dữ liệu thử được đánh dấu riêng, không tính vào số liệu thật." Việc bắt buộc chạy thử trước khi mở đăng ký là quy tắc kỹ thuật — giữ nguyên, chỉ làm rõ lý do để admin không thấy bị ép.
- **P2 — Nút "Chạy thử 1 lượt" đặt nổi bật hơn:** đưa lên gần nút "Mở đăng ký" (cùng khu vực hành động cuối trang) thay vì để ở cuối danh sách kiểm tra.

---

## 8. Dashboard — Danh sách sự kiện (P2)

**Hiện trạng:** Layout đã sạch và hiện đại: tiêu đề, nút "+ Tạo sự kiện mới" nổi bật, bộ lọc trạng thái, ô tìm kiếm, thẻ sự kiện có số liệu (Đã đăng ký / Đã check-in) và 3 nút (Bảng điều khiển / Cấu hình / Nhân bản). Link công khai của sự kiện bị cắt bằng "…".

**Đề xuất (nhẹ):**
- **P2 — Link công khai thêm nút sao chép:** đặt icon sao chép ngay sau link (bấm là copy, hiện toast "Đã sao chép link"). Link vẫn hiển thị rút gọn như cũ — chỉ thêm cách copy nhanh.
- **P2 — Số liệu thêm thanh tiến độ sức chứa:** dưới 2 con số "Đã đăng ký / Đã check-in", thêm 1 thanh mỏng thể hiện đã dùng bao nhiêu % sức chứa (ví dụ 4/500) để admin thấy nhanh sự kiện đã đầy tới đâu.

---

## 9. Những gì KHÔNG đổi

- Không đổi API, DB, luồng, quy tắc (hạn mức, sức chứa, 3 ô đồng ý, webhook, dry-run bắt buộc ở Bước 5).
- Không đổi thứ tự 5 bước Wizard, không đổi trường nào (chỉ nhóm lại / thu gọn / thêm nút tải lên điền URL).
- Không đổi mẫu thiệp hiện có (chỉ thêm mẫu mới + xem trước lớn hơn).
- Logo VNExpress + nút đỏ trên form công khai là do user cố tình đặt để thử đổi thương hiệu — không phải lỗi, không sửa.

---

## 10. Ghi chú

- **Bản nháp [TEST] còn lại:** quá trình rà đã tạo 1 bản nháp "[TEST] Lễ Ra Mắt Picity Sky Park" (đường dẫn `/e/test-le-ra-mat-picity-sky-park`, 0 đăng ký, 0 check-in, trạng thái Bản nháp). Xóa ở Dashboard khi không cần nữa.
- **Rà mobile 18/11 (10:05–10:12):** đã rà form khách nhưng trình duyệt không đổi được viewport thật (ảnh 1919×998, thẻ ~540–555px) nên KHÔNG xác minh trực tiếp tràn ngang ở đúng 390px — các kết luận mobile là ước lượng, Antigravity phải kiểm lại bằng viewport 390px thật. Đính chính: "…" trong "Thêm thông tin (ảnh đại diện…)" là một phần của nhãn, không phải bị cắt. 2 rủi ro chưa xác nhận: đếm ngược 4 ô ~95px (~425px tổng) và pill địa điểm hero ~595px trên 1 dòng. Chi tiết + 4 mục mobile M1–M4 đã bổ sung vào `Lenh_Antigravity_UI_UX_Wizard_18_11.md`.
