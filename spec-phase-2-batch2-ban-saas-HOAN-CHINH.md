# SPEC PHASE 2 — BATCH 2: BÁN SAAS (HOÀN CHỈNH — standalone)

> Ngày: 2026-11-17. **File này là spec Phase 2 duy nhất dùng để xây. Nó thay thế file FINAL cũ (`spec-phase-2-batch2-ban-saas-FINAL.md`, 541 dòng, 2026-11-16) — file cũ giữ lại để đối chiếu, không dùng để xây.**
> - Nguồn sự thật: **Phase 1** (`spec-phase-1-website-check-in.md` — **2.760 dòng, API nhóm #1–#47, 71 đường dẫn duy nhất theo spec, 25 bảng, 76 mục ★ §15**) + file này. Chỗ nào file này ghi **"GHI ĐÈ Phase 1 §x"** thì file này thắng; mọi chỗ khác Phase 1 thắng.
> - Cách làm: **1 gói = 1 commit = code + test của chính gói đó + chạy lại toàn bộ test Phase 1**. Gói FAIL thì DỪNG, không sang gói sau (§15).
> - **Tiền điều kiện (cứng): Phase 1 nghiệm thu 0 mục ★ trước khi xây Batch 2 (§0.1).** Không bắt đầu code Batch 2 khi Phase 1 chưa về 0 ★.
> - Mọi số chưa chốt đều ghi rõ **"ĐỀ XUẤT — CHƯA CHỐT"** tại chỗ (giá §2.1, giới hạn thử §2.2, ngưỡng hoàn tiền §7.6). Không được trình bày số đề xuất như số đã chốt.
> - `DECISIONS-LOG.md` trong repo là nơi ghi mọi số thực tế xác nhận ở B2-0 và mọi lệch khỏi spec này.

---

## 0. Thực tế Phase 1 & tiền điều kiện (đã xác minh staging 17/11/2026)

### 0.1. Tiền điều kiện — Phase 1 về 0 ★ mới được xây Batch 2

- **Chưa chạy nghiệm thu vòng 2** (94 test case P1-01…P1-15). **5 điểm ★ (B1–B5) chưa về 0:** B1 SYSTEM SMTP chưa cấu hình; B2 avatar LCD chưa xác minh; B3 dry-run chưa thử trên staging; B4 chưa có DB Production riêng (Leaked Password Protection cần Supabase Pro); B5 custom domain chưa xác minh.
- **B1 là phụ thuộc trực tiếp của Batch 2:** luồng đăng ký thử (§4) gửi email xác thực qua SYSTEM SMTP. B1 chưa xong thì không thể thử đăng ký thử end-to-end. B2–B5 cũng phải về 0 trước khi xây (quy tắc user đã đặt), nhưng B1 là điểm chặn kỹ thuật trực tiếp.
- **Các BT Phase 1 còn mở (không phải ★ nhưng phải theo dõi, không được coi là xong):**
  - **BT-77 FAIL (nội dung):** bản ghi thông báo `[WARNING] Thông báo kiểm tra thời hạn gói dịch vụ` vẫn còn dòng "Gia hạn gói nhé" trên staging (xác minh 17/11/2026), dù F.4 S4 nói đã sửa trên Dev DB. Đây là **lỗi dữ liệu, không phải code** — cần Antigravity kiểm lại đúng bản ghi trước khi Batch 2 lên sóng (một thông báo placeholder hiện trong console sẽ làm mất uy tín với tenant mới). Không sửa code Batch 2 để "che" BT-77.
  - **5 BT hoãn, chưa kiểm lại:** BT-01/02 (nhúng BẬT — chưa kiểm `frame-ancestors` và form embed khi bật), BT-23 (cấp lại vé — tab kẹt), BT-49 (phiên Super Admin/Admin lẫn nhau), BT-72 (số liệu giám sát DB/storage toàn 0 — có thể chỉ là trạng thái tải). Riêng **BT-01/02 cần kiểm trước khi Batch 2 dựa vào cổng tính năng nhúng (§3.5)** vì nhúng là tính năng Nâng cao có thu tiền.
  - **BT-65 (một phần):** danh sách phiếu hỗ trợ đã có; modal chi tiết phiếu chưa kiểm được (chưa có phiếu thật).
- **Kết quả S1–S4 + BT-73 (staging 17/11/2026): 20/21 ĐẠT, chỉ BT-77 KHÔNG ĐẠT.** S1 (911a682), S2 (7825e24), S3 (63bec72), S4 (4e12f05), BT-73 (3021312) đều đã push và deploy staging. Sự kiện mẫu sau kiểm tra: 18 đăng ký / 14 đã đến.

### 0.2. Những điểm Phase 1 thực tế mà spec này bám sát (đã khóa sau S1–S4)

- **Số API/bảng phải đếm lại ở B2-0 — không ghi cứng.** Phase 1 spec ghi API nhóm #1–#47 và 71 đường dẫn duy nhất. Nhưng **S2 đã thêm `POST /api/admin/events/[id]/test-email`** (gửi thử email thiệp từ wizard bước 3, có ghi `email_logs` + `audit_logs`), nên số đường dẫn thực tế trong repo có thể là **72**, và số nhóm có thể là 48 (nếu test-email tính là nhóm mới). **B2-0 bắt buộc đếm lại trong repo** (số nhóm API + số đường dẫn + số migration cuối + danh sách bảng) và ghi vào `DECISIONS-LOG.md` trước khi đánh số B2-xx (§10). File này **không ghi cứng "#48"** cho B2-01.
- **Số bảng:** Phase 1 spec liệt kê 25 bảng (§9.1 + §25.11). Điều tra BT-73 ghi nhận Dev DB có **31 bảng**. Một bảng có trong DB nhưng không có trong danh sách §9.1 là `platform_settings` (chứa `cronHealth`). 5 bảng còn lại chưa xác định — **B2-0 liệt kê toàn bộ bảng thực tế** và xác nhận bảng nào là bảng Phase 1, bảng nào là vận hành. Spec này tham chiếu `platform_settings` ở §7.6 (ngưỡng hoàn tiền) với điều kiện B2-0 xác nhận bảng đó tồn tại và lược đồ của nó; nếu không, ngưỡng hoàn tiền lưu ở bảng mới do B2-0 quyết định và ghi `DECISIONS-LOG.md`.
- **Build:** staging build báo **64/64 trang tĩnh** (S4/BT-73), trước đây 75/75 (S1/S2). **Chưa khẳng định thiếu trang** — B2-0 xác nhận chỉ là cách đếm (nhiều route chuyển sang dynamic/force-dynamic) rồi ghi `DECISIONS-LOG.md`.
- **Cron Phase 1:** chỉ **1 route `/api/cron/jobs`**, `vercel.json` chạy **"0 1 * * *" (1 lần/ngày)**. Không có cron nào khác, không có bảng `cron_executions`, không có job `check-expiring-subscriptions` hay `superadmin-cron` trong code hay lịch sử Git (đã điều tra ở BT-73). Spec này **không được** tham chiếu các cron/bảng đó. Cron billing Batch 2 (§9.2) là route mới, lịch chạy xác định ở B2-0 theo gói Vercel thực tế (xem §9.2).
- **Chế độ bảo trì là tính năng Phase 1, do USER tự bật/tắt — không phải lỗi, không phải do deploy.** Super Admin bật/tắt ở API #33 (nhóm 5 "Cấu hình hệ thống", mục con (4) "Mặc định vận hành"): bật thì **toàn bộ form công khai hiện trang "Hệ thống đang bảo trì"**, Admin vẫn vào được. User đã bật/tắt trong lúc kiểm tra S4 (17/11/2026). Batch 2 **không được** gọi bảo trì là lỗi và **không được** tự tắt bảo trì. Quy tắc áp dụng cho Batch 2 (§4, §5): form đăng ký thử (B2-02) là form công khai nên **tuân theo bảo trì** (hiện trang bảo trì khi bật); trang bán/giá (§5) là trang marketing, **không phải form**, nên **vẫn hiện** khi bảo trì bật. Nếu cách triển khai bảo trì trong code chặn cả trang bán thì B2-0 sửa lại cho đúng quy tắc này và ghi `DECISIONS-LOG.md`. (User có thể đổi quy tắc này ở §16 quyết định 14.)
- **BT-73 (đã khóa):** badge "Hệ thống" ở menu trái `/super` = **số cảnh báo**, bằng chuông header và panel "Cảnh báo cần xử lý", dùng chung nguồn `buildSuperBellAlerts` (qua helper `computeSuperSidebarAlertCounts`). **Không phải** số job lỗi/quá hạn. Nhóm 11 (§7.1) hiển thị cảnh báo/doanh thu phải dùng cùng nguồn cảnh báo này, không tự đếm job thô.
- **BT-61 (đã khóa — che SĐT):** SĐT **đầy đủ** cho `ADMIN` / `EVENT_MANAGER` / `VIEWER`; chỉ `RECEPTIONIST` và cổng công khai/LCD che bằng `maskPhone()` (4 sao). Batch 2 tuân theo đúng quy tắc này ở mọi nơi hiện SĐT (biên nhận, email, nhóm 11). Super Admin (nhóm 11) xem đầy đủ thông tin liên hệ của tenant theo quyết định "toàn quyền" (§10.8), mọi lần xem ghi audit. (Ghi chú: API #11 Phase 1 ghi "Lễ tân thấy SĐT che 3 số cuối" — B2-0 xác nhận hành vi thực tế của `maskPhone()` và dùng thống nhất, không sửa hành vi Phase 1.)
- **BT-62 (đã khóa — nhãn phiên bản vé):** "v3" là nhãn số lần cấp lại vé (`ticketVersion`), hiển thị thành pill riêng **"Lần cấp v3"**, tách khỏi chuỗi `ticketCode` — không bao giờ dính thành `PCT-MAU-T2JPMXv3`. Batch 2 không được nối `ticketVersion` vào mã vé ở bất cứ nơi nào hiện mã vé.
- **BT-09 (đã khóa — chữ công khai):** chữ công khai phải sanitize: **"màn hình chào LCD" → "màn hình chào sự kiện"**, **"duyệt khung giờ" → "chọn khung giờ tham dự"** (hàm `sanitizePublicEventCopy`). Mọi chữ công khai của Batch 2 (trang bán, landing, email, form thử, biên nhận) phải tuân theo cùng quy tắc: không dùng "LCD", không dùng "duyệt khung giờ", không dùng "webhook / embed / API" với người mua (§18.2). Có test quét chữ cấm ở §13.
- **Phase 3 là phạm vi riêng, KHÔNG thuộc spec này.** SEO + GEO + CMS cho landing page đã có file phác thảo riêng (`Pham_vi_Phase3_SEO_GEO_CMS_Landing.md`, 2026-11-16). Batch 2 chỉ làm landing tĩnh §5.4. Không gộp Phase 3 vào đây.

### 0.3. Giữ nguyên 100% (từ Phase 1)

- 4 gói cố định `INTERNAL / STANDARD / PREMIUM / CUSTOM` (§17.9, §17.11). Không thêm gói thứ 5; `plan_prices` chỉ lưu **giá**.
- **Gói lẻ theo sự kiện (§2.6) KHÔNG phải gói thứ 5** — nó là đơn mua 1 lần cho 1 sự kiện cụ thể, không đổi `tenants.plan`, không thêm giá trị vào enum plan. 4 gói cố định giữ nguyên.
- Hạn mức §17.9 giữ nguyên số; `planLimits` ghi đè từng tenant giữ nguyên ý nghĩa (4 khoá số, không thêm khoá).
- Luồng lõi: đăng ký (§6 Phase 1), vé QR + thiệp PNG (§7, §8, §19 Phase 1), lễ tân + LCD (§10.1–§10.2 Phase 1), sức chứa 4 lớp (§6.6, §25.5 Phase 1), đồng ý §25.9 (3 ô riêng, không tích sẵn), đẩy dữ liệu §25.8, nhúng §26, audit, RLS, cách ly tenant (§12.6, §17.3 Phase 1).
- Quy tắc F.2: **không Zalo / ZNS / OA / ZCA** ở bất kỳ đâu của Batch 2 (giao diện, email, trang bán, thông báo thanh toán, biến môi trường, comment); không để secret ra client/log/chat; không tin `tenantId` từ client; không đổi tên bảng/cột/endpoint của Phase 1.
- Gói bán "Doanh nghiệp — Liên hệ": kênh liên hệ chỉ là **email + số điện thoại** cấu hình qua `SALES_CONTACT_EMAIL` / `SALES_CONTACT_PHONE` (§14).
- §10.8 nhóm 3 đã cấm tạo gói mới ("không có bảng gói, không có 'tạo gói mới' hay 'ngừng bán gói' ở Phase 1") — Batch 2 giữ nguyên, không cần ghi đè điều này.

### 0.4. Ghi đè có chủ đích (không đổi ngầm)

| Phase 1 | Batch 2 đổi thành | Lý do |
|---|---|---|
| §2.2 "Thanh toán, bán vé thu tiền" và "Thu tiền / billing tự động cho tenant SaaS" là ngoài phạm vi | **Thu tiền gói SaaS của tenant** nằm trong phạm vi Batch 2. Vẫn **ngoài phạm vi**: thu tiền vé của người tham dự, quét offline, quét nhiều điểm, hoá đơn điện tử | Đây chính là "spec billing riêng" mà Phase 1 chờ |
| §17.9: Phase 1 không có thanh toán, hoá đơn, gia hạn (xem §10.8 nhóm 3: "Phase 1 không có thu tiền") | Có thanh toán VietQR + gia hạn **thủ công do khách bấm**; vẫn không tự trừ tiền | §1 mục 6 |
| §17.11 "Phase 1 không có form tự đăng ký gói", mục 4 "hết hạn không tự khoá", `SELF`/`TRIAL` để dành | Có tự đăng ký thử; tenant `SELF_SERVE` (tức `registrationSource` = `TRIAL` hoặc `SELF`) hết hạn thì **tự chuyển trạng thái** theo §3. Tenant `MANUAL` (mọi tenant Phase 1, kể cả INTERNAL / CUSTOM thu tiền tay) **giữ nguyên hành vi cũ** — hết hạn chỉ cảnh báo 30/7/1 ngày, không tự chuyển trạng thái, chỉ Super Admin khoá tay (§17.8) | §3.4 — không được khoá nhầm khách Phase 1 |
| §10.8 có 10 nhóm | Thêm **nhóm 11** "Bán hàng & Thu tiền"; 10 nhóm cũ không sửa | §7 |
| §17.3 mọi bảng có `tenantId NOT NULL` | Sáu ngoại lệ mới, khai tên ở §9: `plan_prices`, `trial_signups`, `unmatched_payments`, `payment_webhook_events`, `promo_codes`, `refunds` | Không có tenant ở thời điểm ghi (mã khuyến mãi và hoàn tiền là dữ liệu hệ thống, tenant lấy qua đơn/giao dịch) |
| §17.3 bypass RLS chỉ cho Super Admin/seed/migration | Thêm đúng **4 điểm vào** được dùng bypass có audit: webhook payOS, cron billing, xác thực email đăng ký thử, hành động Super Admin nhóm 11 | §9 |
| Phụ lục A.1 "Gói lẻ theo sự kiện không làm" | **Gói lẻ theo sự kiện là sản phẩm chính thức (§2.6)** — đơn mua 1 lần cho 1 sự kiện, không phải gói thứ 5, không đổi `tenants.plan` | Động cơ doanh thu chính: cửa vào rẻ nhất cho khách làm sự kiện lẻ; bậc 2 của thang giá trị |

### 0.5. Cờ an toàn và đồng hồ giả (để không phá Phase 1)

- Biến `BILLING_ENABLED` (mặc định `false`). `false` = hành vi y hệt Phase 1: không có trang giá/đăng ký thử, mọi tenant coi như `MANUAL`, cron billing không làm gì. **Webhook payOS luôn bật** dù cờ tắt (không được làm rơi tiền đã vào).
- Toàn bộ code tính trạng thái/hạn gọi qua một hàm `now()` có thể thay trong test. Cấm gọi `Date.now()` / `new Date()` trực tiếp trong module billing. Không có đồng hồ giả thì không test được ngày 10/13/14, ân hạn 7 ngày, gia hạn.

---

## 1. Mục tiêu & nguyên tắc

1. **Bán được cho người lạ, không cần tư vấn tay:** đọc trang bán → thử (mặc định 14 ngày, Super Admin đổi được §7.2) → trả VietQR → dùng; làm xong trong 15 phút.
2. **Giá thấp hơn nhà cung cấp lớn vì sản phẩm hẹp hơn:** Cơ bản 49.000đ/tháng, Nâng cao 99.000đ/tháng (dưới trần 100.000đ) — **giá này là ĐỀ XUẤT, CHƯA CHỐT (§2.1, §16 quyết định 1)**. So sánh giá đối thủ chỉ dùng khi đã kiểm lại trên trang chính thức trước ngày công bố.
3. **Tiền về thẳng TK ngân hàng doanh nghiệp của PI Group**; hệ thống chỉ tạo mã thanh toán + nhận xác nhận, không giữ tiền.
4. **Cổng thanh toán: payOS.** Ảnh/chuỗi QR lấy từ API cổng, không tự sinh QR "chay"; cấm xác nhận thanh toán bằng ảnh chụp màn hình. Mọi điều dưới đây về payOS (giới hạn độ dài mô tả, định dạng mã đơn, danh sách trạng thái, cách ký webhook) **phải được đối chiếu với tài liệu payOS hiện hành ở B2-0** và ghi kết quả vào `DECISIONS-LOG.md`; chỗ nào tài liệu khác spec thì theo tài liệu và ghi lại. Đã kiểm chứng trước khi viết spec này: `orderCode` của payOS là **số nguyên (int64)** ở mọi SDK chính thức — xem §6.1.
5. **Dùng thử không cần thẻ.** Hết thử thì chuyển trạng thái theo §3; dữ liệu không bị xoá.
6. **Không tự động trừ tiền, không lưu thẻ.** Gia hạn là khách chủ động tạo đơn mới. Ghi rõ trên trang bán.
7. Mọi thao tác tiền (tạo đơn, webhook, kích hoạt, xác nhận tay, đổi giá) có audit + log; không log dữ liệu thô của webhook ra log ứng dụng (chỉ lưu vào bảng `payment_webhook_events`, §9).

### 1.1. Bảng thuật ngữ (thêm 2026-11-18 — đọc trước khi code, mọi từ trong spec dùng đúng nghĩa này)

| Thuật ngữ | Nghĩa |
|---|---|
| **Tenant** | 1 tổ chức/doanh nghiệp thuê hệ thống (1 tài khoản khách hàng). Mỗi tenant có 1 gói (`plan`) + hạn mức riêng, dữ liệu cách ly với tenant khác (Phase 1 §12.6). |
| **Plan (gói)** | Gói tháng/năm của tenant: `STANDARD` (Cơ bản), `PREMIUM` (Nâng cao), `CUSTOM` (Doanh nghiệp — liên hệ), `INTERNAL` (nội bộ). Đúng 4 giá trị, không thêm gói thứ 5 (§0.3). Giao diện chỉ hiện tên bán, không hiện mã (§2.1). |
| **Tier (mức gói lẻ)** | Mức của gói lẻ theo sự kiện (§2.6): `MINI` (Mini, ≤50 khách), `SMALL` (Nhỏ, ≤200), `MEDIUM` (Vừa, ≤500), `LARGE` (Lớn, ≤2.000). Giá + số khách do Super Admin cấu hình (§7.2). |
| **Order (đơn hàng)** | 1 lần mua: `SUBSCRIPTION` (mua gói tháng/năm) hoặc `EVENT` (mua lẻ cho 1 sự kiện). Đơn giữ snapshot giá lúc tạo. |
| **Subscription (kỳ)** | 1 kỳ tháng/năm đã trả của tenant, ghi trong bảng `subscriptions` — chỉ là **lịch sử**, không phải nguồn sự thật; trạng thái thật suy ra từ `tenants.plan` + `planExpiresAt` (§3.1). |
| **Trial (dùng thử)** | Tenant ở trạng thái `TRIAL`: dùng miễn phí 1 thời gian (mặc định 14 ngày, Super Admin đổi được §7.2), hạn mức 1 sự kiện OPEN / 100 đăng ký. |
| **GRACE (ân hạn)** | 7 ngày sau khi hết hạn gói: vẫn dùng đủ tính năng, hệ thống nhắc gia hạn (§3.1). |
| **LOCKED (khoá)** | Hết GRACE: không tạo sự kiện/đăng ký mới, không mở thêm sự kiện; vẫn đăng nhập, vẫn xem/xuất dữ liệu, vẫn thanh toán để mở khoá, và lễ tân quét QR + màn chào sự kiện vẫn chạy bình thường (§3.3). |
| **MANUAL / SELF_SERVE** | Cách tenant được tạo: `MANUAL` = Super Admin tạo tay; `SELF_SERVE` = khách tự đăng ký qua trang bán (§3.4). |
| **Event (sự kiện)** | Sự kiện check-in của tenant (Phase 1 §6). Gói lẻ bao phủ đúng 1 sự kiện (§2.6). |
| **Registration (đăng ký)** | 1 khách đăng ký tham dự 1 sự kiện. Số đăng ký của sự kiện bị giới hạn bởi hạn mức gói hoặc `guestCap` của mức gói lẻ. |
| **Promo code (mã khuyến mãi)** | Mã giảm giá do Super Admin tạo (§2.5): giảm theo % hoặc số tiền, áp cho gói tháng hoặc gói lẻ (`EVENT`). |
| **Refund (hoàn tiền)** | Trả lại tiền cho khách theo quy trình 4 bước §7.6 (yêu cầu → phê duyệt → hoàn tất kèm mã tham chiếu + bằng chứng). |
| **Unmatched payment (giao dịch chưa khớp)** | Tiền đã vào tài khoản nhưng chưa áp được vào đơn nào (chuyển thiếu/thừa/sai mã) — nằm ở hàng đợi `unmatched_payments` chờ Super Admin xử lý (§6.3). |
| **Super Admin** | Quản trị tối cao của hệ thống; nhóm 11 "Bán hàng & Thu tiền" (§7) quản lý giá, đơn, mã khuyến mãi, hoàn tiền. |
| **BILLING_ENABLED** | Cờ bật/tắt toàn bộ tính năng billing (§0.5). Tắt thì hệ thống chạy như Phase 1 (không bán), webhook vẫn bật để không mất tiền. |
| **Seed** | Dữ liệu khởi tạo: giá mặc định (`plan_prices`, `event_tier_prices`), sự kiện mẫu cho trial (§4.1). |
| **Audit** | Nhật ký ghi lại ai làm gì, lúc nào (tạo đơn, đổi giá, hoàn tiền, hành động Super Admin). Append-only: không sửa, không xoá. |

---

## 2. Gói & giá

### 2.1. Tên gói + giá — ĐỀ XUẤT, CHƯA CHỐT (user chốt ở §16 quyết định 1)

| Gói (tên bán) | Mã hệ thống | Theo tháng | Theo năm | Ghi chú |
|---|---|---|---|---|
| **Dùng thử** | `STANDARD` + trạng thái `TRIAL` (không phải gói riêng) | 0đ — N ngày (mặc định 14, Super Admin cấu hình §7.2) | — | Tự đăng ký, không cần thẻ |
| **Cơ bản** | `STANDARD` | 49.000đ | 490.000đ (tặng 2 tháng) | |
| **Nâng cao** | `PREMIUM` | 99.000đ | 990.000đ (tặng 2 tháng) | Đánh dấu "Phổ biến nhất" |
| **Doanh nghiệp** | `CUSTOM` | Liên hệ | Liên hệ | Báo giá theo hợp đồng; không bán tự động |

- **Tất cả số giá trên là ĐỀ XUẤT — CHƯA CHỐT.** User chưa chốt số. Không được trình bày các số này như giá chính thức trong code, tài liệu bàn giao hay trang bán khi chưa có quyết định chốt ở §16.
- Giá đã gồm VAT (đề xuất — kế toán xác nhận ở §16). Giá hiển thị là giá khách trả cuối cùng.
- Giá lưu ở `plan_prices` (§9), sửa được không cần deploy. Đơn đã tạo giữ giá lúc tạo (snapshot).
- Tên bán ↔ mã hệ thống ánh xạ ở **một nơi duy nhất** (`planDisplayName`). Giao diện người mua, email, biên nhận **không bao giờ hiện** `STANDARD/PREMIUM/CUSTOM/INTERNAL` (§18.2 Phase 1). Có test quét.
- Ngoài 4 gói trên, có **gói lẻ theo sự kiện** (§2.6): từ 49.000đ/sự kiện, 4 mức theo số khách (Mini ≤50 khách 49k, Nhỏ ≤200 khách 99k, Vừa ≤500 khách 199k, Lớn ≤2.000 khách 399k), hiệu lực 30 ngày — mua lẻ 1 lần cho 1 sự kiện, không phải gói tháng. Gói lẻ không nằm trong bảng giá gói tháng vì nó không phải gói (plan).

### 2.2. Hạn mức — một nguồn duy nhất

| Hạn mức | Dùng thử | Cơ bản | Nâng cao | Doanh nghiệp |
|---|---|:---:|:---:|:---:|
| Sự kiện đồng thời ở trạng thái OPEN | 1 | 5 | 20 | Theo `planLimits` |
| Đăng ký / sự kiện | 100 | 2.000 | 10.000 | Theo `planLimits` |
| Custom domain / sự kiện | 0 | 0 | 2 | Theo `planLimits` |
| Tài khoản nội bộ / tenant | 3 | 10 | 50 | Theo `planLimits` |

- **Cột "Dùng thử" là ĐỀ XUẤT — CHƯA CHỐT** (user chốt ở §16 quyết định 5). Cơ bản và Nâng cao đúng số §17.9 Phase 1 (đã chốt). Cột Dùng thử là hằng số của module `plan-catalog` (không lưu vào `planLimits`).
- **Một hàm duy nhất `getEffectiveLimits(tenant)` cấp số cho cả enforcement và trang bán / Admin / Super Admin.** Thứ tự ưu tiên: `tenants.planLimits` (Super Admin ghi đè) → hằng số dùng thử (nếu đang `TRIAL`) → mặc định của `plan`. Không code nào khác đọc trực tiếp bảng mặc định (có test quét tĩnh, §13).
- `CUSTOM` chưa có `planLimits`: Phase 1 §17.9 ghi CUSTOM là "Theo `planLimits`" (không có mặc định của gói). **B2-0 xác nhận bằng code Phase 1** xem khi `planLimits` NULL thì hệ thống làm gì (lỗi? về 0? dùng mặc định nào?) và ghi `DECISIONS-LOG.md`. Cho tới khi Super Admin đặt `planLimits` cho tenant CUSTOM, dùng hạn mức `PREMIUM` làm giá trị an toàn tạm thời — không để CUSTOM rơi về 0. (Tenant CUSTOM luôn do Super Admin tạo tay với `planLimits` rõ ràng, nên đây chỉ là lưới an toàn, không phải hành vi chính.)
- Vượt hạn mức trả `422` mã `PLAN_EVENT_LIMIT` / `PLAN_DOMAIN_LIMIT` / `PLAN_USER_LIMIT` như Phase 1. Đăng ký vượt hạn mức/sự kiện hành xử như hết sức chứa (§6.6 Phase 1): đếm **số đăng ký** (cùng tập trạng thái giữ chỗ của §6.6/§25.5 Phase 1), không đếm số người đi cùng; kiểm trong **cùng transaction nguyên tử** với kiểm sức chứa.

### 2.3. Ma trận tính năng

| Tính năng | Dùng thử | Cơ bản | Nâng cao | Doanh nghiệp |
|---|---|---|---|---|
| Tạo sự kiện + form đăng ký công khai | ✓ (1 sự kiện OPEN) | ✓ | ✓ | ✓ |
| Vé QR + thiệp PNG + email nhắc 24h & 3h | ✓ | ✓ | ✓ | ✓ |
| Lễ tân quét QR + màn chào LCD | ✓ | ✓ | ✓ | ✓ |
| Báo cáo theo sàn / tỉ lệ đến | ✓ | ✓ | ✓ | ✓ |
| Mẫu sự kiện có sẵn (3 preset §25.1 Phase 1) | ✓ | ✓ | ✓ | ✓ |
| Nhập danh sách mời + duyệt đăng ký | ✓ | ✓ | ✓ | ✓ |
| Tên miền riêng (custom domain) | 🔒 | ✗ | ✓ (2/sự kiện) | ✓ theo HĐ |
| Đẩy dữ liệu đăng ký ra bảng tính / hệ thống khác (§25.8 Phase 1) | 🔒 | ✗ * | ✓ | ✓ |
| Nhúng form vào website của bạn (§26 Phase 1) | 🔒 | ✗ * | ✓ | ✓ |
| Hỗ trợ | Email thường | Email thường | Email ưu tiên (mục tiêu 1 ngày làm việc, không phải cam kết) | Riêng + SLA theo HĐ |

\* Tương thích ngược: tenant Cơ bản **đã bật** tính năng này từ Phase 1 thì dùng tiếp (cơ chế ở §3.5).

- Tính năng khoá (🔒) **vẫn hiện** trong giao diện với ổ khoá + 1 câu mô tả + nút "Nâng cấp để dùng" → trang so sánh gói. Dùng đúng nhãn của người mua (§18.2 Phase 1): "Tên miền riêng", "Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác", "Nhúng form vào website của bạn" — **không** hiện chữ webhook / embed / API. (Đồng thời tuân thủ quy tắc sanitize BT-09 §0.2: không dùng "LCD", không dùng "duyệt khung giờ" ở bất cứ chữ công khai nào.)
- Khoá phải được **chặn ở server** (§3.5), không chỉ ẩn nút.

### 2.4. Quy tắc giá

- Không phí khởi tạo, không phí ẩn. Trang bán ghi "Không phí khởi tạo. Không tự động trừ tiền."
- Giá năm = 10 × giá tháng (mặc định); hai giá lưu riêng, số tiền tiết kiệm **tính từ DB** (`12 × tháng − năm`), không hard-code.
- Đổi gói, gia hạn, huỷ: xem §7.
- **Giá sau khuyến mãi:** trang bán hiện giá niêm yết; khách nhập mã khuyến mãi ở bước tạo đơn thì thấy giá cuối sau khi trừ giảm (§2.5). Giảm giá không làm đổi giá niêm yết trong `plan_prices`.

### 2.5. Mã khuyến mãi (Super Admin tự cấu hình)

- Super Admin tạo mã khuyến mãi ở nhóm 11 (§7.5) — không cần deploy, không cần sửa code. Mã dùng để giảm giá đơn hàng khi khách nhập mã ở bước tạo đơn (B2-04).
- **Quy tắc mã:** mã gồm chữ hoa + số, 4–20 ký tự, duy nhất toàn hệ thống (ví dụ `CHAOMUNG50`). Mỗi mã có: loại giảm (`PERCENT` theo % hoặc `FIXED_VND` theo số tiền), giá trị giảm (% từ 1–99, hoặc số tiền VNĐ), gói áp dụng (`STANDARD` / `PREMIUM` / `EVENT` / `ALL` — `ALL` = STANDARD + PREMIUM + EVENT, CUSTOM không bán tự động nên không áp mã), chu kỳ áp dụng (`MONTHLY` / `YEARLY` / `ALL` — đơn EVENT (§2.6) không có chu kỳ, mã có `appliesToPlan = EVENT` thì áp được, bỏ qua `appliesToCycle`), ngày hiệu lực (`validFrom`–`validTo`), tổng số lượt dùng tối đa (`maxUses`, NULL = không giới hạn), số lần dùng tối đa/tenant (`maxUsesPerTenant`, mặc định 1), trạng thái bật/tắt (`isActive`), ghi chú nội bộ (tên chiến dịch).
- **Tính giá sau giảm:** `discount = round(amount × percent / 100)` (làm tròn xuống, đơn vị VNĐ) với loại %; `discount = min(fixed, amount)` với loại số tiền. Giá cuối (`orders.amountVnd`) = `originalAmountVnd − discountAmountVnd`, không bao giờ âm. Đơn hàng lưu snapshot: `originalAmountVnd`, `discountAmountVnd`, `promoCodeId`.
- **Kiểm tra mã trước khi thanh toán (B2-17):** khách nhập mã ở bước tạo đơn → hệ kiểm tra qua B2-17 (mã tồn tại, đang bật, còn hiệu lực, đúng gói/chu kỳ, còn lượt dùng, tenant chưa dùng quá giới hạn) → trả về số tiền giảm + giá cuối để khách thấy trước khi quét QR. Mã sai/hết hạn/hết lượt → trả lỗi rõ lý do bằng tiếng người mua (`PROMO_NOT_FOUND` / `PROMO_EXPIRED` / `PROMO_EXHAUSTED` / `PROMO_NOT_APPLICABLE`), không tiết lộ thông tin mã khác.
- **Đơn 0đ (giảm hết số tiền):** không gọi payOS — đơn kích hoạt ngay qua `activateOrder` với `payments` loại `PROMO_FREE` (số tiền 0), có audit. Đây là trường hợp duy nhất đơn được kích hoạt mà không qua thanh toán. (`PROMO_FREE` phải có trong enum `payments.kind` ở §9 — xem ghi chú sửa ở §9.)
- **Mức tối thiểu payOS:** giá cuối > 0 nhưng dưới mức chuyển tối thiểu của payOS thì mã không áp được (lỗi `PROMO_BELOW_MINIMUM` ở bước kiểm tra mã) — B2-0 xác nhận mức tối thiểu theo tài liệu payOS.
- **Giới hạn lượt dùng:** lượt dùng được tính khi đơn đã `PAID` (ghi vào `promo_redemptions`) + đơn `PENDING` chưa hết hạn có dùng mã (giữ chỗ trong 15 phút — đơn hết hạn thì tự nhả chỗ). **Cơ chế giữ chỗ:** không có bảng giữ chỗ riêng — giữ chỗ được tính bằng cách đếm số đơn `PENDING` chưa hết hạn (`expiredAt` > now) có `promoCodeId` bằng mã đó. Kiểm tra giới hạn **nguyên tử** ở 2 thời điểm: lúc tạo đơn (B2-04) và lúc kích hoạt (trong transaction `activateOrder` — hết lượt thì không kích hoạt, đơn giữ `PENDING` để Super Admin xử lý, tiền đã vào đi theo đường giao dịch chưa khớp §7.3). Không cho 1 tenant dùng 1 mã quá `maxUsesPerTenant` lần.
- **Khoá sau khi có lượt dùng:** mã đã có ≥ 1 lượt dùng thì Super Admin chỉ được sửa `validTo` và `isActive` (tắt mã) — không sửa loại giảm, giá trị giảm, gói/chu kỳ áp dụng. Muốn đổi mức giảm thì tạo mã mới, tắt mã cũ. Mọi tạo/sửa/tắt mã đều ghi audit.
- **Ví dụ chiến dịch (minh hoạ — Super Admin tạo bằng console, không hard-code):** `CHAOMUNG50` giảm 50% tháng đầu (gói Cơ bản/Nâng cao, chu kỳ tháng, 100 lượt, 1 lần/tenant, hiệu lực 30 ngày từ ngày mở bán); `NAMMOI20` giảm 20% gói năm theo đợt. Chiến dịch thật do user chốt ở §16 quyết định 11.

### 2.6. Gói lẻ theo sự kiện — giá theo số khách, động cơ doanh thu chính (cập nhật 2026-11-18)

- **Định nghĩa:** gói lẻ theo sự kiện là **đơn mua 1 lần cho 1 sự kiện cụ thể** (không phải gói thứ 5, không đổi `tenants.plan` — §0.3). Khách mua cho sự kiện đã tạo sẵn, dùng xong là hết — không cam kết tháng, không tự gia hạn. Đây là **bậc 2 của thang giá trị** (trial → gói lẻ → gói tháng → gói năm → Doanh nghiệp): cửa vào rẻ nhất cho khách chỉ làm 1 sự kiện, và là phễu dẫn lên gói tháng.
- **Giá theo số khách — 4 mức, tính theo số khách đăng ký tối đa của sự kiện (ĐỀ XUẤT, CHƯA CHỐT — user chốt ở §16 quyết định 1):**

  | Mức | Số khách tối đa | Giá / sự kiện | Dùng cho |
  |---|---|---|---|
  | **Mini** | ≤ 50 khách | 49.000đ | Cá nhân nhỏ, workshop, khai trương nhỏ |
  | **Nhỏ** | ≤ 200 khách | 99.000đ | Tham quan nhà mẫu, mở bán nhỏ |
  | **Vừa** | ≤ 500 khách | 199.000đ | Lễ mở bán tiêu chuẩn |
  | **Lớn** | ≤ 2.000 khách | 399.000đ | Lễ mở bán lớn |

  Giá tăng gấp đôi mỗi mức (49k → 99k → 199k → 399k) — dễ nhớ, dễ giải thích. Giá mỗi khách giảm dần theo mức (Mini ~1.000đ/khách, Nhỏ ~500đ/khách, Vừa ~400đ/khách, Lớn ~200đ/khách): sự kiện càng lớn, giá mỗi khách càng rẻ. Trên 2.000 khách thì dùng gói tháng (Nâng cao: 10.000 đăng ký/sự kiện) hoặc Liên hệ (CUSTOM).
- **Vì sao tính theo số khách bằng mức (tier), không tính từng khách (pay-per-guest):** giá từng khách (ví dụ 1.000đ/khách, trả sau theo số khách thực tế) làm khách không biết trước phải trả bao nhiêu, và phạt sự kiện đông khách (càng thành công càng trả nhiều). Mức cố định thì giá biết trước lúc mua, khách tự chọn theo số khách dự kiến — không đắn đo. Số khách là **sự thật khách quan** (khách biết sự kiện mình bao nhiêu người), nên chọn mức không gây đắn đo như chọn gói tháng.
- **Giá KHÔNG cố định — Super Admin tự cấu hình (§7.2):** giá 4 mức (49k/99k/199k/399k) chỉ là **giá mặc định lúc khởi tạo (seed)**. Toàn bộ mức lưu ở bảng `event_tier_prices` (`tier`, `displayName`, `priceVnd`, `guestCap`, `isActive` — §9.1); Super Admin sửa được **giá, số khách tối đa, tên hiển thị, bật/tắt** từng mức ở nhóm 11 ("Gói & giá"), ghi audit. Trang bán + trang sự kiện đọc danh sách mức trực tiếp từ B2-01 (không hard-code) nên đổi giá là hiện ngay. Sửa giá / số khách / tên / bật-tắt **không đổi đơn đã tạo** (đơn giữ snapshot giá + mức lúc mua).
- **Bao gồm (cho sự kiện đó, mọi mức):** toàn bộ tính năng Nâng cao (PREMIUM) — đẩy dữ liệu (§25.8), nhúng form (§26), tên miền riêng (tối đa 2 cho sự kiện đó, như Nâng cao), thiệp + QR + LCD + báo cáo theo sàn. Số đăng ký tối đa của sự kiện = `guestCap` của mức đã mua (Mini 50, Nhỏ 200, Vừa 500, Lớn 2.000). Không bao gồm tính năng cấp tenant (tài khoản nội bộ thêm, tên miền cho sự kiện khác) — những thứ đó theo gói tháng của tenant.
- **Mua ở đâu:** trên trang sự kiện, khách chọn mức theo số khách dự kiến rồi bấm **"Mua gói cho sự kiện này — Xđ"** (X = giá mức đã chọn). Trang bán (§5.2) có mục "Chỉ cần 1 sự kiện?" hiện 4 mức (từ 49.000đ) dẫn tới đăng ký thử (nếu chưa có tài khoản) hoặc tới trang tạo sự kiện (nếu đã đăng nhập). Khách mua khi đã có sự kiện thật trong tay — tiền gắn với 1 việc cụ thể, không trừu tượng.
- **Vượt mức thì nâng mức (trả phần chênh lệch):** nếu số đăng ký của sự kiện vượt `guestCap` của mức đã mua thì hệ thống chặn đăng ký mới (như hết sức chứa §6.6 Phase 1) và hiện: "Sự kiện đã đủ X khách — nâng lên mức Y (Zđ) để nhận thêm khách". Khách bấm nâng thì tạo đơn EVENT mới cho cùng `eventId`, số tiền = giá mức mới − giá mức đã trả; khi đơn này `PAID` thì mức của sự kiện nâng lên mức mới (cap mới thay cap cũ). Không cần mua lại từ đầu, không mất tiền đã trả.
- **Hiệu lực 30 ngày, tính từ lúc mua.** Hệ thống hiện rõ ngày hết hiệu lực lúc mua ("Gói có hiệu lực tới ngày X"). Nếu ngày diễn ra sự kiện nằm ngoài 30 ngày kể từ lúc mua thì hệ thống cảnh báo rõ ("Sự kiện diễn ra sau ngày X — hãy mua gần ngày sự kiện hơn") nhưng vẫn cho mua (khách tự chịu trách nhiệm). Sau 30 ngày, sự kiện không còn được bao phủ — dữ liệu sự kiện (đăng ký, báo cáo) vẫn xem được (chỉ đọc, như LOCKED), nhưng không mở thêm sự kiện mới và không check-in thêm nếu sự kiện chưa diễn ra; tenant được nhắc mua lại hoặc nâng gói tháng.
- **Không cần nâng gói tháng:** tenant đang TRIAL (đã dùng hết 1 sự kiện OPEN) mua lẻ cho sự kiện thứ 2 được — gói lẻ bao phủ sự kiện đó, không tính vào hạn mức 1 sự kiện OPEN của trial. Tenant gói Cơ bản hết 5 sự kiện OPEN cũng mua lẻ cho sự kiện thứ 6 được.
- **Agency làm sự kiện liên tục:** agency chạy nhiều sự kiện/tháng thì gói tháng rẻ hơn mua lẻ rất nhiều (Nâng cao 99.000đ/tháng cho 20 sự kiện, tức ~5.000đ/sự kiện). Agency dùng gói lẻ để thử 1–2 sự kiện đầu, sau đó hệ thống gợi ý chuyển gói tháng (xem bên dưới). Agency trên 20 sự kiện/tháng thì dùng CUSTOM ("Liên hệ", Super Admin đặt `planLimits` theo hợp đồng).
- **Gợi ý gói tiết kiệm (upsell tự động):** khi tổng tiền mua lẻ của tenant trong 30 ngày qua **vượt giá gói Nâng cao tháng (99.000đ)** thì trang gói + trang sự kiện hiện: "Bạn đã mua lẻ X lần (tổng Yđ trong 30 ngày) — gói Nâng cao 99.000đ/tháng rẻ hơn Zđ". Số X/Y/Z tính đúng từ đơn thật (`orders` loại EVENT, `PAID`), không hard-code. Tenant mua lẻ 1 lần thì không hiện gợi ý (chưa đủ dữ kiện). Riêng mức Mini (49.000đ) bằng đúng giá gói Cơ bản tháng (49.000đ/5 sự kiện) — khi khách mua Mini, hệ thống gợi ý luôn: "Cùng 49.000đ, gói Cơ bản cho 5 sự kiện/tháng" (vì Mini là 1 lần, Cơ bản là gói tháng — khách làm ≥ 1 sự kiện/tháng thì gói tháng lợi hơn).
- **Bảo đảm hoàn tiền 7 ngày:** đơn EVENT được hoàn toàn bộ trong 7 ngày kể từ lúc mua **nếu sự kiện chưa diễn ra và chưa có lượt check-in nào**. Hoàn theo quy trình §7.6 (cần lý do + bằng chứng + mã tham chiếu). Quá 7 ngày, hoặc sự kiện đã diễn ra / đã có check-in, thì không hoàn (trừ trường hợp lỗi hệ thống — Super Admin quyết định, ghi audit).
- **Mã khuyến mãi áp được cho đơn EVENT** (§2.5): `appliesToPlan` thêm giá trị `EVENT` (mã áp cho gói lẻ). Đơn EVENT 0đ (giảm hết) kích hoạt ngay qua `PROMO_FREE` như §2.5.

---

## 3. Trạng thái tenant & chuyển trạng thái

### 3.1. Máy trạng thái

| Trạng thái | Điều kiện tính | Hành vi |
|---|---|---|
| `TRIAL` | `plan = STANDARD`, `planExpiresAt = trialEndsAt = ngày tạo + số ngày dùng thử hiện hành (mặc định 14 — §7.2)`, chưa qua hạn | Dùng đủ tính năng (giới hạn thử); mọi hạn mức lấy theo §2.2 cột Dùng thử |
| `ACTIVE` | Có `planExpiresAt` trong tương lai và đã có thanh toán được xác nhận (không phải dùng thử) | Dùng đủ tính năng theo gói |
| `GRACE` | `planExpiresAt` đã qua nhưng trong 7 ngày (GRACE 7 ngày — **ĐỀ XUẤT, CHƯA CHỐT**, §16 quyết định 1) | Dùng đủ tính năng; hiện banner + gửi email nhắc (§4.2, §11); tính năng không bị khoá |
| `LOCKED` | Quá `planExpiresAt` + GRACE | Không tạo mới sự kiện / đăng ký mới / mời; vẫn đọc dữ liệu, vẫn xuất dữ liệu, vẫn đăng nhập, vẫn thanh toán để mở khoá; màn hình LOCKED có nút "Gia hạn ngay" |

- Tính trạng thái bằng hàm duy nhất `getBillingStatus(tenant, now)`, lấy `tenants.plan` + `tenants.planExpiresAt` làm nguồn sự thật (single source of truth). **Không thêm cột `billingStatus` riêng** (sẽ lệch dữ liệu).
- Một hàm duy nhất `canPerform(tenant, action)` nhận `create_event`, `publish_event`, `add_registration`, `invite_user`, `manage_domain`, `use_webhook`, `use_embed`; cả API và UI đều gọi nó — không được tự tra `planExpiresAt` trong route. Hàm này cũng dùng khi khách thanh toán xong quay lại /e/ xem form (không phải khi khách đăng ký tham dự).
- **Sự kiện được bao phủ bởi gói lẻ (§2.6):** khi kiểm tra quyền mở/đăng ký cho 1 sự kiện cụ thể, hệ thống coi sự kiện là "được bao phủ" nếu (a) hạn mức gói tháng của tenant cho phép (theo `getEffectiveLimits`), HOẶC (b) có đơn EVENT đã `PAID` cho đúng `eventId` đó và còn hiệu lực (`validUntil` > now). Đơn EVENT chỉ bao phủ đúng sự kiện đó, không bao phủ sự kiện khác và không đổi `tenants.plan`. Hết hiệu lực thì sự kiện không còn được bao phủ (dữ liệu vẫn xem được, chỉ đọc).
- Không được dùng `tenants.status` (`SUSPENDED`) của §17.8 để khoá thanh toán: khoá thanh toán không có quyền đăng nhập thì tenant không thể trả tiền để mở khoá. Tenant bị Super Admin khoá tay ở §17.8 thì dùng hành vi khoá tay của Phase 1, không đi qua trạng thái billing.

### 3.2. Chuyển trạng thái

| Thời điểm | Chuyển | Ghi chú |
|---|---|---|
| Ngày bắt đầu thử + 14 | `TRIAL` → `GRACE` | Cron gửi email nhắc ngày 10 / 13 / 14 (§4.2) |
| Hết `planExpiresAt` | `ACTIVE` → `GRACE` | `planExpiresAt` lúc gia hạn thành công được tính lại (§7.4) |
| Hết GRACE (7 ngày) | `GRACE` → `LOCKED` | Không có trạng thái "mất dữ liệu" |
| Thanh toán thành công (gia hạn hoặc nâng cấp) | `GRACE` / `LOCKED` → `ACTIVE` | Kích hoạt theo §7.4. Mỗi lần hết hạn được 1 lần ân hạn 7 ngày; hết 7 ngày thì LOCKED, không gia hạn thêm ân hạn. Kỳ trả tiền mới hết hạn thì được ân hạn 7 ngày mới. |
| Thanh toán thành công (khi đang TRIAL) | `TRIAL` → `ACTIVE` | Hết thử sớm (mua sớm) theo §7.4 |

- **Nguyên tắc chung: trạng thái chỉ được cập nhật qua hàm `getBillingStatus` + hành động thanh toán được xác nhận**, không cho phép sửa tay trạng thái billing của tenant ở bất kỳ API nào (kể cả Super Admin — muốn khoá thì dùng cơ chế khoá tay §17.8).
- Ghi chú cho dev: `trialEndsAt` của tenant `SELF_SERVE` bằng thời điểm tạo + số ngày dùng thử hiện hành (§7.2), trừ khi tenant đã mua gói trước khi hết thử (thì thành `ACTIVE` theo §7.4).

### 3.3. LOCKED và giới hạn

- LOCKED chỉ khoá tạo mới; không khoá đọc/xuất, không khoá đăng nhập, không khoá thanh toán.
- **Mọi thứ đang chạy vẫn chạy:** lễ tân quét QR, màn chào sự kiện, vé đã phát, email nhắc cho đăng ký đã có, xuất dữ liệu, xem báo cáo — LOCKED không chặn các hoạt động này.
- Không được xoá dữ liệu tenant khi LOCKED (tự động hay bằng tay). Xoá tenant chỉ theo §22.5 Phase 1 (Super Admin tự xoá, có lý do, có xác nhận).
- Khi tenant LOCKED, sự kiện OPEN vẫn hiện form đăng ký cho khách tham dự (không tắt form giữa chừng), nhưng **không** cho tạo đăng ký mới — form hiện **"Đăng ký đã đóng" + nút nâng cấp**. Quyết định này có thể đổi ở §16 nếu user muốn tắt form luôn khi LOCKED.
- Khi tenant hết hạn (GRACE/LOCKED), Super Admin thấy cảnh báo trong danh sách tenant.
- **GRACE nhắc ngày 0, ngày 5, ngày 7** (xem §11) — GRACE không khoá gì cả, chỉ hiện banner + gửi email nhắc.

### 3.4. Ranh giới MANUAL / SELF_SERVE

- Tenant `SELF_SERVE` = tenant tự đăng ký thử (tức `registrationSource` = `TRIAL` hoặc `SELF`). Tenant `MANUAL` = tenant Super Admin tạo tay (API #21 Phase 1, tức mọi tenant Phase 1 hiện tại, kể cả INTERNAL / CUSTOM thu tiền tay).
- `registrationSource` trong Phase 1 §17.11 là `MANUAL` (Phase 1 không có tự đăng ký); **`TRIAL` và `SELF` là 2 giá trị dành sẵn cho Batch 2**.
- `MANUAL` **không tự chuyển trạng thái** (hết hạn chỉ cảnh báo 30/7/1 ngày ở §17.10 Phase 1, không tự khoá, chỉ Super Admin khoá tay theo §17.8). `SELF_SERVE` **tự chuyển trạng thái** theo §3.2.
- Tenant `INTERNAL` luôn là `MANUAL` và không bao giờ tự chuyển trạng thái.

### 3.5. Cổng tính năng (để không bán nhầm)

- Đẩy dữ liệu (§25.8 Phase 1) và nhúng (§26 Phase 1) là **tính năng của gói Nâng cao**; Cơ bản và Dùng thử bị chặn ở server. Khoá được **chặn ở server tại đúng 4 điểm**: API #30 (tạo/sửa cấu hình đẩy + worker đẩy), API #32 (bật/tắt nhúng + sửa danh sách trang), route phục vụ bản nhúng, và trang cấu hình. Ẩn nút ở giao diện là chưa đủ — gọi thẳng API cũng phải trả `403` mã `PLAN_FEATURE_LOCKED` (có test §13).
- **Ghi chú trước khi triển khai cổng nhúng:** BT-01/02 (nhúng BẬT) vẫn chưa được kiểm lại trên staging (§0.1). B2-0 phải xác nhận hành vi nhúng khi bật (`frame-ancestors`, form embed) hoạt động đúng trước khi đặt cổng tính năng lên nó; nếu nhúng BẬT có lỗi thì sửa theo quy trình BT trước khi mở bán gói Nâng cao.
- **Tương thích ngược (grandfather):** tenant Cơ bản **đã bật** tính năng này từ Phase 1 thì dùng tiếp, không khoá lại. Cơ chế: bảng mới `tenant_feature_grants` (§9), mỗi dòng = 1 tính năng cho 1 tenant (`WEBHOOK` / `EMBED`), do Super Admin cấp/thu hồi ở nhóm 11 (thu hồi có audit + xác nhận + email thông báo cho tenant, §11). Tính năng cấp riêng **không nằm trong `planLimits`** — `planLimits` chỉ có 4 khoá số của §17.9 Phase 1. Kiểm tra quyền = (gói cho phép theo §2.3) HOẶC (có dòng grant).
- **Migration backfill (idempotent, 1 file riêng):** quét tenant Cơ bản có cấu hình đẩy dữ liệu đang bật (`event_integrations` có bản ghi đang hoạt động) hoặc nhúng đang bật (`events.embedConfig.enabled = true`) → tạo dòng grant tương ứng, ghi `grantedAt`, `grantedBy = "SYSTEM_BACKFILL"`, `reason = "Đã bật từ Phase 1"`, ghi audit. Super Admin xem được danh sách grant ở nhóm 11 và thu hồi được từng grant.
- Tính năng cho phép `INTERNAL`: `WEBHOOK`, `EMBED`, `custom_domain` — đủ tính năng, không bị chặn.
- Khách Cơ bản/Dùng thử bấm vào tính năng khoá: thấy ổ khoá + 1 câu mô tả + nút "Nâng cấp để dùng" → trang so sánh gói (§2.3). Không được hiện lỗi kỹ thuật.

### 3.6. Kiểm hạn mức ở mọi điểm chuyển trạng thái

- Hạn mức không chỉ kiểm lúc tạo sự kiện. Kiểm ở: tạo sự kiện, **DRAFT→OPEN**, **mở lại sự kiện đã đóng**, mời user mới, đăng ký mới.
- **Chặn không tạo thêm sự kiện OPEN khi hết hạn:** chuyển `DRAFT` → `OPEN` và mở lại sự kiện đã đóng đều phải qua kiểm tra hạn mức (giống tạo sự kiện mới). Lỗi `422` mã `PLAN_EVENT_LIMIT`. Có test §13.
- **Mời tài khoản cũng đếm vào giới hạn tài khoản:** lời mời đang chờ (`PENDING`) cũng tính vào giới hạn tài khoản nội bộ (§17.9) — không lách được bằng cách mời rồi để đó. Khi lời mời hết hạn hoặc bị thu hồi thì nhả chỗ. Lỗi `422` mã `PLAN_USER_LIMIT`.
- **Đăng ký vượt hạn mức sự kiện:** hành xử như hết sức chứa (§6.6 Phase 1): đếm **số đăng ký** (cùng tập trạng thái giữ chỗ của §6.6/§25.5 Phase 1), không đếm số người đi cùng; kiểm trong **cùng transaction nguyên tử** với kiểm sức chứa.
- Vượt hạn mức trả `422` mã `PLAN_EVENT_LIMIT` / `PLAN_DOMAIN_LIMIT` / `PLAN_USER_LIMIT`, thông báo bằng tiếng người mua kèm nút nâng cấp (§18.2 Phase 1).

---

## 4. Dùng thử (tự đăng ký) — số ngày do Super Admin cấu hình (§7.2), mặc định 14 ngày

### 4.1. Luồng đăng ký thử (sơ đồ: Phụ lục B.1)

1. **Trang bán → bấm "Dùng thử miễn phí N ngày"** (N = số ngày dùng thử hiện hành, mặc định 14 — §7.2) → form đăng ký thử (B2-02): nhập **Tên công ty/tổ chức** + **Tên người liên hệ** + **Số điện thoại** + **Email công việc** + ô tích "Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật" (§4.3 — **không tích sẵn**, khách phải tự tích mới nộp được). **Không có ô mật khẩu** — mật khẩu do Supabase Auth giữ theo §11.2/§12.3 Phase 1, app không tự lưu hash (không có cột `passwordHash`). Form có CAPTCHA (§12) và giới hạn gửi (§12): quá giới hạn → trả `429` + thông báo chung "Bạn đã gửi quá nhiều lần, vui lòng thử lại sau." — không tiết lộ đã chạm giới hạn nào.
2. **Nộp form → hệ tạo 1 dòng `trial_signups`** (trạng thái `PENDING`, token ngẫu nhiên ≥ 32 ký tự, đã hash, hết hạn 24 giờ) và gửi email xác thực (scope SYSTEM, §11). **Chưa tạo tenant ở bước này.** Dòng `trial_signups` lưu kèm `ipHash` (IP đã băm — không lưu IP thô) và UTM (§5.5) để đối soát lạm dụng.
3. **Trang sau khi nộp chỉ hiện 1 câu chung, giống nhau cho mọi trường hợp:** "Nếu email này chưa có tài khoản, bạn sẽ nhận được email xác thực trong vài phút." — **không tiết lộ email đã tồn tại hay chưa** (§12.6 Phase 1).
4. **Xác thực email (B2-03, 24 giờ):** khách bấm link xác thực → hệ tạo tài khoản Supabase Auth (khách tự đặt mật khẩu theo luồng mời của §11.2 Phase 1) + tạo tenant (`registrationSource = TRIAL`, `plan = STANDARD`, `planStartedAt = now`, `planExpiresAt = now + số ngày dùng thử hiện hành (§7.2)`) + tạo sẵn **1 sự kiện mẫu từ seed §22** (trạng thái `DRAFT` — khách tự bấm mở sau khi xem). **Sự kiện mẫu là sự kiện thường của tenant, tạo từ cùng cơ chế seed/preset của §22 Phase 1 — không phải sự kiện mẫu hệ thống duy nhất của §22** (sự kiện mẫu hệ thống chỉ có 1, dùng để demo chung). Vì là `DRAFT` nên nó không tính vào hạn mức 1 sự kiện OPEN của thử; khi tenant mở nó lên thì nó tính là 1 sự kiện OPEN như bình thường. Khách vào console dùng ngay.
5. **Email đăng ký trùng:** nếu đã có dòng `trial_signups` PENDING chưa hết hạn → gửi lại email xác thực (vẫn hiện câu chung ở bước 3). Nếu email đã có tenant → vẫn hiện câu chung, không gửi gì thêm, không tiết lộ. Token hết hạn 24 giờ → khách đăng ký lại từ đầu (dòng cũ chuyển `EXPIRED`).
6. **Hết thời hạn thử → đi theo máy trạng thái §3:** GRACE 7 ngày (dùng đủ tính năng + nhắc nâng cấp) → LOCKED (khoá tạo mới). **Không khoá ngay khi hết thử.**
7. **Chuyển hướng sau xác thực:** khách thấy đúng trang **"Hướng dẫn nhanh" 6 việc (§18.16 Phase 1)** trong Tenant Admin Portal — **không tạo checklist onboarding riêng** (FINAL §5.3 cấm tạo checklist thứ hai). Batch 2 chỉ thêm banner dùng thử (đếm ngược + nút nâng cấp). Sự kiện mẫu (§4.1 bước 4) có sẵn trong console để khách bấm xem ngay, kèm nút "Điền ví dụ sẵn" theo §18.16.
8. **Đăng ký thử khi bảo trì bật:** form đăng ký thử là form công khai nên tuân theo chế độ bảo trì Phase 1 (§0.2): khi bảo trì bật, form hiện trang "Hệ thống đang bảo trì" thay vì form đăng ký. (User có thể đổi quy tắc này ở §16 quyết định 14.)

### 4.3. Dữ liệu thử — không tự xoá

- Hết thử, hết ân hạn, tenant bị LOCKED: dữ liệu **giữ nguyên** (§21 Phase 1: không tự xoá, không tự đặt thời hạn). **Không có job nào xoá tenant thử sau 30 ngày hay sau bất kỳ số ngày nào.** Super Admin chỉ được xoá theo lệnh tay có audit như §21 Phase 1.

### 4.4. Từ dùng thử đến check-in mẫu (luồng UX chuẩn — test P2-26)

- Khách thử phải tự làm được toàn bộ luồng sau **trong 15 phút, không cần ai hướng dẫn** (chuẩn §18.16): đăng ký thử → xác thực email → vào console → mở sự kiện mẫu → đăng ký 1 khách thử (chính mình) → nhận vé QR qua email → quét tại màn lễ tân → check-in thành công, tên hiện trên màn chào sự kiện.
- Luồng này chỉ dùng cơ chế Phase 1 đã có (form đăng ký §6, vé QR §7–§8, lễ tân §10.1, màn chào §10.2) — **không thêm màn hình hay luồng riêng cho thử.** Sự kiện mẫu ở trạng thái DRAFT khi tạo (§4.1 bước 4); khách tự bấm mở.
- Nếu khách kẹt ở bước nào thì bước đó là lỗi UX phải sửa (theo chuẩn kiểm thử §18.16: hỏi/kẹt ở bước nào thì bước đó FAIL).

### 4.2. Nhắc hết hạn dùng thử

| Ngày | Hành động |
|---|---|
| Ngày 10 | Email "Bạn còn 4 ngày dùng thử" + gợi ý tạo sự kiện đầu tiên (nếu chưa có) |
| Ngày 13 | Email "Ngày mai hết hạn dùng thử" + nút "Nâng cấp ngay" |
| Ngày 14 | Email "Hôm nay là ngày cuối dùng thử" + nút "Nâng cấp ngay" |
| Ngày 14 (hết hạn) | Chuyển sang GRACE (§3.2); email "Đã hết hạn dùng thử — bạn vẫn có 7 ngày ân hạn" |

- Email nhắc gửi qua **SYSTEM SMTP** (scope SYSTEM, §11), không dùng SMTP của tenant. Nội dung email nhắc có 1 câu kêu gọi hành động rõ ràng + nút "Nâng cấp ngay" dẫn tới trang chọn gói trong console.
- **Từ ngày 10: banner đếm ngược trong console** ("Còn X ngày dùng thử") + nút nâng cấp.
- **Mỗi email nhắc có khoá chống trùng** (idempotency key = tenant + loại nhắc + ngày) — gửi trùng là lỗi theo chuẩn Phase 1. Cron nhắc và cron chuyển trạng thái là **2 route riêng** (§9.2).
- **B1 (SYSTEM SMTP chưa cấu hình) là tiền điều kiện cứng** — không có SYSTEM SMTP thì email xác thực thử (§4.1 bước 2) và email nhắc hết hạn không gửi được. Xem §0.1.

### 4.3. Đồng ý khi đăng ký thử (riêng với đồng ý đăng ký sự kiện)

- Form đăng ký thử có **1 ô đồng ý riêng** (không phải 3 ô của §25.9 Phase 1 — 3 ô đó chỉ áp dụng cho đăng ký tham dự sự kiện): "Tôi đồng ý với **Điều khoản sử dụng** và **Chính sách bảo mật** của dịch vụ." Ô này bắt buộc tích mới được gửi form; không tích sẵn.
- **Điều khoản sử dụng + Chính sách bảo mật của dịch vụ SaaS là văn bản mới** (khác với văn bản đồng ý đăng ký sự kiện §25.9 Phase 1). Văn bản này phải được **Legal duyệt trước khi mở bán** (tương tự §25.9 Phase 1 yêu cầu Legal duyệt văn bản đồng ý — văn bản đó hiện vẫn là `vDRAFT-0.0`, BT-60). Nếu Legal chưa duyệt thì không được mở đăng ký thử công khai.
- Lưu bằng chứng đồng ý: `trial_signups` ghi `termsVersion` (phiên bản Điều khoản) + `privacyVersion` (phiên bản Chính sách) + thời điểm đồng ý. Khi Điều khoản/Chính sách đổi phiên bản, tenant cũ không cần đồng ý lại để tiếp tục dùng (chỉ áp dụng cho đăng ký mới), nhưng Super Admin phải ghi lại phiên bản mới trong `trial_signups` khi tenant gia hạn lần đầu sau khi đổi (để có bằng chứng tenant đã thấy phiên bản mới).

---

## 5. Trang bán & landing

### 5.1. Tên miền & đường dẫn

- **Trang bán không đặt ở gốc wildcard subdomain** (`checkin.picity.vn`) vì gốc đó là nơi hệ thống cấp subdomain cho tenant (`<tenant>.checkin.picity.vn`). Đặt trang bán ở đó sẽ đụng độ định tuyến tenant. Trang bán đặt ở **host riêng** (ví dụ `www.checkin.picity.vn`, hoặc tên miền riêng — chốt ở §16 quyết định 3) và mọi link trong hệ thống trỏ tới host đó.
- Đường dẫn: `/pricing` (bảng giá), `/trial` (form đăng ký thử), `/checkout` (trang thanh toán), `/billing` (xem đơn), `/features`, `/faq`, `/contact`.
- **Slug sự kiện bị cấm:** hệ thống chặn tạo slug sự kiện trùng các từ dành riêng: `pricing`, `admin`, `www`, `api`, `super`, `login`, `billing`, `trial`, `checkout`, `webhook`, `static`, `_next`, `favicon.ico`. Kiểm ở API tạo/cập nhật slug, trả `422` mã `SLUG_RESERVED` kèm gợi ý slug khác. Danh sách này lưu ở **1 hằng số duy nhất**, dùng chung cho cả tạo sự kiện và kiểm tra định tuyến. (Bổ sung vào danh sách slug cấm của Phase 1 §17.3 — Phase 1 đã có danh sách slug cấm riêng cho sự kiện; Batch 2 thêm các slug này vào cùng danh sách đó, không tạo danh sách mới.)

### 5.2. Nội dung trang bán (phải có — wireframe: Phụ lục D.1)

- **Bảng giá 3 gói** (Dùng thử / Cơ bản / Nâng cao) + Doanh nghiệp "Liên hệ" (§2.1) — số lấy từ `plan_prices` qua cùng hàm `getEffectiveLimits` (§2.2), không hard-code. Hiển thị số tiền tiết kiệm năm (tính từ DB, §2.4). Gói Nâng cao đánh dấu "Phổ biến nhất".
- **Mục "Chỉ cần 1 sự kiện?"** — gói lẻ theo sự kiện (§2.6): 4 mức theo số khách, từ 49.000đ/sự kiện (Mini ≤50 khách) tới 399.000đ/sự kiện (Lớn ≤2.000 khách), 30 ngày, bao toàn bộ tính năng Nâng cao cho sự kiện đó. Ghi rõ giá mỗi khách giảm dần theo mức (Mini ~1.000đ/khách, Lớn ~200đ/khách). Nút "Mua lẻ cho 1 sự kiện" dẫn tới đăng ký thử (nếu chưa có tài khoản) hoặc tới trang tạo sự kiện (nếu đã đăng nhập).
- **Dòng chữ bắt buộc trên trang:** "Không phí khởi tạo. Không tự động trừ tiền." + "Dùng thử N ngày — không cần thẻ." (N = số ngày dùng thử hiện hành, lấy từ B2-01 — không hard-code "14 ngày".)
- **Tên tính năng dùng đúng nhãn người mua (§18.2 Phase 1):** "Tên miền riêng", "Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác", "Nhúng form vào website của bạn". Không hiện chữ webhook / embed / API / plan code. (Đồng thời tuân thủ quy tắc sanitize BT-09 §0.2: không dùng "LCD" — dùng "màn chào sự kiện"; không dùng "duyệt khung giờ" — dùng "chọn khung giờ tham dự". Có test quét chữ cấm ở §13.)
- **Nút chính:** "Dùng thử N ngày" (→ §4) và "Mua ngay" (→ §6). N lấy từ B2-01, không hard-code. Nút "Dùng thử miễn phí" xuất hiện ở hero, sau bảng giá, và cuối trang. Gói Doanh nghiệp: chỉ hiện email + số điện thoại liên hệ (`SALES_CONTACT_EMAIL` / `SALES_CONTACT_PHONE`, §14) — **không Zalo, không ZNS, không OA**.
- **So sánh giá đối thủ** (nếu có trên trang): chỉ dùng số đã kiểm lại trên trang chính thức của đối thủ trước ngày công bố, ghi nguồn + ngày kiểm vào `DECISIONS-LOG.md`.
- Trang bán tải nhanh (mục tiêu < 3s trên 4G), không cần đăng nhập để xem giá.

### 5.3. Hướng dẫn sau khi vào thử — dùng lại "Hướng dẫn nhanh" §18.16

- **Không tạo checklist onboarding riêng** vì Phase 1 đã có trang "Hướng dẫn nhanh" 6 việc (§18.16 Phase 1) trong Tenant Admin Portal. Khách dùng thử thấy đúng trang đó. Batch 2 chỉ thêm banner dùng thử (đếm ngược + nút nâng cấp) — không thêm checklist thứ hai.
- Sự kiện mẫu (§4.1 bước 4) có sẵn trong console để khách bấm xem ngay, kèm nút "Điền ví dụ sẵn" theo §18.16.
- **Hướng dẫn xử lý sự cố ngày sự kiện (nội dung bổ sung vào mục (4) "Vận hành ngày sự kiện" của Hướng dẫn nhanh §18.16 — chỉ thêm nội dung, không thêm mục mới, không đổi số lượng 6 việc):**
  - **QR lỗi (không hợp lệ / đã dùng / hết hạn):** màn lễ tân hiện đúng mã kết quả quét của Phase 1 (§10.1). Lễ tân dùng ô tìm tay (tìm theo tên/SĐT) để kiểm tra khách có trong danh sách không; nếu có, BTC xác nhận rồi check-in tay (ghi audit, ghi chú "check-in tay do QR lỗi"). Không tự ý cho khách vào khi không tìm thấy tên — gọi Admin/BTC xử lý.
  - **Mất mạng:** Batch 2 **không xây check-in offline** (quét offline + đồng bộ là phạm vi Batch 1, không làm ở đây). Khi mất mạng, lễ tân dùng **danh sách dự phòng đã in/PDF** của Phase 1 (§10.1 "Danh sách dự phòng khi mất mạng") để đối chiếu và ghi tay vào giấy (tên + giờ đến); khi có mạng lại, Admin nhập bổ sung các lượt đã ghi tay vào hệ thống kèm ghi chú "ghi tay khi mất mạng" (có audit). QR đã phát vẫn dùng được ngay khi mạng trở lại — không cần phát lại vé.
  - **Lỗi thiết bị (camera không quét được / máy hết pin / màn chào lỗi):** đổi sang máy khác (bất kỳ điện thoại nào mở được link lễ tân) và dùng ô tìm tay theo tên/SĐT; màn chào chỉ là màn hiển thị — màn chào lỗi không chặn check-in, lễ tân tiếp tục quét bình thường và báo Admin sửa màn chào sau sự kiện.
  - Nội dung hướng dẫn viết bằng tiếng người dùng (§18.2), mỗi tình huống 3–4 dòng + 1 câu "gọi ai" (Admin/BTC).
- **Trải nghiệm theo vai trò (kiểm ở P2-26):** người mua tự làm được từ trang bán tới check-in mẫu trong 15 phút (§4.4); Admin tenant tìm được trang gói/thanh toán trong ≤ 2 lần bấm từ banner dùng thử; nhân viên lễ tân quét QR + tìm tay được sau khi đọc mục (4) của Hướng dẫn nhanh, không cần đào tạo thêm.

### 5.4. Landing page tĩnh (8 khối — không CMS)

- Trang bán (§5.2) là 1 trang tĩnh, nội dung viết cứng trong code — **không CMS, không trình dựng trang**. Sửa nội dung = sửa code + deploy. Các khối nội dung tối thiểu, theo đúng thứ tự:
  1. **Hero:** tiêu đề + 1 câu mô tả + CTA chính "Dùng thử N ngày miễn phí" (N từ B2-01) + CTA phụ "Xem bảng giá".
  2. **Lợi ích:** 4–6 thẻ, mỗi thẻ 1 tiêu đề + 1 dòng (ví dụ: tạo sự kiện trong 15 phút; vé QR + thiệp PNG tự động gửi email; lễ tân quét QR check-in ngay; báo cáo theo sàn + tỉ lệ đến; không cần cài app). **Cấm** số liệu tự bịa (không "99% hài lòng", không số khách hàng giả) — chỉ ghi điều kiểm chứng được từ sản phẩm.
  3. **Đối tượng khách hàng:** 3 nhóm (ban tổ chức sự kiện mở bán/nhà mẫu; doanh nghiệp tổ chức sự kiện nội bộ; đơn vị tổ chức sự kiện) — mỗi nhóm 1 dòng mô tả đúng tình huống dùng.
  4. **Giao diện thật:** tối thiểu 4 ảnh chụp màn hình thật từ staging (form đăng ký công khai, console Admin, màn lễ tân, màn chào sự kiện) kèm chú thích. **Cấm** dùng mockup/render/stock photo giả làm giao diện sản phẩm.
  5. **Video demo:** quay màn hình thật của sản phẩm, ≤ 2 phút, **không lời thuyết minh** (chỉ chữ phụ tiếng Việt nếu cần), file MP4 đặt trong thư mục `public` của repo, có ảnh poster là ảnh chụp thật. Luồng trong video: tạo sự kiện → mở đăng ký → khách đăng ký → nhận vé QR → quét tại lễ tân → tên hiện trên màn chào. Video do bên xây dựng quay từ staging; user duyệt trước khi công bố (§16 quyết định 10).
  6. **Bảng giá:** như §5.2 (lấy từ `plan_prices`, không hard-code).
  7. **FAQ:** tối thiểu 6 câu (dùng thử có cần thẻ không? thanh toán bằng ngân hàng nào? có tự trừ tiền không? hết thử thì dữ liệu ra sao? cần hoá đơn VAT thì làm sao? hỗ trợ qua kênh nào?) — trả lời bằng tiếng người mua (§18.2 Phase 1), mỗi câu ≤ 3 dòng.
  8. **CTA cuối trang:** "Dùng thử N ngày miễn phí" (N từ B2-01) + liên hệ gói Doanh nghiệp (email/SĐT §14).
- Tiêu đề trang + mô tả meta đặt tĩnh trong code (SEO cơ bản). Responsive: kiểm ở P2-27 (360px / 768px / 1280px, không cuộn ngang, CTA luôn bấm được, không chữ đè nhau).
- **SEO/GEO/CMS là Phase 3, không làm ở Batch 2:** trang này ở Batch 2 là tĩnh (nội dung trong code). Tối ưu SEO kỹ thuật + nội dung theo GEO (AI trích dẫn) + CMS quản lý nội dung sẽ làm ở Phase 3 (xem file `Pham_vi_Phase3_SEO_GEO_CMS_Landing.md`). Batch 2 không xây CMS, không làm hệ thống blog. Khi Phase 3 làm CMS thì giá vẫn luôn lấy từ `plan_prices` — CMS không được ghi đè giá.
- Ảnh chụp màn hình landing phải hiện giao diện đã sanitize theo BT-09 (§0.2) — không được dùng ảnh chụp cũ còn chữ "màn hình chào LCD" hay "duyệt khung giờ".

### 5.5. Theo dõi & đo lường (GA4 + UTM)

- **Công cụ:** Google Analytics 4 (GA4) qua `gtag` (client) + Measurement Protocol (server, chỉ cho sự kiện thanh toán). Biến môi trường: `NEXT_PUBLIC_GA4_MEASUREMENT_ID` (client), `GA4_API_SECRET` (server). Chưa có measurement ID → tracking là no-op, không lỗi, không chặn luồng người dùng. Mọi lệnh tracking đều bọc try/catch, fire-and-forget — tracking lỗi không bao giờ chặn người dùng. Chỉ bật khi user chốt ở §16 quyết định 9.
- **UTM:** lần đầu vào trang bán, hệ đọc `utm_source/medium/campaign/term/content` từ URL, lưu vào localStorage (first-touch, giữ 30 ngày) và gắn vào sự kiện `trial_signup` + `payment_success`. Đồng thời lưu `utm_source/medium/campaign` (tối đa 100 ký tự mỗi trường, nullable) vào `trial_signups` và `orders` để đối soát chiến dịch. Không thêm cột vào bảng Phase 1.
- **6 sự kiện chuyển đổi (phễu) — tên sự kiện cố định, không đổi (không chứa PII — không email/SĐT/tên/công ty trong tham số sự kiện):**

  | # | Sự kiện | Khi nào bắn | Dữ liệu kèm theo | Chống trùng |
  |---|---|---|---|---|
  | 1 | `view_pricing` | Người dùng xem tới bảng giá (trang bán) | `page_location` | 1 lần / lượt xem trang |
  | 2 | `trial_signup` | B2-02 thành công | UTM đã lưu | 1 lần / `trial_signup` id |
  | 3 | `trial_verified` | B2-03 thành công (tenant tạo xong) | — | 1 lần / tenant id |
  | 4 | `event_created` | Tenant `SELF_SERVE` tạo sự kiện đầu tiên (API tạo sự kiện Phase 1, hook thêm ở console) | `event_kind` (tên preset) | Chỉ bắn khi đây là sự kiện đầu tiên của tenant |
  | 5 | `first_checkin` | Check-in thành công đầu tiên trên mọi sự kiện của tenant (màn lễ tân §10.1 Phase 1, hook thêm) | — | Chỉ bắn 1 lần / tenant |
  | 6 | `payment_success` | `activateOrder` thành công (server, Measurement Protocol) | `value` = số tiền (VNĐ), `currency` = `VND`, `transaction_id` = `orderDisplayCode`, `plan` = tên bán, `discount` = số tiền giảm (VNĐ, 0 nếu không dùng mã) | 1 lần / `orderId` — cờ `orders.conversionSent` (§9); gửi lỗi thì thử lại tối đa 3 lần qua hàng đợi `jobs`, cờ chống gửi trùng |

- **Cấm gửi dữ liệu cá nhân nhạy cảm:** không email, không SĐT, không tên, không tên công ty trong bất kỳ tham số sự kiện nào. Chỉ dùng ID nội bộ (UUID) + tên bán + số tiền. GA4 mặc định ẩn danh IP.
- **Gắn hook tracking vào màn hình Phase 1 (`event_created`, `first_checkin`) chỉ được thêm, không được sửa luồng:** 1 hàm `track()` duy nhất; chưa cấu hình GA4 thì `track()` không làm gì; tracking lỗi không ảnh hưởng check-in hay tạo sự kiện.
- **Báo cáo phễu xem trong GA4** — Batch 2 không xây dashboard riêng.

---

## 6. Thanh toán payOS

### 6.1. Tạo đơn & mã đơn

- payOS yêu cầu `orderCode` là **số nguyên int64** (đã kiểm chứng ở mọi SDK chính thức: Python `order_code: int`, Go `OrderCode int64`, .NET/Java `long`). **Cấm** gửi chuỗi `"PICITY-20261116-0001"` làm `orderCode` — API payOS sẽ từ chối.
- **`orders.payosOrderCode` (bigint): số nguyên ngẫu nhiên 52-bit** — lấy 52 bit ngẫu nhiên từ `crypto.randomBytes` (hoặc hàm tương đương), ép thành số nguyên dương < 2^53 (để JSON không mất chính xác khi gửi payOS), **không suy ra được từ thời gian tạo, tenant hay thứ tự đơn**. **Không** dùng chuỗi `"PICITY-…"` hay timestamp làm `orderCode` (payOS yêu cầu số nguyên). Mã này **không phải** mã hiển thị cho khách.
- **Mã hiển thị riêng:** `orders.orderDisplayCode` (chuỗi, chỉ để người đọc): `"PICITY-YYYYMMDD-NNNN"` (NNNN tăng dần theo ngày, unique) — mã này khách thấy trên biên nhận và email, dùng để tra cứu khi liên hệ hỗ trợ. **Không bao giờ gửi cho payOS.** Nội dung chuyển khoản do payOS tự quyết theo link thanh toán; hệ thống không tự đặt nội dung chuyển khoản.
- `payosOrderCode` có unique constraint; trùng thì sinh lại (tối đa 5 lần, quá 5 lần trả lỗi hệ thống, không tạo đơn). **Cấm** dùng Unix timestamp (mili-giây hay giây) làm mã đơn: timestamp đoán được và lộ thời gian tạo đơn (§12 "không đoán được").
- Số tiền: số nguyên VNĐ. Mô tả gửi payOS: theo giới hạn hiện hành của tài liệu payOS (B2-0 đối chiếu và ghi lại — ví dụ dạng ngắn "PICITY Goi Co ban"). Mọi chi tiết payOS (giới hạn mô tả, danh sách trạng thái, cách ký webhook, thời gian hết hạn link) **phải đối chiếu tài liệu payOS hiện hành ở B2-0**; chỗ nào tài liệu khác spec thì theo tài liệu và ghi `DECISIONS-LOG.md`.
- **Hết hạn đơn: 15 phút** (`orders.expiredAt = now + 15 phút`). Hết hạn thì đơn chuyển `EXPIRED`; tiền đã vào (nếu có) đi theo đường giao dịch chưa khớp (§7.3).
- **Đồng hồ đếm ngược trên trang thanh toán (thêm ở bản HOÀN CHỈNH — user xác nhận ở §16 quyết định 15):** trang checkout/order hiện đồng hồ đếm ngược trực tiếp tới `expiredAt` ("Link thanh toán hết hạn sau 14:32") và thông báo rõ khi hết hạn ("Đơn đã hết hạn — vui lòng tạo đơn mới. Nếu bạn đã chuyển khoản, hệ thống sẽ đối soát và thông báo qua email."). Mục đích: 15 phút là ngắn; không có đồng hồ thì khách dễ trả sau khi hết hạn và rơi vào giao dịch chưa khớp (§7.3) không cần thiết.
- **Mức tối thiểu payOS:** giá cuối > 0 nhưng dưới mức chuyển tối thiểu của payOS thì không tạo được đơn (lỗi ở bước tạo đơn) — B2-0 xác nhận mức tối thiểu theo tài liệu payOS và ghi `DECISIONS-LOG.md`.

### 6.2. Tạo đơn & link thanh toán (sơ đồ: Phụ lục B.2)

1. Khách (đã đăng nhập, tenant `SELF_SERVE` hoặc `MANUAL` mua thêm) chọn gói + chu kỳ (tháng/năm) → hệ tạo `orders` (trạng thái `PENDING`, snapshot giá từ `plan_prices`, `expiredAt = now + 15 phút` — theo thời gian hết hạn link payOS, B2-0 xác nhận) → gọi payOS `createPaymentLink` (`orderCode` số nguyên §6.1, `amount`, `description`, `returnUrl`, `cancelUrl`) → trả về cho khách link + QR của payOS (ảnh/chuỗi QR lấy từ API cổng, không tự sinh QR "chay"). **1 tenant chỉ có 1 đơn PENDING cùng lúc** (đơn cũ chưa hết hạn thì trả lại link cũ).
1b. **Đơn EVENT (gói lẻ theo sự kiện, §2.6):** khách chọn mức (Mini/Nhỏ/Vừa/Lớn) theo số khách dự kiến rồi bấm "Mua gói cho sự kiện này" trên trang sự kiện → hệ tạo `orders` loại `EVENT` (`kind = EVENT`, `eventId` = sự kiện đó, `tier` = mức đã chọn, `plan` = NULL, `cycle` = NULL, `amountVnd` = giá mức hiện hành từ `event_tier_prices`, `validUntil` = now + 30 ngày, `expiredAt` = now + 15 phút cho link thanh toán) → gọi payOS như đơn thường. Đơn EVENT **không đổi `tenants.plan`** và không tính vào hạn mức gói tháng. 1 tenant vẫn chỉ có 1 đơn PENDING cùng lúc (quy tắc chung). Không bán đơn EVENT cho sự kiện đã được gói tháng của tenant bao phủ (hệ chặn + báo "Sự kiện này đã được gói của bạn bao phủ") và không bán cho sự kiện đã diễn ra (ngày sự kiện < hôm nay). **Nâng mức:** khách bấm nâng mức thì tạo đơn EVENT mới cho cùng `eventId`, số tiền = giá mức mới − giá mức đã trả; khi đơn này `PAID` thì mức của sự kiện nâng lên mức mới.
2. Khách thấy trang thanh toán với **QR VietQR động** (từ payOS) + số tiền + mã hiển thị `PICITY-YYYYMMDD-NNNN` + đồng hồ đếm ngược 15 phút (§6.1). Khách quét VietQR bằng app ngân hàng bất kỳ (50+ ngân hàng theo payOS) và chuyển đúng số tiền. Hệ thống **không** xác nhận thanh toán bằng ảnh chụp màn hình, không có luồng "gửi bill để duyệt".
3. payOS bắn webhook khi tiền vào → §6.4. Khách bấm "Tôi đã chuyển" cũng chỉ hiện trạng thái chờ xác nhận — không kích hoạt gói.
4. Nếu khách đóng trang mà chưa trả: đơn `PENDING` hết hạn sau 15 phút → `EXPIRED`. Khách quay lại thì thấy nút "Tạo đơn mới" (giá tính lại theo giá hiện tại).

### 6.3. Chuyển thiếu / chuyển thừa / giao dịch chưa khớp

- **Chuyển thiếu:** tiền vào ít hơn số tiền đơn → cộng dồn vào `paidAmount` (đơn chuyển `PARTIALLY_PAID`), chờ khách chuyển thêm cho đủ. Đủ tiền thì kích hoạt (§6.4 bước 3). **Không có đường nào để tiền vào mà hệ thống "quên".**
- **Chuyển thừa:** phần thừa ghi vào `payments` (loại `OVERPAID`), đơn kích hoạt bình thường; phần thừa đưa vào hàng đợi `unmatched_payments` để Super Admin xử lý hoàn trả (§7.3). Không tự ý cộng phần thừa vào kỳ sau.
- **Chuyển thiếu rồi đơn hết hạn (quá 15 phút):** đơn chuyển `EXPIRED`, số tiền đã nhận **không biến mất** — chuyển vào `unmatched_payments` (§7.3) để Super Admin đối soát (áp vào đơn mới hoặc hoàn trả). Khách thấy thông báo: "Đã nhận Xđ, đơn đã hết hạn — bạn tạo đơn mới hoặc liên hệ hỗ trợ để được áp số tiền đã chuyển."
- **Giao dịch đến muộn (webhook tới sau khi đơn đã `EXPIRED`):** webhook vẫn được ghi nhận (`payment_webhook_events`) nhưng **không kích hoạt gói** (§6.4 — đơn đã ở trạng thái cuối). Số tiền chuyển vào `unmatched_payments` (§7.3) để Super Admin áp vào đơn mới hoặc hoàn trả. Khách nhận email: "Đã nhận được Xđ của bạn, đơn cũ đã hết hạn — hệ thống sẽ áp số tiền này vào đơn mới hoặc hoàn trả, bộ phận hỗ trợ sẽ liên hệ." Không có đường nào để tiền vào mà không có bản ghi và người xử lý.
- **Xử lý chung:** tiền vào nhưng không khớp đơn nào thì ghi vào `unmatched_payments` (ghi rõ: số tiền, mã tham chiếu ngân hàng `bankRef`, thời gian nhận, ghi chú lý do). Hệ thống **không tự kích hoạt** đơn nào từ giao dịch chưa khớp.
- **Super Admin xử lý ở nhóm 11 (§7.3):** xem danh sách giao dịch chưa khớp → chọn 1 giao dịch → **áp vào đơn mới** (tạo đơn mới cho tenant, ghi 1 payment loại `MANUAL` với `bankRef` = mã ngân hàng của giao dịch chưa khớp, số tiền = số tiền giao dịch; đơn sau đó đi theo luồng đã trả/thiếu/thừa bình thường — đủ tiền thì `activateOrder`, thiếu thì `PARTIALLY_PAID` chờ phần còn lại) **hoặc hoàn tiền** (theo §7.6). Mọi thao tác ghi audit.
- **Email thông báo tiền giữ — trường hợp (a) (thêm ở bản HOÀN CHỈNH — user xác nhận ở §16 quyết định 15):** khi đơn hết hạn mà đã nhận được 1 phần tiền (`paidAmount > 0`) và không có webhook đến muộn nào tới sau đó, hệ thống gửi **email thông báo tiền giữ** (test P2-31): "Chúng tôi đã nhận Xđ của bạn. Đơn đã hết hạn nên số tiền này đang được giữ. Bạn có thể dùng số tiền này cho đơn mới hoặc yêu cầu hoàn tiền — liên hệ [email hỗ trợ]." Email gửi qua SYSTEM SMTP (§11). Lý do: trường hợp (a) khác với trường hợp giao dịch đến muộn ở trên (trường hợp đó FINAL đã có email) — khách chuyển thiếu rồi đóng trang sẽ không quay lại trang đơn để thấy thông báo trên màn hình; email là cách duy nhất chắc chắn khách biết tiền của mình đang ở đâu. (Email này chỉ gửi khi `paidAmount > 0` — đơn hết hạn mà không có tiền vào thì không gửi. Cron chuyển trạng thái (§9.2) gửi email này khi đánh dấu đơn `EXPIRED` có `paidAmount > 0`.)

### 6.4. Webhook payOS — xác thực, chống trùng, chống sai thứ tự, không làm rơi tiền (sơ đồ: Phụ lục B.3)

- Route webhook **không** dùng Supabase Auth (payOS gọi ngoài hệ thống). Kích hoạt gói **chỉ** qua webhook đã xác thực hoặc xác nhận tay (§6.5). **Cấm** kích hoạt từ trang `returnUrl` — trang trả về chỉ để hiển thị trạng thái, không phải bằng chứng thanh toán.
- **Danh sách kiểm tra trước khi kích hoạt (theo đúng thứ tự, thiếu 1 bước thì dừng):**
  1. **Chữ ký:** xác thực checksum với `PAYOS_CHECKSUM_KEY` (server-only) theo tài liệu payOS hiện hành (B2-0 ghi lại cách ký). Chữ ký sai → trả lỗi, không xử lý, ghi log cảnh báo (chữ ký sai lặp lại nhiều lần → cảnh báo Super Admin).
  2. **Mã đơn tồn tại:** `orderCode` trong payload phải khớp 1 đơn trong `orders`. Không khớp → ghi `payment_webhook_events` (loại `UNKNOWN_ORDER`), chuyển số tiền vào `unmatched_payments` (§7.3), cảnh báo Super Admin.
  3. **Số tiền:** đối chiếu `amount` trong payload với `orders.amountVnd` — bằng nhau → đủ tiền, kích hoạt; nhỏ hơn → cộng dồn vào `paidAmount` (đường chuyển thiếu §6.3); lớn hơn → kích hoạt + phần thừa vào `unmatched_payments`. Tiền tệ phải là VNĐ (nếu payload có trường tiền tệ — B2-0 xác nhận).
  4. **Chống trùng:** `payosRef` (mã tham chiếu của payOS — B2-0 chốt tên trường) có unique constraint trong `payment_webhook_events`. Event đã xử lý mà payOS gửi lại → trả thành công ngay, không chạy lại kích hoạt.
  5. **Chống sai thứ tự:** đơn có máy trạng thái — chỉ đơn ở `PENDING`/`PARTIALLY_PAID` mới được chuyển sang `PAID`. Event tới khi đơn đã ở trạng thái cuối (`PAID`/`PAID_MANUAL`/`EXPIRED`/`CANCELLED`) → ghi nhận vào `payment_webhook_events` với `ignoredReason` (`ORDER_ALREADY_PAID` / `ORDER_EXPIRED` / `ORDER_CANCELLED`), **không đổi trạng thái đơn** — trừ trường hợp tiền đã vào cho đơn `EXPIRED` thì đi theo đường giao dịch đến muộn (§6.3).
  6. **Đối chiếu lại với payOS (nếu có):** B2-0 xác nhận API lấy thông tin link thanh toán của payOS (`getPaymentLinkInformation`) có dùng được để đối chiếu trạng thái/số tiền trước khi kích hoạt không; nếu được thì code gọi lại API này trước khi kích hoạt, lệch thì không kích hoạt + cảnh báo. Ghi quyết định vào `DECISIONS-LOG.md`.
- **Kích hoạt là 1 hàm duy nhất** (`activateOrder`) dùng chung cho webhook và xác nhận tay (§6.5): trong 1 transaction — đơn → `PAID` (webhook) hoặc `PAID_MANUAL` (xác nhận tay), ghi `payments` (idempotent theo mã tham chiếu ngân hàng), ghi `subscriptions` (kỳ mới), cập nhật `tenants.plan/planExpiresAt`, ghi audit. Lỗi ở bước nào → rollback toàn bộ, đơn giữ nguyên để thử lại.
- **Đơn EVENT (§2.6) kích hoạt khác đơn gói tháng:** `activateOrder` cho đơn EVENT **không** ghi `subscriptions` và **không** đổi `tenants.plan/planExpiresAt` — đơn chỉ chuyển `PAID` (+ ghi `payments` + audit), và sự kiện đó được coi là "được bao phủ" tới `validUntil` (theo quy tắc §3).
- **Webhook luôn bật** dù `BILLING_ENABLED = false` (§0.5) — tiền đã vào thì phải xử lý, không được làm rơi.
- Dữ liệu thô của webhook chỉ lưu vào bảng `payment_webhook_events` trong DB — **không log ra log ứng dụng**.

### 6.5. Xác nhận tay (Super Admin)

- Khi webhook trục trặc (payOS không bắn, checksum lỗi kéo dài), Super Admin (nhóm 11) xác nhận tay qua B2-12: nhập mã tham chiếu ngân hàng + số tiền + ngày giờ chuyển → hệ kiểm tra số tiền khớp đơn → chạy cùng hàm `activateOrder` (§6.4) → đơn chuyển `PAID_MANUAL`, ghi audit (ai xác nhận, mã tham chiếu, thời gian). Không có mã tham chiếu thì không xác nhận được.
- Xác nhận tay chỉ dùng khi webhook lỗi — không phải luồng chính, không hiện cho khách.

---

## 7. Quản lý gói & đơn hàng — Super Admin nhóm 11 "Bán hàng & Thu tiền"

### 7.1. Nhóm 11 — Tổng quan

- **Nhóm 11 "Bán hàng & Thu tiền"** là nhóm mới trong Super Admin console (§10.8 Phase 1 — 10 nhóm cũ không sửa). Nội dung nhóm 11: tổng quan (số tenant đang thử, tỉ lệ chuyển đổi tháng này, doanh thu tháng, số đơn chờ xử lý, số giao dịch chưa khớp), danh sách đơn hàng (lọc theo trạng thái/khách/gói), chi tiết đơn (mã hiển thị, số tiền, trạng thái, log webhook, mã tham chiếu NH), hàng đợi "giao dịch chưa khớp" (§7.3), xác nhận tay (§6.5), quản lý giá (`plan_prices`), quản lý dùng thử (danh sách tenant thử, khoá thử vi phạm), danh sách grant tính năng (§3.5). Tổng quan bán hàng được phục vụ bởi B2-11 (`GET /api/super/billing/orders` — danh sách đơn + tổng quan doanh thu).
- **Tổng quan bán hàng** hiện: doanh thu tháng này / tháng trước (từ `payments` đã xác nhận), số tenant theo trạng thái (`TRIAL`/`ACTIVE`/`GRACE`/`LOCKED`), số đơn chờ xử lý, số giao dịch chưa khớp, tỉ lệ chuyển đổi thử → trả tiền (số tenant đã trả tiền / số tenant đã hết thử). Số liệu tính từ DB, không hard-code.
- **Cảnh báo bán hàng** dùng cùng nguồn cảnh báo với BT-73 (§0.2): badge "Hệ thống" = số cảnh báo (bell = panel), không tự đếm job thô. Cảnh báo bán hàng gồm: giao dịch chưa khớp mới, đơn chờ xác nhận tay quá 24h, hoàn tiền chờ duyệt, mã khuyến mãi sắp hết hạn (≤ 3 ngày).
- **Menu:** nhóm 11 nằm trong menu Super Admin theo quy tắc §18.17 Phase 1 (tối đa 5 mục menu chính, tối đa 2 cấp, nhãn tối đa 3 từ). Nhóm 11 là 1 mục menu chính "Bán hàng" (2 từ), các mục con là cấp 2. Không vượt 5 mục chính — nếu vượt thì gộp nhóm ít dùng lại (B2-0 xác nhận cấu trúc menu thực tế và ghi `DECISIONS-LOG.md`).

### 7.2. Gói & giá (Super Admin — wireframe: Phụ lục D.3)

- Xem/sửa giá trong `plan_prices` (giá tháng/năm theo gói). Sửa giá **không** đổi giá đơn đã tạo (đơn giữ snapshot giá lúc tạo). Sửa giá ghi audit (giá cũ → giá mới, người sửa, thời gian).
- **Số ngày dùng thử do Super Admin tự đặt (thêm theo yêu cầu user 2026-11-17):** mặc định **14 ngày**. Super Admin đổi được ở nhóm 11 (mục "Gói & giá"): chọn nhanh 1 / 7 / 10 / 14 / 30 ngày hoặc nhập số ngày (1–30). Giá trị lưu ở `platform_settings` (khoá `trialDays`, B2-0 xác nhận bảng tồn tại — xem §0.2); đổi ghi audit (số cũ → số mới, người sửa, thời gian). Số mới chỉ áp cho trial đăng ký SAU khi đổi — trial đã tạo giữ nguyên `planExpiresAt` đã tính. Trang bán, nút thử, email nhắc hết thử và banner đếm ngược trong console hiện đúng số ngày hiện hành (lấy từ B2-01, không hard-code "14 ngày").
- **Giá gói lẻ theo sự kiện — Super Admin tự cấu hình linh động (cập nhật 2026-11-18, §2.6):** Super Admin xem/sửa 4 mức ở nhóm 11 (mục "Gói & giá") — **giá, số khách tối đa, tên hiển thị, bật/tắt** từng mức. Giá lưu ở bảng `event_tier_prices` (`tier`, `displayName`, `priceVnd`, `guestCap`, `isActive` — §9.1; mặc định Mini 49k/≤50, Nhỏ 99k/≤200, Vừa 199k/≤500, Lớn 399k/≤2.000 — ĐỀ XUẤT, CHƯA CHỐT, §16 quyết định 1). **Không có gì cố định trong code** — giá 49/99/199/399k chỉ là giá khởi tạo; Super Admin đổi giá bất cứ lúc nào, đổi là trang bán + trang sự kiện hiện giá mới ngay (đọc từ B2-01). Sửa giá / số khách / tên / bật-tắt không đổi đơn EVENT đã tạo (đơn giữ snapshot). Ghi audit (giá trị cũ → mới, người sửa, thời gian). Tắt 1 mức (`isActive = false`) thì mức đó biến khỏi trang bán + trang sự kiện (đơn đã tạo với mức đó vẫn có hiệu lực tới `validUntil`).
- **Không có "tạo gói mới" / "ngừng bán gói"** ở Batch 2 (4 gói cố định §0.3). Tắt bán 1 gói (ví dụ tạm ngừng bán gói năm) thì dùng cờ `isActive` trên `plan_prices` (gói tắt không hiện trên trang bán, đơn đang chạy không ảnh hưởng).
- Xem/sửa hạn mức mặc định của gói: hạn mức mặc định **không** sửa trực tiếp trên console — hạn mức là hằng số trong code (`plan-catalog`), sửa bằng deploy (để tránh sửa nhầm làm lệch enforcement). Super Admin chỉ ghi đè hạn mức **theo tenant** qua `tenants.planLimits` (§17.9 Phase 1).

### 7.3. Đơn hàng & giao dịch chưa khớp (Super Admin)

- **Danh sách đơn hàng (B2-11):** lọc theo trạng thái (`PENDING`/`PARTIALLY_PAID`/`PAID`/`PAID_MANUAL`/`EXPIRED`/`CANCELLED`), theo tenant, theo gói, **theo loại đơn (`SUBSCRIPTION`/`EVENT`)**, theo khoảng ngày. Mỗi đơn hiện: mã hiển thị, tenant, gói, chu kỳ, số tiền, trạng thái, thời gian tạo, mã khuyến mãi (nếu có), **sự kiện được bao phủ + ngày hết hiệu lực (nếu là đơn EVENT)**.
- **Chi tiết đơn:** xem toàn bộ `orders` + `payments` + `subscriptions` liên quan + lịch sử webhook (`payment_webhook_events`) + audit.
- **Xác nhận tay (B2-12, §6.5):** khi webhook lỗi/mất, Super Admin xác nhận đơn đã trả bằng tay (cần: mã tham chiếu ngân hàng + số tiền + ngày giờ chuyển — bắt buộc nhập đủ, không được xác nhận tay khi thiếu bằng chứng). Xác nhận tay tạo `payments` loại `MANUAL` và chạy cùng hàm `activateOrder` (§6.4) → đơn chuyển `PAID_MANUAL`. Mọi xác nhận tay ghi audit (người xác nhận, bằng chứng, thời gian).
- **Hàng đợi giao dịch chưa khớp (§6.3):** mọi khoản tiền vào mà hệ thống chưa áp được vào đơn (chuyển thiếu rồi hết hạn §6.3, chuyển thừa, chuyển sai nội dung/mã đơn) nằm ở `unmatched_payments`: số tiền, mã tham chiếu ngân hàng, thời gian nhận, trạng thái `UNRESOLVED` / `RESOLVED_APPLIED` / `RESOLVED_REFUNDED`. Super Admin xử lý từng giao dịch qua B2-15: áp vào đơn mới của đúng khách (chạy `activateOrder`) — tạo đơn mới cho tenant, ghi payment `MANUAL` với `bankRef` = mã ngân hàng của giao dịch, số tiền = số tiền giao dịch; đơn sau đó đi theo luồng đã trả/thiếu/thừa bình thường (đủ tiền thì `activateOrder`, thiếu thì `PARTIALLY_PAID` chờ phần còn lại) — hoặc hoàn trả theo quy trình hoàn tiền §7.6 (tạo yêu cầu hoàn → phê duyệt → hoàn tất kèm mã tham chiếu + bằng chứng — không đánh dấu hoàn trả bằng ghi chú tự do). Mỗi xử lý ghi audit. **Không có giao dịch nào được xoá khỏi hàng đợi** — chỉ chuyển trạng thái đã xử lý (`RESOLVED_APPLIED` / `RESOLVED_REFUNDED`), không xử lý lần 2.
- **Huỷ đơn:** Super Admin huỷ đơn `PENDING` (cần lý do). Đơn đã `PAID`/`PAID_MANUAL` không huỷ được — muốn trả tiền thì đi theo luồng hoàn tiền §7.6.

### 7.4. Đổi gói, gia hạn, huỷ — mô hình dữ liệu

- **Kích hoạt là 1 transaction nguyên tử (`activateOrder`, §6.4):** cập nhật `orders` → `PAID` (webhook) hoặc `PAID_MANUAL` (xác nhận tay) + ghi `payments` (idempotent theo mã tham chiếu ngân hàng) + tạo/cập nhật `subscriptions` + cập nhật `tenants.plan`/`planExpiresAt` + ghi audit. Lỗi ở bước nào thì rollback toàn bộ — không được kích hoạt nửa vời. **Lỗi gửi email không được rollback kích hoạt gói:** `activateOrder` commit trước; email gửi qua hàng đợi `jobs` sau đó (§11).
- **Tính `planExpiresAt` khi gia hạn (cộng dồn, §3.2):** `planExpiresAt_mới = max(planExpiresAt_cũ, ngày thanh toán) + chu kỳ` (tháng = 30 ngày, năm = 365 ngày — **quy ước của hệ thống, ghi rõ trong code và tài liệu**; không dùng "1 tháng lịch" vì tháng có 28–31 ngày). Gia hạn sớm **không mất ngày còn lại**; tenant đang LOCKED thì `planExpiresAt_mới = ngày thanh toán + chu kỳ`.
- **Gia hạn:** khách tạo đơn mới (§6) — hệ thống tự điền gói + chu kỳ hiện tại, khách chỉ cần thanh toán.
- **Mua sớm khi đang TRIAL:** `TRIAL` → `ACTIVE`, `trialEndsAt` bị huỷ (không còn thử), `planExpiresAt` = ngày thanh toán + chu kỳ.
- **Nâng cấp (STANDARD → PREMIUM):** có hiệu lực ngay khi thanh toán xong; kỳ mới tính từ ngày thanh toán (§3.2). Khách trả phần chênh lệch? Không — Batch 2 không tính chênh lệch theo ngày: nâng cấp = mua kỳ mới của gói cao hơn (kỳ cũ còn lại được cộng vào kỳ mới theo §3.2: `planExpiresAt_mới = max(planExpiresAt_cũ, ngày thanh toán) + chu kỳ mới`). Ghi rõ trên trang đổi gói.
- **Hạ gói (PREMIUM → STANDARD):** hiệu lực cuối kỳ (§3.2), không hoàn tiền. Tới cuối kỳ, `plan` đổi, `planExpiresAt` giữ nguyên mốc cũ. Nếu hạn mức mới thấp hơn mức đang dùng (ví dụ đang có 6 sự kiện OPEN mà STANDARD chỉ cho 5): sự kiện đang OPEN **giữ nguyên chạy**, chỉ chặn mở thêm cho tới khi về trong hạn mức. B2-09 trả `422` (mã `PLAN_DOWNGRADE_BLOCKED`) khi hạ xuống gói có hạn mức thấp hơn mức đang dùng mà tenant chưa xác nhận phương án xử lý (giữ sự kiện đang OPEN chạy + chặn mở thêm, §3.2).
- **Huỷ gói (B2-08):** khách bấm huỷ = dừng gia hạn ở cuối kỳ (đã không có tự trừ tiền nên huỷ chỉ là ghi nhận ý định). Tới hết kỳ thì đi theo máy trạng thái bình thường (GRACE → LOCKED). Huỷ xong khách đổi ý được trước khi hết kỳ (bấm "Tiếp tục dùng gói" — `POST /api/billing/resume`, gộp chung nhãn B2-08).
- **Mọi thay đổi gói đều ghi `subscriptions` (kỳ mới) + audit.**
- **Đơn 0đ (khuyến mãi giảm hết):** kích hoạt ngay qua `activateOrder` với `payments` loại `PROMO_FREE` (số tiền 0), không gọi payOS (§2.5).
- **Mục mở cho B2-0:** cơ chế lưu "gói chờ áp dụng" (hạ gói cuối kỳ) và "ý định huỷ" (huỷ gói) chưa được FINAL định nghĩa cột cụ thể — B2-0 quyết định (ví dụ `tenants.pendingPlan` / cờ huỷ) và ghi `DECISIONS-LOG.md`. Không tự thêm cột vào bảng Phase 1 ngoài cơ chế này.

### 7.5. Quản lý mã khuyến mãi (nhóm 11)

- Nhóm 11 có mục "Mã khuyến mãi": danh sách mã (mã, loại giảm, giá trị, gói/chu kỳ, hiệu lực, đã dùng/tổng lượt, trạng thái), tạo mã mới (B2-18), sửa mã (B2-19, theo quy tắc khoá §2.5), tắt/bật mã, xem lịch sử dùng của từng mã (tenant nào, đơn nào, số tiền giảm, thời gian).
- **Kiểm tra mã trước khi thanh toán (B2-17):** khách nhập mã ở bước tạo đơn → hệ kiểm tra qua B2-17 (mã tồn tại, đang bật, còn hiệu lực, đúng gói/chu kỳ, còn lượt dùng, tenant chưa dùng quá giới hạn) → trả về số tiền giảm + giá cuối để khách thấy trước khi quét QR. Mã sai/hết hạn/hết lượt → trả lỗi rõ lý do bằng tiếng người mua (`PROMO_NOT_FOUND` / `PROMO_EXPIRED` / `PROMO_EXHAUSTED` / `PROMO_NOT_APPLICABLE`), không tiết lộ thông tin mã khác.
- Xem thống kê mã: số lượt đã dùng / tổng số lượt, doanh thu mang lại (tổng `originalAmountVnd − amountVnd` của các đơn đã `PAID` dùng mã), danh sách đơn dùng mã.
- Khoá sửa mã đã có lượt dùng (§2.5): chỉ sửa `validTo` và `isActive`.

### 7.6. Quy trình hoàn tiền — kiểm soát 4 bước, phê duyệt 2 người với giao dịch lớn (sơ đồ: Phụ lục B.4)

- Hoàn tiền chỉ do Super Admin thực hiện (nhóm 11). Khách không tự tạo yêu cầu hoàn tiền trên hệ thống ở Batch 2 — khách liên hệ hỗ trợ, Super Admin tạo yêu cầu.
- **Bước 1 — Yêu cầu hoàn (`REQUESTED`, B2-20):** Super Admin A tạo yêu cầu: chọn đơn đã `PAID`/`PAID_MANUAL` hoặc giao dịch chưa khớp (`unmatched_payments`), nhập số tiền hoàn (bắt buộc ≤ số tiền đã trả − số tiền đã hoàn trước đó của đơn/giao dịch đó), lý do hoàn (bắt buộc). Hệ kiểm tra: đơn chưa trả tiền thì không tạo được yêu cầu (`422 NOTHING_TO_REFUND`).
- **Bước 2 — Phê duyệt (`APPROVED` / `REJECTED`, B2-21):**
  - Số tiền hoàn **dưới ngưỡng** (mặc định 500.000đ — **ĐỀ XUẤT, CHƯA CHỐT**, §16 quyết định 12; ngưỡng lưu ở `platform_settings`, Super Admin sửa được, mọi lần sửa ghi audit — B2-0 xác nhận bảng này tồn tại, xem §0.2): Super Admin nào cũng phê duyệt được, kể cả người tạo yêu cầu — nhưng phê duyệt là 1 bước ghi nhận riêng (người + thời gian), không gộp vào bước tạo.
  - Số tiền hoàn **từ ngưỡng trở lên: bắt buộc người thứ hai phê duyệt** — `approvedBy` phải khác `requestedBy`; hệ thống chặn (`422 SELF_APPROVAL_NOT_ALLOWED`) nếu người tạo tự phê duyệt. Nếu hệ thống chỉ có 1 Super Admin thì yêu cầu hoàn lớn không phê duyệt được — màn hình hiện rõ "Cần Super Admin thứ hai phê duyệt — hiện chỉ có 1 Super Admin" (user chỉ định người thứ hai ở §16 quyết định 13).
  - Từ chối: người phê duyệt nhập lý do từ chối; yêu cầu giữ nguyên trong lịch sử (không xoá).
- **Bước 3 — Thực hiện hoàn (`COMPLETED`, B2-22):** người thực hiện chuyển khoản (có thể là A, người phê duyệt, hoặc Super Admin khác) nhập đủ 3 thứ bắt buộc mới hoàn tất được: **mã tham chiếu hoàn tiền** (`refundRef` — mã giao dịch ngân hàng của lệnh hoàn), **thời gian hoàn** (`completedAt` — giờ chuyển khoản thật), **bằng chứng giao dịch** (file ảnh/PDF sao kê hoặc xác nhận chuyển khoản của ngân hàng, JPG/PNG/PDF ≤ 10 MB, tải lên bucket riêng `refund-evidence` — chỉ Super Admin xem được). Thiếu 1 trong 3 thì hệ thống không cho hoàn tất.
- **Bước 4 — Đối soát:** hoàn tất xong, hệ thống tự cập nhật: hoàn toàn bộ (số tiền hoàn = số tiền đã trả của đơn) → kỳ gói của đơn đó bị thu hồi (`subscriptions` → `ENDED`) — **với điều chỉnh đã sửa ở bản HOÀN CHỈNH (so với FINAL):** chỉ rút ngắn `tenants.planExpiresAt` về thời gian hoàn khi đơn đó là đơn đã cấp **kỳ hạn hiện tại (kỳ mới nhất)**. Nếu tenant đã mua thêm kỳ sau (cộng dồn §7.4) thì hoàn đơn cũ chỉ đánh dấu `subscriptions` của đơn đó thành `ENDED`, **không** rút ngắn `planExpiresAt` (vì kỳ hiện tại là của đơn mới, không phải đơn bị hoàn — rút ngắn sẽ tước oan kỳ đã trả sau). Hoàn một phần → gói giữ nguyên, chỉ ghi nhận số tiền đã hoàn. Đơn/giao dịch hiện lịch sử hoàn tiền (số tiền, người thực hiện, mã tham chiếu, bằng chứng) để đối soát.
- **Lịch sử không sửa/xoá được:** bảng `refunds` là append-only — không có API sửa/xoá bản ghi hoàn tiền; chỉ có các API chuyển trạng thái theo đúng 4 bước trên. Tạo sai thì từ chối yêu cầu đó và tạo yêu cầu mới (yêu cầu cũ giữ nguyên trong lịch sử). Mọi chuyển trạng thái ghi audit (người thực hiện + thời gian + trạng thái cũ/mới + lý do). Kể cả Super Admin cũng không sửa được số tiền, lý do hay bằng chứng của bản ghi đã tạo.
- **Hoàn tiền không tự động đổi trạng thái tenant thành `SUSPENDED`** — tenant vẫn đăng nhập được, vẫn xem được dữ liệu. Nếu hoàn toàn bộ và `planExpiresAt` bị rút ngắn về quá khứ thì trạng thái tính lại theo §3.2 (GRACE/LOCKED).
- Email: hoàn tất xong, hệ gửi email cho Admin tenant (scope SYSTEM, §11): số tiền hoàn, mã đơn, mã tham chiếu hoàn tiền, thời gian hoàn.

### 7.7. Đăng ký thử (Super Admin)

- Xem danh sách `trial_signups` ở nhóm 11: email, tên công ty, tên người liên hệ, SĐT, UTM, thời gian đăng ký, trạng thái (chờ xác thực / đã xác thực / hết hạn token), tenant đã tạo (nếu có), `ipHash` + số lượt đăng ký của IP đó. **1 `ipHash` có ≥ 5 đăng ký/24 giờ thì hiện cờ "cần xem lại"** để Super Admin xem tay (không tự khoá, không tự chặn — quyết định khoá là của người, có audit).
- **Không được xem token thô** — token đã hash, Super Admin chỉ thấy trạng thái.
- Tenant thử đã xác thực xem qua API tenant sẵn có (API #21 Phase 1, lọc `registrationSource = TRIAL`); khoá thử vi phạm dùng cơ chế khoá tay §17.8 Phase 1. FINAL không định nghĩa endpoint riêng cho danh sách đăng ký thử — **B2-0 chốt có cần thêm endpoint không** (nếu cần thì đặt trong gói d, không dùng nhãn B2-23 đã dành cho danh sách hoàn tiền).
- Thống kê: số đăng ký thử theo ngày/tuần, tỉ lệ xác thực email, tỉ lệ chuyển đổi thử → trả tiền (theo kênh UTM).

### 7.8. Email hệ thống (Super Admin)

- Xem log email hệ thống (`system_email_logs`): mẫu email (`template`), người nhận (`toEmail`), trạng thái gửi, thời gian, lỗi (nếu có). Nội dung email (body) không lưu trong log — chỉ lưu mẫu + người nhận + trạng thái (§9, §12).
- **Không được sửa nội dung email hệ thống trên console** ở Batch 2 (nội dung email là code trong repo, sửa bằng deploy). Super Admin chỉ xem log.
- **B1 (SYSTEM SMTP chưa cấu hình) là tiền điều kiện** — không có SYSTEM SMTP thì không gửi được email hệ thống nào (§0.1, §11).

---

## 8. Biên nhận & VAT

- **Biên nhận PDF (không phải hoá đơn VAT):** sau khi đơn `PAID`/`PAID_MANUAL`, hệ thống phát hành **biên nhận PDF**: mã đơn hiển thị, tên gói (tên bán), chu kỳ, số tiền, ngày thanh toán, tên công ty + mã số thuế của khách (nếu khách đã nhập), tên + mã số thuế PI Group. Khách tải lại được ở trang gói của mình (B2-10).
- **Font tiếng Việt:** PDF phải nhúng font có đủ dấu tiếng Việt (đ, ơ, ư, â, ê, ô, á à ả ã ạ…) — kiểm thử bắt buộc: biên nhận có tên công ty đầy đủ dấu phải hiển thị đúng, không lỗi ô vuông/mất dấu (§13 P2-18).
- **Hoá đơn VAT (hoá đơn đỏ) ngoài phạm vi Batch 2.** Hệ thống chỉ có biên nhận; khách cần hoá đơn đỏ thì liên hệ kế toán PI Group theo thông tin trên biên nhận. PI Group tự xuất hoá đơn + kê khai theo NĐ 254/2026. Không tích hợp hệ thống hoá đơn điện tử ở Batch 2.
- **Thông tin người bán trên biên nhận:** tên + mã số thuế PI Group lấy từ cấu hình hệ thống do Super Admin đặt (B2-0 xác nhận nơi lưu chính xác — `platform_settings` hoặc biến môi trường; xem §9). Không hard-code tên/mã số thuế vào code.

---

## 9. Dữ liệu

### 9.1. Bảng mới (14 bảng — tên bảng/cột giữ nguyên theo FINAL, không đổi tên trừ khi B2-0 phát hiện xung đột với Phase 1; sơ đồ quan hệ: Phụ lục C)

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `plan_prices` | `plan` (STANDARD/PREMIUM), `cycle` (MONTHLY/YEARLY), `priceVnd` (số nguyên VNĐ), `effectiveFrom`, `isActive` | Chỉ lưu **giá** của 2 gói bán tự động — **không phải bảng gói**. CUSTOM là "Liên hệ" nên không có dòng giá. Không có `tenantId` (ngoại lệ §17.3, §0.4). Super Admin chỉ sửa được giá (§7.2) |
| `event_tier_prices` | `tier` (`MINI`/`SMALL`/`MEDIUM`/`LARGE`), `displayName` (tên hiển thị: "Mini"/"Nhỏ"/"Vừa"/"Lớn"), `priceVnd` (số nguyên VNĐ), `guestCap` (số khách tối đa), `isActive` | Giá 4 mức gói lẻ theo sự kiện (§2.6). Mặc định Mini 49k/≤50, Nhỏ 99k/≤200, Vừa 199k/≤500, Lớn 399k/≤2.000 (ĐỀ XUẤT, CHƯA CHỐT). Không có `tenantId` (ngoại lệ §17.3). Super Admin sửa được giá/số khách/tên/bật-tắt (§7.2) — không có gì hard-code |
| `subscriptions` | `tenantId`, `plan`, `cycle`, `startedAt`, `expiresAt`, `orderId`, `status` (`ACTIVE`/`ENDED`) | **Lịch sử các kỳ đã trả — không phải nguồn sự thật** (§3.1). Ghi cùng transaction với cập nhật `tenants` |
| `orders` | `tenantId`, `kind` (`SUBSCRIPTION`/`EVENT` — mặc định `SUBSCRIPTION`), `eventId` (nullable — chỉ cho đơn EVENT, §2.6), `tier` (`MINI`/`SMALL`/`MEDIUM`/`LARGE` — nullable, chỉ cho đơn EVENT, §2.6), `validUntil` (nullable — chỉ cho đơn EVENT, mua + 30 ngày, §2.6), `payosOrderCode` (bigint — mã số nguyên **ngẫu nhiên** gửi payOS, §6.1), `orderDisplayCode` (chuỗi `PICITY-YYYYMMDD-NNNN` — chỉ để người đọc), `plan`, `cycle` (NULL với đơn EVENT — đơn lẻ không có gói/chu kỳ), `amountVnd` (giá cuối sau giảm — số tiền gửi payOS), `paidAmount`, `status` (`PENDING`/`PARTIALLY_PAID`/`PAID`/`PAID_MANUAL`/`EXPIRED`/`CANCELLED`), `expiredAt` (tạo + 15 phút), `payosPaymentLinkId`, `payosCheckoutUrl`, `utmSource`/`utmMedium`/`utmCampaign` (nullable, ≤ 100 ký tự — §5.5), `conversionSent` (boolean — đã gửi sự kiện `payment_success` hay chưa, §5.5), `originalAmountVnd`, `discountAmountVnd`, `promoCodeId` (nullable — §2.5) | Đơn đã tạo giữ giá lúc tạo |
| `payments` | `orderId`, `amountVnd`, `bankRef` (mã tham chiếu NH, unique — chống ghi trùng), `paidAt`, `kind` (`FULL`/`PARTIAL`/`OVERPAID`/`MANUAL`/**`PROMO_FREE`**) | Idempotent theo `bankRef` |
| `trial_signups` | `email`, `companyName`, `contactName`, `phone`, `token` (hash, không lưu token thô), `tokenExpiresAt` (24 giờ), `status` (`PENDING`/`VERIFIED`/`EXPIRED`), `ipHash` (SHA-256 của IP — không lưu IP thô, §12), `utmSource`/`utmMedium`/`utmCampaign` (nullable, ≤ 100 ký tự — §5.5), `resendCount`, `termsVersion`, `privacyVersion`, `tenantId` (nullable — ghi sau khi xác thực) | Không có `tenantId` lúc tạo — tạo trước khi có tenant (ngoại lệ §17.3). Token lưu dạng hash như reset mật khẩu Phase 1. `termsVersion`/`privacyVersion` là bổ sung ở bản HOÀN CHỈNH (§4.3 — bằng chứng đồng ý Điều khoản/Chính sách) |
| `unmatched_payments` | `amountVnd`, `bankRef`, `receivedAt`, `status` (`UNRESOLVED`/`RESOLVED_APPLIED`/`RESOLVED_REFUNDED`), `resolvedBy`, `resolvedAt`, `note` | Không có `tenantId` (ngoại lệ §17.3). Không bao giờ xoá dòng |
| `payment_webhook_events` | `payosRef` (unique — chống xử lý trùng), `eventType`, `payload` (JSONB — chỉ lưu ở DB, không log ra log ứng dụng), `receivedAt`, `processedAt`, `orderId` (NULL nếu chưa khớp), `ignoredReason` (NULL hoặc `ORDER_ALREADY_PAID` / `ORDER_EXPIRED` / `ORDER_CANCELLED` / `UNKNOWN_ORDER` — §6.4) | Không có `tenantId` (ngoại lệ §17.3) |
| `tenant_feature_grants` | `tenantId`, `feature` (`WEBHOOK`/`EMBED`), `grantedAt`, `grantedBy`, `reason` | Tương thích ngược §3.5. Thu hồi được, có audit |
| `system_email_logs` | `scope` (`SYSTEM`), `template`, `toEmail` (không lưu nội dung nhạy cảm), `status` (`SENT`/`FAILED`), `sentAt`, `error`, `idempotencyKey` (unique) | Email Batch 2 là email **hệ thống** — không ghi vào `email_logs` của sự kiện (§11) |
| `promo_codes` | `code` (unique, chữ hoa + số 4–20 ký tự), `discountType` (`PERCENT`/`FIXED_VND`), `discountValue`, `appliesToPlan` (`STANDARD`/`PREMIUM`/`EVENT`/`ALL`), `appliesToCycle` (`MONTHLY`/`YEARLY`/`ALL`), `validFrom`, `validTo`, `maxUses` (NULL = không giới hạn), `maxUsesPerTenant` (mặc định 1), `isActive`, `createdBy`, `note` | Super Admin tự cấu hình (§2.5, §7.5). Không có `tenantId` (ngoại lệ §17.3) |
| `promo_redemptions` | `promoCodeId`, `tenantId`, `orderId`, `discountAmountVnd` (snapshot), `redeemedAt` | Ghi khi đơn `PAID` — không ghi khi chỉ tạo đơn |
| `refunds` | `orderId` (nullable), `unmatchedPaymentId` (nullable — đúng 1 trong 2 phải có), `amountVnd`, `reason` (bắt buộc), `status` (`REQUESTED`/`APPROVED`/`REJECTED`/`COMPLETED`), `requestedBy`, `requestedAt`, `approvedBy`, `approvedAt`, `completedBy`, `completedAt`, `refundRef` (mã tham chiếu hoàn tiền — bắt buộc khi hoàn tất), `evidenceUrl` (đường dẫn file bằng chứng trong bucket `refund-evidence` — bắt buộc khi hoàn tất) | Append-only: không API sửa/xoá (§7.6). Không có `tenantId` trực tiếp (lấy qua đơn/giao dịch) |
| `referrals` | — | Chỉ khi chốt Phụ lục A |

- **Không thêm cột vào bảng Phase 1** — mọi cột mới chỉ nằm ở bảng mới của Batch 2.
- Mở rộng: `tenants.registrationSource` thêm `TRIAL`, `SELF` — đúng 2 giá trị Phase 1 §17.11 đã để dành (cùng `MANUAL` đã có, API #21). Không thêm giá trị khác.
- Không đổi tên bảng/cột/endpoint của Phase 1. Không thêm cột `billingStatus` (trạng thái suy ra từ `planExpiresAt`, §3.1).
- **Ghi chú sửa ở bản HOÀN CHỈNH (so với FINAL):** enum `payments.kind` **phải có `PROMO_FREE`** — FINAL §2.5 dùng `PROMO_FREE` cho đơn 0đ nhưng §9.1 liệt kê enum chỉ có `FULL`/`PARTIAL`/`OVERPAID`/`MANUAL`. Bản này đã thêm `PROMO_FREE` vào enum.
- **Ghi chú về `platform_settings`:** ngưỡng hoàn tiền (§7.6), thông tin người bán trên biên nhận (§8) và số ngày dùng thử (`trialDays`, §7.2) dự kiến lưu ở `platform_settings` — bảng này **không có trong danh sách 25 bảng của Phase 1 spec** nhưng có trong Dev DB thực tế (chứa `cronHealth`, xem §0.2). **B2-0 xác nhận `platform_settings` tồn tại và lược đồ của nó**; nếu bảng không tồn tại hoặc không phù hợp thì B2-0 quyết định nơi lưu khác (bảng mới `billing_settings` hoặc biến môi trường) và ghi `DECISIONS-LOG.md`. Không được hard-code ngưỡng hoàn tiền, thông tin người bán hay số ngày dùng thử vào code. (Giá gói lẻ theo sự kiện lưu ở bảng `event_tier_prices`, không lưu ở `platform_settings` — xem §2.6.)
- **B2-16 dành sẵn cho referral** (Phụ lục A.2) — không làm ở Batch 2, không tạo bảng `referrals` ở Batch 2.

### 9.2. Cron billing — 2 route riêng, chống trùng

- **Route 1 — chuyển trạng thái** (`POST /api/cron/billing-transitions`, B2-13): chạy mỗi 15 phút (cần gói Vercel hỗ trợ cron 15 phút — B2-0 xác nhận; nếu gói hiện tại không hỗ trợ thì dùng cron-job.org gọi endpoint này, có `CRON_SECRET` như cron Phase 1). Chỉ tính lại trạng thái qua `getBillingStatus` (không ghi trạng thái riêng, không tự sửa `tenants.plan`) và gửi nhắc hết hạn cho tenant MANUAL theo lịch 30/7/1 ngày (Phase 1). Không tự xoá dữ liệu. Khi đánh dấu đơn `PENDING` → `EXPIRED` mà `paidAmount > 0` thì gửi email thông báo tiền giữ (§6.3, trường hợp a). Nhả giữ chỗ mã khuyến mãi khi đơn hết hạn (§2.5).
- **Route 2 — nhắc dùng thử & gia hạn** (`POST /api/cron/billing-reminders`, B2-14): chạy mỗi giờ. Gửi email nhắc ngày 10/13/14 của thử + nhắc hết hạn gói trả phí 7/1 ngày trước hạn + nhắc GRACE ngày 0/5/7 (§3.2, §11). Mỗi email có idempotency key (§11) — gửi trùng là lỗi.
- Hai route riêng, không gộp chung 1 route. Mỗi lần chạy ghi log (số tenant đã nhắc/chuyển, lỗi nếu có) để Super Admin xem được. Không sửa route `/api/cron/jobs` của Phase 1 (route đó vẫn chạy 1 lần/ngày cho job Phase 1).
- **Ghi chú về lịch chạy (đã sửa ở bản HOÀN CHỈNH — xem §0.2):** Phase 1 chỉ có 1 cron `/api/cron/jobs` chạy **1 lần/ngày** (`"0 1 * * *"`), và Vercel gói Hobby chỉ cho cron 1 lần/ngày. **B2-0 phải xác nhận gói Vercel thực tế** (Hobby hay Pro) và ghi `DECISIONS-LOG.md`. Nếu gói Vercel không chạy được 15 phút/lần thì dùng **cron-job.org** cho lịch 15 phút.
- **Mức tối thiểu chấp nhận được là 1 lần/ngày** (không phải 15 phút): mọi chuyển trạng thái và nhắc hết hạn trong Batch 2 đều tính theo **ngày** (thử ngày 10/13/14, hết hạn 7/1 ngày, cảnh báo MANUAL 30/7/1 ngày) — cron ngày vẫn đúng, chỉ chậm tối đa 24h. 15 phút là mục tiêu (để đơn hết hạn sau 15 phút được xử lý nhanh), không phải yêu cầu cứng. Đơn hết hạn 15 phút vẫn được xử lý đúng khi khách quay lại (kiểm tra `expiredAt` lúc đọc đơn), không phụ thuộc cron.
- **Bảo vệ cron:** cron billing chỉ chạy khi `BILLING_ENABLED = true` (trừ webhook — webhook luôn bật, §0.5). Cron dùng `CRON_SECRET` (Phase 1 đã có, dùng chung).

---

## 10. API (B2-01…B2-23 — nhãn cố định; số # xác định ở B2-0, không ghi cứng; Request/Response chi tiết: Phụ lục E)

- **B2-0 đếm lại số nhóm API thực tế trong repo trước khi đánh số** (§0.2). Phase 1 spec ghi 47 nhóm / 71 đường dẫn, nhưng S2 đã thêm `POST /api/admin/events/[id]/test-email` nên số thực tế có thể là 72 đường dẫn và 48 nhóm. Trong bảng dưới, cột "#" ghi dạng **N+1, N+2, …** với **N = số nhóm API Phase 1 thực tế đếm được ở B2-0** (nếu repo khớp file Phase 1 thì N = 47 → B2-01 = #48). **Nhãn B2-xx là cố định, không đổi theo N.** Không đổi tên endpoint đã có.
- Tất cả API Batch 2 tuân thủ quy tắc Phase 1: xác thực Supabase Auth, RLS, audit, không tin `tenantId` từ client, lỗi trả mã rõ ràng.

| Nhãn | Số # | Endpoint | Quyền | Ghi chú |
|---|---|---|---|---|
| B2-01 | N+1 | `GET /api/public/pricing` | Công khai | Bảng giá + hạn mức từ `plan_prices` + `getEffectiveLimits` + số ngày dùng thử hiện hành (`trialDays`, §7.2) + 4 mức gói lẻ theo sự kiện từ `event_tier_prices` (`tier`, `displayName`, `priceVnd`, `guestCap` — §2.6); chỉ trả tên bán, không trả mã plan |
| B2-02 | N+2 | `POST /api/public/trial-signup` | Công khai (rate limit + CAPTCHA, §12) | Tạo `trial_signups` PENDING + gửi email xác thực. **Không tạo tenant.** Trả thông báo chung dù email đã tồn tại (§4) |
| B2-03 | N+3 | `GET /api/public/trial-verify?token=…` | Công khai | Xác thực token → tạo Auth user + tenant TRIAL + sự kiện mẫu (§4). Token sai/hết hạn → trang lỗi chung, không tiết lộ lý do |
| B2-04 | N+4 | `POST /api/billing/orders` | Tenant đã đăng nhập | Tạo đơn (§6.2): chọn gói + chu kỳ → snapshot giá → gọi payOS → trả `checkoutUrl` + QR. Nhận thêm `kind` (`SUBSCRIPTION`/`EVENT`) + `eventId` + `tier` (cho đơn EVENT, §2.6 — đơn lẻ không đổi `tenants.plan`, chỉ bao phủ sự kiện đó tới `validUntil`, cap theo `guestCap` của mức). 1 tenant chỉ có 1 đơn PENDING cùng lúc (đơn cũ chưa hết hạn thì trả lại link cũ) |
| B2-05 | N+5 | `GET /api/billing/orders/[id]` | Tenant sở hữu đơn | Trạng thái đơn + số tiền đã trả + link thanh toán (nếu còn hạn) + biên nhận (nếu đã trả) + sự kiện được bao phủ + ngày hết hiệu lực (nếu là đơn EVENT, §2.6) |
| B2-06 | N+6 | `POST /api/webhooks/payos` | Không Auth — checksum payOS (§6.4) | Bypass RLS có audit (§9). Idempotent theo `payosRef`. Luôn bật dù `BILLING_ENABLED = false` |
| B2-07 | N+7 | `GET /api/billing/subscription` | Tenant đã đăng nhập | Gói hiện tại (tên bán), trạng thái (`TRIAL`/`ACTIVE`/`GRACE`/`LOCKED`), ngày hết hạn, hạn mức đã dùng/còn lại, lịch sử kỳ (`subscriptions`) |
| B2-08 | N+8 | `POST /api/billing/cancel` | Tenant đã đăng nhập | Huỷ gói ở cuối kỳ (§3.2). Có API mở lại (`POST /api/billing/resume`) trước khi hết kỳ — gộp chung nhãn B2-08 |
| B2-09 | N+9 | `POST /api/billing/change-plan` | Tenant đã đăng nhập | Nâng cấp ngay (tạo đơn mới §6) / hạ gói cuối kỳ (§3.2). Trả `422` nếu hạ xuống gói không đủ hạn mức đang dùng mà chưa có phương án (giữ sự kiện đang OPEN chạy, §3.2) |
| B2-10 | N+10 | `GET /api/billing/receipts/[orderId]` | Tenant sở hữu đơn | Tải biên nhận PDF (§8). Chỉ khi đơn đã `PAID`/`PAID_MANUAL` |
| B2-11 | N+11 | `GET /api/super/billing/orders` | Super Admin (nhóm 11) | Danh sách đơn (lọc trạng thái/khách/gói) + tổng quan doanh thu |
| B2-12 | N+12 | `POST /api/super/billing/orders/[id]/confirm-manual` | Super Admin (nhóm 11) | Xác nhận tay (§6.5): mã tham chiếu NH + số tiền bắt buộc, chạy `activateOrder`, audit |
| B2-13 | N+13 | `POST /api/cron/billing-transitions` | `CRON_SECRET` | Cron chuyển trạng thái (§9.2 route 1) |
| B2-14 | N+14 | `POST /api/cron/billing-reminders` | `CRON_SECRET` | Cron nhắc thử/gia hạn (§9.2 route 2) |
| B2-15 | N+15 | `POST /api/super/billing/unmatched/[id]/resolve` | Super Admin (nhóm 11) | Xử lý giao dịch chưa khớp (§7.3): áp vào đơn mới hoặc đánh dấu hoàn trả tay, audit |
| B2-16 | N+16 | (referral) | — | **Chỉ khi chốt Phụ lục A.** Không code khi chưa chốt |
| B2-17 | N+17 | `POST /api/billing/promo-validate` | Tenant đã đăng nhập | Kiểm tra mã khuyến mãi (§7.5): trả số tiền giảm + giá cuối, hoặc lỗi rõ lý do |
| B2-18 | N+18 | `GET/POST /api/super/billing/promo-codes` | Super Admin (nhóm 11) | Danh sách + tạo mã khuyến mãi (§2.5) |
| B2-19 | N+19 | `GET/PATCH /api/super/billing/promo-codes/[id]` | Super Admin (nhóm 11) | Xem/sửa mã (sửa theo quy tắc khoá §2.5), tắt/bật mã |
| B2-20 | N+20 | `POST /api/super/billing/refunds` | Super Admin (nhóm 11) | Tạo yêu cầu hoàn tiền (§7.6 bước 1) |
| B2-21 | N+21 | `POST /api/super/billing/refunds/[id]/decision` | Super Admin (nhóm 11) | Phê duyệt/từ chối (`action: APPROVED/REJECTED`, lý do bắt buộc khi từ chối) — chặn tự phê duyệt với hoàn tiền lớn (§7.6 bước 2) |
| B2-22 | N+22 | `POST /api/super/billing/refunds/[id]/complete` | Super Admin (nhóm 11) | Hoàn tất hoàn tiền: `refundRef` + `completedAt` + bằng chứng (bắt buộc) (§7.6 bước 3) |
| B2-23 | N+23 | `GET /api/super/billing/refunds` | Super Admin (nhóm 11) | Danh sách yêu cầu hoàn (lọc trạng thái/đơn/tenant) + chi tiết lịch sử |

- Mọi API billing trả lỗi bằng mã lỗi thống nhất (`PLAN_EVENT_LIMIT`, `PLAN_FEATURE_LOCKED`, `ORDER_EXPIRED`, `ORDER_ALREADY_PAID`, `SLUG_RESERVED`, `PAYMENT_SIGNATURE_INVALID`) + thông báo tiếng người mua (§18.2 Phase 1).
- Không API nào trả mã plan (`STANDARD`/`PREMIUM`…) ra giao diện người mua — chỉ tên bán (§2.1).
- **Khách không tự huỷ đơn:** không có API huỷ đơn cho tenant — đơn `PENDING` hết hạn sau 15 phút (§6.2); Super Admin huỷ đơn `PENDING` ở nhóm 11 (§7.3).
- **API Phase 1 bị ảnh hưởng (ghi đè có chủ đích, §0.4):** API #30 (webhook push §25.8) và API #32 (embed §26) thêm kiểm tra gói ở server (`403 PLAN_FEATURE_LOCKED` khi gói không có quyền). API #9 (tạo sự kiện), API #14 (mời tài khoản), API #21 (tạo tenant) thêm kiểm tra hạn mức billing. Không đổi tên, không đổi đường dẫn, không đổi response của các API này ngoài việc thêm mã lỗi billing.

---

## 11. Email (Batch 2)

- Mọi email Batch 2 là email **hệ thống** (scope `SYSTEM`): xác thực đăng ký thử, nhắc ngày 10/13/14, nhắc hết hạn 7/1 ngày, nhắc GRACE ngày 0/5/7, xác nhận thanh toán + biên nhận, thông báo khoá tạo mới (LOCKED), thông báo grant tính năng bị thu hồi, thông báo tiền giữ (§6.3), thông báo hoàn tiền. **B1 (SYSTEM SMTP chưa cấu hình) là tiền điều kiện cứng** (§0.1).
- **Không ghi vào `email_logs` của sự kiện** — dùng bảng riêng `system_email_logs` (§9) vì email này không thuộc về sự kiện nào. Dùng chung hạ tầng gửi Phase 1 (SYSTEM SMTP / Brevo relay, §19 Phase 1) — không dựng hệ gửi mail mới.
- **Lỗi gửi email không được rollback kích hoạt gói:** kích hoạt (`activateOrder`) commit trước; email gửi qua hàng đợi `jobs` sau đó. Gửi lỗi → thử lại theo hàng đợi + cảnh báo cho Super Admin (nhóm 11), tenant vẫn dùng gói bình thường.
- **Mọi email nhắc có idempotency key** (tenant + loại nhắc + ngày) — gửi trùng là lỗi. Nội dung email dùng tên bán (§2.1), không dùng mã plan; không chứa link đăng nhập lạ, không chứa Zalo.
- **Email xác nhận thanh toán đính kèm biên nhận PDF** (§8) + hiện mã đơn hiển thị (`orderDisplayCode`).
- **Email hoàn tiền:** hoàn tất xong (§7.6 bước 4), hệ gửi cho Admin tenant: số tiền hoàn, mã đơn, mã tham chiếu hoàn tiền, thời gian hoàn.
- **Danh sách email hệ thống Batch 2:**

| Email | Khi nào gửi | Người nhận |
|---|---|---|
| Xác thực đăng ký thử | Sau khi gửi form thử (§4.1 bước 2) | Email đăng ký thử |
| Nhắc hết thử ngày 10 / 13 / 14 | Cron `billing-reminders` (§4.2) | Admin tenant |
| Nhắc GRACE ngày 0 / 5 / 7 | Cron `billing-reminders` (§3.2) | Admin tenant |
| Nhắc hết hạn gói (7 ngày / 1 ngày) | Cron `billing-reminders` | Admin tenant |
| Xác nhận thanh toán + biên nhận (đính kèm PDF) | Sau khi `activateOrder` thành công | Admin tenant (người tạo đơn) |
| Thông báo tiền giữ (thêm ở bản HOÀN CHỈNH — §6.3, trường hợp a) | Khi đơn hết hạn mà đã nhận được 1 phần tiền (`paidAmount > 0`) | Admin tenant (người tạo đơn) |
| Thông báo hoàn tiền | Sau khi hoàn tiền hoàn tất (§7.6 bước 4) | Admin tenant |
| Thông báo khoá (LOCKED) | Khi chuyển sang LOCKED | Admin tenant |
| Thông báo grant tính năng bị thu hồi | Khi Super Admin thu hồi 1 grant (§3.5) | Admin tenant |

- **Nội dung email:** dùng đúng nhãn người mua (§18.2 Phase 1, §0.2 BT-09): "Tên miền riêng", "Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác", "Nhúng form vào website của bạn" — không dùng "webhook / embed / API". Không dùng "LCD" (dùng "màn chào sự kiện"), không dùng "duyệt khung giờ" (dùng "chọn khung giờ tham dự").
- **Email nhắc hết thử (§4.2)** có 1 câu kêu gọi hành động rõ ràng + nút "Nâng cấp ngay" dẫn tới trang chọn gói trong console.
- **Log email:** mọi email hệ thống ghi vào `system_email_logs` (§9) — mẫu email, người nhận, trạng thái, lỗi. Super Admin xem log ở nhóm 11 (§7.8), không sửa nội dung email trên console.
- **Người nhận email thanh toán/hoàn tiền:** Admin tenant (người tạo đơn). Nếu đơn do Super Admin tạo hộ thì gửi cho Admin tenant (không gửi cho Super Admin).

---

## 12. Bảo mật

- Secret chỉ ở server: `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` (env var, không vào Git/chat/log — như mọi secret Phase 1). Không có secret nào ra client. `SUPABASE_SERVICE_ROLE_KEY` chỉ ở server (theo quy tắc Phase 1).
- `orderCode` gửi payOS là số nguyên ngẫu nhiên (§6.1) — không dùng timestamp, không dùng số thứ tự đoán được. Token đăng ký thử ≥ 32 ký tự ngẫu nhiên, lưu dạng hash.
- **CAPTCHA cho form đăng ký thử (B2-02):** bắt buộc khi nhà cung cấp đã chốt (§16 quyết định 7). Chưa chốt nhà cung cấp thì form vẫn chạy với rate limit + xác thực email (§4). CAPTCHA chỉ đặt ở form thử công khai — không đặt ở luồng đã đăng nhập (tạo đơn B2-04) vì đã có session + rate limit theo tenant.
- **Chống lạm dụng trial (giới hạn cứng — không xây hệ thống phát hiện gian lận phức tạp):**
  - Theo IP: tối đa 5 lượt nộp form thử/giờ/IP, 20 lượt/ngày/IP.
  - Theo email: tối đa 2 dòng `trial_signups` PENDING/24 giờ; tối đa 1 tenant thử đã xác thực/email (vĩnh viễn — đăng ký thử lần 2 bằng cùng email → hiện câu chung §4.1 bước 3, không tạo tenant mới).
  - Theo SĐT: tối đa 2 tenant thử đã xác thực/SĐT/90 ngày.
  - Gửi lại email xác thực: tối đa 3 lần/dòng signup/24 giờ.
  - Xác thực token (B2-03): sai token 10 lần/giờ/IP → khoá tạm 1 giờ.
  - Vượt giới hạn → `429` + thông báo chung ("Bạn đã gửi quá nhiều lần, vui lòng thử lại sau.") — không tiết lộ đã chạm giới hạn nào.
  - Lưu `ipHash` (SHA-256 của IP — không lưu IP thô) trong `trial_signups` để đối soát. Super Admin (nhóm 11) xem được danh sách đăng ký thử kèm `ipHash` + số lượt; 1 `ipHash` có ≥ 5 đăng ký/24 giờ thì hiện cờ "cần xem lại" để Super Admin xem tay (không tự khoá, không tự chặn — quyết định khoá là của người, có audit).
  - Không fingerprint thiết bị, không chấm điểm rủi ro, không chặn theo hành vi — các biện pháp trên là đủ cho Batch 2.
- Webhook payOS: xác thực checksum + kiểm tra số tiền + chống trùng/sai thứ tự (§6.4); route không có Auth nhưng không cho phép thao tác nào khác ngoài nhận event. Mọi thao tác tiền ghi audit.
- **Bảo vệ dữ liệu cá nhân:** SĐT tuân theo quy tắc che BT-61 (§0.2): đầy đủ cho `ADMIN`/`EVENT_MANAGER`/`VIEWER`, che bằng `maskPhone()` (4 sao) cho `RECEPTIONIST` và cổng công khai/LCD. Super Admin xem đầy đủ thông tin liên hệ của tenant theo "toàn quyền" (§10.8 Phase 1) với audit. Nội dung email (body) không lưu trong `system_email_logs` — chỉ lưu mẫu + người nhận + trạng thái (§9, §11).
- Không tin `tenantId` từ client — mọi API billing lấy tenant từ session. Không đổi tên bảng/cột/endpoint Phase 1. Không Zalo/ZNS/OA ở bất kỳ đâu (§0.1).
- **Không lưu thẻ, không tự động trừ tiền** (§1 mục 6).
- **Cờ `BILLING_ENABLED`:** mặc định `false`; khi `false` thì không có trang giá/đăng ký thử, mọi tenant coi như `MANUAL`, cron billing không làm gì. Webhook payOS luôn bật (§0.5).
- **Đồng hồ giả:** toàn bộ code billing gọi qua hàm `now()` có thể thay trong test; cấm `Date.now()` / `new Date()` trực tiếp trong module billing (§0.5).

---

## 13. Nghiệm thu (P2-01…P2-40)

### 13.1. Test case (chạy trên staging, không phải local)

| Mã | Test | Đạt khi |
|---|---|---|
| P2-01 | Trang bán hiện đúng giá từ DB, tên bán (không mã plan), nút thử + mua | Đổi giá ở `plan_prices` → trang bán đổi theo, không deploy |
| P2-02 | Đăng ký thử: form không có ô mật khẩu; nộp xong chỉ hiện câu chung; email xác thực tới trong 5 phút | Tạo tenant chỉ sau khi bấm link; trước đó DB không có tenant mới |
| P2-03 | Email đăng ký thử trùng | Hiện đúng câu chung, không tiết lộ email đã tồn tại |
| P2-04 | Link xác thực hết hạn 24 giờ / sai token | Trang lỗi chung, không tạo tenant |
| P2-05 | Thanh toán payOS thật (không có sandbox) | **Cách thử:** chuyển thật số tiền nhỏ nhất payOS cho phép (B2-0 xác nhận mức tối thiểu theo tài liệu) trên tenant thử riêng, sau đó đối soát/hoàn tay. Link QR + số tiền đúng; webhook về trong 3 phút; đơn → `PAID`; gói kích hoạt đúng kỳ |
| P2-06 | `orderCode` gửi payOS là số nguyên ngẫu nhiên | Kiểm tra request log (không log secret): `orderCode` là int64, không phải chuỗi "PICITY-…", không suy ra được từ thời gian tạo hay số thứ tự (2 đơn tạo liên tiếp có mã không liên tiếp nhau) |
| P2-07 | Chuyển thiếu → chuyển thêm đủ → kích hoạt | `paidAmount` cộng dồn đúng; đủ tiền thì kích hoạt |
| P2-08 | Chuyển thiếu rồi đơn hết hạn 15 phút | Tiền vào `unmatched_payments`; Super Admin áp vào đơn mới được; khách thấy thông báo đúng |
| P2-09 | Webhook gửi trùng 2 lần | Chỉ kích hoạt 1 lần (đơn không bị gia hạn 2 lần, không trùng `subscriptions`) |
| P2-10 | Chữ ký webhook sai | Không xử lý, trả lỗi, không kích hoạt |
| P2-11 | Hết thử → GRACE 7 ngày → LOCKED (đồng hồ giả) | GRACE vẫn tạo sự kiện/đăng ký được; LOCKED chặn tạo mới nhưng check-in/LCD vẫn chạy; đăng nhập + trang thanh toán vẫn vào được |
| P2-12 | Tenant MANUAL quá hạn | Không tự chuyển trạng thái; chỉ cảnh báo như Phase 1 |
| P2-13 | Gia hạn sớm | `planExpiresAt` mới = hạn cũ + chu kỳ (không mất ngày còn lại) |
| P2-14 | Hạ gói cuối kỳ + huỷ + đổi ý | Hạ gói chỉ hiệu lực cuối kỳ; huỷ xong đổi ý được trước hết kỳ |
| P2-15 | Hạn mức: DRAFT→OPEN vượt 5 sự kiện; mời user PENDING vượt 10 TK | Cả hai đều chặn `422` đúng mã |
| P2-16 | Webhook/embed với gói Cơ bản | Gọi API trực tiếp trả `403 PLAN_FEATURE_LOCKED`; tenant có grant từ Phase 1 vẫn dùng được |
| P2-17 | `BILLING_ENABLED = false` | Hệ thống hành xử y hệt Phase 1 (không trang giá/thử); webhook payOS vẫn nhận |
| P2-18 | Biên nhận PDF tiếng Việt | Tên công ty đầy đủ dấu (đ, ơ, ư, â, ê, ô + thanh) hiển thị đúng, không lỗi font |
| P2-19 | Email nhắc ngày 10/13/14 + chống trùng (đồng hồ giả) | Mỗi nhắc gửi đúng 1 lần; cron chạy lại không gửi trùng |
| P2-20 | Xác nhận tay (webhook tắt giả lập) | Nhập mã tham chiếu NH → kích hoạt đúng (đơn → `PAID_MANUAL`); thiếu mã tham chiếu thì không xác nhận được |
| P2-21 | Trang bán không ở gốc wildcard; slug cấm | `pricing`/`admin`/`api` làm slug sự kiện bị chặn `422 SLUG_RESERVED` |
| P2-22 | Toàn bộ test Phase 1 chạy lại đạt | Không regression: 0 test Phase 1 fail sau mỗi gói Batch 2 |
| P2-23 | Webhook trùng / sai thứ tự | Gửi trùng webhook PAID 2 lần + gửi 1 event cũ (PENDING) sau khi đơn đã PAID → chỉ kích hoạt 1 lần; `subscriptions` chỉ có 1 kỳ; event cũ ghi `ignoredReason`, không đổi trạng thái |
| P2-24 | Giao dịch đến sau khi đơn hết hạn | Webhook PAID tới khi đơn đã `EXPIRED` → không kích hoạt; tiền vào `unmatched_payments`; Super Admin áp vào đơn mới được; khách nhận email đúng mẫu §6.3 |
| P2-25 | Hai nhân viên quét cùng QR | 2 máy lễ tân quét cùng 1 vé cùng lúc → đúng 1 lượt check-in thành công, 1 lượt báo "đã check-in"; số người đến chỉ tăng 1 |
| P2-26 | Dùng thử đến check-in mẫu (§4.4) | 1 người chưa từng dùng hệ thống tự làm hết luồng (đăng ký thử → xác thực → mở sự kiện mẫu → đăng ký khách thử → quét QR → check-in) trong 15 phút, không hỏi ai — kẹt bước nào thì bước đó FAIL |
| P2-27 | Landing page responsive | 360px / 768px / 1280px: không cuộn ngang, CTA bấm được, không chữ đè nhau, ảnh/video hiển thị đúng |
| P2-28 | Tracking chuyển đổi chính xác | Chạy đủ phễu 6 bước: mỗi sự kiện bắn đúng 1 lần, đúng giá trị (đặc biệt `payment_success` đúng 1 lần/đơn dù webhook gửi trùng); kiểm tra payload không chứa email/SĐT/tên/công ty |
| P2-29 | Mã khuyến mãi | Tạo mã `TEST50` giảm 50% tháng đầu (10 lượt) → khách nhập mã ở tạo đơn thấy đúng giá cuối → thanh toán → `promo_redemptions` ghi 1 lần; nhập mã sai/hết hạn/hết lượt → lỗi đúng mã; dùng quá 1 lần/tenant → chặn; mã đã có lượt dùng thì không sửa được mức giảm |
| P2-30 | Quy trình hoàn tiền | Tạo yêu cầu hoàn (thiếu lý do → chặn) → hoàn < 500.000đ phê duyệt 1 người được → hoàn ≥ 500.000đ người tạo tự phê duyệt bị chặn `422` → người thứ hai phê duyệt được → hoàn tất thiếu bằng chứng/mã tham chiếu → chặn → đủ 3 thứ thì hoàn tất, email gửi cho tenant, lịch sử không sửa/xoá được (không có API sửa/xoá) |
| **P2-31** | **Email tiền giữ** (thêm ở bản HOÀN CHỈNH — §6.3) | Đơn hết hạn mà đã nhận 1 phần tiền → khách nhận email thông báo tiền giữ (số tiền, cách dùng cho đơn mới / yêu cầu hoàn); đơn hết hạn không có tiền vào thì không gửi email |
| **P2-32** | **Đồng hồ đếm ngược checkout** (thêm ở bản HOÀN CHỈNH — §6.1) | Trang checkout hiện đồng hồ đếm ngược tới `expiredAt`; hết hạn thì hiện thông báo rõ + nút "Tạo đơn mới" |
| **P2-33** | **Số ngày dùng thử do Super Admin cấu hình** (§7.2) | Mặc định trang bán hiện "Dùng thử 14 ngày", trial mới hết hạn sau 14 ngày → Super Admin đổi thành 7 ngày → trang bán hiện "Dùng thử 7 ngày", trial mới hết hạn sau 7 ngày, trial cũ (tạo trước khi đổi) giữ nguyên hạn 14 ngày |
| **P2-34** | **Gói lẻ theo sự kiện — 4 mức theo số khách** (§2.6) | Mua lẻ mức Nhỏ (99.000đ, ≤200 khách) cho 1 sự kiện → quét VietQR → webhook → sự kiện được bao phủ (tính năng Nâng cao, cap 200 đăng ký) → sự kiện chạy bình thường → vượt 200 khách thì chặn đăng ký mới + gợi ý nâng mức (trả phần chênh lệch 100.000đ lên Vừa) → hết 30 ngày thì sự kiện không còn được bao phủ (nhắc mua lại/nâng cấp). Mua mức Mini (49.000đ) cho sự kiện 30 khách được; trial user mua lẻ cho sự kiện thứ 2 được (không cần nâng gói tháng). Không bán đơn EVENT cho sự kiện đã được gói tháng bao phủ hoặc đã diễn ra. |
| **P2-35** | **Gợi ý gói tiết kiệm** (§2.6) | Tenant đã mua lẻ 2 lần trong 30 ngày (tổng 398.000đ) → trang gói hiện "Gói Nâng cao 99.000đ/tháng rẻ hơn mua lẻ 299.000đ" (số tính đúng từ đơn thật); tenant mua lẻ 1 lần thì không hiện gợi ý. |
| **P2-36** | **Super Admin tự cấu hình giá gói lẻ** (§2.6, §7.2) | Super Admin đổi giá mức Nhỏ từ 99.000đ thành 79.000đ ở nhóm 11 → trang bán + trang sự kiện hiện ngay 79.000đ; đơn EVENT mới mua mức Nhỏ có giá 79.000đ; đơn EVENT cũ (mua lúc 99.000đ) giữ nguyên giá 99.000đ. Tắt mức Lớn (`isActive = false`) → mức Lớn biến khỏi trang bán, đơn Lớn đã tạo vẫn có hiệu lực. |
| **P2-37** | **Bảng thuật ngữ (§1.1) đúng với thân spec** | Đọc từng dòng §1.1 đối chiếu §3/§4/§7: không còn định nghĩa nào trái thân spec (đặc biệt LOCKED vẫn cho check-in/LCD chạy, §3.3; đăng ký thử chỉ có 1 ô đồng ý, §4.3) |
| **P2-38** | **Sơ đồ luồng + ERD khớp thân spec (Phụ lục B, C)** | Mở từng sơ đồ Mermaid, đối chiếu từng nhánh với §4/§6/§7.6 và từng quan hệ với §9.1: không nhánh nào thiếu (webhook sai checksum, đơn hết hạn có tiền vào, hoàn tiền ≥ 500.000đ cần 2 người), không quan hệ nào thừa/thiếu (đơn EVENT không tạo `subscriptions`) |
| **P2-39** | **Wireframe khớp nội dung (Phụ lục D)** | 3 màn D.1/D.2/D.3 hiện đúng nội dung §5.2/§2.6/§7 (giá, hạn mức, nút, tab); số ví dụ trong wireframe khớp mức đã chọn (Nhỏ ≤ 200 khách, hiệu lực 30 ngày); nhóm 11 là 1 mục menu "Bán hàng" (§7.1) |
| **P2-40** | **API Request/Response khớp §10 (Phụ lục E)** | Gọi thử từng API B2-01…B2-23 trên staging: request/response đúng trường, kiểu, bắt buộc/tùy chọn như Phụ lục E; lỗi trả đúng mã (`PLAN_DOWNGRADE_BLOCKED` ở B2-09, `PROMO_*` ở B2-17, `422` khi hoàn tiền thiếu `completedAt`/bằng chứng) |

### 13.2. Test quét tĩnh (chạy trong CI)

- **Quét tên gói hệ thống:** giao diện người mua / email / biên nhận không chứa `STANDARD`/`PREMIUM`/`CUSTOM`/`INTERNAL` (chỉ `planDisplayName` được dùng).
- **Quét chữ cấm:** chữ công khai (trang bán, landing, email, form thử, biên nhận) không chứa "LCD", "duyệt khung giờ", "webhook", "embed", "API" (trừ tài liệu kỹ thuật).
- **Quét nguồn hạn mức:** chỉ `getEffectiveLimits` đọc bảng mặc định; không code nào khác đọc trực tiếp.
- **Quét đồng hồ:** module billing không gọi `Date.now()` / `new Date()` trực tiếp (chỉ qua `now()`).
- **Quét giá hard-code:** không có số giá VNĐ hard-code trong code giao diện (giá lấy từ `plan_prices`).
- **Quét Zalo:** không có chuỗi "zalo / ZNS / OA / ZCA" trong code Batch 2 (giao diện, email, biến môi trường, comment).
- **Quét secret:** không có `PAYOS_*` / `SUPABASE_SERVICE_ROLE_KEY` trong code client hay log.

### 13.3. Điều kiện nghiệm thu

- Tất cả P2-01…P2-40 đạt trên **staging** (không tính local).
- Typecheck + toàn bộ test Phase 1 + test Batch 2 mới đều PASS (P2-22: 0 test Phase 1 fail sau mỗi gói Batch 2).
- Build PASS, không lỗi.
- **P2-05 bắt buộc test bằng chuyển khoản thật giá trị nhỏ** (payOS không có sandbox) — chuyển thật số tiền nhỏ nhất payOS cho phép trên tenant thử riêng, sau đó đối soát/hoàn tay; user chốt cách test ở §16 quyết định 8.

---

## 14. Cấu hình & biến môi trường

| Biến | Giá trị / ghi chú |
|---|---|
| `BILLING_ENABLED` | `false` mặc định (§0.5). Bật `true` khi lên sóng Batch 2 |
| `PAYOS_CLIENT_ID` / `PAYOS_API_KEY` / `PAYOS_CHECKSUM_KEY` | Lấy từ dashboard payOS (my.payos.vn) sau khi đăng ký; server-only, không vào Git/chat |
| `SALES_CONTACT_EMAIL` / `SALES_CONTACT_PHONE` | Email + SĐT liên hệ gói Doanh nghiệp (§5.2) |
| `SALES_DOMAIN` | Host trang bán (§5.1) — chốt ở §16 |
| `CAPTCHA_PROVIDER` + key/secret theo nhà cung cấp | Chưa chốt nhà cung cấp (§16). Chưa chốt thì dùng rate limit (§12) |
| `CRON_SECRET` | Dùng chung cơ chế cron Phase 1 (đã có) |
| `NEXT_PUBLIC_GA4_MEASUREMENT_ID` | ID đo lường GA4 (dạng `G-…`) — trống thì tracking tắt (§5.5) |
| `GA4_API_SECRET` | API secret cho Measurement Protocol (server, gửi `payment_success`) — trống thì không gửi server-side |

- **Không lưu secret trong code, log, chat, Git.** Secret do user tự nhập qua Secure Vault / Vercel dashboard.
- **B2-0 xác nhận:** tài liệu payOS hiện hành (mức chuyển tối thiểu, định dạng `orderCode`, cách ký webhook), gói Vercel thực tế (cron 15 phút hay phải dùng cron-job.org), CAPTCHA (nếu dùng — §16 quyết định 7), GA4 ID (§16 quyết định 9).

---

## 15. Thứ tự xây (1 gói = 1 commit + typecheck + test + build + F.4)

- **B2-0 (đọc & chốt số, không code tính năng):** đọc repo — ghi số API `#` thật, số migration cuối, trạng thái file Phase 1 trong repo vào `DECISIONS-LOG.md`; **đếm lại số nhóm API + số đường dẫn + danh sách bảng thực tế** (đặc biệt `platform_settings`); xác nhận `maskPhone()`; xác nhận hành vi nhúng BẬT (BT-01/02); xác nhận cấu trúc menu Super Admin (nhóm 11 vừa 5 mục chính); xác nhận nơi lưu ngưỡng hoàn tiền + thông tin người bán + số ngày dùng thử (`trialDays`, §7.2); xác nhận bảng `event_tier_prices` cho 4 mức gói lẻ (§2.6); đối chiếu tài liệu payOS hiện hành (giới hạn mô tả, thời gian hết hạn link, cách ký webhook, mức chuyển tối thiểu để test P2-05, danh sách trạng thái) và ghi lại; xác nhận gói Vercel hỗ trợ cron 15 phút hay phải dùng cron-job.org; chốt nhà cung cấp CAPTCHA (§16). Đồng thời chốt bật/tắt GA4 (§16 quyết định 9) và xác nhận có gọi lại API payOS để đối chiếu trước khi kích hoạt không (§6.4 bước 6). B2-0 xong mới được code.
- **Gói a — Nền billing:** `BILLING_ENABLED` + `now()` giả + `plan-catalog` (`getEffectiveLimits`, `getBillingStatus`, `planDisplayName`) + `plan_prices` + migration backfill `MANUAL`. Test: P2-17 + quét tĩnh (không code nào đọc trực tiếp bảng mặc định).
- **Gói b — Trang bán + đăng ký thử + landing + tracking:** B2-01, B2-02, B2-03 + trang bán (§5, gồm nội dung landing §5.4) + `trial_signups` (+ `ipHash`, UTM) + email xác thực + sự kiện mẫu + chống lạm dụng trial (§12) + tracking client-side (§5.5 sự kiện 1–5) + luồng dùng thử đến check-in mẫu (§4.4) + seed `platform_settings.trialDays = 14` (mặc định, §7.2). Test: P2-01…P2-04, P2-21, P2-26, P2-27, P2-28 (phần client).
- **Gói c — Đơn + payOS + webhook + khuyến mãi:** B2-04, B2-05, B2-06, B2-17 + `orders` (+ UTM, `conversionSent`, `originalAmountVnd`, `discountAmountVnd`, `promoCodeId`, `kind`/`eventId`/`tier`/`validUntil` cho đơn EVENT §2.6) / `event_tier_prices` / `payments` / `payment_webhook_events` (+ `ignoredReason`) / `promo_codes` / `promo_redemptions` + `activateOrder` (+ kích hoạt đơn EVENT không đổi `tenants.plan`, §6.4) + mã đơn ngẫu nhiên (§6.1) + danh sách kiểm tra webhook (§6.4) + giao dịch đến muộn (§6.3) + mã khuyến mãi (§2.5) + biên nhận PDF (§8) + sự kiện `payment_success` server-side (§5.5). Test: P2-05…P2-10, P2-18, P2-23, P2-24, P2-28 (phần server), P2-29, P2-31, P2-32, P2-34.
- **Gói d — Quản lý + Super Admin nhóm 11 + cron:** B2-07…B2-16, B2-18…B2-23 + `subscriptions`/`unmatched_payments`/`tenant_feature_grants`/`system_email_logs`/`refunds` + bucket `refund-evidence` + máy trạng thái §3 + cổng tính năng §3.5 + cron 2 route + nội dung hướng dẫn xử lý sự cố (§5.3) + danh sách đăng ký thử kèm cờ bất thường (§12) + quản lý mã khuyến mãi (§7.5) + quy trình hoàn tiền (§7.6) + cài đặt số ngày dùng thử ở nhóm 11 (§7.2) + cấu hình 4 mức gói lẻ (giá/số khách/tên/bật-tắt) + gợi ý gói tiết kiệm (§2.6) + đối chiếu Phụ lục E (Request/Response) trước khi code từng API. Test: P2-11…P2-16, P2-19, P2-20, P2-25, P2-30, P2-33, P2-35, P2-36, P2-40 (phần API).
- **Gói e — Nghiệm thu:** chạy đủ P2-01…P2-40 trên staging (kể cả test payOS thật §13 P2-05) + chạy lại toàn bộ test Phase 1 (P2-22). FAIL ở gói nào thì DỪNG ở gói đó, không sang gói sau.
- Mỗi gói: code + test của chính gói đó + chạy lại toàn bộ test Phase 1. Không sửa spec để hợp code sai — lệch thì ghi `DECISIONS-LOG.md`.
- **Migration:** mỗi gói 1 migration có số nối tiếp sau migration cuối trong repo; migration backfill dữ liệu là file riêng, chạy lại nhiều lần vẫn cho kết quả như nhau (idempotent); không sửa migration cũ (§24 Phase 1).
- **Không bắt đầu gói a trước khi Phase 1 về 0 ★** (§0.1).
- **Không push GitHub** (user tự push bằng tay).

---

## 16. Quyết định còn mở (user chốt trước khi xây — tất cả đều CHƯA CHỐT)

| # | Quyết định | Ghi chú |
|---|---|---|
| 1 | **Giá + VAT** — chốt số giá 4 gói (49.000/99.000đ/tháng, 490.000/990.000đ/năm) + giá khởi tạo 4 mức gói lẻ theo sự kiện (Mini 49k/≤50, Nhỏ 99k/≤200, Vừa 199k/≤500, Lớn 399k/≤2.000 — §2.6) và xác nhận giá đã gồm VAT; chốt GRACE 7 ngày | Giá hiện tại là **ĐỀ XUẤT — CHƯA CHỐT** (§2.1, §2.6). **Giá gói lẻ không cố định** — Super Admin đổi được bất cứ lúc nào ở nhóm 11 (§7.2), nên giá khởi tạo chỉ là điểm xuất phát, không phải cam kết lâu dài |
| 2 | **Tên ngân hàng PI Group** (chỉ tên, không số tài khoản trong chat) — để hiện trên trang thanh toán | Số tài khoản chỉ nhập qua Secure Vault / Vercel |
| 3 | **Tên miền trang bán** (đề xuất `www.checkin.picity.vn`) | §5.1 |
| 4 | **CUSTOM có giới hạn mặc định không** hay "Liên hệ" (báo giá theo hợp đồng, không bán tự động) | §2.2 |
| 5 | **Giới hạn thử** — chốt 1 sự kiện OPEN / 100 đăng ký / 3 tài khoản / 0 custom domain | Hiện là **ĐỀ XUẤT — CHƯA CHỐT** (§2.2) |
| 6 | **Cách xuất hoá đơn VAT** — khách liên hệ kế toán (ngoài hệ thống) hay có quy trình khác | §8 — tích hợp HĐĐT ngoài Batch 2 |
| 7 | **Nhà cung cấp CAPTCHA** cho form đăng ký thử (§12) — chốt tên + biến môi trường. (CAPTCHA chỉ đặt ở form thử công khai, không đặt ở luồng đã đăng nhập.) | §12 — chống lạm dụng đăng ký thử |
| 8 | **Cách test payOS bằng chuyển khoản thật** — ai chuyển, chuyển bao nhiêu, chuyển vào tài khoản nào, hoàn lại thế nào | §13 P2-05 — payOS không có sandbox |
| 9 | **GA4 bật/tắt + ID** | §5.5 — không có ID thì không nhúng |
| 10 | **Video demo** — có quay không, ai quay, duyệt khi nào | §5.4 — video ≤ 2 phút, user duyệt |
| 11 | **Chiến dịch khuyến mãi mở bán** — mã nào, giảm bao nhiêu, bao nhiêu lượt, hiệu lực bao lâu | §2.5 — Super Admin tạo bằng console |
| 12 | **Ngưỡng hoàn tiền cần 2 người duyệt** — chốt 500.000đ hay số khác | §7.6 — hiện là **ĐỀ XUẤT, CHƯA CHỐT** |
| 13 | **Chỉ định Super Admin thứ 2** — ai duyệt hoàn tiền cùng (cần 2 người khi ≥ ngưỡng) | §7.6 |
| 14 | **Bảo trì vs trang bán/đăng ký thử** (thêm ở bản HOÀN CHỈNH) — giữ quy tắc §0.2 (form thử tuân theo bảo trì, trang bán vẫn hiện) hay đổi (ví dụ: trang bán cũng ẩn khi bảo trì, hoặc form thử vẫn mở khi bảo trì) | §0.2, §4.1 bước 9, §5.1 |
| 15 | **Hai bổ sung ở bản HOÀN CHỈNH** (thêm ở bản HOÀN CHỈNH) — có làm **email thông báo tiền giữ** (§6.3, test P2-31) và **đồng hồ đếm ngược trên trang checkout** (§6.1, test P2-32) không, hay bỏ 1 trong 2 | §6.1, §6.3, §13 P2-31/P2-32 |

---

## Phụ lục A. Mục chưa chốt — mặc định KHÔNG làm ở Batch 2

| Mục | Trạng thái | Lý do |
|---|---|---|
| **A.1 Gói lẻ theo sự kiện** (4 mức theo số khách — ĐỀ XUẤT, CHƯA CHỐT) | **ĐÃ LÀM ở bản cập nhật 2026-11-17, cập nhật 4 mức 2026-11-18 — là sản phẩm chính thức, xem §2.6** (Mini 49k/≤50, Nhỏ 99k/≤200, Vừa 199k/≤500, Lớn 399k/≤2.000) | Đơn mua 1 lần cho 1 sự kiện (không phải gói thứ 5, không đổi `tenants.plan`); là bậc 2 của thang giá trị; giá theo số khách, không tính từng khách |
| **A.2 Giới thiệu bạn bè (referral)** | Không làm, trừ khi user xác nhận riêng bằng văn bản | Người giới thiệu +1 tháng miễn phí, người được giới thiệu giảm 10% đơn đầu — nếu chốt, thêm bảng `referrals` + API B2-16 và quy tắc chống tự giới thiệu. Kênh tăng trưởng chưa kiểm chứng; funnel thử → trả tiền phải chạy trước |
| **Quét offline + đồng bộ** | Không làm ở Batch 2 (thuộc Batch 1) | Phức tạp cao (hàng đợi trên thiết bị, xung đột đồng bộ), rủi ro cao; fallback là danh sách in/PDF + nhập tay |
| **Tích hợp hoá đơn điện tử** | Không làm ở Batch 2 | Cần tích hợp nhà cung cấp HĐĐT + tuân thủ thuế; PI Group tự xuất (NĐ 254/2026) |
| **CMS cho landing** | Không làm ở Batch 2 (thuộc Phase 3) | Landing tĩnh §5.4 theo thiết kế; CMS là sản phẩm riêng (Phase 3) |
| **SEO/GEO nâng cao** | Không làm ở Batch 2 (thuộc Phase 3) | Phase 3 có phác thảo riêng; Batch 2 chỉ cần meta cơ bản |
| **Zalo / ZNS / OA / ZCA** | Không làm, không bao giờ đưa vào hệ này | Phase 1 email-only (F.2); không có kênh Zalo trong hệ check-in |
| **Tự động trừ tiền / lưu thẻ** | Không làm | Cần PCI + luồng gateway khác; user đã chốt "không tự động trừ tiền" (§1 mục 6) |
| **Gói miễn phí vĩnh viễn** | Không làm | 4 gói cố định (§0.3); dùng thử (mặc định 14 ngày) là lối vào miễn phí, không phải gói vĩnh viễn |
| **Đa tiền tệ / giá USD** | Không làm | payOS/VietQR là VNĐ; thị trường mục tiêu là ban tổ chức sự kiện Việt Nam |
| **Chat hỗ trợ trong app** | Không làm ở Batch 2 | Hỗ trợ qua email (Phase 1 §10.8 nhóm 8); chat realtime là hệ thống riêng, chưa cần ở Batch 2 |

## Phụ lục B. Sơ đồ luồng (thêm 2026-11-18 — Mermaid, xem bằng trình đọc Markdown hỗ trợ Mermaid; luồng chi tiết bằng chữ ở §4, §6, §7.6)

### B.1. Luồng đăng ký thử (§4.1)

```mermaid
flowchart TD
    A[Khách mở trang bán] --> B[Điền form: email, tên công ty, tên liên hệ, SĐT]
    B --> C[Tích 1 ô đồng ý Điều khoản sử dụng + Chính sách bảo mật - §4.3]
    C --> D[B2-02 tạo trial_signups PENDING + gửi email xác thực]
    D --> E{Email đã tồn tại?}
    E -->|Có| F[Trả thông báo chung, không tiết lộ]
    E -->|Chưa| G[Email xác thực gửi đi, token 24 giờ]
    G --> H[Khách bấm link trong email]
    H --> I{B2-03 kiểm tra token}
    I -->|Sai / hết hạn| J[Trang lỗi chung, không tiết lộ lý do]
    I -->|Đúng| K[Tạo Auth user + tenant TRIAL + sự kiện mẫu DRAFT]
    K --> L[Khách vào console, dùng ngay]
    G --> M[Quá 24 giờ chưa xác thực]
    M --> N[Token EXPIRED, khách bấm gửi lại email]
    N --> D
```

### B.2. Luồng tạo đơn + thanh toán (§6.2)

```mermaid
flowchart TD
    A[Khách đã đăng nhập] --> B{Loại đơn?}
    B -->|Gói tháng/năm| C[Chọn gói + chu kỳ tháng/năm]
    B -->|Gói lẻ| D[Chọn mức Mini/Nhỏ/Vừa/Lớn trên trang sự kiện]
    C --> E[Nhập mã khuyến mãi - tùy chọn, B2-17 kiểm tra]
    D --> E
    E --> F{Đã có đơn PENDING?}
    F -->|Có, còn hạn| G[Trả lại link thanh toán cũ]
    F -->|Không| H[B2-04 tạo orders PENDING, snapshot giá, expiredAt +15 phút]
    H --> I[Gọi payOS createPaymentLink]
    I --> J[Trả checkoutUrl + QR VietQR + đồng hồ 15 phút]
    J --> K[Khách quét QR, chuyển tiền]
    K --> L[Webhook payOS - xem B.3]
    L --> M{Đủ tiền?}
    M -->|Đủ| N[activateOrder: đơn PAID, email xác nhận + biên nhận PDF]
    M -->|Thiếu| O[PARTIALLY_PAID, chờ phần còn lại]
    M -->|Thừa| P[OVERPAID, phần thừa vào unmatched_payments]
    J --> Q[Hết 15 phút chưa trả]
    Q --> R[Đơn EXPIRED, khách tạo đơn mới]
```

### B.3. Luồng webhook payOS (§6.4)

```mermaid
flowchart TD
    A[payOS gửi webhook] --> B[B2-06 nhận, ghi payment_webhook_events]
    B --> C{Xác thực checksum?}
    C -->|Sai| D[Trả 400, không xử lý]
    C -->|Đúng| E{payosRef đã xử lý rồi?}
    E -->|Rồi| F[Trả 200, bỏ qua - idempotent]
    E -->|Chưa| G[Tìm đơn theo orderCode]
    G --> H{Tìm thấy đơn?}
    H -->|Không| I[ignoredReason UNKNOWN_ORDER, vào unmatched_payments]
    H -->|Có| J{Trạng thái đơn?}
    J -->|Đã PAID| K[ignoredReason ORDER_ALREADY_PAID, trả 200]
    J -->|EXPIRED| L[ignoredReason ORDER_EXPIRED, vào unmatched_payments]
    J -->|CANCELLED| M[ignoredReason ORDER_CANCELLED, vào unmatched_payments]
    J -->|PENDING / PARTIALLY_PAID| N[So sánh số tiền]
    N --> O{Đủ tiền?}
    O -->|Đủ| P[activateOrder: PAID, ghi payments, gửi payment_success]
    O -->|Thiếu| Q[Ghi payments PARTIAL, đơn PARTIALLY_PAID]
    O -->|Thừa| R[Ghi payments, phần thừa vào unmatched_payments]
    P --> S[Trả 200 cho payOS]
    Q --> S
    R --> S
    I --> S
    K --> S
    L --> S
    M --> S
```

### B.4. Luồng hoàn tiền (§7.6)

```mermaid
flowchart TD
    A[Super Admin tạo yêu cầu hoàn: lý do bắt buộc] --> B[refunds REQUESTED]
    B --> C{Số tiền >= 500.000đ?}
    C -->|Không| D[1 Super Admin phê duyệt được]
    C -->|Có| E[Cần 2 người phê duyệt, người tạo KHÔNG được tự phê duyệt]
    D --> F{Quyết định?}
    E --> F
    F -->|Từ chối| G[REJECTED, ghi lý do bắt buộc, kết thúc]
    F -->|Phê duyệt| H[APPROVED]
    H --> I[Hoàn tiền qua ngân hàng]
    I --> J[Nhập refundRef + bằng chứng - bắt buộc]
    J --> K[refunds COMPLETED, audit]
```

## Phụ lục C. Sơ đồ dữ liệu — ERD (thêm 2026-11-18 — Mermaid; bảng chi tiết ở §9.1; `tenants` và `events` là bảng Phase 1, chỉ vẽ để thấy quan hệ; bảng `referrals` KHÔNG tạo ở Batch 2)

```mermaid
erDiagram
    tenants ||--o{ orders : "đặt"
    tenants ||--o{ subscriptions : "có kỳ"
    tenants ||--o{ promo_redemptions : "dùng mã"
    tenants ||--o{ tenant_feature_grants : "được cấp"
    tenants ||--o{ trial_signups : "xác thực thành"
    events ||--o{ orders : "được mua lẻ"
    promo_codes ||--o{ orders : "áp vào"
    promo_codes ||--o{ promo_redemptions : "được dùng"
    orders ||--o{ payments : "được trả"
    orders ||--o{ payment_webhook_events : "nhận webhook"
    orders ||--o{ refunds : "được hoàn"
    orders ||--o{ subscriptions : "tạo kỳ"
    unmatched_payments ||--o{ refunds : "được hoàn"

    tenants {
        uuid id PK
        string plan
        timestamptz planExpiresAt
        string registrationSource
    }
    events {
        uuid id PK
        uuid tenantId FK
        string slug
        timestamptz eventDate
    }
    plan_prices {
        string plan PK
        string cycle PK
        int priceVnd
        boolean isActive
    }
    event_tier_prices {
        string tier PK
        string displayName
        int priceVnd
        int guestCap
        boolean isActive
    }
    trial_signups {
        uuid id PK
        string email
        string token
        string status
        uuid tenantId FK "nullable"
    }
    orders {
        uuid id PK
        uuid tenantId FK
        string kind
        uuid eventId FK "nullable"
        string tier "nullable"
        timestamptz validUntil "nullable"
        bigint payosOrderCode
        string orderDisplayCode
        string plan "nullable"
        string cycle "nullable"
        int amountVnd
        int paidAmount
        string status
        timestamptz expiredAt
        uuid promoCodeId FK "nullable"
    }
    payments {
        uuid id PK
        uuid orderId FK
        int amountVnd
        string bankRef "unique"
        string kind
    }
    payment_webhook_events {
        uuid id PK
        string payosRef "unique"
        uuid orderId FK "nullable"
        string ignoredReason "nullable"
    }
    subscriptions {
        uuid id PK
        uuid tenantId FK
        uuid orderId FK
        string plan
        string cycle
        string status
    }
    promo_codes {
        uuid id PK
        string code "unique"
        string discountType
        int discountValue
        string appliesToPlan
        boolean isActive
    }
    promo_redemptions {
        uuid id PK
        uuid promoCodeId FK
        uuid tenantId FK
        uuid orderId FK
        int discountAmountVnd
    }
    unmatched_payments {
        uuid id PK
        int amountVnd
        string bankRef
        string status
    }
    tenant_feature_grants {
        uuid id PK
        uuid tenantId FK
        string feature
    }
    system_email_logs {
        uuid id PK
        string template
        string toEmail
        string status
        string idempotencyKey "unique"
    }
    refunds {
        uuid id PK
        uuid orderId FK "nullable"
        uuid unmatchedPaymentId FK "nullable"
        int amountVnd
        string status
        string refundRef "nullable"
    }
```

- **Quan hệ chính:** 1 tenant có nhiều đơn (`orders`); 1 đơn có nhiều lần trả (`payments`, vì trả thiếu nhiều lần); 1 đơn tạo 1 kỳ (`subscriptions`) khi là đơn gói tháng; 1 đơn EVENT bao phủ đúng 1 sự kiện (`eventId`).
- **Không có FK trực tiếp tới `tenants` ở:** `plan_prices`, `event_tier_prices`, `promo_codes`, `unmatched_payments`, `payment_webhook_events`, `system_email_logs` — các bảng này là dữ liệu hệ thống/chung, không thuộc tenant nào (ngoại lệ §17.3).
- **`refunds`:** đúng 1 trong 2 `orderId` / `unmatchedPaymentId` phải có (hoàn cho đơn hoặc hoàn cho giao dịch chưa khớp).

## Phụ lục D. Wireframe (thêm 2026-11-18 — ASCII, chỉ bố cục + nội dung, không phải thiết kế cuối; màu/font theo design system Phase 1 §18.2: Navy #0A2969, Cyan #00D2D3, Amber #E8A33D)

### D.1. Trang bán (desktop 1440px — nội dung §5.2; mobile xếp dọc theo thứ tự từ trên xuống)

```
+----------------------------------------------------------------------------------+
| [LOGO PICITY]   Sản phẩm   Bảng giá   Câu hỏi thường gặp        [Đăng nhập] [Dùng thử miễn phí] |
+----------------------------------------------------------------------------------+
|                                                                                  |
|   CHECK-IN SỰ KIỆN CHUYÊN NGHIỆP — KHÔNG CẦN GIẤY TỜ, KHÔNG XẾP HÀNG              |
|   Đăng ký online, quét QR tại cổng, tên hiện ngay trên màn chào.                   |
|   [ Dùng thử miễn phí 14 ngày ]   [ Xem bảng giá ]                                |
|                                                                                  |
+----------------------------------------------------------------------------------+
|  CÁCH HOẠT ĐỘNG (3 bước)                                                          |
|  [1. Tạo sự kiện]      [2. Khách đăng ký]      [3. Quét QR check-in]              |
+----------------------------------------------------------------------------------+
|  BẢNG GIÁ (lấy từ B2-01, không hard-code)                                          |
|  +------------------+  +------------------+  +------------------+                 |
|  | DÙNG THỬ         |  | CƠ BẢN           |  | NÂNG CAO  ★ Phổ biến nhất |             |
|  | Miễn phí 14 ngày |  | 49.000đ/tháng    |  | 99.000đ/tháng    |             |
|  | 1 sự kiện OPEN   |  | 5 sự kiện OPEN   |  | 20 sự kiện OPEN  |             |
|  | 100 đăng ký      |  | 2.000 đk/sự kiện |  | 10.000 đk/sự kiện|             |
|  | [Dùng thử ngay]  |  | [Chọn Cơ bản]    |  | [Chọn Nâng cao]  |             |
|  +------------------+  +------------------+  +------------------+                 |
|  Doanh nghiệp (trên 20 sự kiện/tháng): [ Liên hệ ]                                |
+----------------------------------------------------------------------------------+
|  CHỈ CẦN 1 SỰ KIỆN? — Gói lẻ theo số khách (§2.6)                                  |
|  [Mini ≤50 khách — 49.000đ] [Nhỏ ≤200 — 99.000đ] [Vừa ≤500 — 199.000đ] [Lớn ≤2.000 — 399.000đ] |
|  Sự kiện càng lớn, giá mỗi khách càng rẻ (Mini ~1.000đ/khách, Lớn ~200đ/khách).    |
|  [ Mua lẻ cho 1 sự kiện ]  → đăng ký thử (chưa có TK) / trang tạo sự kiện (đã đăng nhập) |
+----------------------------------------------------------------------------------+
|  GIAO DIỆN THẬT (≥4 ảnh chụp staging, cấm mockup/stock) | VIDEO DEMO ≤2 phút, không lời    |
+----------------------------------------------------------------------------------+
|  CÂU HỎI THƯỜNG GẶP (5–7 câu, trả lời ngắn)                                         |
+----------------------------------------------------------------------------------+
|  Không tự động trừ tiền, không lưu thẻ. Gia hạn là khách chủ động tạo đơn mới.     |
|  [LOGO] © PI Group — Điều khoản | Chính sách bảo mật | Liên hệ hỗ trợ                  |
+----------------------------------------------------------------------------------+
```

### D.2. Mua gói lẻ trên trang sự kiện (console tenant — nội dung §2.6, §6.2)

```
+----------------------------------------------------------------------------------+
| [Sidebar: Tổng quan | Sự kiện | Khách | Vé | Cài đặt]    [Tên tenant] [Gói: Dùng thử — còn 9 ngày] |
+----------------------------------------------------------------------------------+
|  SỰ KIỆN: [MẪU] Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park                     |
|  10/12/2026 09:00 — White Palace | Trạng thái: OPEN | Đã đăng ký: 18 / 200            |
+----------------------------------------------------------------------------------+
|  GÓI CỦA SỰ KIỆN NÀY                                                               |
|  ⚠ Sự kiện này chưa được bao phủ bởi gói tháng của bạn (Dùng thử đã hết 1 sự kiện OPEN). |
|  Chọn mức theo số khách dự kiến:                                                   |
|                                                                                  |
|  ( ) Mini — 49.000đ — ≤50 khách — cho workshop, khai trương nhỏ                    |
|  (•) Nhỏ — 99.000đ — ≤200 khách — cho tham quan nhà mẫu, mở bán nhỏ               |
|  ( ) Vừa — 199.000đ — ≤500 khách — cho lễ mở bán tiêu chuẩn                        |
|  ( ) Lớn — 399.000đ — ≤2.000 khách — cho lễ mở bán lớn                             |
|                                                                                  |
|  [ Mua gói cho sự kiện này — 99.000đ ]                                             |
|  Gói có hiệu lực 30 ngày kể từ lúc mua (ví dụ mua 18/11/2026 thì tới 18/12/2026).  |
|  Hoàn tiền 7 ngày nếu sự kiện chưa diễn ra và chưa có lượt check-in nào.           |
+----------------------------------------------------------------------------------+
|  (Sau khi mua) Gói Nhỏ — hiệu lực tới 18/12/2026. Đã đăng ký 18/200 khách.          |
|  [ Nâng lên Vừa — trả thêm 100.000đ ]  (hiện khi sắp đủ 200 khách)                  |
+----------------------------------------------------------------------------------+
```

### D.3. Super Admin nhóm 11 "Bán hàng & Thu tiền" (nội dung §7 — tối đa 5 mục menu, §18.17)

```
+----------------------------------------------------------------------------------+
| [Sidebar Super Admin: Tổng quan | Tenant | Bán hàng | Hỗ trợ | Cài đặt]  [Chuông ①] [Avatar] |
+----------------------------------------------------------------------------------+
|  BÁN HÀNG & THU TIỀN                                                               |
|  [Trong mục "Bán hàng" — Tab: Gói & giá | Đơn hàng | Mã khuyến mãi | Hoàn tiền | Đăng ký thử] |
+----------------------------------------------------------------------------------+
|  TAB "GÓI & GIÁ" (§7.2)                                                            |
|  Số ngày dùng thử: [ 14 ngày ▾ ] (chọn nhanh 1/7/10/14/30 hoặc nhập 1–30)           |
|  Giá gói tháng:                                                                    |
|  | Gói      | Tháng    | Năm      | [Sửa] |                                              |
|  | Cơ bản   | 49.000đ  | 490.000đ |       |                                              |
|  | Nâng cao | 99.000đ  | 990.000đ |       |                                              |
|  Giá gói lẻ theo sự kiện (§2.6):                                                   |
|  | Mức  | Tên hiển thị | Giá      | Số khách tối đa | Bật | [Sửa] |                  |
|  | MINI | Mini         | 49.000đ  | ≤50             | ✓   |       |                  |
|  | SMALL| Nhỏ          | 99.000đ  | ≤200            | ✓   |       |                  |
|  | MEDIUM| Vừa         | 199.000đ | ≤500            | ✓   |       |                  |
|  | LARGE| Lớn          | 399.000đ | ≤2.000          | ✓   |       |                  |
|  Ngưỡng hoàn tiền cần 2 người phê duyệt: [ 500.000đ ]                              |
+----------------------------------------------------------------------------------+
|  TAB "ĐƠN HÀNG" (§7.3)                                                             |
|  [Lọc: Trạng thái ▾] [Loại: Tất cả/Gói tháng/Gói lẻ ▾] [Tenant ▾] [Từ ngày – Đến ngày] |
|  | Mã đơn         | Tenant   | Loại     | Gói/Mức | Số tiền   | Trạng thái | Ngày tạo |   |
|  | PICITY-20261118-0001 | Cty A | Gói tháng| Nâng cao| 99.000đ   | PAID       | 18/11    |   |
|  | PICITY-20261118-0002 | Cty B | Gói lẻ   | Nhỏ     | 99.000đ   | PENDING    | 18/11    |   |
|  Tổng doanh thu tháng: Xđ | Chờ xử lý: N giao dịch chưa khớp | N yêu cầu hoàn chờ duyệt          |
+----------------------------------------------------------------------------------+
```

## Phụ lục E. API — Request/Response chi tiết (thêm 2026-11-18 — mọi API tuân thủ §10: xác thực Supabase Auth, RLS, audit, không tin `tenantId` từ client; lỗi dùng mã thống nhất + thông báo tiếng Việt; không trả mã plan ra giao diện người mua)

**Quy ước chung:** mọi response lỗi có dạng `{ "error": { "code": "MÃ_LỖI", "message": "Thông báo tiếng Việt cho người dùng" } }`. `401` = chưa đăng nhập; `403` = không có quyền (`PLAN_FEATURE_LOCKED` khi gói không có quyền, `PLAN_EVENT_LIMIT` khi hết hạn mức); `404` = không tìm thấy; `422` = dữ liệu không hợp lệ / vi phạm quy tắc nghiệp vụ.

### E.1. B2-01 `GET /api/public/pricing` (công khai)

- Request: không body, không query.
- Response 200:
```json
{
  "plans": [
    { "name": "Cơ bản", "monthlyVnd": 49000, "yearlyVnd": 490000,
      "maxOpenEvents": 5, "maxRegsPerEvent": 2000, "maxAccounts": 10, "maxCustomDomains": 0 },
    { "name": "Nâng cao", "monthlyVnd": 99000, "yearlyVnd": 990000,
      "maxOpenEvents": 20, "maxRegsPerEvent": 10000, "maxAccounts": 50, "maxCustomDomains": 2 }
  ],
  "trialDays": 14,
  "trial": { "name": "Dùng thử", "maxOpenEvents": 1, "maxRegsPerEvent": 100, "maxAccounts": 3, "maxCustomDomains": 0 },
  "enterprise": { "name": "Doanh nghiệp", "contactEmail": "…", "contactPhone": "…" },
  "eventTiers": [
    { "tier": "MINI", "displayName": "Mini", "priceVnd": 49000, "guestCap": 50 },
    { "tier": "SMALL", "displayName": "Nhỏ", "priceVnd": 99000, "guestCap": 200 },
    { "tier": "MEDIUM", "displayName": "Vừa", "priceVnd": 199000, "guestCap": 500 },
    { "tier": "LARGE", "displayName": "Lớn", "priceVnd": 399000, "guestCap": 2000 }
  ]
}
```
Chỉ trả tên bán + mức đang `isActive`; không trả mã plan (`STANDARD`/`PREMIUM`). `enterprise.contactEmail`/`contactPhone` lấy từ `SALES_CONTACT_EMAIL`/`SALES_CONTACT_PHONE` (§14); giá gói lẻ + hạn mức thử là ĐỀ XUẤT, CHƯA CHỐT (§2.1, §2.2).

### E.2. B2-02 `POST /api/public/trial-signup` (công khai, rate limit + CAPTCHA §12)

- Request:
```json
{ "email": "a@cty.vn", "companyName": "Cty A", "contactName": "Nguyễn Văn A",
  "phone": "0912345678", "consentAccepted": true,
  "captchaToken": "…", "utmSource": "facebook", "utmMedium": "cpc", "utmCampaign": "launch" }
```
`email`, `companyName`, `contactName`, `phone`, `consentAccepted` (1 ô đồng ý duy nhất, §4.3) bắt buộc; `captchaToken` bắt buộc khi đã chốt nhà cung cấp CAPTCHA (§12, §16 quyết định 7), chưa chốt thì không gửi; UTM nullable.
- Response 200 (luôn giống nhau dù email đã tồn tại — không tiết lộ): `{ "message": "Nếu email hợp lệ, bạn sẽ nhận được email xác thực trong vài phút." }`
- Response 422: `{ "error": { "code": "VALIDATION_ERROR", "message": "Vui lòng điền đủ thông tin và đồng ý Điều khoản + Chính sách." } }`
- Response 429: rate limit (§12).

### E.3. B2-03 `GET /api/public/trial-verify?token=…` (công khai)

- Request: query `token` (bắt buộc).
- Response 200 (token đúng): tạo Auth user + tenant TRIAL + sự kiện mẫu DRAFT → chuyển tới trang đặt mật khẩu / console. Body: `{ "tenantId": "…", "planExpiresAt": "2026-12-02T00:00:00Z" }` (`planExpiresAt` = now + `trialDays` hiện hành).
- Response 400 (token sai/hết hạn): trang lỗi chung, không tiết lộ lý do.

### E.4. B2-04 `POST /api/billing/orders` (tenant đã đăng nhập)

- Request (gói tháng/năm):
```json
{ "kind": "SUBSCRIPTION", "plan": "STANDARD", "cycle": "MONTHLY", "promoCode": "CHAOMUNG50" }
```
- Request (gói lẻ):
```json
{ "kind": "EVENT", "eventId": "uuid-của-sự-kiện", "tier": "SMALL", "promoCode": "CHAOMUNG50" }
```
`promoCode` tùy chọn. `plan`/`cycle` chỉ cho SUBSCRIPTION; `eventId`/`tier` chỉ cho EVENT.
- Response 200:
```json
{ "orderId": "…", "orderDisplayCode": "PICITY-20261118-0001", "amountVnd": 99000,
  "checkoutUrl": "https://pay.payos.vn/…", "qrCode": "…", "expiredAt": "2026-11-18T09:15:00Z" }
```
Nếu đã có đơn PENDING còn hạn thì trả lại link cũ (không tạo đơn mới).
- Response 422: `ORDER_EVENT_COVERED` (sự kiện đã được gói bao phủ), `ORDER_EVENT_PAST` (sự kiện đã diễn ra), mã khuyến mãi không hợp lệ (lý do rõ ràng từ B2-17 — mã `PROMO_*` §2.5). Mã hạ gói `PLAN_DOWNGRADE_BLOCKED` chỉ dùng ở B2-09 (§7.4), không dùng ở đây.
- Response 200 (đơn 0đ sau giảm — `PROMO_FREE`): `{ "orderId": "…", "status": "PAID", "message": "Đơn đã kích hoạt." }` — không gọi payOS.

### E.5. B2-05 `GET /api/billing/orders/[id]` (tenant sở hữu đơn)

- Response 200:
```json
{ "orderId": "…", "orderDisplayCode": "PICITY-20261118-0001", "kind": "EVENT",
  "tier": "SMALL", "eventId": "…", "eventName": "Lễ Ra Mắt…",
  "validUntil": "2026-12-18T00:00:00Z", "amountVnd": 99000, "paidAmount": 99000,
  "status": "PAID", "checkoutUrl": null, "receiptUrl": "/api/billing/receipts/…" }
```
`checkoutUrl` chỉ có khi đơn PENDING còn hạn; `receiptUrl` chỉ khi đã PAID/PAID_MANUAL.
- Response 403: không phải đơn của tenant. Response 404: không tìm thấy đơn.

### E.6. B2-06 `POST /api/webhooks/payos` (không Auth — checksum payOS §6.4)

- Request: body JSON từ payOS (theo tài liệu payOS hiện hành, B2-0 đối chiếu): `{ "code": "00", "data": { "orderCode": 123456789, "amount": 99000, "reference": "…" } , "signature": "…" }`.
- Response 200 (mọi trường hợp đã xử lý hoặc đã biết — kể cả đơn đã PAID, đơn hết hạn): `{ "success": true }`. Luôn trả 200 sau khi ghi `payment_webhook_events` để payOS không gửi lại vô hạn; chỉ trả 400 khi checksum sai.
- Ghi `payment_webhook_events` cho mọi webhook nhận được (kể cả bị bỏ qua, kèm `ignoredReason`).

### E.7. B2-07 `GET /api/billing/subscription` (tenant đã đăng nhập)

- Response 200:
```json
{ "planName": "Nâng cao", "status": "ACTIVE", "planExpiresAt": "2026-12-18T00:00:00Z",
  "limits": { "maxOpenEvents": 20, "usedOpenEvents": 3, "maxRegsPerEvent": 10000, "maxAccounts": 50, "usedAccounts": 4 },
  "history": [ { "plan": "Nâng cao", "cycle": "MONTHLY", "startedAt": "…", "expiresAt": "…", "status": "ACTIVE" } ] }
```
`status` ∈ `TRIAL`/`ACTIVE`/`GRACE`/`LOCKED` (suy ra từ `planExpiresAt`, §3.1). `planName` là tên bán, không phải mã plan.

### E.8. B2-08 `POST /api/billing/cancel` + `POST /api/billing/resume` (tenant đã đăng nhập)

- Request cancel: `{ "reason": "Tạm ngưng 1 tháng" }` (tùy chọn). Huỷ ở cuối kỳ — gói vẫn dùng tới hết kỳ (§3.2).
- Request resume: `{}`. Chỉ được mở lại trước khi hết kỳ.
- Response 200: `{ "status": "ACTIVE", "planExpiresAt": "…" }` (sau resume) hoặc xác nhận đã ghi ý định huỷ ở cuối kỳ (sau cancel). Tên trường/cột lưu ý định huỷ do B2-0 quyết định (§7.4, mục mở cho B2-0) — ví dụ `cancelAtPeriodEnd`, chưa chốt cứng ở đây.
- Response 422: đã hết kỳ, không mở lại được.

### E.9. B2-09 `POST /api/billing/change-plan` (tenant đã đăng nhập)

- Request: `{ "plan": "PREMIUM", "cycle": "YEARLY" }` (mã plan ở request nội bộ là được — chỉ giao diện người mua mới cấm hiện mã; response trả tên bán).
- Nâng cấp ngay: tạo đơn mới (§6) → Response 200 như B2-04 (trả `checkoutUrl`).
- Hạ gói cuối kỳ: Response 200 `{ "effectiveAt": "cuối kỳ hiện tại", "planName": "Cơ bản" }`.
- Response 422 (`PLAN_DOWNGRADE_BLOCKED`, §7.4): hạ xuống gói không đủ hạn mức đang dùng (ví dụ đang OPEN 8 sự kiện mà hạ xuống Cơ bản chỉ cho 5) — kèm phương án: giữ sự kiện đang OPEN chạy tới hết, không mở thêm.

### E.10. B2-10 `GET /api/billing/receipts/[orderId]` (tenant sở hữu đơn)

- Response 200: file PDF biên nhận (§8). Chỉ khi đơn đã `PAID`/`PAID_MANUAL`.
- Response 403/404: không phải đơn của tenant / đơn chưa trả.

### E.11. B2-11 `GET /api/super/billing/orders` (Super Admin nhóm 11)

- Request query: `?status=PAID&kind=EVENT&tenantId=…&from=2026-11-01&to=2026-11-30&page=1&limit=20`.
- Response 200:
```json
{ "orders": [ { "orderId": "…", "orderDisplayCode": "…", "tenantName": "Cty A",
    "kind": "EVENT", "tier": "SMALL", "eventName": "…", "validUntil": "…",
    "amountVnd": 99000, "status": "PAID", "createdAt": "…" } ],
  "total": 128, "page": 1, "summary": { "revenueVnd": 12500000, "pendingCount": 3 } }
```

### E.12. B2-12 `POST /api/super/billing/orders/[id]/confirm-manual` (Super Admin nhóm 11)

- Request: `{ "bankRef": "FT263456789", "amountVnd": 99000, "transferredAt": "2026-11-18T08:30:00Z" }` (cả 3 bắt buộc — mã tham chiếu NH + số tiền + ngày giờ chuyển, §6.5).
- Response 200: `{ "orderId": "…", "status": "PAID_MANUAL" }` (chạy `activateOrder`, audit).
- Response 422: đơn không ở trạng thái PENDING/PARTIALLY_PAID; `bankRef` đã dùng rồi (chống trùng).

### E.13. B2-13 `POST /api/cron/billing-transitions` (header `CRON_SECRET`)

- Request: không body. Chạy chuyển trạng thái (§9.2 route 1): TRIAL/ACTIVE hết hạn → GRACE → LOCKED; gửi nhắc hết hạn.
- Response 200: `{ "transitioned": 5, "reminded": 12 }`.

### E.14. B2-14 `POST /api/cron/billing-reminders` (header `CRON_SECRET`)

- Request: không body. Chạy nhắc thử/gia hạn (§9.2 route 2): nhắc thử ngày 10/13/14, nhắc hết hạn gói trả phí 7/1 ngày trước hạn, nhắc GRACE ngày 0/5/7.
- Response 200: `{ "sent": 8, "failed": 0 }`.

### E.15. B2-15 `POST /api/super/billing/unmatched/[id]/resolve` (Super Admin nhóm 11)

- Request: `{ "action": "APPLY_TO_NEW_ORDER", "tenantId": "…" }` (hệ tạo đơn mới cho tenant theo §7.3 — không truyền `orderId` của đơn cũ) hoặc `{ "action": "MARK_REFUNDED" }` (đánh dấu hoàn trả tay, đi tiếp quy trình hoàn tiền §7.6).
- Response 200: `{ "status": "RESOLVED_APPLIED" }` hoặc `{ "status": "RESOLVED_REFUNDED" }` (audit). Không có API xoá giao dịch khỏi hàng đợi.

### E.16. B2-16 (referral) — chỉ khi chốt Phụ lục A. Không code ở Batch 2.

### E.17. B2-17 `POST /api/billing/promo-validate` (tenant đã đăng nhập)

- Request: `{ "code": "CHAOMUNG50", "plan": "PREMIUM", "cycle": "MONTHLY" }` hoặc `{ "code": "CHAOMUNG50", "kind": "EVENT", "tier": "SMALL" }`.
- Response 200: `{ "valid": true, "discountVnd": 49500, "finalVnd": 49500 }`.
- Response 422 (mã không hợp lệ — lỗi theo §2.5/§7.5, không trả 200 `valid:false`): `{ "error": { "code": "PROMO_EXPIRED", "message": "Mã đã hết hạn" } }` — các mã: `PROMO_NOT_FOUND` / `PROMO_EXPIRED` / `PROMO_EXHAUSTED` / `PROMO_NOT_APPLICABLE`.
- Response 200 (đơn 0đ): `{ "valid": true, "discountVnd": 99000, "finalVnd": 0 }` → tạo đơn kích hoạt ngay qua `PROMO_FREE` (§2.5).

### E.18. B2-18 `GET/POST /api/super/billing/promo-codes` (Super Admin nhóm 11)

- GET query: `?isActive=true&page=1`. Response 200: danh sách mã + số lượt đã dùng.
- POST Request: `{ "code": "CHAOMUNG50", "discountType": "PERCENT", "discountValue": 50, "appliesToPlan": "ALL", "appliesToCycle": "ALL", "validFrom": "2026-11-18", "validTo": "2026-12-31", "maxUses": 100, "maxUsesPerTenant": 1, "note": "Khai trương" }`.
- Response 201: `{ "promoCodeId": "…" }`. Response 422: mã đã tồn tại / giá trị giảm không hợp lệ (% 1–99).

### E.19. B2-19 `GET/PATCH /api/super/billing/promo-codes/[id]` (Super Admin nhóm 11)

- GET Response 200: chi tiết mã + số lượt đã dùng.
- PATCH Request: `{ "isActive": false }` hoặc sửa `validTo` (theo quy tắc khoá §2.5: mã đã có ≥ 1 lượt dùng thì chỉ được sửa `validTo` và `isActive` — không sửa `code`/`discountType`/`discountValue`/`appliesToPlan`/`appliesToCycle`/`maxUses`; muốn đổi mức giảm thì tạo mã mới, tắt mã cũ).
- Response 200: `{ "promoCodeId": "…", "isActive": false }`.

### E.20. B2-20 `POST /api/super/billing/refunds` (Super Admin nhóm 11)

- Request: `{ "orderId": "…", "amountVnd": 99000, "reason": "Sự kiện huỷ vì mưa bão" }` (hoặc `unmatchedPaymentId` thay cho `orderId` — đúng 1 trong 2).
- Response 201: `{ "refundId": "…", "status": "REQUESTED" }`.
- Response 422: đơn chưa PAID; số tiền vượt số đã trả; thiếu lý do.

### E.21. B2-21 `POST /api/super/billing/refunds/[id]/decision` (Super Admin nhóm 11)

- Request: `{ "action": "APPROVED" }` hoặc `{ "action": "REJECTED", "reason": "Sự kiện đã diễn ra, không đủ điều kiện hoàn" }` (lý do bắt buộc khi từ chối).
- Response 200: `{ "refundId": "…", "status": "APPROVED" }`.
- Response 422: người tạo yêu cầu tự phê duyệt hoàn tiền ≥500.000đ (chặn tự phê duyệt §7.6); yêu cầu không ở trạng thái REQUESTED.

### E.22. B2-22 `POST /api/super/billing/refunds/[id]/complete` (Super Admin nhóm 11)

- Request (multipart/form-data — có file bằng chứng): `{ "refundRef": "FT263456789", "completedAt": "2026-11-18T09:00:00Z", "evidence": <file> }` (cả 3 bắt buộc theo §7.6 bước 3: mã tham chiếu hoàn tiền + thời gian hoàn + bằng chứng).
- Response 200: `{ "refundId": "…", "status": "COMPLETED", "completedAt": "…" }`.
- Response 422: thiếu `refundRef`, `completedAt` hoặc file bằng chứng; yêu cầu không ở trạng thái APPROVED.

### E.23. B2-23 `GET /api/super/billing/refunds` (Super Admin nhóm 11)

- Request query: `?status=REQUESTED&orderId=…&page=1&limit=20`.
- Response 200: danh sách yêu cầu hoàn + chi tiết lịch sử (người yêu cầu/phê duyệt/hoàn tất + thời gian + mã tham chiếu + link bằng chứng).

---

*Hết spec Phase 2 Batch 2 — Bán SaaS (HOÀN CHỈNH). File này + spec Phase 1 v3 là đủ để xây. Mọi lệch khỏi spec ghi vào `DECISIONS-LOG.md` trong repo.*
