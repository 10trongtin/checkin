# BÁO CÁO RÀ MÀN M5 — Màn chào LCD (`/lcd/[eventId]`)

- Ngày rà: 2026-11-17 08:42–08:52 (+07). Môi trường: Staging https://checkin-one-beta.vercel.app.
- Người rà: skill ra-soat-man-hinh (browser task, đăng nhập admin@picity.vn, không sửa mã; chỉ dùng dữ liệu test).
- Sự kiện mẫu: "[MẪU] Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park" (ID fef96456-ca71-4a24-ad61-6b2a72f3e579).
- Viewport thực tế: 1919×998 đầu phiên (M5-01/02/03); giữa phiên cửa sổ thu nhỏ còn 1082×700 (M5-04/05/06/09). Không chạy đúng chế độ toàn màn hình 1920×1080 (F11/TV thật).

## ⚠️ SỰ CỐ PHÁT SINH TRONG LÚC RÀ — LINK MÀN CHÀO CŨ ĐÃ CHẾT (BT-28)

Ở ca M5-07, task chỉ bấm "Tạo link màn chào mới" để mở hộp thoại rồi bấm "Giữ link cũ" để huỷ — đúng quy trình được giao, tuyệt đối không bấm "Tạo link mới". Nhưng nút "Tạo link mới" trong hộp thoại đã ở trạng thái "Đang tạo..." (disabled) từ trước khi bấm huỷ, nút ngoài trang cũng chuyển "Đang tạo...", sau đó khung link mới xuất hiện và tab LCD cũ (mở lúc 08:44) chuyển thành "Sai token hiển thị" lúc ~08:45. Kết luận: **hộp thoại xác nhận không chặn việc xoay link — chỉ mở hộp thoại đã kích hoạt xoay link**. Link màn chào mà người dùng đang giữ đã chết. Link mới đang hiển thị một lần trong khung xanh ở wizard bước 4 (tab t1 trong cửa sổ trình duyệt của task) — **cần sao chép link mới từ đó trước khi rời trang** (không ghi giá trị token vào báo cáo). Task đã mở lại màn chào bằng link mới (tab t4, đang hoạt động) để hoàn thành các ca còn lại. Đây là lần thứ 2 link màn chào của sự kiện mẫu bị xoay ngoài ý muốn trong lúc rà (lần 1: kiểm tra LCD ngày 16/11 lúc 15:55).

## Bảng kết quả

