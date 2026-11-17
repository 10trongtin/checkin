# LỆNH SỬA BT SAU RÀ SOÁT MÀN HÌNH (17/11/2026) — cho Antigravity

## Phạm vi

- Sửa **74 BT còn mở** từ đợt rà soát toàn bộ 9 màn hình ngày 17/11/2026 (skill ra-soat-man-hinh).
- Nguồn: `evidence/qc/SO-BT.md` (BT-01…BT-78; 4 mục đã rút lại: BT-05, BT-40, BT-41, BT-55 — KHÔNG sửa) và các báo cáo `evidence/qc/M1-form-dang-ky.md`, `M2-ban-nhung.md`, `M3-trang-thiep.md`, `M4-le-tan.md`, `M5-man-chao-lcd.md`, `M6-wizard.md`, `M7-dashboard.md`, `M8-danh-sach-dang-ky.md`, `M9-super-admin.md`.
- Lệnh này KHÔNG thay thế `Lenh_Sua_bug_sau_nghiem_thu_vong1.md` (FIX-01…FIX-05 — đã báo sửa xong, chưa kiểm chứng). Chỗ nào trùng nhau đã ghi rõ trong từng mục (BT-65 trùng FIX-03/BUG-03; BT-17/BT-18 cùng họ BUG-02 nhưng là bề mặt khác).
- Chạy từng gói theo thứ tự S1 → S2 → S3 → S4. Mỗi gói xong mới sang gói sau.

## Quy tắc chung (áp dụng cho mọi gói)

1. **1 gói = 1 commit + typecheck + test + build + báo cáo F.4** (mẫu F.4 như các gói trước: liệt kê từng BT, file đổi, test chạy, kết quả). **FAIL thì DỪNG** — không làm gói sau.
2. **Không sửa spec để khớp code sai.** Chỗ nào code và spec mâu thuẫn mà chưa rõ hướng sửa thì ghi vào `DECISIONS-LOG.md` và dừng ở BT đó, không tự suy diễn.
3. **Không động enum `email_provider_type`** (quyết định BREVO vẫn chờ). **Không đổi hành vi `INVITE_ONLY`.** Email mời lỗi → `inviteState = FAILED`, không báo thành công giả.
4. **Không sửa dữ liệu live của sự kiện mẫu** nếu chưa đối chiếu DB (xem BT-51). Không xoá/sửa dữ liệu thật nào khác; chỉ dùng dữ liệu test (`[TEST]`, SĐT `0912000xxx`).
5. Sau mỗi gói, chạy lại toàn bộ test Phase 1 (không chỉ test mới) để kiểm hồi quy. Người dùng push lên GitHub bằng tay; Antigravity chỉ commit local.
6. Mỗi BT trong F.4 phải ghi rõ: đã sửa ở file nào, test nào chứng minh (tên file test + số ca), và cách kiểm lại trên staging (đường dẫn màn + thao tác).

## Quyết định mặc định (chủ dự án đổi được trước khi gửi)

Các mục này đã có hướng sửa mặc định trong gói S4; nếu chủ dự án muốn giữ nguyên thì gạch mục đó khỏi lệnh trước khi gửi:

- **BT-07** — Đổi câu lỗi email thành `"Email chưa đúng định dạng"` (theo ví dụ §6.2).
- **BT-08** — Đổi nhãn nút màn trùng SĐT thành `"Xem thiệp của tôi"` / `"Gửi lại thiệp qua Email"` (§6.5 — spec ghi tên nút, không có chữ "ví dụ").
- **BT-24** — Hiện giờ check-in trên trang `/t/` của vé đã check-in (spec không cấm; khách cần biết giờ mình đã vào).

---

## GÓI S1 — Chặn nghiệm thu (13 BT: BT-04, BT-14, BT-15, BT-28, BT-29, BT-39, BT-51, BT-52, BT-54, BT-60, BT-63, BT-64, BT-65)

