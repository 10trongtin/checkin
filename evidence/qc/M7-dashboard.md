# BÁO CÁO RÀ MÀN M7 — Admin Dashboard

- Ngày rà: 2026-11-17 09:03–09:15 (+07). Môi trường: Staging https://checkin-one-beta.vercel.app.
- Người rà: skill ra-soat-man-hinh (browser task, đăng nhập admin@picity.vn, không sửa mã; chỉ xem + 1 đăng ký test trên sự kiện [TEST]).
- Sự kiện mẫu: "[MẪU] Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park" (ID fef96456-ca71-4a24-ad61-6b2a72f3e579).
- Sự kiện [TEST]: slug `test-ra-man-hinh-17-11`, ID `09aa34d3-532c-40ca-a62a-1fcbeec3ce80`.
- Viewport thực tế: 1920×889 (không đặt được 1440px/390px).

LƯU Ý ĐĂNG NHẬP: lần đăng nhập đầu agent dùng nhầm tài khoản superadmin@picity.vn (form điền sẵn — profile Chrome dùng chung với task M9); đã đăng xuất và đăng nhập lại đúng admin@picity.vn, kiểm chứng tại /admin/profile (Quản Trị Viên Pi Group, vai trò Quản trị viên, lần đăng nhập gần nhất 09:12:40 17/11/2026).

## Phần 1 — Bảng kết quả M7 (sự kiện mẫu)

| Ca | Kết quả | Ghi chú |
|---|---|---|
| Nút "Bảng điều khiển" | ❌ | Với Tenant Admin, bấm 2 lần vẫn KHÔNG chuyển trang (đứng yên ở /admin/events) — phải mở thẳng URL dashboard. (Với phiên Super Admin trước đó thì bấm 1 lần chuyển ngay.) Xem BT-48. |
| M7-01 | ❌ | Màn đầu có 3 số lớn (Đã đăng ký 12 / Đã đến 10 / Chưa đến 2) NHƯNG kèm thêm thẻ thứ 4 "BÁO CÁO SỰ KIỆN / Tải dữ liệu đầy đủ" chứa 2 nút xuất — không phải "chỉ 3 số lớn + 1 nút Xuất Excel". Nhãn nút "Danh sách dự phòng khi mất mạng" bị ngắt thành 2 dòng trong thẻ tối màu → BT-45. |
| M7-02 | ❌ (một phần) | "Đã đến" đạt chuẩn — "10 lượt đăng ký (11 người)". Nhưng "Đã đăng ký" chỉ ghi "12 khách hợp lệ", không phân biệt lượt/người; tổng số người đăng ký thực là 13 người (12 lượt + 1 người đi cùng của Nguyễn Thanh Anh) không xuất hiện ở đâu trên dashboard; bảng theo Sàn và biểu đồ chỉ đếm lượt (Khách Tự Do 2 lượt nhưng 3 người) → BT-46. |
| M7-03 | ✅ | Chỉ 2 nút xuất dữ liệu trên dashboard — "Xuất Excel đầy đủ" và "Danh sách dự phòng khi mất mạng", không có nút xuất/in trùng chức năng khác trên màn này. (Trang "Đăng ký" riêng có thêm 1 nút "Xuất Excel" — ngoài phạm vi màn M7.) |
| M7-04 | ❌ (định dạng; số liệu đúng) | Mỗi Sàn 1 dòng, đúng 3 cột ĐÃ ĐĂNG KÝ / ĐÃ ĐẾN / TỈ LỆ ĐẾN (%), có dòng Tổng cuối bảng; Sàn 0 đăng ký hiện "—". Số liệu đối chiếu đúng với danh sách đăng ký: Nam Long 10/8, Khách Tự Do 2/2, Đất Xanh 0/0, Khải Hoàn 0/0, Tổng 12/10/83.3% (8 vé Nam Long đã check-in có trong danh sách). NHƯNG tỉ lệ không thống nhất 1 chữ số thập phân: "100%" và "80%" dạng số nguyên, chỉ "83.3%" có 1 chữ số thập phân; biểu đồ bên dưới lại hiện "0/0(0%)" cho Sàn 0 đăng ký, mâu thuẫn với bảng hiện "—" → BT-47. |
| M7-05 | ✅ | Số liệu khớp baseline sau M1/M4/M5 (12 đăng ký / 10 đã check-in); có ghi "Cập nhật gần nhất" (quan sát 09:06:39 → 09:07:09 → 09:07:39 → 09:08:09, đúng chu kỳ 30 giây, tự cập nhật không cần thao tác); có nút "🔄 Làm mới" thủ công và đã thử bấm — giờ cập nhật nhảy ngay (09:14:38 → 09:14:47). |
| M7-06 | ✅ | Thẻ số trên /admin ghi rõ phạm vi "toàn tổ chức" ("khách hợp lệ toàn tổ chức", "đã check-in toàn tổ chức", "chưa quét vé toàn tổ chức"); nút nhanh "Quét QR" và "Xuất Excel" đều mở hộp chọn sự kiện trước (không mở thẳng 1 sự kiện mặc định); KHÔNG có nút nhanh "Màn hình chào LCD" trên /admin (xác nhận lại ghi chú M6). Lưu ý: lần đầu mở /admin khi còn phiên Super Admin lưu trước thì bị chuyển hướng sang /super và phiên đổi sang superadmin@picity.vn → BT-49 (xem ghi chú dưới). |

