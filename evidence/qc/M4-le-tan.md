# BÁO CÁO RÀ MÀN M4 — Lễ tân quét QR (`/checkin/fef96456-ca71-4a24-ad61-6b2a72f3e579`)

- Ngày rà: 2026-11-17 08:31–08:40 (+07). Môi trường: Staging https://checkin-one-beta.vercel.app.
- Người rà: skill ra-soat-man-hinh (browser task, đăng nhập admin@picity.vn, không sửa mã; chỉ dùng dữ liệu test).
- Sự kiện mẫu: "[MẪU] Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park". Lúc đăng nhập, danh sách quản trị hiện 9 đã đăng ký / 3 đã check-in (3 lượt từ 13/11/2026).
- Hạn chế: thiết bị rà không có camera (không kiểm được quét camera thật và nút đèn pin thật); không đặt được viewport đúng 1440px/390px (kiểm ở 1920×889).

## Bảng kết quả

| Ca | Kết quả | Ghi chú |
|---|---|---|
| M4-01 | ❌ (một phần) | Khung camera có, nút "🔦 Đèn" có (mờ khi không có camera), chấm xanh trạng thái kết nối có, có nút bật/tắt âm báo. Nhưng trên desktop 1920px khung chỉ rộng ~640px (~1/3 màn hình), hai bên khoảng trống tối lớn — không "chiếm phần lớn màn hình" → BT-20. Thiết bị không có camera nên hiện "Không tìm thấy camera trên thiết bị." + nút "Bật lại camera". |
| M4-02 | ❌ | Nhập PCT-MAU-ZQW7BE (đối chiếu quản trị: "Đã có vé", chưa check-in) trả panel đỏ "MÃ KHÔNG HỢP LỆ" cả 3 lần (bấm "Quét" ×2, Enter ×1) → BT-14. Panel SUCCESS chỉ đạt được qua tra cứu tay → "Xác nhận Check-in": panel xanh toàn màn hình, chữ "ĐÃ CHECK-IN" lớn, tên + chip Sale màu xanh + ghi chú "Lưu ý lễ tân: Kiểm tra thẻ chuyên viên kinh doanh / sàn phân phối" + "Sàn Nam Long • 091****123", tự ẩn sau 2 giây, quét tiếp không cần bấm "Tiếp" ✅. Lệch: panel SUCCESS KHÔNG có ảnh đại diện dù vé có ảnh → BT-17; KHÔNG hiển thị giờ check-in → BT-21. Không có dòng "Đi cùng: n người" — đúng kỳ vọng (sự kiện không bật người đi cùng). Bộ đếm 3 → 4. |
| M4-03 | ❌ | Quét lại PCT-MAU-ZQW7BE sau khi đã check-in vẫn trả INVALID; panel ALREADY_CHECKED_IN toàn màn hình không bao giờ xuất hiện nên không kiểm được tính "giữ tới khi chạm đóng" → BT-15. Bù lại, tra cứu tay lại SĐT 0912000123 hiện banner đỏ "Khách đã check-in lúc: 08:34:43 17/11/2026" và ẩn nút "Xác nhận Check-in" — chặn trùng lặp đúng ở đường tra cứu. |
| M4-04 | ❌ (nội dung ✅, hành vi ❌) | Nhập PCT-MAU-XXXXXX → panel đỏ "MÃ KHÔNG HỢP LỆ / Mã không hợp lệ" ✅, nhưng TỰ ẨN sau 2 giây (footer ghi "Tự động quay lại quét tiếp sau 2 giây") thay vì GIỮ tới khi chạm đóng — quan sát tự ẩn 4 lần → BT-16. |
| M4-05 | ✅ (trừ BT-18) | Ô nhập chính kiêm tra cứu ("Tìm khách bằng số điện thoại hoặc mã vé"); nhập 0912000124 mở modal "Tra cứu tay 2 bước" hiện tên, SĐT che 091****124, Sàn Nam Long, mã vé PCT-MAU-ZY46FH, chip Sale → "✓ Xác nhận Check-in" → SUCCESS, bộ đếm 4 → 5. KHÔNG có nút "Tra tay" riêng ✅. Lệch: thẻ tra cứu KHÔNG hiển thị ảnh đại diện và KHÔNG hiển thị trạng thái → BT-18. |
| M4-06 | ✅ | Form quầy khớp form công khai: Họ tên*, SĐT*, Email*, Sàn* (đủ 4 Sàn), Loại người* (chỉ "Sale"), có upload avatar, KHÔNG có customFields (sự kiện không cấu hình — form công khai cũng không có). Nộp trống bị chặn "Vui lòng điền vào trường này" ✅. Đăng ký "Khách Quầy Test / 0912000129 / test0912000129@example.com / Sàn Nam Long" thành công, tạo vé ngay VÀ check-in ngay (checkbox "Check-in ngay lúc tạo" tick sẵn; không có nút "check-in luôn" riêng). Panel "Đăng ký tại quầy và check-in thành công", bộ đếm 5 → 6. Vé walk-in: PCT-MAU-MUP27E (panel không hiển thị mã vé → BT-22). Lưu ý đối chiếu BT-06: form quầy CÓ trường "Khung giờ tham dự" (mặc định "Ca sáng đợt 1") trong khi form công khai KHÔNG hiện khung giờ — khung giờ có tồn tại trong cấu hình sự kiện, form công khai không hiện. |
| M4-07 | ✅ | Có nút "← Về quản trị" ✅; có nút "Danh sách dự phòng khi mất mạng" (không tên "Khi mất mạng") ✅; modal "Quy trình dự phòng mất mạng" đủ 3 hướng dẫn §25.10 ✅; "Mở bản in dự phòng" mở tab danh sách in chỉ-đọc (snapshot 08:38:49 17/11/2026, 10 khách gồm cả vé walk-in, nhóm theo Sàn, có ô Ký tên/Xác nhận và ghi chú đối soát sau khi có mạng lại) ✅. |
| M4-08 | ❌ | Bộ đếm cập nhật đúng sau mỗi lần check-in (3 → 4 → 5 → 6) ✅, nhưng màn lễ tân CHỈ hiện "Đã check-in hôm nay: N", KHÔNG có "Tổng đăng ký: Y" → BT-19. Lúc mới tải trang bộ đếm hiện 0 rồi mới nhảy lên 3 (giá trị ban đầu sai). |
| M4-09 | ⏳ | Một trình duyệt không mô phỏng được 2 máy quét đồng thời thật. Kiểm được tới: quét nối tiếp vé đã check-in (M4-03) — đường quét trả INVALID, đường tra cứu tay chặn trùng và hiện giờ lần đầu; không xảy ra double check-in trong buổi rà. |
| M4-10 | ❌ (một phần) | "ĐÃ CHECK-IN" lớn ✅, "MÃ KHÔNG HỢP LỆ" lớn ✅, KHÔNG có nút "Mở lễ tân toàn màn hình" ✅, không ghi "2 bước" lên thao tác quét 1 bước ✅; nhưng chữ "Đã check-in rồi" KHÔNG xuất hiện ở đâu vì panel ALREADY_CHECKED_IN không kích được (xem BT-15). Modal tra cứu có tiêu đề "Tra cứu tay 2 bước" — đúng với luồng 2 bước của chính nó (Tìm → Xác nhận), không tính là lệch. |
| Escape | ✅ | 2 vé tên XSS (PCT-MAU-M93A3W "alert(1)", PCT-MAU-3ZZQPQ '"> ') hiển thị dạng text thuần trên thẻ tra cứu tay, danh sách quản trị và bản in dự phòng; không có alert/script nào chạy. Cả 2 vé vẫn "Đã có vé" (không check-in trong buổi rà). |

