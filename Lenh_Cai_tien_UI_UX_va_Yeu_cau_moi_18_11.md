# Lệnh Antigravity — Cải tiến UI/UX + Yêu cầu mới (18/11/2026)

**Ngày:** 18/11/2026
**Spec:** Phase 1 v3 đã cập nhật — `spec-phase-1-website-check-in.md` **2.794 dòng** (từ 2.760 dòng, cập nhật 18/11 theo đề xuất UI/UX Wizard + yêu cầu mới của user). Bản này là bản chính. File user upload `workspace/user/files/spec-phase-1-website-check-in.md` (2.736 dòng) là bản CŨ hơn — KHÔNG dùng.
**Tài liệu tham khảo thêm:** `De_xuat_cai_tien_UI_UX_Wizard_5_buoc.md` (bản đề xuất cải tiến UI/UX Wizard 5 bước + form khách, 18/11) — dùng cho Gói U4.

## Cách gửi lệnh (user làm tay)

Copy 3 thứ vào gốc repo rồi gửi lệnh cho Antigravity:
1. File spec `spec-phase-1-website-check-in.md` (2.794 dòng, trong `files/spec-phase-1-website-check-in/`).
2. File đề xuất UI/UX `De_xuat_cai_tien_UI_UX_Wizard_5_buoc.md` (trong `files/`).
3. Thư mục `evidence/qc/` (chứa `SO-BT.md` — đọc để không làm lại lỗi đã sửa).

Lệnh gửi: **"Làm GÓI U1 theo file Lenh_Cai_tien_UI_UX_va_Yeu_cau_moi_18_11.md, báo theo mẫu F.4."** — làm xong U1, user báo F.4, rồi mới gửi U2, U3, U4 lần lượt. Không gửi 4 gói cùng lúc.

## Quy tắc toàn cục (áp dụng cho cả 4 gói)

- **1 gói = 1 commit + typecheck + tests + build + F.4.** FAIL ở gói nào thì DỪNG ở gói đó, không sang gói sau.
- **Không sửa spec.** Spec là bản chính; nếu code không làm được như spec thì ghi vào `DECISIONS-LOG.md` và báo user, không tự sửa spec cho khớp code.
- **Không đổi chức năng kỹ thuật cốt lõi** ngoài những gì spec 2.794 dòng đã ghi: không đổi API khác, không đổi DB khác, không đổi luồng, không đổi quy tắc (hạn mức, sức chứa, 3 ô đồng ý, webhook, dry-run bắt buộc ở Bước 5).
- **Không đụng `email_provider_type`** (migration 0005), không đổi `INVITE_ONLY`, không đổi `registrationMode`.
- Mọi thay đổi có xem trước + hoàn tác trong phiên theo §18.12 (khi áp dụng được).
- Mọi thay đổi cấu hình ghi audit theo spec.
- Không hard-code: không hard-code giá, số ngày, tên mẫu, địa chỉ email, SĐT, tên sự kiện/sale vào code. Mọi giá trị lấy từ DB/cấu hình.
- Không commit file `.env` hay secret. Không ghi mật khẩu vào lệnh hay code.

---

## GÓI U1 — Form đăng ký khách (public)

**Spec:** §6.2, §6.3, §6.4, §6.5, §8.1; API #1, #2; bảng `events` (cột mới `allowDuplicatePhone`); §15 (6 mục mới).

### U1.1. Cảnh báo ngay khi nhập sai (§6.2)
- Mỗi trường được kiểm tra ngay khi người dùng rời khỏi ô đó (on blur) — sai định dạng, thiếu trường bắt buộc, hoặc logic sai (ví dụ chọn khung giờ đã hết chỗ, số người đi cùng vượt giới hạn) thì hiện cảnh báo ngay dưới trường đó bằng tiếng Việt, trường lỗi viền đỏ + icon cảnh báo. Không để người dùng điền xong cả form rồi mới báo lỗi dồn ở cuối.
- Nút submit bị khoá phải hiện 1 dòng giải thích ngay dưới nút nêu đúng việc còn thiếu (ví dụ "Còn thiếu: Số điện thoại chưa đúng định dạng" hoặc "Tick vào ô đồng ý để gửi đăng ký"). Không để nút mờ mà không nói lý do.
- Lỗi từ server sau submit: hiện thông báo rõ ở đầu form + tự cuộn tới trường liên quan, giữ nguyên mọi dữ liệu đã nhập (không xoá form, không bắt nhập lại).

