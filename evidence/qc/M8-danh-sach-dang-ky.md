# BÁO CÁO RÀ MÀN M8 — Admin danh sách đăng ký

- Ngày rà: 2026-11-17 09:18–09:22 (+07). Môi trường: Staging https://checkin-one-beta.vercel.app.
- Người rà: skill ra-soat-man-hinh (browser task, đăng nhập admin@picity.vn, không sửa mã; chỉ thay đổi 2 dữ liệu test đã giao: duyệt 1 đăng ký test, sửa checkedInPartySize của 1 vé mẫu).
- Sự kiện mẫu: "[MẪU] Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park" (ID fef96456-ca71-4a24-ad61-6b2a72f3e579). Sự kiện [TEST]: ID 09aa34d3-532c-40ca-a62a-1fcbeec3ce80.
- Viewport thực tế: 1082×690 (ảnh chụp màn hình); không đặt được 1440px/390px.

## Bảng kết quả

| Ca | Kết quả | Ghi chú |
|---|---|---|
| M8-01 | ❌ (một phần) | Mỗi dòng có đủ tên / SĐT / email / Sàn / loại khách / khung giờ / mã vé / trạng thái, NHƯNG KHÔNG có cột "giờ đăng ký" — chỉ có giờ check-in trong cột Trạng thái với vé đã check-in; vé "Đã có vé" không hiển thị thời gian nào → BT-56. Tìm kiếm hoạt động cả 3 cách: "0912000123" → 1 kết quả (ZQW7BE), "alert(1)" → 1 kết quả (M93A3W), "PCT-MAU-ZQW7BE" → 1 kết quả. Lưu ý: lần thử tìm SĐT đầu tiên (09:19) danh sách vẫn hiện đủ 12 dòng, thử lại thì lọc đúng — có thể do race lúc tải trang (chưa xác định được là lỗi thật hay race). |
| M8-02 | ✅ (có lệch) | Tổng quan /admin hiện đúng "1 đăng ký đang chờ duyệt — Cần duyệt để khách nhận vé QR (ưu tiên: [TEST] Rà màn hình 17/11)" + nút "Mở danh sách chờ duyệt". Đã DUYỆT "Khách Test Duyệt" (SĐT 0912000132, email test0912000132@example.com) lúc 09:20. Mã vé mới cấp: **PCT-NTQC9Q**. Trạng thái sau duyệt: "Đã có vé" (REGISTERED); chi tiết vé ghi "EMAIL GẦN NHẤT: INVITATION (SENT)" — email thiệp đã gửi (địa chỉ test, không có hộp thư thật để xác nhận đã nhận). KHÔNG check-in vé này (sự kiện [TEST] vẫn "Đã đến: 0", hàng chờ duyệt đã hết, mục "Việc cần xử lý" biến mất khỏi Tổng quan). Lệch: trang Duyệt đăng ký hiển thị sai "Khách tự do" và khung giờ "—" trong khi danh sách Đăng ký sau duyệt hiển thị đúng "Sàn Picity Miền Nam" + "Ca 1 (Đầu giờ)" → BT-57; nút Duyệt duyệt ngay 1 lần bấm, không có hộp thoại xác nhận → BT-58. |
| M8-03 | ❌ (một phần) | Chi tiết 2 vé có đủ tên/SĐT/email/Sàn/loại/người đi cùng/mã vé/email gần nhất, NHƯNG KHÔNG hiển thị khung giờ, giờ đăng ký, lịch sử check-in (khung giờ chỉ thấy ở bảng danh sách) → BT-59. Bảng đồng ý: PCT-MAU-ZQW7BE (form công khai, PUBLIC, textVersion vDRAFT-0.0, 08:19:22 17/11/2026) ghi 3 dòng — EVENT_PROCESSING Đồng ý, LCD_DISPLAY Rút lại, MARKETING Rút lại; PCT-MAU-VKS2X5 (form quầy, WALK_IN, v1.0, 08:46:52 17/11/2026) ghi 3 dòng — EVENT_PROCESSING Đồng ý, LCD_DISPLAY Đồng ý, MARKETING Rút lại. Đối chiếu BT-04: form công khai chỉ có 1 ô nhưng hệ thống vẫn ghi 3 dòng đồng ý (2 dòng "Rút lại" cùng giây với dòng đồng ý) và textVersion là vDRAFT-0.0, khác v1.0 của form quầy → BT-60. Hồ sơ vừa duyệt (NTQC9Q) có mẫu đồng ý giống ZQW7BE (PUBLIC, vDRAFT-0.0, EVENT đồng ý, LCD+Marketing rút). |
| M8-04 | ✅ | Sửa được checkedInPartySize của vé ZQW7BE từ 1 → 2 (lý do "Rà màn hình M8-04 ngày 17/11: kiểm tra sửa tổng người đã đến của vé test"); form bắt buộc nhập lý do và ghi "lưu vào nhật ký". Nhật ký hoạt động /admin/audit-logs ghi dòng registration.party_size.change lúc 09:20:09 với oldValue 1, newValue 2, lý do, ticketCode PCT-MAU-ZQW7BE, changedBy admin. Audit của lần duyệt cũng có: 09:20:51 "Duyệt đăng ký", ticketCode PCT-NTQC9Q, previousStatus PENDING_APPROVAL. (Sau lần sửa này, "Đã đến" trên dashboard thành 10 lượt / 12 người, tăng từ 11 người.) |
| M8-05 | ⏳ | Form "Đăng ký tại quầy" (trang lễ tân /checkin/fef96456...) chỉ có Họ tên / SĐT / Email / Sàn / Loại / Ảnh đại diện / Khung giờ / Check-in ngay + 3 ô đồng ý, KHÔNG có trường tuỳ chỉnh nào — đúng dự đoán vì sự kiện mẫu không có customFields cấu hình; không có customFields để thử nên không kiểm được việc hiển thị khi có cấu hình. Ghi thêm: form quầy cũng không có trường "người đi cùng". |
| M8-06 | ✅ | Tên "alert(1)" (vé M93A3W) và '"> ' (vé 3ZZQPQ, SĐT 0912000126) hiển thị dạng text thuần cả ở danh sách và chi tiết admin; không có alert/script nào chạy trong suốt phiên rà. |
| M8-07 | ✅ | Nút "Xuất Excel" trên trang Đăng ký tải được file (28 KB, đã tải về qua trình duyệt; chỉ xác nhận tải được, không đọc nội dung file). |