## Giờ check-in (17/11/2026, đối chiếu danh sách quản trị)

- PCT-MAU-ZQW7BE (Nguyễn Thị Test): 08:34:43, phương thức MANUAL (quét trực tiếp thất bại, check-in qua tra cứu tay).
- PCT-MAU-ZY46FH (vé tra tay): 08:36:18, MANUAL.
- Vé walk-in PCT-MAU-MUP27E (Khách Quầy Test): 08:37:10, ADMIN.
- Trước buổi rà đã có 3 lượt check-in ngày 13/11/2026: PCT-MAU-PGTGUH 16:15:28, PCT-MAU-U7HZU6 16:33:36, PCT-MAU-3J9P6T 16:38:39.
- Tổng đăng ký sau buổi rà: 10 (lúc đầu 9), đã check-in: 6.

## Điểm lệch — BT-14..BT-22

- **BT-14** (M4-02) — **NGHIÊM TRỌNG**: Quét/nhập mã vé hợp lệ ở trạng thái REGISTERED luôn trả panel "MÃ KHÔNG HỢP LỆ" (thử 3 lần với PCT-MAU-ZQW7BE), trong khi tra cứu tay cùng vé tìm thấy và check-in được. Hậu quả: luồng check-in chính của màn lễ tân (quét QR) không dùng được; lễ tân bắt buộc phải tra tay từng khách. Spec §7.4 (INVALID = chữ ký sai / mã không tồn tại / đã huỷ / đã thu hồi — vé này không thuộc trường hợp nào), §10.1. Câu hỏi cho dev: API #6 (quét) có chấp nhận mã vé trần không, hay chỉ chấp nhận payload QR đã ký? Nếu chỉ chấp nhận payload đã ký thì UI không được để lễ tân gõ mã trần rồi trả INVALID — phải chuyển sang tra cứu tay. Quét bằng camera thật chưa kiểm được (thiết bị rà không có camera).
- **BT-15** (M4-03): Quét lại vé đã check-in cũng trả INVALID thay vì panel ALREADY_CHECKED_IN (lý do + giờ lần đầu, giữ tới khi chạm). Hậu quả: lễ tân quét nhầm vé đã vào sẽ thấy báo "mã sai", không biết khách đã vào lúc nào. Có thể là hệ quả của BT-14 (đường quét từ chối mọi mã) — kiểm lại sau khi sửa BT-14.
- **BT-16** (M4-04): Panel INVALID tự ẩn sau 2 giây thay vì giữ tới khi lễ tân chạm để đóng (footer panel cũng ghi "Tự động quay lại quét tiếp sau 2 giây"). §10.1: ALREADY_CHECKED_IN / INVALID giữ tới khi chạm. Hậu quả: lễ tân chưa kịp đọc/xử lý mã sai thì panel đã biến mất.
- **BT-17** (M4-02): Panel SUCCESS không hiển thị ảnh đại diện dù khách có ảnh đại diện. §10.1: panel SUCCESS kèm "ảnh đại diện nhỏ + họ tên + Sàn". Hậu quả: lễ tân mất một kênh đối chiếu khuôn mặt. (Cùng họ vấn đề ảnh với BUG-02 ở LCD — ảnh đã có trên `/t/`, màn lễ tân không render.)
- **BT-18** (M4-05): Thẻ kết quả tra cứu tay không hiển thị ảnh đại diện và không hiển thị trạng thái đăng ký/check-in. §10.1: tra cứu hiện "tên, Sàn, ảnh, trạng thái". Hậu quả: lễ tân tra tay không phân biệt được khách chưa đến/khách đã check-in nếu không nhìn banner đỏ.
- **BT-19** (M4-08): Màn lễ tân không có "Tổng đăng ký: Y" — chỉ có "Đã check-in hôm nay: N". §10.1: bộ đếm realtime "Đã check-in: X / Tổng đăng ký: Y". Ngoài ra lúc mới tải trang bộ đếm hiện 0 rồi mới nhảy lên 3. Hậu quả: lễ tân không biết tổng số khách phải đón; số 0 ban đầu gây hiểu nhầm.
- **BT-20** (M4-01): Khung camera trên desktop 1920px chỉ rộng ~640px (~1/3 màn hình), hai bên khoảng trống tối lớn — không "chiếm phần lớn màn hình" (§10.1). Hậu quả: vùng quét nhỏ, khó căn QR ở khoảng cách xa.
- **BT-21** (nhỏ, M4-02): Panel SUCCESS không hiển thị giờ check-in; giờ chỉ tra được ở danh sách quản trị. (Spec chỉ bắt buộc hiện giờ ở panel ALREADY_CHECKED_IN, nên mức nhẹ.)
- **BT-22** (nhỏ, M4-06): Sau đăng ký tại quầy, panel thành công không hiển thị mã vé mới tạo (phải tra ở quản trị mới biết PCT-MAU-MUP27E).

## Chưa rà

1. Viewport 1440px và 390px (hạn chế trình duyệt của task).
2. Đồng thời thật 2 máy quét (M4-09).
3. Quét bằng camera thật và nút đèn pin thật (thiết bị rà không có camera).
4. Panel ALREADY_CHECKED_IN toàn màn hình + tính giữ-tới-khi-chạm (không kích được qua quét — xem BT-14/BT-15).
5. Nút "Tải danh sách Excel" trong modal dự phòng (chưa bấm tải).
6. Hành vi khi mất mạng thật (chỉ kiểm danh sách dự phòng đã tải sẵn, chưa ngắt mạng).
7. `customFields` ở form quầy (sự kiện mẫu không cấu hình trường tuỳ biến — cần sự kiện có customFields để kiểm; BUG-04 đã báo sửa xong nhưng chưa kiểm được ở đây).