### U1.2. Ảnh đại diện — to, rõ, luôn hiện (§6.3)
- Mục ảnh đại diện hiện sẵn trên form (không giấu sau mục gấp "Thêm thông tin"), tiêu đề mục là **"Ảnh đại diện của bạn"** — không ghi "Thêm thông tin (ảnh đại diện…)" bị cắt.
- Vùng tải ảnh: 1 khung kéo-thả full chiều rộng form, cao ≥ 160px, viền đứt nét, icon máy ảnh lớn ở giữa + dòng chữ **"Tải ảnh đại diện lên — kéo thả ảnh vào đây hoặc bấm để chọn"**, bên dưới ghi rõ "Ảnh vuông, rõ mặt. JPG/PNG, tối đa 5MB." Kèm 1 câu giải thích lợi ích: "Ảnh của bạn sẽ hiện trên màn hình chào đón khi check-in — giúp lễ tân nhận ra bạn nhanh hơn."
- Sau khi tải: xem trước lớn (vòng tròn ≥ 120px) + nút "Đổi ảnh" / "Xoá ảnh". Không dùng vòng tròn xem trước nhỏ (~48px) làm cách tải ảnh duy nhất.
- Mục gấp "Thêm thông tin" (§6.1) chỉ còn gồm loại khách + số người đi cùng — **không** gồm ảnh đại diện nữa (đã sửa §6.1 cho khớp).
- Giữ nguyên quy tắc kỹ thuật §6.3: định dạng JPG/PNG/WebP, tối đa 5MB, server crop vuông 600×600, không upload thì dùng initials, từ chối file không phải ảnh (magic bytes).