### BT-04 + BT-60 — Form công khai chỉ có 1 ô đồng ý (FAIL §15)
- Form công khai phải hiện **3 ô riêng** như form tại quầy: (1) xử lý dữ liệu cá nhân — bắt buộc, (2) hiển thị tên và ảnh trên màn chào LCD — tuỳ chọn, (3) nhận ưu đãi/quảng cáo — tuỳ chọn. **Không ô nào được tick sẵn.** Nút gửi chỉ mở khi ô (1) đã tick (kèm dòng giải thích khi chưa tick, như hiện tại).
- Wizard bước 2 phải hiện đủ 3 trường đồng ý (không phải 1 trường cố định "ô đồng ý xử lý dữ liệu cá nhân").
- Hệ thống chỉ ghi dòng đồng ý cho mục đích khách **thực sự thấy và chọn** — không tự sinh dòng "Rút lại" cho mục đích khách chưa thấy (BT-60). Sau khi sửa, một đăng ký qua form công khai phải ghi đúng 3 dòng phản ánh lựa chọn thật của khách.
- **Văn bản đồng ý giữ nguyên `textVersion = "DRAFT-0.0"`** cho tới khi Legal duyệt — không tự đổi số phiên bản. Ghi rõ điều này vào `DECISIONS-LOG.md`.
- Kiểm lại: đăng ký test qua form công khai → `registration_consents` có 3 dòng đúng lựa chọn; đăng ký qua quầy vẫn 3 dòng như cũ.

