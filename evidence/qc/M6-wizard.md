# BÁO CÁO RÀ MÀN M6 — Admin Wizard tạo sự kiện, 5 bước

- Ngày rà: 2026-11-17 08:54–09:02 (+07). Môi trường: Staging https://checkin-one-beta.vercel.app.
- Người rà: skill ra-soat-man-hinh (browser task, đăng nhập admin@picity.vn, không sửa mã; chỉ tạo 1 sự kiện [TEST]).
- Sự kiện test đã tạo và đang mở đăng ký: "[TEST] Rà màn hình 17/11", slug `test-ra-man-hinh-17-11`, ID `09aa34d3-532c-40ca-a62a-1fcbeec3ce80`, link đăng ký https://checkin-one-beta.vercel.app/e/test-ra-man-hinh-17-11, ngày 20/12/2026 09:00–12:00, địa điểm "Nhà mẫu Picity Sky Park, Quận 12, TP.HCM", loại "Tham quan nhà mẫu", chế độ "Cần BTC duyệt" (APPROVAL), 3 Sàn hoạt động, 2 khung giờ (Ca 1 09:00–10:30, Ca 2 10:30–12:00), mẫu thiệp "Hiện đại Cyan", 0 đăng ký / 0 check-in.
- Không bấm "Tạo link màn chào mới" hay "Ngắt kết nối"; không ghi giá trị token/link màn chào vào báo cáo.
- Viewport thực tế: 1920×889 (không chỉnh được 1440px/390px).

## Bảng kết quả