## Trạng thái hiện tại của sự kiện mẫu (bằng chứng BT-51, ghi lúc 09:19–09:22)

- Danh sách sự kiện /admin: "[MẪU] Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park — Đang mở đăng ký — 20:26 • 10/12/2026 • Trung tâm Hội nghị White Palace, 194 Hoàng Văn Thụ, Phường 9, Phú Nhuận, TP.HCM — Đăng ký: 12, Đã đến: 10", không còn nhãn "Cần duyệt".
- Trang công khai: "20:26, Thứ Năm, 10 tháng 12, 2026", địa điểm White Palace như trên, đếm ngược 23 ngày 11 giờ; form công khai chỉ có 1 ô đồng ý; không có thông báo "Cần duyệt" ở đâu trên trang.
- Tổng quan sự kiện mẫu: chỉ hiện địa điểm White Palace (không hiện ngày/giờ), "Chờ duyệt 0 hồ sơ", ĐÃ ĐĂNG KÝ 12, ĐÃ ĐẾN 10 lượt (12 người — tăng từ 11 người sau lần sửa M8-04 lúc 09:20), email 17 log / 17 SENT / 0 FAILED.
- Kết luận: trạng thái "trước wizard" (13/11 16:00–14/11 18:00 + "Cần duyệt") KHÔNG còn thấy ở bất cứ đâu; dữ liệu hiện tại khớp trạng thái "sau wizard" mà màn M7 báo (10/12 20:26 + White Palace + không còn "Cần duyệt"). Điều này củng cố BT-51 (dữ liệu thật sự đã đổi hoặc đã là 10/12 từ trước), nhưng giá trị "trước" 13/11 vẫn chỉ có 1 quan sát duy nhất của màn M7 lúc 09:06 — chưa xác minh độc lập được.