## Phần 2 — Cấu hình sự kiện mẫu (wizard, ghi lúc 09:09–09:11)

- Ảnh bìa: **CHƯA tải/cấu hình** — trường "Ảnh bìa sự kiện (đường dẫn ảnh)" trống, "Ảnh đầu trang" cũng trống; trang công khai hiển thị hero nền màu trơn, không ảnh → **BT-05 đã giải thích: không phải lỗi render, là cấu hình** (xem dưới).
- Hiển thị số chỗ còn: **KHÔNG tìm thấy mục cấu hình này trong cả 5 bước wizard** → phần "số chỗ còn" của BT-05 chuyển thành BT-53 (tính năng/cấu hình không có trong wizard).
- Khung giờ: wizard bước 2 — checkbox "Chia theo khung giờ tham quan" **TẮT**, không có danh sách khung giờ trong wizard. Nhưng dashboard vẫn hiển thị 2 khung giờ "Ca sáng đợt 1 (08:30–10:00) Đã đặt 6/250, Đã vào 5" và "Ca sáng đợt 2 (10:00–11:30) Đã đặt 1/250, Đã vào 1" (dữ liệu lịch sử; 5/12 đăng ký và 4/10 lượt check-in không có khung giờ) → **BT-06 đã giải thích một phần: khung giờ TẮT trong wizard nên form công khai ẩn đúng; phần còn lại là form quầy vẫn hiện trường khung giờ (dùng dữ liệu khung giờ cũ) và dữ liệu lịch sử tồn tại trong khi cấu hình TẮT** (xem dưới).
- Người đi cùng: wizard — checkbox "Cho phép nhập người đi cùng" **TẮT**; nhưng dữ liệu có 1 đăng ký "+1 người" (Nguyễn Thanh Anh) — cùng mẫu mâu thuẫn cấu hình/dữ liệu như khung giờ.
- Chế độ đăng ký: wizard bước 2 đang chọn "Mở tự do — Đăng ký có vé QR ngay lập tức" (OPEN); "Cần BTC duyệt" và "Theo danh sách mời" không chọn. Trước khi rà wizard (09:04–09:06) danh sách sự kiện hiển thị huy hiệu "Cần duyệt" cho sự kiện mẫu; sau khi rà wizard (09:13–09:14) huy hiệu này biến mất → BT-50.
- Nhãn nút gửi form: **KHÔNG có mục cấu hình nhãn nút trong wizard**; nút trên form công khai thực tế là "Đăng ký ngay" (không phải "Đăng ký & Nhận thiệp mời") → **BT-03 đã có đáp án: "Đăng ký ngay" là mặc định của mã, không phải lựa chọn của Admin** (xem dưới).
- Ô đồng ý: 1 ô — wizard bước 2 ghi trường cố định "ô đồng ý xử lý dữ liệu cá nhân"; form công khai chỉ có 1 checkbox đồng ý → **BT-04 được xác nhận: 1 ô là thiết kế của hệ thống, không phải lựa chọn của Admin** (vẫn là FAIL §15 theo §25.9).
- Khác (wizard): sức chứa 500; ký hiệu vé PCT-MAU; Sàn: Nam Long 150, Đất Xanh 150, Khải Hoàn 100, Khách Tự Do 100; "Bắt buộc chọn Sàn" BẬT; loại khách tự chọn chỉ Sale BẬT (form công khai chỉ hiện lựa chọn Sale); mẫu thiệp đang chọn #24 "THIỆP MỜI THAM DỰ" (Navy sang trọng), đã khóa vì có 12 đăng ký; nhắc lịch 24 giờ BẬT, 3 giờ TẮT; màn chào LCD: thời lượng 10 giây, câu chào "Chào mừng Quý khách đến với sự kiện", đã có link màn chào đang hoạt động; chưa gán tài khoản lễ tân.