| Ca | Kết quả | Ghi chú |
|---|---|---|
| M6-01 | ❌ | Chọn thẻ "Tham quan nhà mẫu" TRƯỚC có áp cấu hình mặc định vào các bước sau (tự sinh 2 khung giờ khớp giờ sự kiện, bật "Cho phép người đi cùng", chế độ mặc định "Cần BTC duyệt") ✅. Nhưng bước 1 KHÔNG hiển thị slug / token LCD / subdomain dạng "đã xong" — chỉ có ô "Tiền tố mã vé" PCT (ô nhập tay, không phải dạng đã xong chỉ đọc). Slug chỉ xuất hiện sau khi Mở đăng ký ở bước 5 → BT-30. Phụ: khi đổi ngày bắt đầu, hạn chót đăng ký không tự bám theo giờ bắt đầu mới (phải sửa tay từ 18/11 sang 20/12). |
| M6-02 | ✅ (có lưu ý nhỏ) | (1) Không tắt được Sàn cuối cùng — giữ ít nhất 1 Sàn hoạt động; (2) Họ tên/SĐT/Email khóa cố định, chỉ ghi "là cố định", không có công tắc tắt; (3) tắt cả 2 khung giờ → cảnh báo "Chưa có khung giờ nào đang hoạt động…" và nút Lưu bước 2 bị vô hiệu; (4) chọn "Theo danh sách mời" → hiện mục nhập Excel (0 người) + ô "Xác nhận sẽ nhập danh sách mời sau", nút Lưu vô hiệu cho tới khi tick xác nhận. 3 chế độ đăng ký hiển thị bằng câu thường: "Mở tự do — Đăng ký có vé QR ngay lập tức", "Cần BTC duyệt — Khách chờ duyệt mới nhận vé", "Theo danh sách mời — Đối chiếu SĐT file mời Excel". Lưu ý: bấm tắt Sàn cuối cùng thì nút im lặng, không có thông báo nào → BT-31. |
| M6-03 | ❌ | Đổi mẫu thiệp thì xem trước đổi theo ("Hiện đại Cyan"), dữ liệu mẫu ghi rõ "Nguyễn Văn A (Mẫu)", mã "PCT-8888" ✅. Nhưng bước 3 KHÔNG có phần xem trước email, KHÔNG có nút "Gửi thử cho tôi", KHÔNG có nút "Bỏ qua — dùng cấu hình Email hiện tại"; nút "Lưu & Tiếp tục Bước 4" luôn bật và qua bước được ngay → BT-32. Chỉ có chọn mẫu thiệp + "Email nhắc lịch tự động" (nhắc 24 giờ / 3 giờ) + webhook. |
| M6-04 | ❌ (một phần) | Có yêu cầu ≥1 lễ tân HOẶC tick "Tôi sẽ gán tài khoản lễ tân sau" (lúc tạo mới: dòng "Còn thiếu: gán ít nhất 1 lễ tân hoặc tick xác nhận sẽ gán sau", nút Lưu vô hiệu cho tới khi tick — đã tick và qua được) ✅. Khu vực dự phòng ngày sự kiện hiện bằng câu thường ("Dự phòng khi mất mạng ngày sự kiện — Chuẩn bị trước file CSV vé của bạn, lưu ngoại tuyến trên thiết bị lễ tân…") kèm 2 link "Tải file CSV dự phòng" và "Tải mẫu CSV dự phòng" ✅. Lệch: khu vực LCD tên là "Màn hình chào TV tại sảnh (LCD)", KHÔNG gọi là "Mã mở màn hình chào" (dòng trạng thái dùng từ "mã TV") → BT-33. Lệch nặng: xác nhận "gán lễ tân sau" KHÔNG được lưu → BT-34. Nút "Mở màn chào" bấm được, mở LCD ở tab mới, hiện đồng hồ + tên sự kiện. |
| M6-05 | ❌ | Bảng "Kiểm tra lại tất cả" có đủ 4 bước, mỗi bước 1 dòng + nút "Sửa" về đúng bước (đã bấm Sửa bước 4 và quay lại được) ✅. Nhưng bước 5 KHÔNG có danh sách "còn thiếu" nào, kể cả khi bước 4 thật sự thiếu lễ tân (sau khi tải lại wizard: không lễ tân, xác nhận gán sau đã mất) — dấu ✓ bước 4 vẫn hiện xanh → BT-35. Tóm tắt bước 4 lúc đó chỉ ghi "Chưa gán lễ tân", không ghi "đã xác nhận gán sau". |
| M6-06 | ✅ (nhánh đạt) | Chỉ có 1 nút "Chạy thử 1 lượt" ✅; bấm chạy 4 kiểm tra nối tiếp bằng dữ liệu isTest: 1. Tạo vé ✓ Đạt, 2. Gửi email ✓ Đạt, 3. Quét vé ✓ Đạt, 4. Màn chào ✓ Đạt; đạt cả 4 thì hiện banner "✓ Đã sẵn sàng mở đăng ký" và nút "Mở đăng ký sự kiện" được bật ✅. ⏳ Nhánh lỗi chưa kiểm được: không gây lỗi bước 1 được mà không phá dữ liệu, nên chưa xác minh được 3 bước sau có báo "chưa chạy" hay không. |
| M6-07 | ✅ | Sau khi xem lại đủ 4 bước + chạy thử đạt, nút "Mở đăng ký sự kiện" bật; bấm → trạng thái chuyển "Đang mở đăng ký", hiện link đăng ký + mã QR + nút "Tải mã QR", "Gửi link cho sale", "Xem trang đăng ký như sale thấy" ✅. Đoạn mã nhúng không hiện ở bước 5 (trong wizard không có chỗ bật nhúng; mục "Nhúng vào website" nằm ở thanh bên Cài đặt) — theo §10.3, với sự kiện chưa bật nhúng thì bước 5 phải hiện một dòng dẫn tới mục "Nhúng form vào trang web khác"; task không ghi nhận có dòng này hay không → xem "Chưa rà". |
| M6-08 | ❌ | Mở `/admin/events/new?step=4` KHÔNG mở bước 4 — ra wizard tạo mới trống ở bước 1, `?step=4` bị bỏ qua → BT-36. Trên trang Tổng quan (`/admin`) KHÔNG có nút nhanh "Màn hình chào LCD" (chỉ có "+ Tạo sự kiện", "Quét QR", "Xuất Excel") → BT-37. |

## Điểm lệch — BT-30..BT-38