| Ca | Kết quả | Ghi chú |
|---|---|---|
| M5-01 | ✅ | Mở LCD với token sai → màn hình đen, tiêu đề đỏ "Sai token hiển thị", dòng phụ "Vui lòng mở màn hình chào bằng đúng liên kết có mã hiển thị hợp lệ." |
| M5-02 | ❌ | Bấm "Mở màn chào" → mở tab mới, URL sạch `/lcd/<id>` không hiện token, không tạo link mới, không giết link cũ (phần này đúng). Nhưng KHÔNG phải 1 nút duy nhất: trên cùng một trang có 2 nút cùng tên "Mở màn chào" (một ở thanh tab trên cùng, một trong khu vực màn hình chào) — gặp ở cả dashboard lẫn wizard bước 4 → BT-25. |
| M5-03 | ❌ | Màn chờ chỉ có chữ "PICITY" (text trong khung viền, góc trái), đồng hồ trực tiếp và tên sự kiện. THIẾU: ngày giờ/địa điểm sự kiện, tổng đã đăng ký/đã check-in, danh sách 3–5 người vừa check-in (3 ca sáng 17/11 — 08:34:43, 08:36:18, 08:37:10 — không ca nào hiện), câu chào đã cấu hình ở bước 4 ("Chào mừng Quý khách đến với sự kiện"). Kiểm lại sau ca check-in mới lúc 08:46 và sau 5 giây chờ: vẫn không có gì thêm. Ở bước 4 cũng không thấy tùy chọn bật/tắt tổng/danh sách vừa check-in → BT-26. |
| M5-04 | ❌ (1 điểm) | Walk-in "Khách LCD Test" (0912000130, upload avatar 1×1 đỏ, tick "Check-in ngay lúc tạo" + 2 ô đồng ý) → check-in 08:46:52, vé PCT-MAU-VKS2X5. Màn chào hiện ngay: ảnh đại diện lớn nhất chính giữa (hình tròn đỏ — đúng là ảnh test 1×1 màu đỏ, xem ghi chú avatar dưới), viền xanh + dấu tick, "TRÂN TRỌNG CHÀO MỪNG", tên cỡ lớn nhất, "Sàn Nam Long", "Giờ check-in: 08:46", chip "SALE" màu xanh dương, KHÔNG hiện SĐT/Email/mã vé đầy đủ. LỆCH: dòng "Mã vé: ••••86CC" — 4 ký tự cuối này KHÔNG phải của mã vé thật PCT-MAU-VKS2X5 (đuôi thật là S2X5). Lặp lại ở 2 vé sau (AGYNNB hiện ••••2A50, 3ZZQPQ hiện ••••D450) → lỗi hệ thống, không phải sai số một lần → BT-27. Trễ: màn chào đã hiện trong cùng phút 08:46 với check-in (ước lượng vài giây) — KHÔNG đo được chính xác từng giây nên không khẳng định được dự đoán ≤ 2 giây (màn chào chỉ hiện giờ:phút) → ⏳. |
| M5-05 | ❌ theo task — **ĐÃ ĐIỀU CHỈNH SAU KHI ĐỐI CHIẾU SPEC (xem dưới)** | Phát hiện quan trọng: form quầy CÓ ô đồng ý riêng cho LCD — "Đồng ý hiển thị tên và ảnh trên màn hình chào LCD" — ngoài ô bắt buộc và ô tùy chọn nhận ưu đãi. Khách "Khách Ẩn LCD Test" (0912000131, PCT-MAU-AGYNNB, check-in 08:47:58) chỉ tick ô bắt buộc, KHÔNG tick ô LCD — vẫn hiện màn chào đầy đủ tên, Sàn, chip SALE, giờ 08:47; chỉ khác là không có ảnh upload nên hiện vòng tròn chữ viết tắt "KT". |
| M5-06 | ❌ (phần tra cứu; hàng đợi đúng một phần) | Check-in liên tiếp 2 vé XSS qua tra cứu tay: 2 màn chào hiện lần lượt rồi về màn chờ lúc 08:50:51 (mỗi màn ~10 giây, đúng cấu hình "Thời lượng hiện lời chào: 10 giây"); bộ đếm lễ tân cập nhật ngay sau mỗi lần: 6→7→8→9→10 ✅. LỆCH: tra cứu tay bằng mã vé ở ô chính + nút "Quét" báo "MÃ KHÔNG HỢP LỆ" với cả 2 vé XSS và cả vé thường đối chứng PCT-MAU-M598CZ, dù cả 3 vé đều "Đã có vé" — phải đi vòng qua hộp thoại "Tra cứu tay 2 bước" (mở bằng SĐT, rồi tìm bằng mã vé trong hộp thoại) mới check-in được: alert(1) 08:50:04, '"> ' 08:50:20 (MANUAL). Đây là bằng chứng bổ sung cho BT-14 (đường quét từ chối mã vé trần). Hai lần check-in cách nhau 16 giây nên không tạo được dồn hàng đợi thực sự — giới hạn tối đa 3 người chưa kiểm được → ⏳. |
| M5-09 | ⏳ (một phần) | Vé '"> ' (PCT-MAU-3ZZQPQ) ✅ trực tiếp trên màn chào LCD: tên hiện dạng text thuần '"> ' (cả tiêu đề lớn và vòng tròn viết tắt), không có alert/script nào chạy. Vé "alert(1)" (PCT-MAU-M93A3W) ⏳ chưa quan sát trực tiếp trên màn chào LCD (màn chào đã chạy xong trong lúc task đang check-in vé thứ hai) — chỉ thấy tên dạng text thuần ở hộp thoại tra cứu, overlay "ĐÃ CHECK-IN alert(1)" ở lễ tân và danh sách đăng ký, không có alert nào bật. |
| M5-07 | ❌ NGHIÊM TRỌNG | Hộp thoại mở ra đúng: tiêu đề "Xác nhận tạo link màn chào mới", câu cảnh báo ĐÚNG NGUYÊN VĂN "Link màn chào đang dùng sẽ ngừng hoạt động ngay — TV/màn hình đang mở bằng link cũ sẽ hiện 'Sai token hiển thị'. Bạn có chắc muốn tạo link mới không?", đủ 2 nút [Tạo link mới] [Giữ link cũ]. Nhưng chỉ mở hộp thoại rồi bấm "Giữ link cũ" vẫn xoay link và giết link cũ → BT-28 (xem sự cố đầu báo cáo). Ngoài ra 2 nút "Tạo link màn chào mới" và "Ngắt kết nối" đặt cạnh nhau trong cùng một hàng — trái §10.2 ("không được đặt cạnh nhau; nút 'Ngắt kết nối' phải nằm riêng") → BT-29. |
| M5-08 | ✅ (có lưu ý) | Trạng thái hiện rõ bằng câu "Đã có link mở màn hình chào đang hoạt động (chỉ hiển thị mã TV 1 lần lúc cấp mới)." kèm nút "Mở màn chào" trong khung ở wizard bước 4; không có nút "Sao chép link" thường trực — nút "Sao chép" chỉ xuất hiện trong khung xanh một lần lúc cấp/xoay link mới. Lưu ý: trạng thái là câu văn chứa "đang hoạt động", không phải nhãn/badge "Đang hoạt động". |