## Điểm lệch — BT-56..BT-63

- **BT-56** (M8-01): Bảng Đăng ký không có cột "giờ đăng ký"; vé chưa check-in không hiển thị thời gian nào.
- **BT-57** (M8-02): Trang Duyệt đăng ký hiển thị sai Sàn ("Khách tự do" thay vì "Sàn Picity Miền Nam") và khung giờ ("—" thay vì "Ca 1"); danh sách Đăng ký sau duyệt hiển thị đúng.
- **BT-58** (M8-02): Nút "Duyệt" duyệt ngay không cần xác nhận (1 lần bấm).
- **BT-59** (M8-03): Chi tiết vé thiếu khung giờ, giờ đăng ký và lịch sử check-in (cả ZQW7BE và VKS2X5).
- **BT-60** (M8-03, liên quan BT-04): Lịch sử đồng ý của vé qua form công khai ghi 3 mục đích với textVersion "vDRAFT-0.0" (khác "v1.0" của vé quầy), 2 dòng "Rút lại" cùng giây với dòng đồng ý — khách chưa từng thấy 2 mục đích LCD/MARKETING nhưng hệ thống vẫn ghi "Rút lại" cho chúng. Văn bản đồng ý của form công khai vẫn là bản nháp (DRAFT-0.0) — Legal chưa duyệt.
- **BT-61** (M8-01): SĐT hiển thị đầy đủ trong bảng Đăng ký nhưng bị che (091***131) ở mục "Check-in gần đây" trên Tổng quan sự kiện — không nhất quán về che SĐT.
- **BT-62** (M8-01): Mã vé PCT-MAU-T2JPMX hiển thị kèm hậu tố "v3" trong bảng (PCT-MAU-T2JPMXv3) — cần làm rõ là badge phiên bản hay một phần mã vé.
- **BT-63** (M8-08, ngoài ma trận): Mở "Cấu hình sự kiện" (wizard) của sự kiện mẫu hiện trạng thái "Bản nháp" với tên/ngày trống và địa điểm "Trung tâm Hội nghị Picity" (khác dữ liệu đang chạy là White Palace 10/12 20:26) — rủi ro ghi đè nếu ai đó lưu. Task KHÔNG lưu gì ở trang này. Cùng họ với BT-52 (wizard tải lần đầu hiện dữ liệu cũ/sai) và BT-51 (bản nháp wizard khác dữ liệu live).

## Dữ liệu đã thay đổi (đều thuộc phạm vi giao)

- Duyệt đăng ký test "[TEST] Rà màn hình 17/11" → vé **PCT-NTQC9Q** (REGISTERED, chưa check-in).
- Sửa checkedInPartySize của vé mẫu PCT-MAU-ZQW7BE từ 1 → 2 kèm lý do (audit đã ghi).
- Không sửa/xoá dữ liệu thật nào khác; sự kiện "[TEST] QC SK-MO 17/11" (4 đăng ký) không động tới.

## Chưa rà

1. Viewport 1440px và 390px (kích thước thực tế khi rà là 1082×690, bố cục ở kích thước này không thấy tràn/vỡ).
2. Nội dung file Excel xuất ra (chỉ xác nhận tải được).
3. Việc nhận email thiệp tại test0912000132@example.com (chỉ xác nhận trạng thái INVITATION SENT trong chi tiết vé; địa chỉ test không có hộp thư thật).
4. Hiển thị customFields khi có cấu hình (sự kiện mẫu không có customFields — xem M8-05).
5. Lần thử tìm SĐT đầu tiên chưa lọc (xem ghi chú M8-01) chưa xác định được có phải lỗi thật hay race lúc tải trang.