- **BT-30** (M6-01): Bước 1 không hiển thị slug / token LCD / subdomain dạng "đã xong"; chỉ có ô nhập tay "Tiền tố mã vé" PCT. §10.3: các giá trị kỹ thuật hệ thống tự sinh và chỉ hiện dạng đã xong, không bắt người dùng tự đặt. Phụ: đổi ngày bắt đầu thì hạn chót đăng ký không tự bám theo (phải sửa tay).
- **BT-31** (nhỏ, M6-02): Bấm tắt Sàn cuối cùng còn hoạt động thì nút không phản hồi và không hiện thông báo nào (chỉ có dòng gợi ý tĩnh "Sự kiện phải giữ ít nhất 1 Sàn hoạt động").
- **BT-32** (M6-03): Bước 3 thiếu toàn bộ phần xem trước email, nút "Gửi thử cho tôi" và nút "Bỏ qua — dùng cấu hình Email hiện tại"; qua bước 3 không cần thao tác xác nhận nào. §10.3 bước 3: gửi thử thành công ít nhất 1 lần HOẶC Admin bấm "Bỏ qua" mới qua được — cổng kiểm tra này đang không tồn tại.
- **BT-33** (M6-04): Khu vực LCD đặt tên "Màn hình chào TV tại sảnh (LCD)", dòng trạng thái dùng từ "mã TV", không gọi là "Mã mở màn hình chào" như spec (§10.3 bước 4: giao diện gọi là "Mã mở màn hình chào", không dùng từ token).
- **BT-34** (M6-04): Xác nhận "Tôi sẽ gán tài khoản lễ tân sau" không được lưu: sau khi lưu và tải lại wizard, ô tick trở về chưa tick và tóm tắt bước 4 lại thành "Chưa gán lễ tân" (đã kiểm 2 lần: lúc tạo mới tick rồi lưu, mở lại thấy mất; tick lại + lưu trong wizard sửa, tải lại vẫn mất).
- **BT-35** (M6-05): Bước 5 không có danh sách "còn thiếu"; dấu ✓ bước 4 vẫn hiện xanh dù thật sự chưa có lễ tân và xác nhận gán sau đã mất sau khi tải lại (§18.15: "còn thiếu" tính từ trường thật sự trống/sai; ✓ chỉ khi bước thật sự hợp lệ).
- **BT-36** (M6-08): Tham số `?step=4` bị bỏ qua — `/admin/events/new?step=4` mở wizard tạo mới trống ở bước 1 (§10.3: `?step=N` phải được tôn trọng khi tải trang).
- **BT-37** (M6-08): Không có nút nhanh "Màn hình chào LCD" trên trang Tổng quan (`/admin`).
- **BT-38** (M6-10): Khi tải lại wizard, trang thoáng hiện trạng thái chưa tải xong dữ liệu: ngày giờ trống, dòng "Còn thiếu: Chưa điền tên sự kiện" dù tên đã điền (tự hết sau khi tải xong) — danh sách "còn thiếu" tính trước khi dữ liệu tải xong nên báo sai tạm thời (§18.15).

## Đã giải thích — KHÔNG phải lỗi

- **BT-M6-07 của task (wizard sửa không chặn bước 4 khi thiếu lễ tân):** task mở lại wizard ở chế độ sửa SAU KHI sự kiện đã OPEN. §10.3: quy tắc gán lễ tân "chỉ áp dụng khi tạo mới sự kiện chưa mở; sự kiện đã OPEN thì không chặn sửa bước 4 vì chưa gán lễ tân (chỉ nhắc nhẹ)". Nút Lưu luôn bật + dòng nhắc vàng chính là hành vi đúng spec cho sự kiện đã OPEN. **Không ghi BT.** Còn chưa rà: cổng bước 4 ở chế độ sửa với sự kiện DRAFT (chưa mở).

## Chưa rà

1. Viewport 1440px và 390px (hạn chế trình duyệt của task).
2. M6-06 nhánh lỗi: bước 1 lỗi thì 3 bước sau có báo "chưa chạy" (không phải "chưa đạt") không.
3. Nút "Gửi thử cho tôi" ở bước 3: nút không tồn tại nên không bấm/kiểm email test được (xem BT-32).
4. Dữ liệu isTest của "Chạy thử 1 lượt" có tự xoá sau test không (giao diện chỉ ghi chú, không có bằng chứng kiểm chứng trực tiếp).
5. Bước 5 có hiện dòng dẫn tới mục "Nhúng form vào trang web khác" với sự kiện chưa bật nhúng không (§10.3) — task không ghi nhận.
6. Cổng bước 4 ở chế độ sửa với sự kiện DRAFT (chưa mở).
7. Sự kiện [TEST] để nguyên trạng thái "Đang mở đăng ký" (0 đăng ký) — dọn sau khi rà xong (slug `test-ra-man-hinh-17-11`, ID `09aa34d3-532c-40ca-a62a-1fcbeec3ce80`).