## ⚠️ SỰ CỐ DỮ LIỆU — BT-51 (NGHIÊM TRỌNG)

Trong lúc rà, task chỉ xem/chuyển bước trong wizard, **không nhập liệu, không bấm nút Lưu** — nhưng dữ liệu live của sự kiện mẫu đã đổi theo bản nháp wizard: ngày giờ từ 13/11/2026 16:00 – 14/11/2026 18:00 thành 10/12/2026 20:26 – 11/12/2026 00:26; địa điểm thành "Trung tâm Hội nghị White Palace, 194 Hoàng Văn Thụ, Phường 9, Phú Nhuận, TP.HCM"; huy hiệu "Cần duyệt" biến mất. Bằng chứng: 09:06 danh sách còn hiện 13/11 + "Cần duyệt"; 09:13–09:15 danh sách, Tổng quan /admin và trang công khai đều hiện 10/12 20:26 + White Palace, không còn "Cần duyệt". Nhiều khả năng wizard tự lưu bản nháp khi chuyển bước.

**Lưu ý khi khôi phục:** giá trị "trước" (13/11 16:00 – 14/11 18:00, "Cần duyệt") mà task ghi lại **mâu thuẫn với trang công khai buổi sáng** — từ màn M1 (08:14) trang công khai đã hiển thị 10/12/2026 20:26 + White Palace. Vậy chưa chắc 13/11 mới là giá trị đúng của sự kiện mẫu; có thể danh sách sự kiện hiển thị một trường khác (ngày tạo/ngày gốc) hoặc task đọc nhầm cột. **Không khôi phục mù theo 13/11** — dev/người dùng cần đối chiếu DB và xác nhận ngày/giờ/địa điểm/chế độ đúng của sự kiện mẫu trước khi sửa.

## Phần 3 — Form công khai sự kiện [TEST]