### U1.3. Trùng SĐT — cảnh báo ngay khi nhập + Admin chọn cho phép hay chặn (§6.5)
- **DB:** migration mới **0014** — thêm cột `events.allowDuplicatePhone` bool, mặc định `false`. Không tạo unique constraint cứng `(eventId, phone)` (xem cách thực thi ở dưới).
- **API #1** (`GET /api/public/events/[slug]`): trả thêm `allowDuplicatePhone` để form công khai biết chế độ đang áp dụng.
- **API #2** (`POST /api/public/events/[slug]/register`): thêm chế độ `validateOnly` — gửi `{ validateOnly: true, phone }` (chỉ cần `phone`, các trường khác tuỳ chọn), server chỉ kiểm tra các trường đã gửi và trả lỗi như khi submit (đặc biệt `409 DUPLICATE_PHONE` kèm tên che bớt + `existingTicketUrl`) mà **không** tạo đăng ký; `validateOnly` không tạo `registrationId`/`ticketCode` và không ghi log đăng ký.
- **Form công khai:** khi khách rời khỏi ô SĐT (on blur) và SĐT đã đúng định dạng, form gọi kiểm tra trùng (API #2 `validateOnly`).
  - Nếu trùng **và sự kiện đang chặn trùng** (`allowDuplicatePhone = false`): hiện cảnh báo ngay dưới ô SĐT — "Số điện thoại này đã đăng ký cho sự kiện" + tên đã đăng ký che bớt (ví dụ "Nguyễn V** A*") + link **"Xem thiệp của tôi"** (mở `/t/[ticketCode]` của đăng ký cũ) — và **khoá nút submit** cho tới khi khách đổi sang SĐT khác. Không cho khách điền xong cả form rồi mới báo trùng.
  - Nếu trùng **và sự kiện cho phép trùng** (`allowDuplicatePhone = true`): hiện ghi chú nhẹ dưới ô SĐT — "SĐT này đã đăng ký trước đó — bạn vẫn có thể đăng ký thêm" — và vẫn cho submit bình thường.
  - Không lộ toàn bộ họ tên / Email của đăng ký cũ (chỉ che một phần). Kiểm tra trùng không được làm lộ danh sách SĐT đã đăng ký (chỉ trả có/không + tên che bớt của đúng SĐT đang nhập).
- **Server khi submit (lưới an toàn):** khi submit mà SĐT trùng, đăng ký cũ chưa bị huỷ, và sự kiện đang chặn trùng → KHÔNG tạo đăng ký/vé mới, KHÔNG ghi đè thông tin cũ; trả màn hình riêng §6.5 (tên che bớt + nút "Xem thiệp của tôi" + nút "Gửi lại thiệp qua Email"); API #2 trả `409 { error.code: "DUPLICATE_PHONE", existingTicketUrl }`.
- **Cách thực thi khoá trùng:** quy tắc trùng phụ thuộc `allowDuplicatePhone` của từng sự kiện nên **không** dùng unique constraint cứng `(eventId, phone)` ở DB. Server kiểm tra trùng trong cùng transaction với lúc tạo đăng ký: khoá dòng sự kiện (`SELECT ... FOR UPDATE` trên `events`) rồi kiểm tra đăng ký chưa huỷ có cùng `(eventId, phone)` rồi mới insert — 2 submit cùng SĐT cùng lúc chỉ 1 thắng, submit còn lại nhận `DUPLICATE_PHONE`.
- **Khi đăng ký cũ ở trạng thái `CANCELLED`:** cho phép đăng ký mới bình thường (tạo vé mới), không tính là trùng.
- **Rate limit (§6.4):** giới hạn 3 lần/SĐT/sự kiện chỉ áp dụng khi Admin đã bật "Cho phép đăng ký trùng SĐT"; khi chặn trùng (mặc định), 1 SĐT chỉ có tối đa 1 đăng ký chưa huỷ.

### U1.4. Màn hình thành công sau đăng ký — tối giản (§8.1)
- Màn hình thành công chỉ gồm 3 thứ: (1) thiệp xem trước, (2) 2 nút chính "Tải thiệp về" / "Gửi qua Email", (3) dòng trạng thái gửi email + link thiệp `/t/[ticketCode]`. Không thêm quảng cáo, không thêm form khác, không thêm nút phụ, không thêm mục giới thiệu dài.
- Thứ tự từ trên xuống: thiệp → 2 nút (to, rõ, cao ≥ 48px, dễ bấm trên điện thoại) → trạng thái email + link thiệp. Một màn hình, không cuộn dài.
- Giữ nguyên cơ chế §8.3 (tải PNG trực tiếp, gửi email qua server, cấm `mailto:`).

### Kiểm tra U1 (chạy đủ trước khi báo F.4)
- Typecheck + tests + build PASS.
- Test tay trên staging: form trên điện thoại (Android Chrome + iOS Safari) — nhập sai SĐT/Email thì cảnh báo hiện ngay khi rời ô; nút submit bị khoá thì hiện lý do; nhập SĐT đã đăng ký thì cảnh báo trùng hiện ngay + khoá submit (khi chặn trùng); bật "Cho phép trùng" ở Admin thì đăng ký lại được (tối đa 3 lần); mục ảnh luôn hiện, khung kéo-thả to, tải ảnh xem trước lớn; màn hình thành công chỉ 3 thứ, không cuộn dài.
- §15: 6 mục mới ở nhóm "Đăng ký & vé" (trùng SĐT cảnh báo ngay, tuỳ chọn cho phép/chặn trùng, cảnh báo khi nhập sai, mục ảnh đại diện, màn hình thành công) đều PASS.

---

## GÓI U2 — Thiệp mời + Email

**Spec:** §8.2, §8.4, §19.1, §19.2; §16 câu 14; F.3 (bảng khoá); seed §22; §15 (2 mục mới).

### U2.1. Chuẩn thẩm mỹ thiệp luxury + 5 mẫu premium mới (§19.2, §8.2)
- **Chuẩn thẩm mỹ bắt buộc cho mọi mẫu (tiêu chí "thiệp luxury"):** mẫu thiệp phải đạt chuẩn thiệp thiết kế chuyên nghiệp — như thiệp thiết kế bằng Photoshop hay thiệp in giấy luxury của các sự kiện lớn: bố cục cân đối, khoảng trắng hợp lý, chữ lớn đọc được (tên khách là chữ lớn nhất trên thiệp sau tên sự kiện), tên khách + mã vé + QR nổi bật và không bị che, tối đa 3 màu chính, không dùng màu chói, không nhồi nhét chữ, không dùng font khó đọc. Mẫu nào không đạt chuẩn này thì không được seed vào thư viện.
- **Thêm 5 mẫu premium mới** vào thư viện (tổng cộng 9 mẫu: 4 mặc định + 5 premium):
  - `vang-kim` — Vàng kim: nền navy đậm + chữ vàng kim, cho lễ mở bán cao cấp.
  - `xanh-reu` — Xanh rêu Emerald: trầm, sang trọng.
  - `trang-toi-gian` — Trắng tối giản viền mảnh, hiện đại.
  - `gradient-hoang-hon` — Gradient hoàng hôn, trẻ trung.
  - `hong-pastel` — Hồng pastel, nhẹ nhàng.
  - Mỗi phong cách 1 mẫu, đạt chuẩn thẩm mỹ ở trên. Mỗi mẫu chỉ khác nhau ở bố cục/vị trí các khối, bảng màu riêng, font, kích thước (nếu khai riêng) — nội dung bắt buộc, nội dung cấm, quy tắc QR và quy tắc không in SĐT/Email theo §8.2 giữ nguyên cho mọi mẫu.
- **Cách đưa mẫu mới vào DB:** cập nhật file seed hệ thống (§22) để DB mới seed đủ 9 mẫu, **đồng thời** thêm 1 migration mới (số tiếp theo sau 0014) INSERT 5 mẫu mới vào `invitation_templates` với `ON CONFLICT (key) DO NOTHING` (idempotent — chạy lại không trùng, DB đã có 4 mẫu cũ không bị ảnh hưởng). Mẫu mặc định khi sự kiện chưa chọn vẫn là `navy-sang-trong`.
- **Không đổi code render:** mẫu mới chỉ là dữ liệu seed + `layout` (jsonb) — không sửa code render thiệp. Không cho tenant tự tạo mẫu riêng (ngoài phạm vi Phase 1, §19.2).
- Giữ nguyên quy tắc khoá mẫu sau khi mở đăng ký (§19.2) và quy trình đổi mẫu 4 bước (xem trước + tạo lại + gửi lại + hoàn tác).

### U2.2. Email thiệp mời — chi tiết hơn, trực quan hơn (§8.4, §19.1)
- Thân email thiệp mời (`INVITATION`) phải có **khối "Thông tin sự kiện" trình bày trực quan (bảng/khung rõ ràng, không phải đoạn chữ dài):** tên sự kiện, ngày giờ, địa điểm (+ link bản đồ khi có), SĐT hotline liên hệ của BTC, mã vé dạng chữ, hướng dẫn đưa QR khi check-in. Các trường số liệu về sự kiện (ngày giờ, địa điểm, mã vé, hotline) phải hiện dạng bảng/khung trực quan để khách đọc lướt là thấy, không giấu trong đoạn văn.
- Theo quyết định mới nhất của người phụ trách ngày 2026-11-18: email chỉ gồm phần chữ trong thân và một file thiệp PNG đính kèm thật (`Thiep-moi-<ticketCode>.png`); không nhúng ảnh thiệp inline hoặc đính kèm trùng. Giữ nguyên quy tắc "thiếu attachment = gửi lỗi".
- Mẫu email mặc định cập nhật theo khối thông tin trên; Admin vẫn sửa được tiêu đề + thân mẫu ở Tích hợp Email (§10.5), không sửa được danh sách biến.

### Kiểm tra U2 (chạy đủ trước khi báo F.4)
- Typecheck + tests + build PASS.
- Test tay trên staging: thư viện mẫu ở Wizard bước 3 hiện đủ 9 mẫu, chọn mẫu nào thì xem trước thiệp đổi theo mẫu đó; render thử 1 thiệp bằng mỗi mẫu premium mới — thiệp đọc được, tên khách nổi bật, QR quét được, không vi phạm chuẩn luxury (không màu chói, không nhồi chữ); gửi email test — thân email có khối "Thông tin sự kiện" dạng bảng/khung (ngày giờ, địa điểm + link bản đồ, mã vé, hotline), đúng một file PNG đính kèm và không có ảnh thiệp inline.
- §15: 2 mục mới ở nhóm "Thiệp & Email" (chuẩn thẩm mỹ thiệp luxury + 5 mẫu premium; email chi tiết + trực quan) đều PASS.

---

## GÓI U3 — Admin + Super Admin

**Spec:** §25.8, §10.3 (bước 2), §10.4, §10.6 (nhóm 5), API #33; §15 (2 mục mới).

### U3.1. Công tắc tổng đẩy dữ liệu ở Super Admin (§25.8, API #33)
- **Cấu hình:** thêm trường `dataPushEnabled` (bool, mặc định `true`) vào cấu hình hệ thống mà API #33 (`GET/PATCH /api/super/settings`) quản lý — đặt ở nhóm (4) "Mặc định vận hành", cùng nơi lưu công tắc chế độ bảo trì và các cấu hình hệ thống hiện tại (theo đúng pattern lưu trữ đã có của API #33, không tạo bảng mới nếu đã có nơi lưu cấu hình hệ thống). Mọi lần bật/tắt ghi audit `system.config.change`.
- **Giao diện Super Admin:** ở Cấu hình hệ thống (§10.6 nhóm 5), thêm 1 công tắc "Đẩy dữ liệu ra ngoài" (bật/tắt toàn hệ thống) với dòng giải thích: "Tắt thì dừng toàn bộ việc đẩy dữ liệu đăng ký/check-in ra hệ thống ngoài trên toàn hệ thống."
- **Hành vi khi tắt:** toàn bộ việc đẩy dữ liệu dừng ngay trên toàn hệ thống (kể cả sự kiện đã bật cấu hình riêng — cấu hình riêng của sự kiện bị vô hiệu hoá tạm thời, không bị xoá); bản đang chờ trong hàng đợi bị huỷ; giao diện Admin (Wizard bước 3 + tab cấu hình đẩy dữ liệu của sự kiện) hiện rõ "Tính năng đẩy dữ liệu đang tắt bởi Super Admin" và không cho bật lại ở cấp sự kiện.
- **Hành vi khi bật lại:** cấu hình riêng của từng sự kiện áp dụng như trước (không cần cấu hình lại).
- Giữ nguyên mọi quy tắc §25.8 khác: 1 địa chỉ nhận/sự kiện, lần thử đầu trong 5 phút, ký HMAC, thử lại 3 lần, log `integration_deliveries`, mẫu Apps Script Google Sheets.

### U3.2. Bước 2 Wizard + cấu hình trường — rõ ràng theo UX (§10.3, §10.4)
- **Mục Trường đăng ký ở Wizard bước 2:** chia 2 nhóm — "Trường bắt buộc (khoá, không tắt được)" (Họ tên, SĐT, Email, Sàn) và "Trường tuỳ chọn" (các trường còn lại); mỗi trường hiện tên + 1 dòng giải thích ngắn (khách sẽ thấy gì trên form) + công tắc Bật/Tắt + công tắc Bắt buộc + nút "Xem trên form khách" (xem trước trường đó hiện ra sao trên form công khai). Trường "Ảnh đại diện khách mời" ghi rõ nó điều khiển mục ảnh ở form khách (§6.3 — Bắt buộc = khách phải tải ảnh mới đăng ký được; Không bắt buộc = mục ảnh chỉ hiện ở phần "Ảnh đại diện của bạn"). Không để Admin phải đoán 1 trường bật lên thì khách sẽ thấy gì.
- **Tab Cấu hình trường của sự kiện (§10.4):** áp dụng cùng cách trình bày 2 nhóm + giải thích + nút "Xem trên form khách" như trên.
- **Tuỳ chọn trùng SĐT ở bước 2:** 1 công tắc "Cho phép 1 SĐT đăng ký nhiều lần" (mặc định TẮT = chặn trùng) + dòng giải thích "Tắt: 1 SĐT chỉ đăng ký 1 lần, khách nhập trùng sẽ được cảnh báo ngay. Bật: cho phép đăng ký lại, tối đa 3 lần/SĐT." — ghi vào `events.allowDuplicatePhone` (migration 0014 ở Gói U1; nếu U1 chưa làm thì gói này không làm mục này — nhưng U1 làm trước nên đã có cột).
- Giữ nguyên mọi quy tắc kiểm tra để qua bước 2 (§10.3): ít nhất 1 Sàn active; Email/SĐT/Họ tên luôn bật (khoá); bật khung giờ thì phải có ít nhất 1 khung giờ hợp lệ; `INVITE_ONLY` thì phải có danh sách mời hoặc xác nhận "sẽ nhập sau".

### Kiểm tra U3 (chạy đủ trước khi báo F.4)
- Typecheck + tests + build PASS.
- Test tay trên staging: Super Admin tắt `dataPushEnabled` → việc đẩy dữ liệu dừng ngay, Admin thấy dòng "Tính năng đẩy dữ liệu đang tắt bởi Super Admin" và không bật được ở cấp sự kiện; bật lại → cấu hình riêng từng sự kiện áp dụng như trước; audit ghi đủ 2 lần bật/tắt. Wizard bước 2: 2 nhóm trường rõ ràng, mỗi trường có giải thích + nút "Xem trên form khách", công tắc trùng SĐT hoạt động (đổi tuỳ chọn áp dụng cho đăng ký mới).
- §15: 2 mục mới (công tắc tổng đẩy dữ liệu ở Super Admin; mục cấu hình trường ở Wizard bước 2) đều PASS.

---

## GÓI U4 — Tinh chỉnh UI/UX Wizard + Dashboard (theo bản đề xuất)

**Tài liệu:** `De_xuat_cai_tien_UI_UX_Wizard_5_buoc.md` (bản đề xuất 18/11). **Nguyên tắc:** chỉ đổi giao diện (bố cục, chữ, nút, mẫu xem trước). **Không đổi chức năng kỹ thuật** — không đổi API, DB, luồng, quy tắc, thứ tự 5 bước, không đổi trường nào (chỉ nhóm lại / thu gọn / thêm nút tải lên điền URL).

### U4.1. Wizard — chung cho cả 5 bước
- **Thanh nút dính dưới cùng (sticky footer):** nút "← Quay lại" + "Lưu & Tiếp tục →" luôn hiện ở đáy màn hình, không cần cuộn xuống cuối trang mới bấm được.
- **Sửa header che thanh tiến trình (Bước 5):** header dính đang đè lên thanh tiến trình 5 bước — sửa khoảng cách để thanh tiến trình luôn thấy đủ, không bị cắt.
- **Nhãn bước đầy đủ:** rút gọn nhãn cho vừa ("Thông tin", "Trường & Khách", "Thiệp & Nhắc", "Màn hình & Lễ tân", "Kiểm tra & Mở") thay vì để bị cắt bằng "…".
- **Dữ liệu ví dụ phải nhận biết được:** khi bấm "Điền ví dụ sẵn", hiện banner rõ ở đầu bước: "Đang dùng dữ liệu ví dụ — sửa lại thành thông tin thật trước khi mở đăng ký" + nút "Xoá dữ liệu ví dụ". Các trường đang chứa ví dụ gắn tag nhỏ "Ví dụ".

### U4.2. Wizard Bước 1 — Thông tin sự kiện
- **Ảnh bìa / banner / logo: thêm nút "Tải lên" bên cạnh ô dán URL.** Bấm tải lên → chọn file từ máy → hệ thống lưu vào kho ảnh và tự điền URL vào ô. Ô vẫn lưu URL như cũ (không đổi dữ liệu) — chỉ thêm cách nhập tiện hơn. Hiện xem trước ảnh ngay dưới ô (thumbnail).
- **Thu gọn nhóm tùy chọn:** "Mô tả sự kiện", "Giới thiệu trên trang công khai", "Câu hỏi thường gặp", "Thương hiệu (logo + màu)" cho vào mục thu gọn "Thông tin thêm (tùy chọn)". Bước 1 chỉ hiện: loại hình, tên, thời gian, địa điểm, sức chứa, hotline.
- **Ngày & giờ bắt đầu/kết thúc:** đặt 2 ô trên cùng 1 hàng, nối bằng dấu "→".

### U4.3. Wizard Bước 2 — Trường đăng ký, Sàn & Khách mời
- **Lý do nút bị vô hiệu phải thấy ngay:** khi nút "Lưu & Tiếp tục" bị vô hiệu (ví dụ chưa tải danh sách mời / chưa tick "Nhập sau"), đặt dòng giải thích ngay dưới nút (và 1 dòng nhắc ở đầu bước), ví dụ "Cần tải danh sách mời hoặc tick 'Nhập danh sách sau' để tiếp tục." Đừng để lý do chỉ nằm ở cuối trang.
- **Cột xem trước gọn khi chưa có dữ liệu:** khi chưa tải file danh sách mời, thu 3 cột (Dữ liệu hợp lệ / Cần xác nhận / Dữ liệu lỗi) thành 1 dòng tóm tắt: "Chưa có dữ liệu — tải file Excel để xem trước." Chỉ mở thành 3 cột khi đã có file.

### U4.4. Wizard Bước 3 — Thiệp mời, Email & Nhắc lịch
- **Thư viện mẫu dạng lưới lớn, có lọc theo phong cách:** hiện 8–12 mẫu/trang (lưới 4 cột), lọc theo: Sang trọng / Hiện đại / Tối giản / Lễ hội. Mỗi mẫu hiện ảnh xem trước lớn, đọc được tên khách mẫu + tiêu đề. Bấm vào mẫu → mở xem trước full-size (modal) với tên khách thật của sự kiện.
- **Ô tải khung thiệp riêng (1080×1350) làm nổi bật hơn:** đặt tiêu đề rõ: "Dùng thiệp do bạn tự thiết kế" + nút tải lên lớn. Mục "Hình thiết kế sẵn" (kéo-thả vị trí tên/Sàn/QR) giữ nguyên — chỉ làm rõ tiêu đề và thêm xem trước sau khi tải.
- **Badge "Chưa kiểm tra gửi email":** đổi từ đỏ (cảm giác lỗi/bắt buộc) sang trung tính: "Nên gửi thử 1 email trước khi mở đăng ký". Gửi thử là tùy chọn — đừng để badge đỏ làm admin tưởng bắt buộc.
- **Văn bản lời nhắc (≤160 ký tự):** thêm bộ đếm ký tự "0/160" và xem trước dạng tin nhắn (khung điện thoại nhỏ).
- **Thêm mẫu lời nhắc sẵn:** nút "Mẫu lời nhắc" mở danh sách 3–4 câu mẫu (trang trọng / thân mật / ngắn gọn) — admin bấm là điền sẵn, sửa lại nếu muốn.
- **Chỉ giữ 1 nút "Lưu & Tiếp tục":** nếu đang có 2 nút (1 ở giữa trang, 1 ở cuối) thì giữ 1 nút duy nhất ở thanh dính dưới cùng (mục U4.1).

### U4.5. Wizard Bước 4 — Màn hình chào & Lễ tân
- **Thêm chỗ chọn ảnh chào (khớp với tiêu đề bước):** 1 ô chọn ảnh chào trên màn hình LCD với 3 lựa chọn: "Dùng ảnh bìa sự kiện" (mặc định) / "Tải ảnh khác lên" / "Không dùng ảnh (chỉ chữ)". Kèm xem trước nhỏ. Không đổi logic hiển thị LCD — chỉ cho admin chọn ảnh nào được dùng.
- **Câu chào tự điền không mang tiền tố [TEST]:** khi tự sinh câu chào từ tên sự kiện, bỏ các tiền tố trong ngoặc vuông ([TEST], [MẪU]) để câu chào hiện cho khách không bị lẫn chữ thử nghiệm. (Chỉ áp dụng cho câu chào tự sinh; tên sự kiện trong DB giữ nguyên.)
- **Lễ tân chưa có tài khoản:** thay dòng "Chưa có tài khoản lễ tân khả dụng" bằng empty-state rõ: "Chưa có tài khoản lễ tân — [Tạo tài khoản lễ tân] (mở trang Người dùng)" + giữ ô tick "Tôi sẽ gán tài khoản lễ tân sau".

### U4.6. Wizard Bước 5 — Kiểm tra & Mở đăng ký
- **Nút "Sửa" ở mỗi thẻ tóm tắt làm rõ hơn:** tăng độ tương phản 1 chút để admin thấy ngay có thể sửa từng bước tại đây. (Sửa nhanh đã có sẵn — không thêm mới, chỉ làm rõ.)
- **Giải thích rõ vì sao phải chạy thử (không bỏ yêu cầu này):** đặt 1 dòng giải thích ngay trên nút "Chạy thử 1 lượt": "Chạy thử 1 lượt để kiểm tra form đăng ký, email thiệp và quét vé hoạt động đúng — chỉ mất ~1 phút. Dữ liệu thử được đánh dấu riêng, không tính vào số liệu thật." Việc bắt buộc chạy thử trước khi mở đăng ký là quy tắc kỹ thuật — giữ nguyên, chỉ làm rõ lý do.
- **Nút "Chạy thử 1 lượt" đặt nổi bật hơn:** đưa lên gần nút "Mở đăng ký" (cùng khu vực hành động cuối trang) thay vì để ở cuối danh sách kiểm tra.

### U4.7. Dashboard — Danh sách sự kiện
- **Link công khai thêm nút sao chép:** đặt icon sao chép ngay sau link (bấm là copy, hiện toast "Đã sao chép link"). Link vẫn hiển thị rút gọn như cũ — chỉ thêm cách copy nhanh.
- **Số liệu thêm thanh tiến độ sức chứa:** dưới 2 con số "Đã đăng ký / Đã check-in", thêm 1 thanh mỏng thể hiện đã dùng bao nhiêu % sức chứa (ví dụ 4/500).

### Kiểm tra U4 (chạy đủ trước khi báo F.4)
- Typecheck + tests + build PASS.
- Test tay trên staging (1920px + 390px mobile): đi đủ 5 bước Wizard — thanh nút dính luôn thấy, header không che thanh tiến trình, nhãn bước không bị cắt, banner dữ liệu ví dụ hiện rõ; Bước 1 tải ảnh lên điền URL + xem trước thumbnail; Bước 2 lý do nút khoá thấy ngay, cột xem trước gọn khi chưa có dữ liệu; Bước 3 lưới mẫu lớn có lọc + xem full-size, badge gửi thử màu trung tính, đếm ký tự lời nhắc; Bước 4 chọn được ảnh chào, câu chào không mang [TEST], empty-state lễ tân có nút tạo tài khoản; Bước 5 nút "Sửa" rõ, giải thích chạy thử rõ; Dashboard copy link + thanh sức chứa hoạt động.
- **Không đổi:** API, DB, luồng, thứ tự 5 bước, quy tắc kỹ thuật. Logo VNExpress + nút đỏ trên form công khai là do user cố tình đặt để thử đổi thương hiệu — không phải lỗi, không sửa.

---

## Nghiệm thu chung (sau cả 4 gói)

- 9 mục ★ mới ở §15 (6 mục nhóm "Đăng ký & vé" + 2 mục nhóm "Thiệp & Email" + 1 mục công tắc tổng đẩy dữ liệu + 1 mục cấu hình trường Bước 2 — đếm theo §15 hiện hành) đều PASS trên staging.
- Không có regression: chạy lại các mục ★ liên quan ở §15 (form đăng ký, thiệp, email, Wizard, Super Admin) — không mục nào đang PASS bị chuyển FAIL.
- Ghi chú: bản nháp "[TEST] Lễ Ra Mắt Picity Sky Park" (do rà soát UI/UX 18/11 tạo ra, 0 đăng ký) vẫn nằm trong danh sách Admin — không phải do gói này tạo, không xoá trong gói này (user tự xoá khi không cần).

## Báo cáo F.4 (mẫu — mỗi gói báo 1 lần)

Mỗi gói xong báo đúng mẫu này (theo §F.4 của spec):
- Gói: U{n} — tên gói.
- Commit: hash.
- Typecheck: PASS/FAIL (+ lỗi nếu có).
- Tests: số test PASS/TỔNG (Vitest).
- Build: PASS/FAIL.
- Đã làm: liệt kê ngắn từng mục đã làm + file đổi.
- Kiểm tra tay trên staging: kết quả từng mục kiểm tra ở trên (PASS/FAIL + ghi chú).
- Lệch spec (nếu có): ghi vào `DECISIONS-LOG.md` + báo ở đây.
- Còn mở / chưa làm được: ghi rõ.