### BT-14 + BT-15 — Ô quét lễ tân trả INVALID cho mã vé hợp lệ
- API quét/check-in (#6) phải chấp nhận **mã vé trần** (khách gõ tay hoặc QR giải mã ra mã vé) của vé đang REGISTERED — không được trả INVALID. Nếu API #6 chỉ chấp nhận payload QR đã ký thì UI phải chuyển mã gõ tay sang luồng tra cứu, **không trả INVALID**.
- Quét lại vé **đã check-in** phải hiện panel **ALREADY_CHECKED_IN** (lý do + giờ lần check-in đầu, giữ tới khi lễ tân chạm để đóng) — không trả INVALID (BT-15).
- Kiểm lại: nhập `PCT-MAU-ZQW7BE` (vé REGISTERED) → check-in thành công; nhập lại vé đã check-in → panel ALREADY_CHECKED_IN với đúng giờ lần đầu. Quét camera thật chưa kiểm được (thiết bị rà không có camera) — ghi rõ vào F.4.

### BT-28 + BT-29 — Hộp thoại xoay link LCD không chặn việc xoay
- Mở hộp thoại xoay link **không được tạo link mới**. Chỉ khi bấm nút xác nhận "Tạo link mới" mới xoay link. Hộp thoại phải hiện đúng cảnh báo nguyên văn: "Link màn chào đang dùng sẽ ngừng hoạt động ngay — TV/màn hình đang mở bằng link cũ sẽ hiện 'Sai token hiển thị'. Bạn có chắc muốn tạo link mới không?"
- Nút **"Ngắt kết nối" phải nằm riêng một hàng**, không đặt cạnh "Tạo link màn chào mới", và có xác nhận riêng (BT-29).
- Kiểm lại: mở hộp thoại rồi bấm "Giữ link cũ" → link cũ vẫn hoạt động (mở LCD bằng link cũ không ra "Sai token hiển thị").

### BT-39 + BT-64 — /super 404 khi tải trực tiếp; tải trực tiếp thì toàn bộ nút chết
- `/super` phải hiển thị khi tải trực tiếp, tải lại trang, bấm Back, hoặc bấm link "← Quay lại Super Admin Console" — không được 404 khi đang đăng nhập (BT-39).
- Sau khi tải trực tiếp `/super?tab=...`, toàn bộ điều khiển phải hoạt động (menu, tab, combobox, chuông, nút Đăng xuất) — không được chỉ hiển thị tĩnh (BT-64, nghi hydration thất bại sau full load). Hai BT này có thể cùng nguyên nhân (route chỉ render qua client-side) — sửa tận gốc, không vá từng nút.
- Kiểm lại: đăng nhập → tải lại `/super` → console hiển thị và mọi nút bấm được; mở `/super?tab=system` trực tiếp → điều khiển hoạt động.

### BT-51 + BT-52 + BT-63 — Wizard ghi đè / tải bản nháp cũ khác dữ liệu live
- **BƯỚC 1 — ĐỐI CHIẾU DB TRƯỚC KHI SỬA GÌ:** xác nhận ngày/giờ/địa điểm/chế độ đúng của sự kiện mẫu (`fef96456-ca71-4a24-ad61-6b2a72f3e579`) trong DB. **KHÔNG khôi phục mù theo 13/11** — trang công khai từ sáng 17/11 đã hiển thị 10/12/2026 20:26 + White Palace, còn quan sát "trước wizard" (13/11 + "Cần duyệt") chỉ có 1 lần duy nhất. Ghi kết quả đối chiếu vào F.4; nếu dữ liệu live hiện tại (10/12 + White Palace) là đúng thì không sửa dữ liệu, chỉ sửa code.
- **Sửa code:** chỉ xem/chuyển bước trong wizard **không được ghi gì vào dữ liệu live** (không autosave khi xem). Wizard phải tải **dữ liệu live của sự kiện** (không phải bản nháp cũ): tên/ngày/giờ/địa điểm/ký hiệu phải khớp dữ liệu đang chạy; không hiện "Trung tâm Hội nghị Picity" / ký hiệu "PCT" / ngày trống / cảnh báo "Chưa điền tên sự kiện" khi dữ liệu live đã có (BT-52, BT-63). Mở "Cấu hình sự kiện" của sự kiện mẫu phải hiện đúng White Palace + 10/12 20:26, không phải trạng thái "Bản nháp" trống.
- Kiểm lại: mở wizard sự kiện mẫu, chuyển qua các bước, không bấm Lưu → dữ liệu live không đổi (đối chiếu trước/sau bằng danh sách sự kiện + trang công khai).

### BT-54 — Route chi tiết tenant là route chết
- Nút "Chi tiết" của tenant phải mở được dữ liệu tenant (trang `/super/tenants/<id>` hoạt động, hoặc mở chi tiết dạng modal — theo thiết kế hiện có). Không được chỉ hiện banner "Not Found".
- Kiểm lại: bấm "Chi tiết" của Goi9 Tenant → thấy đủ thông tin tenant (tên, gói, admin, sự kiện, liên hệ).

### BT-65 — Danh sách phiếu hỗ trợ không thấy trong build hiện tại (trùng FIX-03/BUG-03)
- Tab Hệ thống → "Thông báo & Hỗ trợ" phải hiện **bảng phiếu hỗ trợ** (danh sách phiếu, lọc theo trạng thái, bấm vào xem chi tiết). API `GET /api/super/support-tickets` đã có ở tầng API (vòng 1) — việc cần làm là **hiện bảng trong UI**; nếu FIX-03 đã làm xong phần này thì chỉ kiểm lại và ghi rõ vào F.4.
- **Chi tiết phiếu** (xem nội dung, trạng thái, lịch sử) phải có — BUG-03 ghi nhận list có nhưng không có detail view; nếu FIX-03 chưa làm detail thì làm luôn trong gói này.
- Sửa luôn lỗi BUG-03: `<option value="CLOSED">` ở frontend không được backend tự đổi thành `RESOLVED` (`lib/super/support.ts:385`) — trạng thái phiếu phải đúng như người dùng chọn.
- Kiểm lại: mở tab "Thông báo & Hỗ trợ" → thấy bảng phiếu (dù 0 phiếu thì hiện "Không tìm thấy phiếu hỗ trợ nào." như build cũ); bấm 1 phiếu → xem được chi tiết; đổi trạng thái CLOSED → ghi đúng CLOSED.

---

## GÓI S2 — Chức năng sai/thiếu, màn M1/M3/M4/M5/M6 (21 BT)

### BT-03 + BT-53 — Nhãn nút gửi + cấu hình còn thiếu trong wizard
- Đổi nhãn mặc định của nút gửi form công khai thành **"Đăng ký & Nhận thiệp mời"** (§6.2) (BT-03).
- Thêm vào wizard 2 mục cấu hình (BT-53): (a) **nhãn nút gửi** — mặc định "Đăng ký & Nhận thiệp mời", Admin sửa được; (b) **hiển thị số chỗ còn** — mặc định hiển thị, Admin tắt được. Form công khai phải hiển thị đúng theo 2 cấu hình này.

### BT-06 (phần còn lại) — Form quầy hiện khung giờ dù cấu hình TẮT
- Form "Đăng ký tại quầy" chỉ hiện trường "Khung giờ tham dự" khi sự kiện **đang BẬT** chia theo khung giờ; khi TẮT thì ẩn (không dùng dữ liệu khung giờ cũ). Form công khai đã ẩn đúng — giữ nguyên.

### BT-10 — Loại người: chấm xanh giả + không báo lỗi bắt buộc
- Loại người là bắt buộc (§6.1): không có mặc định ngầm. Chấm xanh chỉ hiện khi khách **thực sự đã chọn**; gửi rỗng phải báo lỗi bắt buộc loại người (như các trường bắt buộc khác). Dev xác nhận trong F.4: có hay không có mặc định ngầm trước khi sửa.

### BT-16 — Panel INVALID tự ẩn sau 2 giây
- Panel INVALID (và panel ALREADY_CHECKED_IN) phải **giữ tới khi lễ tân chạm để đóng** — bỏ dòng "Tự động quay lại quét tiếp sau 2 giây" và hành vi tự ẩn.

### BT-17 + BT-18 — Màn lễ tân không hiện ảnh đại diện
- Panel SUCCESS sau check-in phải hiện **ảnh đại diện nhỏ + tên + Sàn** của khách (§10.1). Thẻ kết quả tra cứu tay phải hiện **ảnh đại diện + trạng thái đăng ký/check-in**. Ảnh đã có trên `/t/` — màn lễ tân phải render được ảnh đó (cùng họ BUG-02 nhưng là bề mặt khác).

### BT-19 — Bộ đếm lễ tân thiếu "Tổng đăng ký"
- Bộ đếm phải hiện **"Đã check-in: X / Tổng đăng ký: Y"** (§10.1). Lúc chưa tải xong dữ liệu thì hiện trạng thái đang tải, **không hiện 0** rồi mới nhảy lên số thật.

### BT-20 — Khung camera quá nhỏ trên desktop
- Khung camera trên desktop phải **chiếm phần lớn màn hình** (§10.1), không chỉ ~1/3 chiều rộng với hai bên khoảng trống tối lớn.

### BT-25 — Trùng nút "Mở màn chào"
- Mỗi trang chỉ có **1 nút "Mở màn chào" duy nhất** (§10.2) — dashboard và wizard bước 4 đều chỉ còn 1 nút. Nút mở tab mới với URL `/lcd/<id>` sạch, không hiện token.

### BT-26 — Màn chờ LCD gần như trống
- Màn chờ phải hiện: **ngày/giờ + địa điểm sự kiện, tổng đã đăng ký / đã check-in, 3–5 người vừa check-in gần nhất, và câu chào đã cấu hình** ở bước 4 (§10.2). Nếu spec yêu cầu bật/tắt từng mục thì thêm tùy chọn ở bước 4; nếu không thì hiện mặc định.

### BT-27 — Mã vé che trên màn chào sai
- Mã vé che trên màn chào phải là **4 ký tự cuối của mã vé thật** (ví dụ `••••S2X5`), không phải đuôi của một mã băm/ID khác.

### BT-30 — Bước 1 wizard không hiện giá trị hệ thống tự sinh
- Bước 1 phải hiện **slug / token LCD / subdomain dạng "đã xong"** (hệ thống tự sinh, chỉ đọc) — không để người dùng tự nhập giá trị kỹ thuật. Ngoài ra: đổi ngày bắt đầu thì **hạn chót đăng ký tự bám theo** (không phải sửa tay).

### BT-32 — Bước 3 thiếu cổng kiểm tra email
- Bước 3 phải có: **xem trước email thiệp, nút "Gửi thử cho tôi", nút "Bỏ qua — dùng cấu hình Email hiện tại"**. Nút "Lưu & Tiếp tục Bước 4" chỉ mở khi **đã gửi thử thành công HOẶC đã bấm "Bỏ qua"** (§10.3).

### BT-33 — Tên gọi LCD sai
- Khu vực LCD ở bước 4 gọi đúng **"Mã mở màn hình chào"** — không dùng từ "mã TV", không dùng từ "token" (§10.3).

### BT-34 — Xác nhận "gán lễ tân sau" không được lưu
- Tick **"Tôi sẽ gán tài khoản lễ tân sau"** phải được lưu và còn nguyên sau khi tải lại wizard; tóm tắt bước 4 phải phản ánh đúng (đã xác nhận gán sau, không phải "Chưa gán lễ tân").

### BT-35 — Bước 5 không có danh sách "còn thiếu"
- Bước 5 phải hiện **danh sách "còn thiếu"** tính từ các trường thật sự trống/không hợp lệ (§18.15). Dấu ✓ chỉ xanh khi bước đó **thật sự hợp lệ** — bước 4 chưa có lễ tân (và xác nhận gán sau đã mất) thì không được xanh.

### BT-36 — Tham số `?step=N` bị bỏ qua
- Mở `/admin/events/new?step=4` (và `?step=N` nói chung) phải mở wizard đúng bước đó ngay khi tải trang (§10.3).

### BT-37 — Thiếu nút nhanh "Màn hình chào LCD"
- Thêm nút nhanh **"Màn hình chào LCD"** trên trang Tổng quan (`/admin`) và trên dashboard sự kiện — mở đúng bước 4 wizard (kết hợp BT-36).

### BT-38 — Wizard tải lần đầu hiện dữ liệu sai tạm thời
- Trước khi dữ liệu tải xong, wizard phải hiện **trạng thái đang tải** — không được tính/hiện danh sách "còn thiếu" từ dữ liệu chưa tải (không báo "Chưa điền tên sự kiện" khi tên đã điền). Cùng họ BT-52.

### BT-50 — Wizard hiển thị cấu hình khác hành vi thực
- Wizard phải đọc **cấu hình live của sự kiện** (chế độ, khung giờ, người đi cùng) — không hiện "Mở tự do" khi sự kiện đang "Cần duyệt", không hiện TẮT khi dữ liệu có khung giờ/người đi cùng. Liên quan BT-51 (cùng gốc: wizard đọc bản nháp cũ thay vì dữ liệu live).

---

## GÓI S3 — Chức năng sai/thiếu, màn M7/M8/M9 (15 BT)

### BT-45 — Dashboard có thêm thẻ "BÁO CÁO SỰ KIỆN"
- Màn đầu dashboard chỉ có **3 số lớn + 1 nút "Xuất Excel"** (§10.4) — bỏ thẻ "BÁO CÁO SỰ KIỆN" (hoặc gộp 2 nút xuất của nó vào 1 nút "Xuất Excel" duy nhất). Sửa nhãn "Danh sách dự phòng khi mất mạng" không ngắt 2 dòng.

### BT-46 — "Đã đăng ký" không phân biệt lượt/người
- "Đã đăng ký" phải hiện **lượt + người** (ví dụ "12 lượt đăng ký (13 người)") như "Đã đến" đã làm ("10 lượt đăng ký (11 người)"). **Tổng số người đăng ký phải xuất hiện trên dashboard.** Bảng theo Sàn và biểu đồ phải đếm người (hoặc ghi rõ đơn vị là lượt).

### BT-47 — Tỉ lệ đến không thống nhất
- Tỉ lệ đến luôn **1 chữ số thập phân** ("100.0%", "80.0%", "83.3%"). Biểu đồ với Sàn 0 đăng ký phải hiện **"—"** như bảng, không hiện "0/0(0%)".

### BT-48 — Bấm lần đầu không chuyển trang (Tenant Admin)
- Mọi nút/tab với tài khoản Tenant Admin phải **chuyển trang ngay lần bấm đầu** ("Bảng điều khiển", tab "Đăng ký"/"Cấu hình sự kiện", nút bước 2 wizard, "Tổng quan" sidebar, nút nhanh "Quét QR"). Với Super Admin hiện đã bấm 1 lần chuyển ngay — tìm và sửa khác biệt ở luồng Tenant Admin.

### BT-56 — Bảng Đăng ký thiếu cột "giờ đăng ký"
- Thêm cột **"Giờ đăng ký"** vào bảng Đăng ký; vé chưa check-in cũng phải hiện thời gian (giờ đăng ký), không để trống.

### BT-57 — Trang Duyệt hiển thị sai Sàn và khung giờ
- Trang Duyệt đăng ký phải hiện đúng **Sàn + khung giờ** của hồ sơ (giống danh sách Đăng ký sau duyệt) — không hiện "Khách tự do" / "—" khi hồ sơ là "Sàn Picity Miền Nam" + "Ca 1".

### BT-58 — Nút "Duyệt" duyệt ngay không cần xác nhận
- Nút "Duyệt" phải mở **hộp thoại xác nhận** trước khi duyệt (tránh bấm nhầm).

### BT-59 — Chi tiết vé thiếu thông tin
- Chi tiết vé phải hiện **khung giờ, giờ đăng ký, lịch sử check-in** (cả vé qua form công khai và vé qua quầy).

### BT-66 — Hậu tố trong ô tên sự kiện gây đọc nhầm
- Hậu tố trong ô tên sự kiện là **chế độ đăng ký** (OPEN/APPROVAL), không phải trạng thái — phải ghi rõ nhãn (ví dụ "Chế độ: APPROVAL") hoặc bỏ hậu tố, để không mâu thuẫn với cột TRẠNG THÁI (DRAFT/OPEN).

### BT-68 — Nút tài khoản / "Tài khoản" / "← Quay lại làm việc" không điều hướng
- Nút tài khoản trên header console tenant và mục "Tài khoản" ở thanh bên phải điều hướng được; link **"← Quay lại làm việc"** trên `/profile` phải điều hướng được (không dùng `router.back()` khi không có lịch sử client-side). Console tenant phải có **nút Đăng xuất riêng thấy được** (không bắt người dùng dùng "Đăng xuất tất cả thiết bị").

### BT-69 — Chi tiết audit JSON bị cắt ngắn
- Chi tiết audit JSON phải xem được **đầy đủ** (hiện đủ hoặc mở rộng được) — không cắt thành "bySuperAdm...".

### BT-70 — Đánh số section trùng và thiếu
- Dãy số section trên `/super` phải là **một dãy toàn cục nhất quán 1–10** khớp 10 nhóm §10.8. Cấu hình không được tự đánh số nội bộ 1–6 trùng với số 1 của Tổng quan và số 6 của Giám sát; các tab Bảo mật & Audit và Thông báo & Hỗ trợ phải có số section (theo vị trí là 7 và 8 — đối chiếu §10.8 rồi ghi vào `DECISIONS-LOG.md`).

### BT-71 — Sự kiện đã xoá hiển thị mâu thuẫn
- Dòng slug của sự kiện DELETED phải ghi **DELETED** (không ghi "·OPEN"). Lúc đang tải danh sách đã xoá, phân trang phải hiện **tổng đã lọc theo DELETED** (không hiện "Trang 1/2 (27 sự kiện)" là tổng chưa lọc).

### BT-73 — "0 cảnh báo" nhưng bên dưới có mục [ERROR]
- Tiêu đề "Cảnh báo hệ thống" chỉ ghi **"0 cảnh báo"** khi thật sự không có cảnh báo nào; số trên tiêu đề, badge header và tab Giám sát phải khớp nhau. Đồng thời **kiểm tra vì sao cron `check-expiring-subscriptions` lỗi** (lần cuối 09:34 17/11/2026) — ghi nguyên nhân vào F.4 (không retry job bừa; chỉ retry sau khi rõ nguyên nhân và được ghi lại).

### BT-75 — Dropdown tổ chức trùng tên không phân biệt được
- Mọi dropdown chọn tổ chức (form hỗ trợ, bộ lọc Audit, …) phải hiện **tên + slug** (như dropdown PDPL đã làm: ví dụ `seg2-tenant-1794798348042`) để phân biệt các tenant trùng tên.

---

## GÓI S4 — Nhãn, thông báo, bố cục (20 BT)

| BT | Sửa |
|---|---|
| BT-07 | Câu lỗi email → `"Email chưa đúng định dạng"` (theo ví dụ §6.2). Xem mục "Quyết định mặc định" ở đầu file. |
| BT-08 | Nút màn trùng SĐT → `"Xem thiệp của tôi"` / `"Gửi lại thiệp qua Email"` (§6.5). Xem mục "Quyết định mặc định". |
| BT-09 | Bỏ từ kỹ thuật khỏi màn khách: "màn hình chào LCD", "duyệt khung giờ" → dùng từ người mua hiểu (§18.2). "vé QR"/"mã QR" giữ nguyên (vé của khách là QR). |
| BT-11 | Lỗi validation dưới trường phải **tự xoá khi người dùng sửa trường** (không đợi gửi lại). |
| BT-12 | Thông báo lỗi file ảnh phải hiện **ngay dưới trường ảnh đại diện** (không ở đầu form) và **tự xoá** khi xoá ảnh lỗi hoặc chọn ảnh hợp lệ (kèm xem trước lỗi + nút "Xoá ảnh" cũng phải dọn). |
| BT-13 | Ảnh thiệp trên **màn thành công** tải chậm (khung tối lúc chụp) — kiểm tra vì sao màn thành công tải chậm hơn `/t/`; nếu là tải chậm nhất thời thì ghi rõ, nếu là lỗi tải thì sửa. |
| BT-21 | Panel SUCCESS sau check-in hiện **giờ check-in** (mức nhẹ — spec chỉ bắt buộc giờ ở panel ALREADY_CHECKED_IN, nhưng hiện thêm giờ ở SUCCESS giúp lễ tân đối chiếu). |
| BT-22 | Panel thành công sau đăng ký tại quầy hiện **mã vé mới tạo**. |
| BT-24 | Trang `/t/` của vé đã check-in hiện **giờ check-in** (cùng dòng "✓ Đã check-in thành công"). Xem mục "Quyết định mặc định". |
| BT-31 | Tắt Sàn cuối cùng còn hoạt động thì nút phải **phản hồi** (thông báo rõ lý do, không im lặng). Dòng gợi ý tĩnh "Sự kiện phải giữ ít nhất 1 Sàn hoạt động" giữ nguyên. |
| BT-42 | Link **"Xem tất cả cảnh báo"** trong dropdown chuông phải mở **danh sách cảnh báo đầy đủ** (không chỉ cuộn về đầu trang). Khi không có cảnh báo nào, panel phải ghi **"Không có cảnh báo nào"** (cả khi 0 chưa đọc lẫn 0 cảnh báo). |
| BT-43 | Rà lại nhãn trùng trên `/super`: "Tất cả người dùng" (submenu vs tab), "Giám sát" (section 6 vs section 18) — đổi tên một bên cho phân biệt; ghi kết quả đối chiếu spec vào `DECISIONS-LOG.md`. |
| BT-44 | Thêm **breadcrumb** trên `/super` (theo quy ước §10.9). Ghi kết quả đối chiếu §10.8 vào `DECISIONS-LOG.md`. |
| BT-61 | **Một quy tắc che SĐT thống nhất ở mọi màn** (bảng Đăng ký hiện đầy đủ, mục "Check-in gần đây" che `091***131`) — chọn một quy tắc, áp dụng khắp nơi, ghi quy tắc vào `DECISIONS-LOG.md`. |
| BT-62 | Làm rõ hậu tố "v3" sau mã vé `PCT-MAU-T2JPMXv3`: nếu là **badge phiên bản** thì render tách khỏi mã vé (nhãn nhỏ riêng); nếu là **một phần mã vé** thì mã vé đang sai — sửa tận gốc. Dev ghi kết luận vào `DECISIONS-LOG.md`. |
| BT-67 | Sửa nhãn trùng/gây nhầm: "ĐANG TẠM KHOÁ" vs "ĐANG KHOÁ TẠM" (chỉ giữ một nhãn); "Đã tải 0 tài khoản…" không được hiện khi bảng đã có tài khoản; 16 nút "Đăng xuất khỏi thiết bị này" trên `/profile` phải ghi rõ từng thiết bị. |
| BT-74 | Nút "?" Hướng dẫn nhanh: Hệ thống gồm **"Cấu hình (6 nhóm), Giám sát, Bảo mật/PDPL/Audit, Thông báo & Break-glass"** (không phải "4 nhóm"). |
| BT-76 | Badge "BẤT THƯỜNG (NEW_UNSEEN_IP)" trong bảng Lịch sử đăng nhập không được vỡ dòng/tràn/cắt ở mép phải card. |
| BT-77 | Nội dung placeholder của thông báo đã phát ("[WARNING] Gia hạn gói" / "Gia hạn gói nhé") — **xoá hoặc sửa thành nội dung thật**. Thông báo này đã tắt — **không bật lại**. |
| BT-78 | Sửa ngắt dòng ở 1920px: cột "ĐĂNG KÝ / ĐÃ ĐẾN" và "Sức chứa: Không giới hạn" trong bảng Sự kiện; bộ lọc Khách thuê; nhãn checkbox "Sắp hết hạn (≤30d)"; tên tenant dài không ngắt giữa token. |

---

## KHÔNG sửa trong đợt này (5 BT — cần kiểm lại hoặc rà lại, không phải sửa code)

| BT | Lý do |
|---|---|
| BT-01, BT-02 | Trường hợp nhúng **BẬT** chưa rà được (sự kiện mẫu chưa bật nhúng). Không sửa code — bật nhúng cho sự kiện `[TEST]` (`test-ra-man-hinh-17-11`, allowlist origin test) rồi **rà lại toàn bộ M2** (form, validate, chống trùng, sức chứa, ô đồng ý, màn thành công, postMessage, header `frame-ancestors`). Không động sự kiện mẫu. |
| BT-23 | Nút "Cấp lại vé mới" làm tab mất kết nối điều khiển (2 lần) — chưa xác định là lỗi trang hay môi trường tự động. **Kiểm bằng thao tác tay** trước; nếu tay không tái hiện thì không sửa. |
| BT-49 | Mở `/admin` khi còn phiên Super Admin thì bị chuyển sang `/super` — có thể là artifact của môi trường rà (profile Chrome dùng chung). **Xác nhận lại trong môi trường sạch** trước; nếu là hành vi đúng (Super Admin bị chuyển sang `/super`) thì không sửa. |
| BT-72 | "DB & STORAGE USAGE" toàn 0 ở tab Giám sát — **kiểm lại** (có thể là trạng thái đang tải, như BT-40/BT-41 đã rút lại). Nếu tải lại vẫn 0 thì sửa; nếu chỉ là trạng thái tải thì ghi rõ vào F.4 và không sửa. |

---

## Sau khi sửa xong — chạy lại rà soát

1. Chạy lại các màn đã sửa theo đúng skill ra-soat-man-hinh (ma trận đã có trong `evidence/qc/KE-HOACH-RÀ-TOÀN-BỘ.md`): M1 (BT-03, BT-04, BT-06, BT-07, BT-08, BT-09, BT-10, BT-11, BT-12, BT-13), M3 (BT-23 nếu tay tái hiện, BT-24), M4 (BT-14, BT-15, BT-16, BT-17, BT-18, BT-19, BT-20, BT-21, BT-22), M5 (BT-25, BT-26, BT-27, BT-28, BT-29), M6 (BT-30, BT-31, BT-32, BT-33, BT-34, BT-35, BT-36, BT-37, BT-38), M7 (BT-45, BT-46, BT-47, BT-48, BT-50, BT-51, BT-52, BT-53, BT-63), M8 (BT-56, BT-57, BT-58, BT-59, BT-60, BT-61, BT-62), M9 (BT-39, BT-42, BT-43, BT-44, BT-54, BT-64, BT-65, BT-66, BT-67, BT-68, BT-69, BT-70, BT-71, BT-73, BT-74, BT-75, BT-76, BT-77, BT-78).
2. Cập nhật trạng thái từng BT trong `evidence/qc/SO-BT.md` (`PASS` / `FAIL` + commit sửa + cách kiểm lại). BT nào vẫn FAIL thì ghi rõ lý do, không ghi PASS giả.
3. Sau khi toàn bộ BT S1–S4 đạt, chạy **vòng 2 nghiệm thu** theo `kiem-tra-v3/Lenh_Kiem_tra_Toan_bo_Phase1_Final.md` (P1-01…P1-15 trên staging, 5 ★ blockers B1–B5, 94 test case, đối chiếu 71 vs 72 API path). Kết luận đúng 1 trong 2: `NGHIỆM THU ĐẠT` / `NGHIỆM THU CHƯA ĐẠT — còn X mục ★ Failed / Y bug`.