- Form **CÓ** trường khung giờ ("Khung giờ tham dự*": Ca 1 (Đầu giờ) (Còn chỗ) / Ca 2 (Cuối giờ) (Còn chỗ)); **CÓ** trường người đi cùng 0–10 trong "Thêm thông tin" (stepper − 0 +, tối đa 10 người); 1 ô đồng ý; nút "Đăng ký ngay". Khác với form sự kiện mẫu ở M1 (không hiện khung giờ/người đi cùng, 1 ô đồng ý) — phù hợp cấu hình wizard (mẫu TẮT, [TEST] BẬT). Đây là bằng chứng quyết định cho BT-06: khung giờ/người đi cùng hiện hay ẩn theo cấu hình từng sự kiện, không phải lỗi render.
- Sàn: chỉ 3 lựa chọn — "Sàn Picity Miền Nam", "Sàn Picity Miền Bắc", "Khách hàng Tự do"; KHÔNG có "Sàn Nam Long" (sự kiện [TEST] dùng Sàn mặc định của tenant, không phải Sàn của sự kiện mẫu — đây là cấu hình mặc định khi tạo sự kiện mới, **không phải lỗi**). Task đã chọn "Sàn Picity Miền Nam" thay thế và ghi rõ.
- Đăng ký test đã gửi lúc ~09:13: "Khách Test Duyệt", SĐT 0912000132, email test0912000132@example.com, Sàn Picity Miền Nam, khung giờ Ca 1, loại Khách, người đi cùng 1, đã tick ô đồng ý. Kết quả **đúng dự đoán APPROVAL**: màn hình "⏳ Đăng ký đang chờ duyệt — Đăng ký của bạn đã được ghi nhận. Ban tổ chức sẽ phê duyệt và gửi thiệp mời qua email của bạn. Thiệp mời có mã QR sẽ được gửi tới test0912000132@example.com ngay sau khi Ban tổ chức xác nhận." — KHÔNG cấp vé ngay ✅.
- Trạng thái trong admin (để màn M8 kiểm hàng chờ duyệt): sự kiện [TEST] có "Tổng cộng 1 hồ sơ", trạng thái "Chờ duyệt", chưa có mã vé; Tổng quan /admin hiển thị "1 đăng ký đang chờ duyệt — [TEST] Rà màn hình 17/11" + nút "Mở danh sách chờ duyệt". KHÔNG check-in vé này. Ghi chú: đăng ký chờ duyệt không được tính vào số "Đã đăng ký" ([TEST] hiện "Đăng ký: 0, Đã đến: 0" dù có 1 hồ sơ chờ duyệt) — đúng, vì chưa phải REGISTERED.

## Điểm lệch — BT-45..BT-53

- **BT-45** (M7-01): Màn đầu dashboard có thêm thẻ "BÁO CÁO SỰ KIỆN" với 2 nút xuất thay vì chỉ 3 số lớn + 1 nút "Xuất Excel" (§10.4); nhãn "Danh sách dự phòng khi mất mạng" ngắt 2 dòng.
- **BT-46** (M7-02): "Đã đăng ký" không phân biệt lượt/người ("12 khách hợp lệ" trong khi tổng số người đăng ký là 13); tổng số người không xuất hiện ở đâu trên dashboard; bảng theo Sàn và biểu đồ chỉ đếm lượt (§10.4: số liệu luôn ghi rõ đơn vị, "3 lượt đăng ký (4 người)").
- **BT-47** (M7-04): Tỉ lệ đến không thống nhất 1 chữ số thập phân ("100%" và "80%" dạng số nguyên, chỉ "83.3%" có 1 chữ số thập phân); biểu đồ hiện "0/0(0%)" cho Sàn 0 đăng ký, mâu thuẫn với bảng hiện "—" (§10.4).
- **BT-48** (M7, nhiều nơi): Lỗi bấm lần đầu không chuyển trang, gặp ở nhiều nơi với tài khoản Tenant Admin: nút "Bảng điều khiển" (2 lần vẫn không chuyển), tab "Đăng ký"/"Cấu hình sự kiện", nút bước 2 của wizard, nút "Tổng quan" ở sidebar, nút nhanh "Quét QR" trên /admin (đều cần bấm lần 2). Xác nhận và mở rộng ghi chú ở màn M3 (lần bấm đầu không chuyển trang).
- **BT-49** (M7-06): Mở /admin khi còn phiên Super Admin lưu trước thì bị chuyển hướng sang /super và phiên active đổi sang superadmin@picity.vn. **Ghi chú:** profile Chrome dùng chung giữa các task rà (M9 đăng nhập tay Super Admin lúc 09:10 trên cùng profile) — có thể là artifact của môi trường rà; việc Super Admin bị chuyển sang /super cũng có thể là hành vi đúng. Cần xác nhận lại trong môi trường sạch.
- **BT-50** (M7, cấu hình): Wizard hiển thị cấu hình khác hành vi thực của sự kiện mẫu: chế độ "Mở tự do" (trước đó danh sách hiện huy hiệu "Cần duyệt"), "Chia theo khung giờ" TẮT và "Cho phép nhập người đi cùng" TẮT (trong khi dữ liệu có khung giờ Ca 1/Ca 2 và 1 đăng ký +1 người). Liên quan BT-03, BT-06.
- **BT-51** (M7-07) — **NGHIÊM TRỌNG**: Chỉ xem/chuyển bước trong wizard đã khiến dữ liệu live của sự kiện mẫu đổi theo bản nháp (ngày giờ 13–14/11 → 10–11/12, địa điểm → White Palace, mất huy hiệu "Cần duyệt"). Xem "SỰ CỐ DỮ LIỆU" ở trên — chưa chắc 13/11 là giá trị đúng, cần đối chiếu DB trước khi khôi phục.
- **BT-52** (M7-08): Wizard tải lần đầu hiển thị dữ liệu sai/khác (địa điểm "Trung tâm Hội nghị Picity", ký hiệu "PCT", ngày giờ trống, cảnh báo "Chưa điền tên sự kiện" dù tên đã điền), chỉ ổn định sau khi tải lại trang (cùng họ với BT-38).
- **BT-53** (M7-09): Không tìm thấy cấu hình "hiển thị số chỗ còn" và cấu hình nhãn nút gửi form trong cả 5 bước wizard. (Phần "số chỗ còn" của BT-05 chuyển sang đây; BT-03 được xác nhận là mặc định của mã.)