## Điều chỉnh sau khi đối chiếu spec — M5-05 KHÔNG phải lỗi như task ghi

Task ghi BT-M5-05: "ô đồng ý hiển thị LCD không được tôn trọng — khách không đồng ý vẫn bị hiện tên đầy đủ". Đối chiếu §10.2: "người dự chưa đồng ý mục đích hiện ảnh trên LCD thì màn chào **không hiện ảnh thật** — hiện avatar initials thay thế (**họ tên vẫn hiện**, trừ khi văn bản đồng ý đã duyệt quy định khác)". Vậy **hiện tên là đúng spec** — ô LCD_DISPLAY chỉ quyết định ẢNH, không quyết định tên. Khách test AGYNNB không upload ảnh nên hiện initials "KT" — đúng cả hai trường hợp (không có ảnh / không đồng ý). **Kết luận: không ghi BT cho việc hiện tên.** Phần chưa kiểm được: khách CÓ ảnh upload nhưng KHÔNG đồng ý LCD → màn chào phải hiện initials, không hiện ảnh thật. Cần rà lại ca này (form quầy đã có ô LCD riêng nên làm được qua walk-in với ảnh thật).

## Phát hiện liên quan BT-04 (ô đồng ý) — hai form không giống nhau

- Form công khai (M1): chỉ 1 ô đồng ý chung → BT-04 (FAIL §15).
- Form tại quầy (M5): có 3 ô — bắt buộc "Đồng ý xử lý dữ liệu...", riêng "Đồng ý hiển thị tên và ảnh trên màn hình chào LCD", tùy chọn nhận ưu đãi.
- Hai form không nhất quán về số ô đồng ý. Cần kiểm ở M8: `registration_consents` của đăng ký qua form công khai (PCT-MAU-ZQW7BE) ghi mấy dòng/mục đích nào, so với đăng ký qua quầy (PCT-MAU-VKS2X5).

## Ghi chú avatar (ảnh test 1×1 màu đỏ)