## Đã giải thích / cập nhật BT cũ

- **BT-03 (đã có đáp án, giữ nguyên BT):** không có mục cấu hình nhãn nút trong wizard → "Đăng ký ngay" là mặc định của mã, không phải lựa chọn của Admin. BT-03 đứng (mặc định mã ≠ mặc định spec "Đăng ký & Nhận thiệp mời").
- **BT-05 (đã giải thích — không phải lỗi render):** chưa tải ảnh bìa (trường trống) nên hero nền màu trơn là đúng theo cấu hình; phần "số chỗ còn" chuyển sang BT-53 (không có cấu hình trong wizard).
- **BT-06 (đã giải thích một phần):** khung giờ/người đi cùng TẮT trong wizard nên form công khai ẩn đúng; form [TEST] (BẬT) hiện đủ cả hai trường. Phần còn lại: form quầy vẫn hiện trường khung giờ (dùng dữ liệu khung giờ cũ) trong khi cấu hình TẮT; dữ liệu lịch sử (khung giờ Ca 1/Ca 2, đăng ký +1 người) tồn tại trong khi cấu hình TẮT — xem BT-50.
- **BT-04 (được xác nhận):** wizard bước 2 chỉ có 1 trường cố định "ô đồng ý xử lý dữ liệu cá nhân" → 1 ô đồng ý là thiết kế của hệ thống, vẫn là FAIL §15.
- **BT-M7-10 của task (logo VNEXPRESS + hero trơn):** không phải lỗi — logo VNEXPRESS là do người dùng cố tình đặt để thử tính năng đổi thương hiệu (2026-11-16); hero trơn vì chưa tải ảnh bìa (BT-05, cấu hình).
- **BT-M7-11 của task (form [TEST] không có "Sàn Nam Long"):** không phải lỗi — sự kiện mới dùng Sàn mặc định của tenant; đăng ký test dùng "Sàn Picity Miền Nam".

## Chưa rà

1. Viewport 1440px và 390px (hạn chế trình duyệt của task).
2. Nội dung 2 file Excel xuất ra (chỉ xác nhận sự hiện diện/số lượng nút, không bấm tải).
3. Nút gửi email "Gửi nhắc lịch"/"Gửi cảm ơn" (không bấm để tránh gửi email thật).
4. "Mở màn chào" (màn LCD) và "Mở trang lễ tân" — chỉ ghi nhận link hiện diện (thuộc phạm vi M6).
5. Các mục "Tên miền riêng", "Nhúng biểu mẫu", "Nhúng vào website" của wizard.
6. Kết quả sau khi BTC duyệt đăng ký test (dành cho màn M8).