Ảnh đại diện trên màn chào là hình tròn đỏ — đúng là file test `avatar-hop-le.png` (PNG 1×1 màu đỏ) đã upload, không phải lỗi render. Việc ảnh hiện được trên LCD cho thấy pipeline avatar tới LCD hoạt động (khác với BUG-02 trước đây). Cần rà lại với ảnh chân dung thật (file 4 màu 600×600 đã chuẩn bị ở `evidence/qc/test-files/avatar-that-4-mau.png`).

## Điểm lệch — BT-25..BT-29

- **BT-25** (M5-02): Trùng nút "Mở màn chào" — 2 nút cùng tên trên cùng một trang (dashboard và wizard bước 4), trái yêu cầu "1 nút duy nhất" (§10.2).
- **BT-26** (M5-03): Màn chờ thiếu ngày giờ/địa điểm, tổng đã đăng ký/đã check-in, danh sách 3–5 người vừa check-in và câu chào đã cấu hình; 3 ca check-in sáng 17/11 đều không hiện. Ở bước 4 không thấy tùy chọn bật/tắt các mục này (§10.2).
- **BT-27** (M5-04): Mã vé che trên màn chào không khớp mã vé thật (VKS2X5 hiện ••••86CC thay vì ••••S2X5; AGYNNB hiện ••••2A50; 3ZZQPQ hiện ••••D450). Các giá trị hiện ra giống đuôi của một mã băm/ID khác, không phải 4 ký tự cuối của mã vé (§10.2: mã vé có thể hiện 4 ký tự cuối nếu Admin bật).
- **BT-28** (M5-07) — **NGHIÊM TRỌNG**: Hộp thoại xác nhận xoay link không chặn việc xoay link — mở hộp thoại rồi bấm "Giữ link cũ" vẫn tạo link mới và vô hiệu link cũ (§10.2: xoay mã phải xác nhận 2 bước, chỉ khi bấm [Tạo link mới] mới xoay mã). Hậu quả: link màn chào người dùng đang giữ đã chết (xem sự cố đầu báo cáo).
- **BT-29** (M5-07): Hai nút "Tạo link màn chào mới" và "Ngắt kết nối" đặt cạnh nhau trong cùng một hàng, trái §10.2 ("không được đặt cạnh nhau; nút 'Ngắt kết nối' phải nằm riêng, có xác nhận riêng").

## Dữ liệu test đã tạo/thay đổi

- 2 khách walk-in mới: Khách LCD Test PCT-MAU-VKS2X5 (check-in 08:46:52); Khách Ẩn LCD Test PCT-MAU-AGYNNB (check-in 08:47:58).
- 2 vé XSS đã check-in: PCT-MAU-M93A3W 08:50:04, PCT-MAU-3ZZQPQ 08:50:20.
- Tổng sự kiện mẫu: từ 10 đã đăng ký/6 đã check-in lên 12 đã đăng ký/10 đã check-in.
- Link màn chào đã bị xoay ngoài ý muốn lúc ~08:45 (BT-28) — link mới đang hiển thị một lần ở wizard bước 4 (tab t1), màn chào bằng link mới đang mở ở tab t4.

## Chưa rà

1. Giới hạn hàng đợi tối đa 3 người trên LCD (cần ≥3 check-in dồn trong 10 giây).
2. Màn chào của vé tên "alert(1)" trên LCD (chưa quan sát trực tiếp).
3. Trễ màn chào ≤ 2 giây chính xác từng giây (chỉ ước lượng được "vài giây", cùng phút 08:46).
4. LCD ở đúng chế độ toàn màn hình 1920×1080 (F11/TV thật).
5. Khách CÓ ảnh upload nhưng KHÔNG đồng ý LCD → màn chào phải hiện initials, không hiện ảnh thật (xem điều chỉnh M5-05).
6. Render avatar với ảnh chân dung thật (file 4 màu đã chuẩn bị).
