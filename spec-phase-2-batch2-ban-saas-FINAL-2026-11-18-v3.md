# SPEC PHASE 2 — BATCH 2: BÁN SAAS (FINAL — 2026-11-18 v2 → v3 đồng bộ email 2026-11-19)

> Ngày: 2026-11-18 (v2); **cập nhật đồng bộ email v3: 2026-11-19** *(theo `cap-nhat-dong-bo-email-phase1-phase2.md` §E — không đổi số thứ tự mục, số API hay tên bảng/cột đã có; chi tiết cuối file ở `Nhật ký sửa 2026-11-19`)*. **File này là spec Phase 2 FINAL dùng để xây. Nó thay thế file FINAL v2 (`spec-phase-2-batch2-ban-saas-FINAL-2026-11-18-v2.md`, 1.406 dòng), file FINAL v1 (`spec-phase-2-batch2-ban-saas-FINAL-2026-11-18.md`, 1.305 dòng), file HOÀN CHỈNH (1.295 dòng) và file FINAL cũ (541 dòng) — các file cũ giữ lại để đối chiếu, không dùng để xây.**
> - Nguồn sự thật: **Phase 1** (`spec-phase-1-website-check-in.md` — bản v3 đồng bộ email 2026-11-19, **API nhóm #1–#58 + endpoint bổ sung đồng bộ email, 30 bảng**) + file này. Chỗ nào file này ghi **"GHI ĐÈ Phase 1 §x"** thì file này thắng; mọi chỗ khác Phase 1 thắng. Số đường dẫn API thực tế trong repo do B2-0 đếm lại (xem §0.2), không ghi cứng ở đây.
> - Cách làm: **1 gói = 1 commit = code + test của chính gói đó + chạy lại toàn bộ test Phase 1**. Gói FAIL thì DỪNG, không sang gói sau (§15).
> - **Phase 1 đã xong (user tuyên bố 2026-11-18):** điều kiện cứng cũ "Phase 1 về 0 ★ mới được xây Batch 2" đã được user ghi đè (§0.1). **Xây Batch 2 ngay**; các mục Phase 1 còn mở mang theo ở §0.1 (không chặn xây).
> - Mọi số chưa chốt đều ghi rõ **"ĐỀ XUẤT — CHƯA CHỐT"** tại chỗ (giá §2.1, ngưỡng hoàn tiền §7.6). Không được trình bày số đề xuất như số đã chốt. Giá và số khách trong bảng 6 bậc (§2.1, §2.2) là theo thiết kế user chốt ngày 2026-11-18; giá trị lưu trong cấu hình Super Admin, Super Admin đổi được.
> - `DECISIONS-LOG.md` trong repo là nơi ghi mọi số thực tế xác nhận ở B2-0 và mọi lệch khỏi spec này.

---

## 0. Thực tế Phase 1 & tiền điều kiện (đã xác minh staging 17/11/2026)

### 0.1. Phase 1 đã xong — bắt đầu xây Batch 2 (điều kiện cũ đã ghi đè)

- **User tuyên bố ngày 2026-11-18: "tôi xong phase 1 rồi, bây giờ đến phase 2".** Điều này **ghi đè** điều kiện cứng cũ "Phase 1 nghiệm thu 0 mục ★ mới được xây Batch 2" (user đã ghi đè 1 lần ngày 2026-11-17 20:34 khi chọn "Bắt đầu xây Phase 2 ngay"). **Xây Batch 2 ngay, không chờ Phase 1 về 0 ★.**
- **B1 email hệ thống đã gửi được — bổ sung điều kiện Gói E1 trước gói b.** User đổi provider SYSTEM từ BREVO sang SMTP trong Super Admin console ngày 2026-11-18 và email gửi được ngay. Luồng đăng ký thử (§4) gửi email xác thực qua cấu hình hệ thống đã có thể thử end-to-end. **Gói E1 (email, §15) là điều kiện trước gói b** *(cập nhật 2026-11-19 — E.1)*: việc cấm mặc định `localhost`, kiểm tra sức khoẻ email hệ thống hằng ngày, hàm `resolveEmailRoute`, 5 cột trạng thái `email_settings` và các ca an toàn `E-01…E-10, E-22, E-24` thuộc phạm vi làm trước gói b.
- **Các mục Phase 1 còn mở — mang theo (carry-forward), không chặn xây:**
  - **Chưa chạy nghiệm thu vòng 2** (94 test case P1-01…P1-15).
  - **4 điểm ★ còn mở (B2–B5):** B2 avatar LCD chưa xác minh; B3 dry-run chưa thử trên staging; B4 chưa có DB Production riêng (Leaked Password Protection cần Supabase Pro); B5 custom domain chưa xác minh. Đây là việc go-live, không chặn việc xây Batch 2.
  - **BT-77 FAIL (nội dung) — phải sửa trước khi go-live:** bản ghi thông báo `[WARNING] Thông báo kiểm tra thời hạn gói dịch vụ` vẫn còn dòng "Gia hạn gói nhé" trên staging (xác minh 17/11/2026), dù F.4 S4 nói đã sửa trên Dev DB. Đây là **lỗi dữ liệu, không phải code** — cần sửa trước khi Batch 2 lên sóng (một thông báo placeholder hiện trong console sẽ làm mất uy tín với tenant mới). Không sửa code Batch 2 để "che" BT-77.
  - **5 BT hoãn, chưa kiểm lại:** BT-01/02 (nhúng BẬT — chưa kiểm `frame-ancestors` và form embed khi bật), BT-23 (cấp lại vé — tab kẹt), BT-49 (phiên Super Admin/Admin lẫn nhau), BT-72 (số liệu giám sát DB/storage toàn 0 — có thể chỉ là trạng thái tải). Riêng **BT-01/02 cần kiểm trước khi Batch 2 dựa vào cổng tính năng nhúng (§3.5)** vì nhúng là tính năng Nâng cao có thu tiền.
  - **BT-65 (một phần):** danh sách phiếu hỗ trợ đã có; modal chi tiết phiếu chưa kiểm được (chưa có phiếu thật).
  - **Các lệnh đã giao user, chưa có F.4:** GÓI U5 (gộp các ô đồng ý → 1 ô duy nhất + trang `/privacy`, §25.9), GÓI U6 + U7 (Super Admin vận hành/bảo mật/khôi phục, §28), lệnh gọn UI Quản lý khách thuê (P0). Các gói này làm song song, không chặn Batch 2; khi có F.4 thì kiểm tra trên staging như thường lệ. *(Riêng các hạng mục đồng bộ & an toàn email đã gộp thành **Gói E1** — điều kiện trước gói b — và **Gói E2** — trước khi bật `BILLING_ENABLED = true` ở production, §15; cập nhật 2026-11-19 — E.1.)*
- **Kết quả S1–S4 + BT-73 (staging 17/11/2026): 20/21 ĐẠT, chỉ BT-77 KHÔNG ĐẠT.** S1 (911a682), S2 (7825e24), S3 (63bec72), S4 (4e12f05), BT-73 (3021312) đều đã push và deploy staging. Sự kiện mẫu sau kiểm tra: 18 đăng ký / 14 đã đến.

### 0.2. Những điểm Phase 1 thực tế mà spec này bám sát (đã khóa sau S1–S4)

- **Số API phải đếm lại ở B2-0 — không ghi cứng.** Phase 1 spec (2.972 dòng) ghi API nhóm #1–#58 (47 gốc + 11 mới từ §28, U6/U7). Nhưng **S2 đã thêm `POST /api/admin/events/[id]/test-email`** (gửi thử email thiệp từ wizard bước 3, có ghi `email_logs` + `audit_logs`), nên số nhóm thực tế trong repo ≥ 58 và số đường dẫn thực tế phải đếm lại. **B2-0 bắt buộc đếm lại trong repo** (số nhóm API + số đường dẫn + số migration cuối + danh sách bảng) và ghi vào `DECISIONS-LOG.md` trước khi đánh số B2-xx (§10). B2-01 = N+1 (≥ #59). File này **không ghi cứng "#59"** cho B2-01.
- **Số bảng:** Phase 1 spec v3 liệt kê 30 bảng *(cập nhật 2026-11-19: 29 → 30 bảng gồm §9.1 + §25.11 + §28.13 + `email_suppressions` từ bản đồng bộ email)* — gồm 25 gốc + 4 mới từ §28 (`totp_backup_codes`, `data_snapshots`, `restore_requests`, `data_subject_requests`) + `email_suppressions`. Điều tra BT-73 (17/11/2026, khi spec chưa có 4 bảng §28 và `email_suppressions`) ghi nhận Dev DB có **31 bảng** — 4 bảng §28 và `email_suppressions` chưa chắc đã có trong DB (U6/U7 chưa xây, migration chưa chạy), nên **B2-0 liệt kê toàn bộ bảng thực tế** và xác nhận bảng nào là bảng Phase 1, bảng nào là vận hành. Một bảng có trong DB nhưng không có trong danh sách §9.1 là `platform_settings` (chứa `cronHealth`). Spec này tham chiếu `platform_settings` ở §7.6 (ngưỡng hoàn tiền) với điều kiện B2-0 xác nhận bảng đó tồn tại và lược đồ của nó; nếu không, ngưỡng hoàn tiền lưu ở bảng mới do B2-0 quyết định và ghi `DECISIONS-LOG.md`.
- **Build:** staging build báo **64/64 trang tĩnh** (S4/BT-73), trước đây 75/75 (S1/S2). **Chưa khẳng định thiếu trang** — B2-0 xác nhận chỉ là cách đếm (nhiều route chuyển sang dynamic/force-dynamic) rồi ghi `DECISIONS-LOG.md`.
- **Cron Phase 1:** chỉ **1 route `/api/cron/jobs`**, `vercel.json` chạy **"0 1 * * *" (1 lần/ngày)**. Không có cron nào khác, không có bảng `cron_executions`, không có job `check-expiring-subscriptions` hay `superadmin-cron` trong code hay lịch sử Git (đã điều tra ở BT-73). Spec này **không được** tham chiếu các cron/bảng đó. Cron billing Batch 2 (§9.2) là route mới, lịch chạy xác định ở B2-0 theo gói Vercel thực tế (xem §9.2).
- **Chế độ bảo trì là tính năng Phase 1, do USER tự bật/tắt — không phải lỗi, không phải do deploy.** Super Admin bật/tắt ở API #33 (nhóm 5 "Cấu hình hệ thống", mục con (4) "Mặc định vận hành"): bật thì **toàn bộ form công khai hiện trang "Hệ thống đang bảo trì"**, Admin vẫn vào được. User đã bật/tắt trong lúc kiểm tra S4 (17/11/2026). Batch 2 **không được** gọi bảo trì là lỗi và **không được** tự tắt bảo trì. Quy tắc áp dụng cho Batch 2 (§4, §5): form đăng ký thử (B2-02) là form công khai nên **tuân theo bảo trì** (hiện trang bảo trì khi bật); trang bán/giá (§5) là trang marketing, **không phải form**, nên **vẫn hiện** khi bảo trì bật. Nếu cách triển khai bảo trì trong code chặn cả trang bán thì B2-0 sửa lại cho đúng quy tắc này và ghi `DECISIONS-LOG.md`. (User có thể đổi quy tắc này ở §16 quyết định 14.)
- **BT-73 (đã khóa):** badge "Hệ thống" ở menu trái `/super` = **số cảnh báo**, bằng chuông header và panel "Cảnh báo cần xử lý", dùng chung nguồn `buildSuperBellAlerts` (qua helper `computeSuperSidebarAlertCounts`). **Không phải** số job lỗi/quá hạn. Nhóm 11 (§7.1) hiển thị cảnh báo/doanh thu phải dùng cùng nguồn cảnh báo này, không tự đếm job thô.
- **BT-61 (đã khóa — che SĐT):** SĐT **đầy đủ** cho `ADMIN` / `EVENT_MANAGER` / `VIEWER`; chỉ `RECEPTIONIST` và cổng công khai/LCD che bằng `maskPhone()` (4 sao). Batch 2 tuân theo đúng quy tắc này ở mọi nơi hiện SĐT (biên nhận, email, nhóm 11). Super Admin (nhóm 11) xem đầy đủ thông tin liên hệ của tenant theo quyết định "toàn quyền" (§10.8), mọi lần xem ghi audit. (Ghi chú: API #11 Phase 1 ghi "Lễ tân thấy SĐT che 3 số cuối" — B2-0 xác nhận hành vi thực tế của `maskPhone()` và dùng thống nhất, không sửa hành vi Phase 1.)
- **BT-62 (đã khóa — nhãn phiên bản vé):** "v3" là nhãn số lần cấp lại vé (`ticketVersion`), hiển thị thành pill riêng **"Lần cấp v3"**, tách khỏi chuỗi `ticketCode` — không bao giờ dính thành `PCT-MAU-T2JPMXv3`. Batch 2 không được nối `ticketVersion` vào mã vé ở bất cứ nơi nào hiện mã vé.
- **BT-09 (đã khóa — chữ công khai):** chữ công khai phải sanitize: **"màn hình chào LCD" → "màn hình chào sự kiện"**, **"duyệt khung giờ" → "chọn khung giờ tham dự"** (hàm `sanitizePublicEventCopy`). Mọi chữ công khai của Batch 2 (trang bán, landing, email, form thử, biên nhận) phải tuân theo cùng quy tắc: không dùng "LCD", không dùng "duyệt khung giờ", không dùng "webhook / embed / API" với người mua (§18.2). Có test quét chữ cấm ở §13.
- **Phase 3 là phạm vi riêng, KHÔNG thuộc spec này.** SEO + GEO + CMS cho landing page đã có file phác thảo riêng (`Pham_vi_Phase3_SEO_GEO_CMS_Landing.md`, 2026-11-16). Batch 2 chỉ làm landing tĩnh §5.4. Không gộp Phase 3 vào đây.

### 0.3. Giữ nguyên 100% (từ Phase 1)

- 4 gói cố định `INTERNAL / STANDARD / PREMIUM / CUSTOM` (§17.9, §17.11). Không thêm gói thứ 5; `plan_prices` chỉ lưu **giá**. **Gói Miễn phí (§2.1) KHÔNG phải gói thứ 5** — nó là một **trạng thái billing** (`FREE`, §3.1) của tenant có `plan = STANDARD` nhưng chưa từng trả tiền (hết thử) hoặc đã trả tiền nhưng hết hạn + hết ân hạn; trạng thái suy ra lúc xử lý yêu cầu, không thêm giá trị vào enum plan.
- **Gói lẻ theo sự kiện (§2.6) KHÔNG phải gói thứ 5** — nó là đơn mua 1 lần cho 1 sự kiện cụ thể, không đổi `tenants.plan`, không thêm giá trị vào enum plan. 4 gói cố định giữ nguyên.
- Hạn mức §17.9 **bị ghi đè ở Batch 2** (xem §0.4): Cơ bản 2.000 → **500** đăng ký/sự kiện, Nâng cao 10.000 → **5.000** đăng ký/sự kiện; thêm hằng số hạn mức Dùng thử (1 sự kiện OPEN / 30 đăng ký / 1 tên miền) và Miễn phí (1 sự kiện OPEN / 30 đăng ký / 0 tên miền). `planLimits` ghi đè từng tenant giữ nguyên ý nghĩa (4 khoá số, không thêm khoá).
- Luồng lõi: đăng ký (§6 Phase 1), vé QR + thiệp PNG (§7, §8, §19 Phase 1), lễ tân + LCD (§10.1–§10.2 Phase 1), sức chứa 4 lớp (§6.6, §25.5 Phase 1), đồng ý §25.9 (1 ô duy nhất + trang /privacy, không tích sẵn), đẩy dữ liệu §25.8 (có công tắc tổng `dataPushEnabled`, Super Admin, API #33, mặc định true), nhúng §26, audit, RLS, cách ly tenant (§12.6, §17.3 Phase 1).
- **Check-in, màn chào sự kiện (LCD), trang vé và xuất Excel luôn mở ở mọi trạng thái billing** (Dùng thử / Miễn phí / Đang dùng / Ân hạn) — không bao giờ khoá. Hết hạn chỉ chặn tạo mới (sự kiện/đăng ký/tài khoản/cấu hình tính năng mới); phần đang chạy cho sự kiện đang OPEN chạy tiếp đến hết sự kiện (§3.3).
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
| §17.9 hạn mức mặc định (Cơ bản 5 sự kiện OPEN / 2.000 đăng ký/sự kiện; Nâng cao 20 / 10.000) | **Cơ bản: 500 đăng ký/sự kiện; Nâng cao: 5.000 đăng ký/sự kiện** (số sự kiện OPEN giữ nguyên 5 / 20). Thêm hằng số hạn mức **Dùng thử** (1 sự kiện OPEN / 30 đăng ký / 1 tên miền / 3 tài khoản) và **Miễn phí** (1 sự kiện OPEN / 30 đăng ký / 0 tên miền / 3 tài khoản) — xem §2.2. Số khách/sự kiện của từng bậc nằm trong cấu hình Super Admin (§7.2), không viết cứng trong mã | Thang 3 trục (khách/sự kiện, số sự kiện, tính năng): Cơ bản 2.000 làm hết việc, không ai cần Nâng cao; khoảng cách 500 → 5.000 thì sự kiện lớn tự nhiên phải lên Nâng cao (§2.2) |
| §3 (v1) máy trạng thái `TRIAL`/`ACTIVE`/`GRACE`/`LOCKED` — hết GRACE thì LOCKED, chặn tạo mới | **Bỏ trạng thái `LOCKED` khỏi billing.** Vòng đời mới (§3.1): chưa từng trả tiền — còn hạn là `TRIAL`, hết hạn là `FREE` (Miễn phí); đã từng trả tiền — còn hạn là `ACTIVE` (Đang dùng), trong 7 ngày sau hết hạn là `GRACE` (giữ nguyên quyền lợi gói đã trả), sau đó là `FREE`. Trạng thái tính lúc xử lý yêu cầu qua 1 hàm `can()` duy nhất (§3.1), không phụ thuộc cron, không ghi cột trạng thái riêng. Chỉ còn **tạm dừng tay của Super Admin** khi vi phạm (cơ chế khoá tay §17.8 Phase 1, không phải trạng thái billing) | Hết thử về Miễn phí thay vì khoá: khách không mất dữ liệu, đòn "dùng thử đảo chiều" (§5.6) mới chạy được; hết hạn chỉ chặn tạo mới, mọi thứ đang chạy vẫn chạy (§3.3) |
| §7.4 (v1) hạ gói / huỷ gói tự phục vụ (B2-08, B2-09) | **Bỏ hạ gói và huỷ gói tự phục vụ trong Batch 2.** Không có tự trừ tiền nên không cần huỷ tự phục vụ; hạ/huỷ do **Super Admin đổi gói tay** trong console (nhóm 2, đã có ở Phase 1 §10.8). Nhãn B2-08/B2-09 giữ lại nhưng ghi "ĐÃ BỎ ở v2 — không code" (§10) | Cơ chế "gói chờ áp dụng" chưa định nghĩa được mà không vi phạm 2 cấm (cron không được sửa `plan`, §9.1 cấm thêm cột vào bảng Phase 1); xử lý tay đủ cho Batch 2 |
| Phase 1 chốt cứng đúng 2 bucket Storage | **Thêm bucket thứ 3 `refund-evidence`** (bằng chứng hoàn tiền, chỉ Super Admin xem được — §7.6, §9.1) | Hoàn tiền bắt buộc kèm bằng chứng file (§7.6 bước 3) |
| Phụ lục A (v1) "Gói miễn phí vĩnh viễn — Không làm" | **Gói Miễn phí LÀM ở Batch 2** (§2.1, §3.1): 1 sự kiện OPEN / 30 đăng ký / tính năng Cơ bản / có dòng "Check-in bởi …" / 0 tên miền. Xoá khỏi danh sách không làm (Phụ lục A) | Hết thử về Miễn phí là vòng đời chính (§3.2); đòn "dùng thử đảo chiều" cần có gói miễn phí để hạ về |

### 0.5. Cờ an toàn và đồng hồ giả (để không phá Phase 1)

- Biến `BILLING_ENABLED` (mặc định `false`). `false` = hành vi y hệt Phase 1: không có trang giá/đăng ký thử, mọi tenant coi như `MANUAL`, cron billing không làm gì. **Webhook payOS luôn bật** dù cờ tắt (không được làm rơi tiền đã vào).
- Toàn bộ code tính trạng thái/hạn gọi qua một hàm `now()` có thể thay trong test. Cấm gọi `Date.now()` / `new Date()` trực tiếp trong module billing. Không có đồng hồ giả thì không test được các mốc nhắc tương đối (còn 4 ngày / còn 1 ngày / ngày cuối của thử, 7/1 ngày trước hết hạn gói, GRACE ngày 0/5/7 — §4.2, §11), ân hạn 7 ngày, gia hạn.

---

## 1. Mục tiêu & nguyên tắc

1. **Bán được cho người lạ, không cần tư vấn tay:** đọc trang bán → thử (mặc định 14 ngày, Super Admin đổi được §7.2) → trả VietQR → dùng; làm xong trong 15 phút.
2. **Giá thấp hơn nhà cung cấp lớn vì sản phẩm hẹp hơn:** Cơ bản 49.000đ/tháng, Nâng cao 99.000đ/tháng (dưới trần 100.000đ), gói lẻ 1 sự kiện 29.000đ, dùng thử và gói Miễn phí 0đ — **giá này là theo thiết kế user chốt 2026-11-18 (§2.1), lưu trong cấu hình Super Admin, Super Admin đổi được**. So sánh giá đối thủ chỉ dùng khi đã kiểm lại trên trang chính thức trước ngày công bố.
3. **Tiền về thẳng TK ngân hàng doanh nghiệp của PI Group**; hệ thống chỉ tạo mã thanh toán + nhận xác nhận, không giữ tiền.
4. **Cổng thanh toán: payOS.** Ảnh/chuỗi QR lấy từ API cổng, không tự sinh QR "chay"; cấm xác nhận thanh toán bằng ảnh chụp màn hình. Mọi điều dưới đây về payOS (giới hạn độ dài mô tả, định dạng mã đơn, danh sách trạng thái, cách ký webhook) **phải được đối chiếu với tài liệu payOS hiện hành ở B2-0** và ghi kết quả vào `DECISIONS-LOG.md`; chỗ nào tài liệu khác spec thì theo tài liệu và ghi lại. Đã kiểm chứng trước khi viết spec này: `orderCode` của payOS là **số nguyên (int64)** ở mọi SDK chính thức — xem §6.1.
5. **Dùng thử không cần thẻ.** Hết thử thì về gói **Miễn phí** theo §3 (không khoá); dữ liệu không bị xoá.
6. **Không tự động trừ tiền, không lưu thẻ.** Gia hạn là khách chủ động tạo đơn mới. Ghi rõ trên trang bán.
7. Mọi thao tác tiền (tạo đơn, webhook, kích hoạt, xác nhận tay, đổi giá) có audit + log; không log dữ liệu thô của webhook ra log ứng dụng (chỉ lưu vào bảng `payment_webhook_events`, §9).

### 1.1. Bảng thuật ngữ (thêm 2026-11-18 — đọc trước khi code, mọi từ trong spec dùng đúng nghĩa này)

| Thuật ngữ | Nghĩa |
|---|---|
| **Tenant** | 1 tổ chức/doanh nghiệp thuê hệ thống (1 tài khoản khách hàng). Mỗi tenant có 1 gói (`plan`) + hạn mức riêng, dữ liệu cách ly với tenant khác (Phase 1 §12.6). |
| **Plan (gói)** | Gói tháng/năm của tenant: `STANDARD` (Cơ bản), `PREMIUM` (Nâng cao), `CUSTOM` (Doanh nghiệp — liên hệ), `INTERNAL` (nội bộ). Đúng 4 giá trị, không thêm gói thứ 5 (§0.3). Giao diện chỉ hiện tên bán, không hiện mã (§2.1). |
| **Tier (mức gói lẻ)** | Mức duy nhất của gói lẻ theo sự kiện (§2.6): `SINGLE` (Lẻ 1 sự kiện, ≤100 khách, 29.000đ). Chỉ 1 mức — không còn 4 mức Mini/Nhỏ/Vừa/Lớn (v1). Giá + số khách do Super Admin cấu hình (§7.2). |
| **Order (đơn hàng)** | 1 lần mua: `SUBSCRIPTION` (mua gói tháng/năm) hoặc `EVENT` (mua lẻ cho 1 sự kiện). Đơn giữ snapshot giá lúc tạo. |
| **Subscription (kỳ)** | 1 kỳ tháng/năm đã trả của tenant, ghi trong bảng `subscriptions` — chỉ là **lịch sử**, không phải nguồn sự thật; trạng thái thật suy ra từ `tenants.plan` + `planExpiresAt` + đã từng trả tiền hay chưa (§3.1). Có ít nhất 1 dòng `subscriptions` = tenant đã từng trả tiền gói tháng/năm (đơn EVENT không tạo `subscriptions`, không tính). |
| **Trial (dùng thử)** | Tenant ở trạng thái `TRIAL`: dùng miễn phí 1 thời gian (mặc định 14 ngày, Super Admin đổi được §7.2, preset 7/10/14, trần 30 ngày), hạn mức 1 sự kiện OPEN / 30 đăng ký / 1 tên miền / đủ tính năng (§2.2). Hết thử → `FREE`, không qua ân hạn. |
| **FREE (Miễn phí)** | Trạng thái sau khi hết thử (chưa từng trả tiền) hoặc sau khi hết hạn gói trả tiền + hết ân hạn 7 ngày: 1 sự kiện OPEN / 30 đăng ký / 0 tên miền / tính năng Cơ bản / có dòng "Check-in bởi …" (§2.2). Không khoá đăng nhập, không khoá đọc/xuất/check-in. |
| **GRACE (ân hạn)** | 7 ngày sau khi hết hạn gói **đã trả tiền**: vẫn giữ nguyên quyền lợi gói đã trả (§3.1). Chỉ áp cho tenant đã từng trả tiền; tenant chưa từng trả tiền hết thử thì về thẳng `FREE`, không có GRACE. |
| **LOCKED (khoá)** | **ĐÃ BỎ ở v2 — không còn là trạng thái billing.** Chỗ nào v1 ghi `LOCKED` thì đọc thành `FREE` (hết hạn) hoặc `SUSPENDED` (tạm dừng tay, xem dưới). |
| **SUSPENDED (tạm dừng tay)** | Super Admin tạm dừng tenant khi vi phạm (cơ chế khoá tay §17.8 Phase 1) — chặn tạo mới và đăng nhập theo Phase 1, không phải trạng thái billing, không tự sinh ra từ hết hạn. |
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

### 2.1. Tên gói + giá — theo thiết kế user chốt 2026-11-18 (giá lưu trong cấu hình Super Admin, Super Admin đổi được)

| Bậc (tên bán) | Mã hệ thống | Theo tháng | Theo năm | Ghi chú |
|---|---|---|---|---|
| **Dùng thử** | `STANDARD` + trạng thái `TRIAL` (không phải gói riêng) | 0đ — N ngày (mặc định 14, Super Admin cấu hình §7.2: preset 7/10/14, trần 30) | — | Tự đăng ký, không cần thẻ; đủ tính năng (§2.3) |
| **Miễn phí** | `STANDARD` + trạng thái `FREE` (không phải gói riêng — là trạng thái billing, §3.1) | 0đ — vĩnh viễn, giới hạn (§2.2) | — | Hết thử thì về đây; có dòng "Check-in bởi …" (§5.6) |
| **Lẻ theo sự kiện** | Đơn `EVENT` (§2.6), không phải gói | 29.000đ / sự kiện | — | Chỉ 1 mức duy nhất (≤100 khách, tính năng Cơ bản); không phải gói tháng |
| **Cơ bản** | `STANDARD` | 49.000đ | 490.000đ (10 tháng) | Gỡ dòng "Check-in bởi …" (§5.6) |
| **Nâng cao** | `PREMIUM` | 99.000đ | 990.000đ (10 tháng) | Đánh dấu "Phổ biến nhất"; đủ tính năng |
| **Doanh nghiệp** | `CUSTOM` | Liên hệ | Liên hệ | Báo giá theo hợp đồng; không bán tự động |

- **Giá năm = 10 × giá tháng** (490.000đ / 990.000đ). Hai giá lưu riêng, số tiền tiết kiệm **tính từ DB** (`12 × tháng − năm`), không hard-code.
- Giá lưu ở `plan_prices` (§9), sửa được không cần deploy. Đơn đã tạo giữ giá lúc tạo (snapshot). Giá gói lẻ lưu ở `event_tier_prices` (§9) — chỉ 1 mức (`SINGLE`, §2.6).
- Tên bán ↔ mã hệ thống ánh xạ ở **một nơi duy nhất** (`planDisplayName`). Giao diện người mua, email, biên nhận **không bao giờ hiện** `STANDARD/PREMIUM/CUSTOM/INTERNAL` (§18.2 Phase 1). Có test quét.
- Giá đã gồm VAT (kế toán xác nhận — §16 quyết định 6, còn mở: có cần hoá đơn cho từng lần mua không). Giá hiển thị là giá khách trả cuối cùng.
- **6 bậc trên là thiết kế user chốt ngày 2026-11-18** (thay bảng giá v1). Số khách/sự kiện của từng bậc nằm trong cấu hình Super Admin (§7.2), không viết cứng trong mã.

### 2.2. Hạn mức — một nguồn duy nhất (theo thiết kế user chốt 2026-11-18; ghi đè §17.9 Phase 1 — xem §0.4)

| Hạn mức | Dùng thử | Miễn phí | Lẻ / sự kiện | Cơ bản | Nâng cao | Doanh nghiệp |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Sự kiện đồng thời ở trạng thái OPEN | 1 | 1 | 1 (sự kiện đã mua) | 5 | 20 | Theo `planLimits` |
| Đăng ký / sự kiện | 30 | 30 | 100 | 500 | 5.000 | Theo `planLimits` |
| Custom domain / sự kiện | 1 | 0 | 0 | 0 | 2 | Theo `planLimits` |
| Tài khoản nội bộ / tenant | 3 | 3 | 3 | 10 | 50 | Theo `planLimits` |

- **Ba trục phân bậc:** số khách/sự kiện (30 → 100 → 500 → 5.000), số sự kiện (1 → 1 → 5 → 20), tính năng (§2.3). Dùng thử mở **tên miền riêng, đẩy dữ liệu và nhúng** *(riêng Email riêng mặc định khoá theo ĐỀ XUẤT — CHƯA CHỐT ở §2.3 C.10 / §16 #16)* nhưng khoá số khách (30) — đủ chạy thử trọn một buổi nhỏ, không đủ cho lễ mở bán thật (thường hàng trăm khách); đến lúc thật sự cần thì khách phải trả tiền, đúng lúc muốn mua cao nhất. Số khách dùng thử (30) phải nhỏ hơn mức khách thấp nhất của bậc trả phí (lẻ 100), nếu không dùng thử thành gói miễn phí trá hình.
- **Cơ bản 500 (không phải 2.000) và Nâng cao 5.000 (không phải 10.000)** là ghi đè §17.9 Phase 1 (§0.4): để Cơ bản 2.000 thì Cơ bản làm hết việc, không ai cần Nâng cao; khoảng cách 500 → 5.000 thì sự kiện lớn tự nhiên phải lên Nâng cao.
- **Một hàm duy nhất `getEffectiveLimits(tenant)` cấp số cho cả enforcement và trang bán / Admin / Super Admin.** Thứ tự ưu tiên: `tenants.planLimits` (Super Admin ghi đè) → hằng số Dùng thử (nếu đang `TRIAL`) → hằng số Miễn phí (nếu đang `FREE`) → mặc định của `plan`. **Hạn mức gói lẻ không nằm trong `getEffectiveLimits`** — sức chứa của 1 sự kiện cụ thể = `max(hạn mức tenant theo `getEffectiveLimits`, `guestCap` của đơn EVENT còn hiệu lực cho sự kiện đó)` (§3.1). Không code nào khác đọc trực tiếp bảng mặc định (có test quét tĩnh, §13).
- Số khách/sự kiện của từng bậc nằm trong **cấu hình Super Admin** (§7.2) — Super Admin đổi được số khách/sự kiện của Dùng thử, Miễn phí, Cơ bản, Nâng cao và gói lẻ mà không deploy; đổi có hiệu lực ngay với tenant chưa có `planLimits` ghi đè riêng. Hằng số trong code chỉ là giá trị mặc định lúc khởi tạo (seed), không phải nguồn sự thật sau khi Super Admin đã đổi.
- `CUSTOM` chưa có `planLimits`: Phase 1 §17.9 ghi CUSTOM là "Theo `planLimits`" (không có mặc định của gói). **B2-0 xác nhận bằng code Phase 1** xem khi `planLimits` NULL thì hệ thống làm gì (lỗi? về 0? dùng mặc định nào?) và ghi `DECISIONS-LOG.md`. Cho tới khi Super Admin đặt `planLimits` cho tenant CUSTOM, dùng hạn mức `PREMIUM` làm giá trị an toàn tạm thời — không để CUSTOM rơi về 0. (Tenant CUSTOM luôn do Super Admin tạo tay với `planLimits` rõ ràng, nên đây chỉ là lưới an toàn, không phải hành vi chính.)
- Vượt hạn mức trả `422` mã `PLAN_EVENT_LIMIT` / `PLAN_DOMAIN_LIMIT` / `PLAN_USER_LIMIT` như Phase 1. Đăng ký vượt hạn mức/sự kiện hành xử như hết sức chứa (§6.6 Phase 1): đếm **số đăng ký** (cùng tập trạng thái giữ chỗ của §6.6/§25.5 Phase 1), không đếm số người đi cùng; kiểm trong **cùng transaction nguyên tử** với kiểm sức chứa.

### 2.3. Ma trận tính năng

| Tính năng | Dùng thử | Miễn phí | Lẻ / sự kiện | Cơ bản | Nâng cao | Doanh nghiệp |
|---|---|---|---|---|---|---|
| Tạo sự kiện + form đăng ký công khai | ✓ (1 sự kiện OPEN) | ✓ (1 sự kiện OPEN) | ✓ (sự kiện đã mua) | ✓ | ✓ | ✓ |
| Vé QR + thiệp PNG + email nhắc 24h & 3h | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân quét QR + màn chào sự kiện | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Báo cáo theo sàn / tỉ lệ đến | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Mẫu sự kiện có sẵn (3 preset §25.1 Phase 1) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Nhập danh sách mời + duyệt đăng ký | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Tên miền riêng (custom domain) | ✓ (1/sự kiện) | ✗ | ✗ | ✗ | ✓ (2/sự kiện) | ✓ theo HĐ |
| Đẩy dữ liệu đăng ký ra bảng tính / hệ thống khác (§25.8 Phase 1) | ✓ | ✗ | ✗ | ✗ * | ✓ | ✓ |
| Nhúng form vào website của bạn (§26 Phase 1) | ✓ | ✗ | ✗ | ✗ * | ✓ | ✓ |
| Email riêng — nhà cung cấp có sẵn (Brevo/Resend/SendGrid/SES — **ĐỀ XUẤT — CHƯA CHỐT**, thêm 2026-11-19 theo C.10, §16) | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Email riêng — tự nhập máy chủ gửi thư riêng *(Phase 1 §10.5 — **ĐỀ XUẤT — CHƯA CHỐT**, thêm 2026-11-19 theo C.10, §16)* | ✗ | ✗ | ✗ | ✗ * | ✓ | ✓ |
| Dòng "Check-in bởi …" trên thiệp / vé / màn chào (§5.6) | HIỆN | HIỆN | HIỆN | ẨN (đã gỡ) | ẨN (đã gỡ) | ẨN (đã gỡ) |
| Hỗ trợ | Email thường | Email thường | Email thường | Email thường | Email ưu tiên (mục tiêu 1 ngày làm việc, không phải cam kết) | Riêng + SLA theo HĐ |

\* Tương thích ngược: tenant Cơ bản **đã bật** tính năng này từ Phase 1 (`WEBHOOK` / `EMBED` / `CUSTOM_EMAIL` theo §3.5) thì dùng tiếp (cơ chế ở §3.5). **Quy tắc "phần đang chạy chạy tiếp":** cấu hình tính năng nâng cao đã bật trước khi hết hạn (dùng thử hết → Miễn phí, gói trả tiền hết → GRACE → Miễn phí) vẫn chạy cho **sự kiện đang OPEN** tới khi sự kiện đó đóng; hết hạn chỉ chặn **bật mới** và chặn áp dụng cho **sự kiện mới** — không hỏng website hay tên miền của khách giữa chừng (§3.3).

- Dùng thử mở **tên miền riêng, đẩy dữ liệu và nhúng** nhưng giới hạn số khách (30) — khách thấy hết tính năng, rồi hết thử thì mất đi và muốn lấy lại (đòn "dùng thử đảo chiều", §5.6). **Riêng hai tuỳ chọn "Email riêng" mặc định khoá ở Dùng thử, Miễn phí và Lẻ** *(ĐỀ XUẤT — CHƯA CHỐT, C.10, §16 quyết định 16)* vì cấu hình máy chủ gửi thư là bề mặt rủi ro lạm dụng cao nhất (SSRF/thư rác, Phase 1 §10.5 C.5); mở theo gói trả tiền còn giúp giảm tải cho mail hệ thống và là lý do nâng gói. **Chống lợi dụng dùng thử:** tên miền riêng tối đa 1 (mỗi tên miền chiếm chỗ ở Vercel); đẩy dữ liệu và nhúng chỉ chạy theo số đăng ký, nên giới hạn 30 khách đã chặn luôn lượng dữ liệu gửi ra (§12).
- Dòng "Check-in bởi …" **tự động hiện/ẩn theo gói lúc render** (§5.6) — tenant không có nút bật/tắt để tự gỡ. Gỡ dòng này là quyền lợi của gói tháng (Cơ bản/Nâng cao/Doanh nghiệp).
- Tính năng khoá (🔒/✗) **vẫn hiện** trong giao diện với ổ khoá + 1 câu mô tả + nút "Nâng cấp để dùng" → trang so sánh gói. Dùng đúng nhãn của người mua (§18.2 Phase 1): "Tên miền riêng", "Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác", "Nhúng form vào website của bạn", "Email riêng" *(giao diện người mua dùng "Nhà cung cấp có sẵn" / "Tự nhập máy chủ gửi thư")* — **không** hiện chữ webhook / embed / API / SMTP cho người mua. (Đồng thời tuân thủ quy tắc sanitize BT-09 §0.2: không dùng "LCD", không dùng "duyệt khung giờ" ở bất cứ chữ công khai nào.)
- Khoá phải được **chặn ở server** (§3.5), không chỉ ẩn nút.

### 2.4. Quy tắc giá

- Không phí khởi tạo, không phí ẩn. Trang bán ghi "Không phí khởi tạo. Không tự động trừ tiền."
- Giá năm = 10 × giá tháng (mặc định); hai giá lưu riêng, số tiền tiết kiệm **tính từ DB** (`12 × tháng − năm`), không hard-code.
- Đổi gói, gia hạn: xem §7.4. **Không có hạ gói / huỷ gói tự phục vụ** — hạ/huỷ do Super Admin đổi gói tay trong console (nhóm 2, Phase 1 §10.8).
- **Giá sau khuyến mãi:** trang bán hiện giá niêm yết; khách nhập mã khuyến mãi ở bước tạo đơn thì thấy giá cuối sau khi trừ giảm (§2.5). Giảm giá không làm đổi giá niêm yết trong `plan_prices`.

### 2.5. Mã khuyến mãi (Super Admin tự cấu hình)

- Super Admin tạo mã khuyến mãi ở nhóm 11 (§7.5) — không cần deploy, không cần sửa code. Mã dùng để giảm giá đơn hàng khi khách nhập mã ở bước tạo đơn (B2-04).
- **Quy tắc mã:** mã gồm chữ hoa + số, 4–20 ký tự, duy nhất toàn hệ thống (ví dụ `CHAOMUNG50`). Mỗi mã có: loại giảm (`PERCENT` theo % hoặc `FIXED_VND` theo số tiền), giá trị giảm (% từ 1–99, hoặc số tiền VNĐ), gói áp dụng (`STANDARD` / `PREMIUM` / `EVENT` / `ALL` — `ALL` = STANDARD + PREMIUM + EVENT, CUSTOM không bán tự động nên không áp mã), chu kỳ áp dụng (`MONTHLY` / `YEARLY` / `ALL` — đơn EVENT (§2.6) không có chu kỳ, mã có `appliesToPlan = EVENT` thì áp được, bỏ qua `appliesToCycle`), ngày hiệu lực (`validFrom`–`validTo`), tổng số lượt dùng tối đa (`maxUses`, NULL = không giới hạn), số lần dùng tối đa/tenant (`maxUsesPerTenant`, mặc định 1), trạng thái bật/tắt (`isActive`), ghi chú nội bộ (tên chiến dịch).
- **Tính giá sau giảm:** `discount = round(amount × percent / 100)` (làm tròn xuống, đơn vị VNĐ) với loại %; `discount = min(fixed, amount)` với loại số tiền. Giá cuối (`orders.amountVnd`) = `originalAmountVnd − discountAmountVnd`, không bao giờ âm. Đơn hàng lưu snapshot: `originalAmountVnd`, `discountAmountVnd`, `promoCodeId`.
- **Kiểm tra mã trước khi thanh toán (B2-17):** khách nhập mã ở bước tạo đơn → hệ kiểm tra qua B2-17 (mã tồn tại, đang bật, còn hiệu lực, đúng gói/chu kỳ, còn lượt dùng, tenant chưa dùng quá giới hạn) → trả về số tiền giảm + giá cuối để khách thấy trước khi quét QR. Mã sai/hết hạn/hết lượt → trả lỗi rõ lý do bằng tiếng người mua (`PROMO_NOT_FOUND` / `PROMO_EXPIRED` / `PROMO_EXHAUSTED` / `PROMO_NOT_APPLICABLE`), không tiết lộ thông tin mã khác.
- **Đơn 0đ (giảm hết số tiền):** không gọi payOS — đơn kích hoạt ngay qua `activateOrder` với `payments` loại `PROMO_FREE` (số tiền 0), có audit. Đây là trường hợp duy nhất đơn được kích hoạt mà không qua thanh toán. (`PROMO_FREE` phải có trong enum `payments.kind` ở §9 — xem ghi chú sửa ở §9.)
- **Mức tối thiểu payOS:** giá cuối > 0 nhưng dưới mức chuyển tối thiểu của payOS thì mã không áp được (lỗi `PROMO_BELOW_MINIMUM` ở bước kiểm tra mã) — B2-0 xác nhận mức tối thiểu theo tài liệu payOS.
- **Giới hạn lượt dùng:** lượt dùng được tính khi đơn đã `PAID` (ghi vào `promo_redemptions`) + đơn `PENDING` chưa hết hạn có dùng mã (giữ chỗ trong 15 phút — đơn hết hạn thì tự nhả chỗ). **Cơ chế giữ chỗ:** không có bảng giữ chỗ riêng — giữ chỗ được tính bằng cách đếm số đơn `PENDING` chưa hết hạn (`expiredAt` > now) có `promoCodeId` bằng mã đó. Kiểm tra giới hạn **chỉ lúc tạo đơn (B2-04), nguyên tử** — **KHÔNG kiểm lại lúc kích hoạt** (trong `activateOrder`): khách đã trả tiền trong hạn giữ chỗ thì không được chặn vì hết lượt (lượt có thể đã bị đơn khác chiếm sau khi khách trả — chặn lúc kích hoạt sẽ tước tiền đã trả của khách). Không cho 1 tenant dùng 1 mã quá `maxUsesPerTenant` lần (kiểm lúc tạo đơn).
- **Khoá sau khi có lượt dùng:** mã đã có ≥ 1 lượt dùng thì Super Admin chỉ được sửa `validTo` và `isActive` (tắt mã) — không sửa loại giảm, giá trị giảm, gói/chu kỳ áp dụng. Muốn đổi mức giảm thì tạo mã mới, tắt mã cũ. Mọi tạo/sửa/tắt mã đều ghi audit.
- **Ví dụ chiến dịch (minh hoạ — Super Admin tạo bằng console, không hard-code):** `CHAOMUNG50` giảm 50% tháng đầu (gói Cơ bản/Nâng cao, chu kỳ tháng, 100 lượt, 1 lần/tenant, hiệu lực 30 ngày từ ngày mở bán); `NAMMOI20` giảm 20% gói năm theo đợt. Chiến dịch thật do user chốt ở §16 quyết định 11.

### 2.6. Gói lẻ theo sự kiện — 1 mức duy nhất, cửa vào cho khách mới (cập nhật 2026-11-18 v2)

- **Định nghĩa:** gói lẻ theo sự kiện là **đơn mua 1 lần cho 1 sự kiện cụ thể** (không phải gói thứ 5, không đổi `tenants.plan` — §0.3). Khách mua cho sự kiện đã tạo sẵn, dùng xong là hết — không cam kết tháng, không tự gia hạn. Đây là **bậc 2 của thang giá trị** (trial → gói lẻ → gói tháng → gói năm → Doanh nghiệp): cửa vào rẻ nhất cho khách chỉ làm 1 sự kiện, và là phễu dẫn lên gói tháng.
- **Chỉ 1 mức duy nhất (bỏ 4 mức Mini/Nhỏ/Vừa/Lớn của v1):**

  | Mức | Số khách tối đa | Giá / sự kiện | Tính năng |
  |---|---|---|---|
  | **Lẻ 1 sự kiện** (`SINGLE`) | ≤ 100 khách | 29.000đ | Cơ bản — **không có tính năng nâng cao** (không tên miền riêng, không đẩy dữ liệu, không nhúng) |

  **Vì sao chỉ 1 mức nhỏ:** với sự kiện trên 100 khách, gói tháng Cơ bản 49.000đ (500 khách/sự kiện, 5 sự kiện) đã rẻ hơn mua lẻ nhiều lần — khách lớn tự thấy gói tháng hời hơn, và đó cũng là bước đẩy lên gói tháng. Gói lẻ chỉ là cửa vào nhẹ cho khách mới. **Gói lẻ KHÔNG phải nguồn doanh thu chính** (sửa lại ý ở v1): doanh thu mỗi khách chỉ khoảng 29.000–99.000đ; tiền thật nằm ở gói Nâng cao và Doanh nghiệp.
- **Giá KHÔNG cố định — Super Admin tự cấu hình (§7.2):** giá 29.000đ và số khách 100 chỉ là **giá mặc định lúc khởi tạo (seed)**. Mức duy nhất lưu ở bảng `event_tier_prices` (`tier` = `SINGLE`, `displayName`, `priceVnd`, `guestCap`, `isActive` — §9.1); Super Admin sửa được **giá, số khách tối đa, tên hiển thị, bật/tắt** ở nhóm 11 ("Gói & giá"), ghi audit. Trang bán + trang sự kiện đọc mức trực tiếp từ B2-01 (không hard-code) nên đổi giá là hiện ngay. Sửa giá / số khách / tên / bật-tắt **không đổi đơn đã tạo** (đơn giữ snapshot giá + mức lúc mua).
- **Bao gồm (cho sự kiện đó):** tính năng Cơ bản — thiệp + QR + màn chào sự kiện + báo cáo theo sàn + vé QR + email nhắc. Số đăng ký tối đa của sự kiện = `max(hạn mức tenant theo `getEffectiveLimits`, `guestCap` = 100 của gói lẻ)` (§3.1) — sức chứa gói lẻ không được thấp hơn hạn mức tenant (ví dụ tenant đang Dùng thử có hạn mức 30 thì max(30, 100) = 100; tenant Cơ bản có hạn mức 500 thì max(500, 100) = 500). Không bao gồm tính năng nâng cao (tên miền riêng, đẩy dữ liệu, nhúng) và không bao gồm tính năng cấp tenant (tài khoản nội bộ thêm, tên miền cho sự kiện khác) — những thứ đó theo gói tháng của tenant.
- **Dòng "Check-in bởi …" (§5.6):** thiệp/vé/màn chào của sự kiện mua lẻ **HIỆN** dòng branding — gỡ dòng này là quyền lợi gói tháng.
- **Mua ở đâu:** trên trang sự kiện, khách thấy mức duy nhất (≤100 khách — 29.000đ) rồi bấm **"Mua gói cho sự kiện này — 29.000đ"**. Trang bán (§5.2) có mục "Chỉ cần 1 sự kiện?" hiện mức duy nhất dẫn tới đăng ký thử (nếu chưa có tài khoản) hoặc tới trang tạo sự kiện (nếu đã đăng nhập). Khách mua khi đã có sự kiện thật trong tay — tiền gắn với 1 việc cụ thể, không trừu tượng.
- **Hiệu lực tới hết ngày diễn ra sự kiện (23:59 ngày sự kiện), không phải 30 ngày từ lúc mua.** Hệ thống hiện rõ ngày hết hiệu lực lúc mua ("Gói có hiệu lực tới hết ngày X — ngày diễn ra sự kiện"). Khách trả tiền cho đúng sự kiện đó nên gói phải bao tới khi sự kiện kết thúc — hiệu lực 30 ngày từ lúc mua có thể chặn check-in của khách đã trả tiền nếu mua sớm hơn 30 ngày trước sự kiện, trái nguyên tắc check-in luôn mở (§3.3). Sau ngày sự kiện, sự kiện không còn được bao phủ — dữ liệu sự kiện (đăng ký, báo cáo) vẫn xem được (chỉ đọc), nhưng không check-in thêm; tenant được nhắc mua lại hoặc nâng gói tháng.
- **Vượt 100 khách thì nâng lên gói tháng (không có nâng mức lẻ):** nếu số đăng ký của sự kiện vượt `guestCap` (100) thì hệ thống chặn đăng ký mới (như hết sức chứa §6.6 Phase 1) và hiện: "Sự kiện đã đủ 100 khách — nâng lên gói Cơ bản (500 khách/sự kiện) để nhận thêm khách" + nút mua gói tháng. **Giá nâng = giá gói tháng mới − số tiền đã trả cho đơn EVENT** (lấy từ snapshot `amountVnd` của đơn EVENT gốc — không dùng giá hiện hành, vì giá hoặc mã khuyến mãi có thể đã đổi sau lúc mua). Khách trả phần chênh lệch thì gói tháng có hiệu lực ngay từ ngày thanh toán (§7.4); đơn EVENT cũ giữ nguyên trong lịch sử.
- **Không cần nâng gói tháng để mua lẻ:** tenant đang TRIAL (đã dùng hết 1 sự kiện OPEN) mua lẻ cho sự kiện thứ 2 được — gói lẻ bao phủ sự kiện đó, không tính vào hạn mức 1 sự kiện OPEN của trial. Tenant gói Cơ bản hết 5 sự kiện OPEN cũng mua lẻ cho sự kiện thứ 6 được. **Sự kiện mua lẻ loại khỏi phép đếm sự kiện OPEN** (§3.6): sự kiện được bao phủ bởi đơn EVENT còn hiệu lực không tính vào hạn mức sự kiện OPEN của tenant.
- **Gợi ý gói tháng sau lần mua lẻ thứ 2 (§5.6):** khi tenant mua lẻ lần thứ 2 (trong 60 ngày qua) thì trang gói + trang sự kiện hiện: "Bạn đã trả Xđ cho 2 lần mua lẻ — gói Cơ bản 49.000đ/tháng rẻ hơn" (X = tổng số tiền đã trả cho đơn EVENT, tính đúng từ đơn thật). Tenant mua lẻ 1 lần thì không hiện gợi ý (chưa đủ dữ kiện).
- **Bảo đảm hoàn tiền 7 ngày:** đơn EVENT được hoàn toàn bộ trong 7 ngày kể từ lúc mua **nếu sự kiện chưa diễn ra và chưa có lượt check-in nào** (§7.6). **Hoàn đơn lẻ thì thu hồi phần bao phủ:** hoàn tất xong, sự kiện đó không còn được bao phủ bởi đơn EVENT (trở về hạn mức gói tháng của tenant); nếu sự kiện đã diễn ra hoặc đã có check-in thì không hoàn (trừ trường hợp lỗi hệ thống — Super Admin quyết định, ghi audit).
- **Mã khuyến mãi áp được cho đơn EVENT** (§2.5): `appliesToPlan` thêm giá trị `EVENT` (mã áp cho gói lẻ). Đơn EVENT 0đ (giảm hết) kích hoạt ngay qua `PROMO_FREE` như §2.5.

---

## 3. Trạng thái tenant & chuyển trạng thái

### 3.1. Máy trạng thái — tính lúc xử lý yêu cầu, không phụ thuộc cron

| Trạng thái | Điều kiện tính | Hành vi |
|---|---|---|
| `TRIAL` | Chưa từng trả tiền gói tháng/năm, `now` < `planExpiresAt` (= ngày tạo + số ngày dùng thử hiện hành, mặc định 14 — §7.2) | Đủ tính năng, giới hạn thử (§2.2: 1 sự kiện OPEN / 30 đăng ký / 1 tên miền); hiện dòng "Check-in bởi …" (§5.6) |
| `FREE` | Chưa từng trả tiền và đã hết thử, HOẶC đã từng trả tiền nhưng đã qua `planExpiresAt` + 7 ngày ân hạn | Giới hạn Miễn phí (§2.2: 1 sự kiện OPEN / 30 đăng ký / 0 tên miền / tính năng Cơ bản); có dòng "Check-in bởi …"; vẫn đăng nhập, vẫn xem/xuất dữ liệu, vẫn check-in/LCD, vẫn thanh toán để nâng cấp |
| `ACTIVE` | Đã từng trả tiền, `now` ≤ `planExpiresAt` | Dùng đủ tính năng theo gói đã trả; không có dòng "Check-in bởi …" |
| `GRACE` | Đã từng trả tiền, `planExpiresAt` < `now` ≤ `planExpiresAt` + 7 ngày | **Giữ nguyên quyền lợi gói đã trả** (không nhảy lên hay xuống mức khác); hiện banner + gửi email nhắc (§4.2, §11); không có dòng "Check-in bởi …" |

- **"Đã từng trả tiền" = có ít nhất 1 dòng `subscriptions` của tenant** (đơn EVENT không tạo `subscriptions`, không tính). Không thêm cột `billingStatus` riêng và không thêm cột "đã từng trả tiền" — trạng thái suy ra từ `tenants.plan` + `tenants.planExpiresAt` + sự tồn tại của `subscriptions` (single source of truth). **TRIAL và ACTIVE phân biệt được:** `TRIAL` là chưa từng trả tiền (không có `subscriptions`), `ACTIVE` là đã từng trả tiền và còn hạn — không chỉ nhìn `plan` + `planExpiresAt` (lỗi ở v1: hết thử sang GRACE thì hạn mức nhảy lên mức Cơ bản).
- Tính trạng thái bằng hàm duy nhất `getBillingStatus(tenant, now)`. **Trạng thái không được ghi vào DB và không được cập nhật bởi cron** — cron chỉ gửi nhắc + kiểm tra hằng đêm (§9.2); mọi quyết định cho phép/chặn đều tính lại lúc xử lý yêu cầu.
- **Một hàm duy nhất `can(tenant, event, action)` quyết định mọi quyền lợi** — mọi API và UI đều gọi nó, không được tự tra `planExpiresAt` trong route. `event` nullable (hành động cấp tenant thì không có sự kiện). Các `action`: `create_event`, `publish_event`, `add_registration`, `invite_user`, `manage_domain`, `use_data_push`, `use_embed`, `create_order` (luôn cho phép — khách phải trả tiền được để nâng cấp), `view`, `export`, `checkin`, `lcd` (luôn cho phép ở mọi trạng thái — §3.3). Hàm này cũng dùng khi khách thanh toán xong quay lại /e/ xem form (không phải khi khách đăng ký tham dự).
- **Sự kiện được bao phủ bởi gói lẻ (§2.6):** khi kiểm tra quyền cho 1 sự kiện cụ thể, sức chứa của sự kiện = `max(hạn mức tenant theo `getEffectiveLimits`, `guestCap` của đơn EVENT còn hiệu lực cho đúng `eventId` đó)`; tính năng cho sự kiện đó = **hợp** của tính năng theo gói tenant và tính năng của gói lẻ (gói lẻ là Cơ bản nên hợp này thực tế = tính năng theo gói tenant, trừ khi gói tenant thấp hơn — ví dụ tenant Miễn phí mua lẻ thì sự kiện đó vẫn chỉ có tính năng Cơ bản). Đơn EVENT còn hiệu lực tới **hết ngày diễn ra sự kiện** (`validUntil` = 23:59 ngày sự kiện, §2.6). Đơn EVENT chỉ bao phủ đúng sự kiện đó, không bao phủ sự kiện khác và không đổi `tenants.plan`. Hết hiệu lực thì sự kiện không còn được bao phủ (dữ liệu vẫn xem được, chỉ đọc).
- Không được dùng `tenants.status` (`SUSPENDED`) của §17.8 để khoá thanh toán: tenant bị Super Admin khoá tay ở §17.8 thì dùng hành vi khoá tay của Phase 1 (chặn đăng nhập + tạo mới theo Phase 1), không đi qua trạng thái billing; nhưng tenant đó vẫn phải thanh toán được để mở khoá thì mới gỡ khoá tay — Super Admin xử lý tay, không tự động qua billing.

### 3.2. Chuyển trạng thái

| Thời điểm | Chuyển | Ghi chú |
|---|---|---|
| Hết thời hạn thử (ngày tạo + số ngày dùng thử hiện hành) | `TRIAL` → `FREE` | **Không qua GRACE** (GRACE chỉ dành cho gói đã trả tiền). Gửi email "Đã hết hạn dùng thử — bạn đang dùng gói Miễn phí" (§4.2, §11) |
| Hết `planExpiresAt` (gói đã trả tiền) | `ACTIVE` → `GRACE` | `planExpiresAt` lúc gia hạn thành công được tính lại (§7.4). GRACE giữ nguyên quyền lợi gói đã trả |
| Hết GRACE (7 ngày sau `planExpiresAt`) | `GRACE` → `FREE` | Không có trạng thái "mất dữ liệu"; dữ liệu giữ nguyên (§21 Phase 1) |
| Thanh toán thành công (gia hạn hoặc nâng cấp) | `GRACE` / `FREE` → `ACTIVE` | Kích hoạt theo §7.4. Mỗi kỳ trả tiền mới hết hạn thì được ân hạn 7 ngày mới |
| Thanh toán thành công (khi đang TRIAL) | `TRIAL` → `ACTIVE` | Hết thử sớm (mua sớm) theo §7.4; `planExpiresAt` tính từ ngày thanh toán, không cộng dồn thời gian thử còn lại |

- **Nguyên tắc chung: trạng thái chỉ được tính lại qua hàm `getBillingStatus` + hành động thanh toán được xác nhận**, không cho phép sửa tay trạng thái billing của tenant ở bất kỳ API nào (kể cả Super Admin — muốn tạm dừng thì dùng cơ chế khoá tay §17.8).
- Ghi chú cho dev: `trialEndsAt` của tenant `SELF_SERVE` bằng thời điểm tạo + số ngày dùng thử hiện hành (§7.2), trừ khi tenant đã mua gói trước khi hết thử (thì thành `ACTIVE` theo §7.4).

### 3.3. Hết hạn thì chặn gì — và cái gì luôn mở

- **Hết hạn (FREE) chỉ chặn tạo mới:** tạo sự kiện mới, mở thêm sự kiện OPEN vượt hạn mức, đăng ký mới vượt sức chứa, mời tài khoản mới vượt hạn mức, bật cấu hình tính năng nâng cao mới, tạo tên miền riêng mới. Không chặn đọc, xuất dữ liệu, đăng nhập, thanh toán.
- **Luôn mở ở mọi trạng thái (TRIAL / FREE / ACTIVE / GRACE):** lễ tân quét QR check-in, màn chào sự kiện, trang vé, xem báo cáo, xuất Excel, email nhắc cho đăng ký đã có. **Check-in không bao giờ bị khoá vì lý do billing** — khách đã trả tiền/khách đã đăng ký không bao giờ bị chặn ở cổng vì tenant hết hạn.
- **Mọi thứ đang chạy vẫn chạy:** cấu hình tính năng nâng cao (đẩy dữ liệu, nhúng, tên miền riêng) đã bật trước khi hết hạn vẫn chạy cho **sự kiện đang OPEN** tới khi sự kiện đó đóng; hết hạn chỉ chặn bật mới và chặn áp dụng cho sự kiện mới (§2.3). Không hỏng website hay tên miền của khách giữa chừng.
- Không được xoá dữ liệu tenant khi hết hạn (tự động hay bằng tay). Xoá tenant chỉ theo §22.5 Phase 1 (Super Admin tự xoá, có lý do, có xác nhận).
- Khi tenant hết hạn (GRACE/FREE), Super Admin thấy cảnh báo trong danh sách tenant.
- **GRACE nhắc ngày 0, ngày 5, ngày 7** (xem §11) — GRACE không khoá gì cả, chỉ hiện banner + gửi email nhắc.

### 3.4. Ranh giới MANUAL / SELF_SERVE

- Tenant `SELF_SERVE` = tenant tự đăng ký thử (tức `registrationSource` = `TRIAL` hoặc `SELF`). Tenant `MANUAL` = tenant Super Admin tạo tay (API #21 Phase 1, tức mọi tenant Phase 1 hiện tại, kể cả INTERNAL / CUSTOM thu tiền tay).
- `registrationSource` trong Phase 1 §17.11 là `MANUAL` (Phase 1 không có tự đăng ký); **`TRIAL` và `SELF` là 2 giá trị dành sẵn cho Batch 2**.
- `MANUAL` **không tự chuyển trạng thái** (hết hạn chỉ cảnh báo 30/7/1 ngày ở §17.10 Phase 1, không tự chuyển sang FREE, chỉ Super Admin khoá tay theo §17.8). `SELF_SERVE` **tự chuyển trạng thái** theo §3.2.
- **Tenant MANUAL mua qua payOS thì chuyển sang SELF_SERVE:** khi tenant MANUAL thanh toán thành công 1 đơn qua payOS (`activateOrder`), tenant đó từ đó áp hành vi SELF_SERVE (tự chuyển trạng thái theo §3.2 cho các kỳ sau). Không sửa `registrationSource` gốc (giữ nguyên lịch sử tạo) — hệ thống coi tenant là SELF_SERVE về mặt billing nếu `registrationSource` ∈ {`TRIAL`, `SELF`} **HOẶC** đã từng trả tiền qua payOS (có dòng `subscriptions`). Tenant `INTERNAL` luôn là `MANUAL` và không bao giờ tự chuyển trạng thái (kể cả khi có thanh toán tay ngoài hệ thống).

### 3.5. Cổng tính năng (để không bán nhầm) — một công thức duy nhất

- **Công thức duy nhất:** `được phép dùng tính năng = (gói cho phép theo §2.3 HOẶC có dòng grant trong `tenant_feature_grants`) VÀ (cờ (flag) của tính năng đang BẬT)`. Mọi điểm kiểm tra đều dùng đúng công thức này — không có công thức thứ hai, không kiểm tra riêng lẻ ở từng route.
  - "Gói cho phép": Dùng thử mở tên miền riêng, đẩy dữ liệu, nhúng (riêng hai tuỳ chọn **Email riêng** mặc định khoá ở Dùng thử theo đề xuất C.10, §2.3 — **ĐỀ XUẤT — CHƯA CHỐT**); Nâng cao/Doanh nghiệp đủ tính năng (kể cả Email riêng nhà cung cấp có sẵn và tự nhập máy chủ riêng); Cơ bản mở Email riêng nhà cung cấp có sẵn (nếu chốt C.10) nhưng khoá đẩy dữ liệu, nhúng và tự nhập máy chủ SMTP; Miễn phí/Lẻ chỉ có tính năng Cơ bản (§2.3). Riêng sự kiện có đơn EVENT còn hiệu lực: tính năng cho sự kiện đó = hợp của gói tenant và gói lẻ (§3.1).
  - "Cờ đang BẬT" gồm *(cập nhật 2026-11-19 theo E.2 — tách rạch ròi 2 cờ tên miền web vs email riêng)*: công tắc tổng `dataPushEnabled` (Super Admin, §25.8 Phase 1 — tắt thì dừng mọi đẩy dữ liệu toàn hệ thống); cờ nhúng của sự kiện (`events.embedConfig.enabled`); **(a) cờ tên miền riêng của web:** `feature_flags.custom_domains` + cấu hình & giới hạn tên miền theo §17.9 (`event_domains` — Phase 1); **(b) cờ email riêng của tenant:** nút bật `email_settings.customEmailServerEnabled = true` **VÀ** trạng thái thật `email_settings.customEmailStatus = ACTIVE` (cùng xác thực SPF/DKIM/DMARC khi gửi từ tên miền riêng Mức 2 ở Phase 1 §10.5) và không bị Super Admin bật công tắc tạm dừng gửi thư theo tenant (§10.8 nhóm 6). **Hai cờ (a) tên miền web và (b) email riêng hoàn toàn độc lập.** Cờ tính năng của Phase 1 (`custom_domains`, `embed`) vẫn nằm trong công thức này — không bỏ qua: nếu cờ Phase 1 tắt thì tính năng bị chặn dù gói cho phép.
- Đẩy dữ liệu (§25.8 Phase 1) và nhúng (§26 Phase 1) là **tính năng của gói Nâng cao** (và Dùng thử); Cơ bản, Miễn phí và Lẻ bị chặn ở server. Tương tự đối với **Email riêng** *(theo ĐỀ XUẤT — CHƯA CHỐT ở §2.3 C.10)*: nhà cung cấp có sẵn chặn Dùng thử/Miễn phí/Lẻ; tự nhập máy chủ gửi thư riêng chặn Dùng thử/Miễn phí/Lẻ/Cơ bản (test E-24). Khoá được **chặn ở server tại đúng các điểm kiểm soát**: API #30 (tạo/sửa cấu hình đẩy + worker đẩy), API #32 (bật/tắt nhúng + sửa danh sách trang), route phục vụ bản nhúng, API #15 (`PATCH /api/admin/settings/email` khi cấu hình email riêng — chặn tự nhập máy chủ với Cơ bản / chặn cả email riêng với Dùng thử, Miễn phí, Lẻ nếu chưa có grant) và hàm `resolveEmailRoute` (Phase 1 §8.4), cộng trang cấu hình tương ứng. Ẩn nút ở giao diện là chưa đủ — gọi thẳng API cũng phải trả `403` mã `PLAN_FEATURE_LOCKED` (có test §13, E-24).
- **Ghi chú trước khi triển khai cổng nhúng:** BT-01/02 (nhúng BẬT) vẫn chưa được kiểm lại trên staging (§0.1). B2-0 phải xác nhận hành vi nhúng khi bật (`frame-ancestors`, form embed) hoạt động đúng trước khi đặt cổng tính năng lên nó; nếu nhúng BẬT có lỗi thì sửa theo quy trình BT trước khi mở bán gói Nâng cao.
- **Tương thích ngược (grandfather):** tenant Cơ bản (hoặc tenant đang có sẵn từ Phase 1) **đã bật** tính năng này từ Phase 1 thì dùng tiếp, không khoá lại. Cơ chế: bảng mới `tenant_feature_grants` (§9), mỗi dòng = 1 tính năng cho 1 tenant (`WEBHOOK` / `EMBED` / `CUSTOM_EMAIL` — `CUSTOM_EMAIL` thêm 2026-11-19 theo E.3/C.10), do Super Admin cấp/thu hồi ở nhóm 11 (thu hồi có audit + xác nhận + email thông báo cho tenant loại `SYSTEM_NOTICE`, §11). Tính năng cấp riêng **không nằm trong `planLimits`** — `planLimits` chỉ có 4 khoá số của §17.9 Phase 1. Kiểm tra quyền = công thức duy nhất ở trên.
- **Migration backfill (idempotent, 1 file riêng):** quét tenant Cơ bản có cấu hình đẩy dữ liệu đang bật (`event_integrations` có bản ghi đang hoạt động) hoặc nhúng đang bật (`events.embedConfig.enabled = true`), **và quét mọi tenant từ Phase 1 có cấu hình email riêng đang bật (`email_settings` với `scope = TENANT` và `customEmailServerEnabled = true`)** *(thêm 2026-11-19 theo E.3)* → tạo dòng grant tương ứng (`WEBHOOK` / `EMBED` / `CUSTOM_EMAIL`), ghi `grantedAt`, `grantedBy = "SYSTEM_BACKFILL"`, `reason = "Đã bật từ Phase 1"`, ghi audit. Super Admin xem được danh sách grant ở nhóm 11 và thu hồi được từng grant.
- Tính năng cho phép `INTERNAL`: `WEBHOOK`, `EMBED`, `CUSTOM_EMAIL`, `custom_domain` — đủ tính năng, không bị chặn.
- Khách Cơ bản/Miễn phí/Lẻ bấm vào tính năng khoá: thấy ổ khoá + 1 câu mô tả + nút "Nâng cấp để dùng" → trang so sánh gói (§2.3). Không được hiện lỗi kỹ thuật.

### 3.6. Kiểm hạn mức ở mọi điểm chuyển trạng thái + giữ chỗ nguyên tử

- Hạn mức không chỉ kiểm lúc tạo sự kiện. Kiểm ở: tạo sự kiện, **DRAFT→OPEN**, **mở lại sự kiện đã đóng**, mời user mới, đăng ký mới.
- **Chặn không tạo thêm sự kiện OPEN khi hết hạn:** chuyển `DRAFT` → `OPEN` và mở lại sự kiện đã đóng đều phải qua kiểm tra hạn mức (giống tạo sự kiện mới). Lỗi `422` mã `PLAN_EVENT_LIMIT`. Có test §13.
- **Sự kiện mua lẻ loại khỏi phép đếm sự kiện OPEN:** sự kiện đang được bao phủ bởi đơn EVENT còn hiệu lực (§2.6) **không tính** vào số sự kiện OPEN của tenant khi kiểm hạn mức — tenant hết hạn mức sự kiện OPEN vẫn mở được sự kiện đã mua lẻ. Khi đơn EVENT hết hiệu lực (qua ngày sự kiện) thì sự kiện đó tính lại vào hạn mức như bình thường.
- **Mời tài khoản cũng đếm vào giới hạn tài khoản:** lời mời đang chờ (`PENDING`) cũng tính vào giới hạn tài khoản nội bộ (§17.9) — không lách được bằng cách mời rồi để đó. Khi lời mời hết hạn hoặc bị thu hồi thì nhả chỗ. Lỗi `422` mã `PLAN_USER_LIMIT`.
- **Đăng ký vượt hạn mức sự kiện:** hành xử như hết sức chứa (§6.6 Phase 1): đếm **số đăng ký** (cùng tập trạng thái giữ chỗ của §6.6/§25.5 Phase 1), không đếm số người đi cùng; kiểm trong **cùng transaction nguyên tử** với kiểm sức chứa.
- **Giữ chỗ nguyên tử (chống vượt sức chứa khi mở bán):** việc ghi đăng ký và việc tăng bộ đếm giữ chỗ phải xảy ra trong **cùng 1 transaction**, với khoá dòng sự kiện (`SELECT ... FOR UPDATE` trên dòng `events`) hoặc tăng bộ đếm có điều kiện (`UPDATE ... SET count = count + 1 WHERE count < cap` — chỉ tăng khi còn chỗ). 100 đăng ký cùng lúc vào sự kiện sức chứa 30 thì đúng 30 đăng ký thành công, 70 còn lại bị từ chối (test P2-43). Không được kiểm sức chứa bằng cách đọc rồi ghi ở 2 bước riêng (sẽ vượt cap khi có nhiều yêu cầu đồng thời).
- **Đếm lượt đăng ký bị từ chối vì hết chỗ (§5.6):** mỗi lần đăng ký bị từ chối vì sự kiện đã đủ sức chứa/hạn mức thì tăng bộ đếm trong bảng `event_rejection_counts` (`eventId`, `rejectedCount`, `lastRejectedAt`) — **chỉ đếm số, không lưu thông tin người bị từ chối** (không tên, không SĐT, không email). Bộ đếm dùng để hiện banner "cơ hội đã mất" cho Admin ở mốc 80% và 100% (§5.6).
- Vượt hạn mức trả `422` mã `PLAN_EVENT_LIMIT` / `PLAN_DOMAIN_LIMIT` / `PLAN_USER_LIMIT`, thông báo bằng tiếng người mua kèm nút nâng cấp (§18.2 Phase 1).
- Vượt hạn mức trả `422` mã `PLAN_EVENT_LIMIT` / `PLAN_DOMAIN_LIMIT` / `PLAN_USER_LIMIT`, thông báo bằng tiếng người mua kèm nút nâng cấp (§18.2 Phase 1).

---

## 4. Dùng thử (tự đăng ký) — số ngày do Super Admin cấu hình (§7.2), mặc định 14 ngày

### 4.1. Luồng đăng ký thử (sơ đồ: Phụ lục B.1)

1. **Trang bán → bấm "Dùng thử miễn phí N ngày"** (N = số ngày dùng thử hiện hành, mặc định 14 — §7.2) → form đăng ký thử (B2-02): nhập **Tên công ty/tổ chức** + **Tên người liên hệ** + **Số điện thoại** + **Email công việc** + ô tích "Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật" (§4.3 — **không tích sẵn**, khách phải tự tích mới nộp được). **Không có ô mật khẩu** — mật khẩu do Supabase Auth giữ theo §11.2/§12.3 Phase 1, app không tự lưu hash (không có cột `passwordHash`). Form có CAPTCHA (§12) và giới hạn gửi (§12): quá giới hạn → trả `429` + thông báo chung "Bạn đã gửi quá nhiều lần, vui lòng thử lại sau." — không tiết lộ đã chạm giới hạn nào.
2. **Nộp form → hệ tạo 1 dòng `trial_signups`** (trạng thái `PENDING`, token ngẫu nhiên ≥ 32 ký tự, đã hash, hết hạn 24 giờ) và gửi email xác thực (scope SYSTEM, §11). **Chưa tạo tenant ở bước này.** Dòng `trial_signups` lưu kèm `ipHash` (IP đã băm — không lưu IP thô) và UTM (§5.5) để đối soát lạm dụng.
3. **Trang sau khi nộp chỉ hiện 1 câu chung, giống nhau cho mọi trường hợp:** "Nếu email này chưa có tài khoản, bạn sẽ nhận được email xác thực trong vài phút." — **không tiết lộ email đã tồn tại hay chưa** (§12.6 Phase 1).
4. **Xác thực email (B2-03, 24 giờ):** khách bấm link xác thực → hệ tạo tài khoản Supabase Auth (khách tự đặt mật khẩu theo luồng mời của §11.2 Phase 1) + tạo tenant (`registrationSource = TRIAL`, `plan = STANDARD`, `planStartedAt = now`, `planExpiresAt = now + số ngày dùng thử hiện hành (§7.2)`) + tạo sẵn **1 sự kiện mẫu từ seed §22** (trạng thái `DRAFT` — khách tự bấm mở sau khi xem). **Sự kiện mẫu là sự kiện thường của tenant, tạo từ cùng cơ chế seed/preset của §22 Phase 1 — không phải sự kiện mẫu hệ thống duy nhất của §22** (sự kiện mẫu hệ thống chỉ có 1, dùng để demo chung). Vì là `DRAFT` nên nó không tính vào hạn mức 1 sự kiện OPEN của thử; khi tenant mở nó lên thì nó tính là 1 sự kiện OPEN như bình thường. Khách vào console dùng ngay.
5. **Email đăng ký trùng:** nếu đã có dòng `trial_signups` PENDING chưa hết hạn → gửi lại email xác thực (vẫn hiện câu chung ở bước 3). Nếu email đã có tenant → vẫn hiện câu chung, không gửi gì thêm, không tiết lộ. Token hết hạn 24 giờ → khách đăng ký lại từ đầu (dòng cũ chuyển `EXPIRED`).
6. **Hết thời hạn thử → về gói Miễn phí (§3.2):** hết thử thì tenant chuyển sang `FREE` (1 sự kiện OPEN / 30 đăng ký / tính năng Cơ bản / có dòng "Check-in bởi …") — **không qua GRACE, không khoá**. Dữ liệu giữ nguyên. Hệ gửi email "Đã hết hạn dùng thử — bạn đang dùng gói Miễn phí" kèm nút nâng cấp (§4.2, §11).
7. **Chuyển hướng sau xác thực:** khách thấy đúng trang **"Hướng dẫn nhanh" 6 việc (§18.16 Phase 1)** trong Tenant Admin Portal — **không tạo checklist onboarding riêng** (FINAL §5.3 cấm tạo checklist thứ hai). Batch 2 chỉ thêm banner dùng thử (đếm ngược + nút nâng cấp). Sự kiện mẫu (§4.1 bước 4) có sẵn trong console để khách bấm xem ngay, kèm nút "Điền ví dụ sẵn" theo §18.16.
8. **Đăng ký thử khi bảo trì bật:** form đăng ký thử là form công khai nên tuân theo chế độ bảo trì Phase 1 (§0.2): khi bảo trì bật, form hiện trang "Hệ thống đang bảo trì" thay vì form đăng ký. (User có thể đổi quy tắc này ở §16 quyết định 14.)


### 4.2. Nhắc hết hạn dùng thử — theo "còn mấy ngày", không theo mốc cứng

| Mốc (tính từ `trialDays` hiện hành, không hard-code số ngày) | Hành động |
|---|---|
| Còn 4 ngày (`trialDays` − 4) | Email "Bạn còn 4 ngày dùng thử" + gợi ý tạo sự kiện đầu tiên (nếu chưa có) |
| Còn 1 ngày (`trialDays` − 1) | Email "Ngày mai hết hạn dùng thử" + nút "Nâng cấp ngay" |
| Ngày cuối (`trialDays`, tức ngày hết hạn) | Email "Hôm nay là ngày cuối dùng thử" + nút "Nâng cấp ngay" |
| Hết hạn (về Miễn phí) | Email "Đã hết hạn dùng thử — bạn đang dùng gói Miễn phí" + nút "Nâng cấp ngay" (nêu rõ những tính năng đã mất: tên miền riêng, đẩy dữ liệu, nhúng — đòn "dùng thử đảo chiều", §5.6) |

- **Mốc nhắc tính tương đối theo `trialDays`, không hard-code 10/13/14** (lỗi ở v1: đặt thử 7 ngày thì ngày 10 và 13 không bao giờ xảy ra). Với `trialDays` = 14 thì các mốc rơi đúng ngày 10/13/14; với 7 ngày thì rơi vào ngày 3/6/7; với 30 ngày thì rơi vào ngày 26/29/30. Nếu `trialDays` < 5 thì chỉ gửi mốc "còn 1 ngày" và "ngày cuối" (bỏ mốc "còn 4 ngày" vì đã qua).
- **Nhắc theo ngày sự kiện:** 3 ngày trước ngày diễn ra của mỗi sự kiện OPEN (có đăng ký), hệ gửi Admin tenant 1 email nhắc "Sự kiện X diễn ra sau 3 ngày — đã có Y đăng ký" (kèm link xem danh sách khách). Nhắc này chạy bằng cron nhắc (§9.2), không phụ thuộc trạng thái billing.
- Email nhắc (loại `SYSTEM_NOTICE`, §11) gửi qua mail hệ thống qua `resolveEmailRoute` (Phase 1 §8.4), không dùng cấu hình email riêng của tenant. Nội dung email nhắc có 1 câu kêu gọi hành động rõ ràng + nút "Nâng cấp ngay" dẫn tới trang chọn gói trong console.
- **Từ khi còn 4 ngày: banner đếm ngược trong console** ("Còn X ngày dùng thử") + nút nâng cấp.
- **Mỗi email nhắc có khoá chống trùng** (idempotency key = tenant + loại nhắc + ngày) — gửi trùng là lỗi theo chuẩn Phase 1. Cron nhắc và cron xử lý đơn hết hạn là **2 route riêng** (§9.2).
- **Email hệ thống đã cấu hình và điều kiện Gói E1 *(cập nhật 2026-11-19 — E.1)*:** user đổi provider BREVO → SMTP trong Super Admin console ngày 2026-11-18 — email xác thực thử (§4.1 bước 2) và email nhắc hết hạn gửi qua mail hệ thống (§11). Xem §0.1. **Gói E1 (email, §15) là điều kiện trước gói b:** cấm rơi về `localhost` khi thiếu cấu hình (C.11), hàm `resolveEmailRoute` duy nhất (C.1), kiểm tra sức khoẻ hằng ngày và các ca an toàn email phải xong trước gói b.


### 4.3. Đồng ý khi đăng ký thử (riêng với đồng ý đăng ký sự kiện)

- Form đăng ký thử có **1 ô đồng ý riêng** (không phải ô đồng ý của §25.9 Phase 1 — ô đó chỉ áp dụng cho đăng ký tham dự sự kiện): "Tôi đồng ý với **Điều khoản sử dụng** và **Chính sách bảo mật** của dịch vụ." Ô này bắt buộc tích mới được gửi form; không tích sẵn.
- **Điều khoản sử dụng + Chính sách bảo mật của dịch vụ SaaS là văn bản mới** (khác với văn bản đồng ý đăng ký sự kiện §25.9 Phase 1). Văn bản này phải được **Legal duyệt trước khi mở bán** (tương tự §25.9 Phase 1 yêu cầu Legal duyệt văn bản đồng ý — văn bản đó hiện vẫn là `vDRAFT-0.0`, BT-60). Nếu Legal chưa duyệt thì không được mở đăng ký thử công khai.
- Lưu bằng chứng đồng ý: `trial_signups` ghi `termsVersion` (phiên bản Điều khoản) + `privacyVersion` (phiên bản Chính sách) + thời điểm đồng ý. Khi Điều khoản/Chính sách đổi phiên bản, tenant cũ không cần đồng ý lại để tiếp tục dùng (chỉ áp dụng cho đăng ký mới), nhưng Super Admin phải ghi lại phiên bản mới trong `trial_signups` khi tenant gia hạn lần đầu sau khi đổi (để có bằng chứng tenant đã thấy phiên bản mới).

---


### 4.4. Từ dùng thử đến check-in mẫu (luồng UX chuẩn — test P2-26)

- Khách thử phải tự làm được toàn bộ luồng sau **trong 15 phút, không cần ai hướng dẫn** (chuẩn §18.16): đăng ký thử → xác thực email → vào console → mở sự kiện mẫu → đăng ký 1 khách thử (chính mình) → nhận vé QR qua email → quét tại màn lễ tân → check-in thành công, tên hiện trên màn chào sự kiện.
- Luồng này chỉ dùng cơ chế Phase 1 đã có (form đăng ký §6, vé QR §7–§8, lễ tân §10.1, màn chào §10.2) — **không thêm màn hình hay luồng riêng cho thử.** Sự kiện mẫu ở trạng thái DRAFT khi tạo (§4.1 bước 4); khách tự bấm mở.
- Nếu khách kẹt ở bước nào thì bước đó là lỗi UX phải sửa (theo chuẩn kiểm thử §18.16: hỏi/kẹt ở bước nào thì bước đó FAIL).


### 4.5. Dữ liệu thử — không tự xoá

- Hết thử (về Miễn phí) hay hết hạn gói trả tiền (qua GRACE rồi về Miễn phí): dữ liệu **giữ nguyên** (§21 Phase 1: không tự xoá, không tự đặt thời hạn). **Không có job nào xoá tenant thử sau 30 ngày hay sau bất kỳ số ngày nào.** Super Admin chỉ được xoá theo lệnh tay có audit như §21 Phase 1.

## 5. Trang bán & landing

### 5.1. Tên miền & đường dẫn

- **Trang bán không đặt ở gốc wildcard subdomain** (`checkin.picity.vn`) vì gốc đó là nơi hệ thống cấp subdomain cho tenant (`<tenant>.checkin.picity.vn`). Đặt trang bán ở đó sẽ đụng độ định tuyến tenant. Trang bán đặt ở **host riêng** (ví dụ `www.checkin.picity.vn`, hoặc tên miền riêng — chốt ở §16 quyết định 3) và mọi link trong hệ thống trỏ tới host đó.
- Đường dẫn: `/pricing` (bảng giá), `/trial` (form đăng ký thử), `/checkout` (trang thanh toán), `/billing` (xem đơn), `/features`, `/faq`, `/contact`.
- **Slug sự kiện bị cấm:** hệ thống chặn tạo slug sự kiện trùng các từ dành riêng: `pricing`, `admin`, `www`, `api`, `super`, `login`, `billing`, `trial`, `checkout`, `webhook`, `static`, `_next`, `favicon.ico`. Kiểm ở API tạo/cập nhật slug, trả `422` mã `SLUG_RESERVED` kèm gợi ý slug khác. Danh sách này lưu ở **1 hằng số duy nhất**, dùng chung cho cả tạo sự kiện và kiểm tra định tuyến. (Bổ sung vào danh sách slug cấm của Phase 1 §17.3 — Phase 1 đã có danh sách slug cấm riêng cho sự kiện; Batch 2 thêm các slug này vào cùng danh sách đó, không tạo danh sách mới.)

### 5.2. Nội dung trang bán (phải có — wireframe: Phụ lục D.1)

- **Bảng giá 6 bậc** (Dùng thử / Miễn phí / Lẻ 1 sự kiện / Cơ bản / Nâng cao / Doanh nghiệp "Liên hệ" — §2.1) — số lấy từ `plan_prices` + `event_tier_prices` qua cùng hàm `getEffectiveLimits` (§2.2), không hard-code. Hiển thị số tiền tiết kiệm năm (tính từ DB, §2.4). Gói Nâng cao đánh dấu "Phổ biến nhất". **Hiện giá mỗi sự kiện** ở bảng giá: dưới mỗi gói tháng ghi "≈ Xđ/sự kiện" (giá tháng ÷ số sự kiện của gói — Cơ bản 49.000đ ÷ 5 = 9.800đ/sự kiện, Nâng cao 99.000đ ÷ 20 = 4.950đ/sự kiện), để khách tự thấy gói tháng rẻ hơn mua lẻ.
- **Mục "Chỉ cần 1 sự kiện?"** — gói lẻ theo sự kiện (§2.6): chỉ 1 mức duy nhất (≤100 khách — 29.000đ/sự kiện, tính năng Cơ bản, hiệu lực tới hết ngày sự kiện). Nút "Mua lẻ cho 1 sự kiện" dẫn tới đăng ký thử (nếu chưa có tài khoản) hoặc tới trang tạo sự kiện (nếu đã đăng nhập).
- **Dòng chữ bắt buộc trên trang:** "Không phí khởi tạo. Không tự động trừ tiền." + "Dùng thử N ngày — không cần thẻ." (N = số ngày dùng thử hiện hành, lấy từ B2-01 — không hard-code "14 ngày".)
- **Tên tính năng dùng đúng nhãn người mua (§18.2 Phase 1):** "Tên miền riêng", "Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác", "Nhúng form vào website của bạn", "Email riêng" *(nhà cung cấp có sẵn / tự nhập máy chủ gửi thư)*. Không hiện chữ webhook / embed / API / SMTP / plan code. (Đồng thời tuân thủ quy tắc sanitize BT-09 §0.2: không dùng "LCD" — dùng "màn chào sự kiện"; không dùng "duyệt khung giờ" — dùng "chọn khung giờ tham dự". Có test quét chữ cấm ở §13.)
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

- **Công cụ:** Google Analytics 4 (GA4). **`gtag` chỉ đặt ở trang bán** (sự kiện `view_pricing` — xem bảng giá); **mọi sự kiện còn lại gửi phía máy chủ bằng Measurement Protocol** (`trial_signup`, `trial_verified`, `event_created`, `first_checkin`, `payment_success` — gửi từ server khi API thành công, không bắn từ console/màn lễ tân). Lý do: `event_created` bắn từ console và `first_checkin` bắn từ màn lễ tân (client) sẽ mất khi mất mạng/adblock và khó chống trùng — gửi server-side thì chính xác và chống trùng được bằng cờ trong DB (§9). Biến môi trường: `NEXT_PUBLIC_GA4_MEASUREMENT_ID` (client, chỉ trang bán), `GA4_API_SECRET` (server). Chưa có measurement ID → tracking là no-op, không lỗi, không chặn luồng người dùng. Mọi lệnh tracking đều bọc try/catch, fire-and-forget — tracking lỗi không bao giờ chặn người dùng. Chỉ bật khi user chốt ở §16 quyết định 9.
- **Banner đồng ý cookie:** vì trang bán dùng `gtag` (đặt cookie), trang bán phải có banner đồng ý cookie (chấp nhận/từ chối) trước khi tải `gtag` — không tải `gtag` khi khách chưa đồng ý. Khách từ chối thì `view_pricing` không bắn, các sự kiện server-side vẫn bắn (không dùng cookie, chỉ dùng ID nội bộ).
- **UTM:** lần đầu vào trang bán, hệ đọc `utm_source/medium/campaign/term/content` từ URL, lưu vào localStorage (first-touch, giữ 30 ngày) và gắn vào sự kiện `trial_signup` + `payment_success`. Đồng thời lưu `utm_source/medium/campaign` (tối đa 100 ký tự mỗi trường, nullable) vào `trial_signups` và `orders` để đối soát chiến dịch. Không thêm cột vào bảng Phase 1.
- **6 sự kiện chuyển đổi (phễu) — tên sự kiện cố định, không đổi (không chứa PII — không email/SĐT/tên/công ty trong tham số sự kiện):**

  | # | Sự kiện | Khi nào bắn | Dữ liệu kèm theo | Chống trùng |
  |---|---|---|---|---|
  | 1 | `view_pricing` | Người dùng xem tới bảng giá (trang bán) | `page_location` | 1 lần / lượt xem trang |
  | 2 | `trial_signup` | B2-02 thành công | UTM đã lưu | 1 lần / `trial_signup` id |
  | 3 | `trial_verified` | B2-03 thành công (tenant tạo xong) | — | 1 lần / tenant id |
  | 4 | `event_created` | Tenant `SELF_SERVE` tạo sự kiện đầu tiên (gửi phía máy chủ từ API tạo sự kiện Phase 1, không bắn từ console) | `event_kind` (tên preset) | Chỉ bắn khi đây là sự kiện đầu tiên của tenant |
  | 5 | `first_checkin` | Check-in thành công đầu tiên trên mọi sự kiện của tenant (gửi phía máy chủ từ API check-in §10.1 Phase 1, không bắn từ màn lễ tân) | — | Chỉ bắn 1 lần / tenant |
  | 6 | `payment_success` | `activateOrder` thành công (server, Measurement Protocol) | `value` = số tiền (VNĐ), `currency` = `VND`, `transaction_id` = `orderDisplayCode`, `plan` = tên bán, `discount` = số tiền giảm (VNĐ, 0 nếu không dùng mã) | 1 lần / `orderId` — cờ `orders.conversionSent` (§9); gửi lỗi thì thử lại tối đa 3 lần qua hàng đợi `jobs`, cờ chống gửi trùng |

- **Cấm gửi dữ liệu cá nhân nhạy cảm:** không email, không SĐT, không tên, không tên công ty trong bất kỳ tham số sự kiện nào. Chỉ dùng ID nội bộ (UUID) + tên bán + số tiền. GA4 mặc định ẩn danh IP.
- **Gắn tracking server-side vào API Phase 1 (`event_created`, `first_checkin`) chỉ được thêm, không được sửa luồng:** 1 hàm `trackServer()` duy nhất gọi Measurement Protocol từ server sau khi API thành công; chưa cấu hình GA4 thì `trackServer()` không làm gì; tracking lỗi không ảnh hưởng check-in hay tạo sự kiện.
- **Báo cáo phễu xem trong GA4** — Batch 2 không xây dashboard riêng.

---

### 5.6. Chiêu bán — dùng số thật, để sản phẩm tự đi bán (Batch 2)

Tư duy ngược: không hỏi "làm sao để khách trả tiền", mà hỏi "làm sao để khách tự thấy mình đang mất gì". 5 đòn dưới đây đều dùng dữ liệu hệ đã có; 3 đòn đầu vào Batch 2, 2 đòn sau để batch sau.

**1. Dòng "Check-in bởi …" — biến sự kiện của khách thành quảng cáo của mình.**
- **Hiện ở đâu:** dòng branding hiện trên **thiệp mời công khai** (hàm render thiệp Phase 1 §19.2), **vé** (hàm render vé §8.2 Phase 1) và **màn chào sự kiện** (hàm render §10.2 Phase 1) — cả 3 nơi dùng chung 1 quy tắc.
- **Hiện/ẩn theo gói (tự động, lúc render — qua hàm `can()`/kiểm tra gói):** **HIỆN** ở Dùng thử, Miễn phí và sự kiện mua lẻ (đơn EVENT còn hiệu lực); **ẨN** ở gói tháng (Cơ bản/Nâng cao/Doanh nghiệp — tenant đang `ACTIVE`/`GRACE` trên gói trả tiền). Dùng thử hiện dòng này vì dùng thử là bậc miễn phí (dù mở nhiều tính năng nâng cao) — gỡ dòng này là quyền lợi của gói tháng.
- **Tenant KHÔNG có nút bật/tắt để tự gỡ** — việc hiện/ẩn là tự động theo gói, không có cấu hình nào cho tenant tự tắt dòng này. Tenant muốn gỡ thì nâng lên gói tháng.
- **Nội dung dòng branding** (ví dụ "Check-in bởi Picity") là **cấu hình toàn hệ thống do Super Admin đặt** (nhóm 11 "Bán hàng" hoặc cài đặt hệ thống — B2-0 chốt vị trí chính xác, ghi `DECISIONS-LOG.md`), **không phải cấu hình từng tenant**. Đổi nội dung thì mọi thiệp/vé/màn chào của bậc miễn phí/lẻ đổi theo ngay (render lúc yêu cầu, không lưu cứng vào ảnh thiệp đã phát — thiệp PNG đã gửi qua email giữ nguyên nội dung lúc gửi).
- **Cập nhật trong admin tenant (2 chỗ, không thêm nút bật/tắt):**
  - **Xem trước thiệp/vé và màn chào:** Wizard Bước 3 (xem trước thiệp), trang chi tiết vé và xem trước màn chào sự kiện render dòng branding bằng **đúng hàm template như bản công khai**, để tenant thấy đúng như khách sẽ thấy (hiện ở Miễn phí/Lẻ/Dùng thử, ẩn ở gói tháng). Không render riêng 1 bản "xem trước không có branding" — xem trước và bản thật phải giống nhau.
  - **Trang Gói & nâng cấp trong console tenant:** liệt kê **"Gỡ dòng 'Check-in bởi …'"** là quyền lợi của gói tháng (Cơ bản/Nâng cao/Doanh nghiệp), kèm nút nâng cấp. Ở gói Miễn phí/Lẻ/Dùng thử thì hiện ghi chú "Nâng cấp lên gói tháng để gỡ dòng này" ngay dưới quyền lợi đó.
- Lễ mở bán có hàng trăm người đứng xem màn chào sự kiện, thiệp và trang đăng ký — trong đó có nhiều người cũng tổ chức sự kiện. Đây là kênh bán có đối tượng đúng nhất mà không tốn đồng nào.

**2. Đếm "cơ hội đã mất" bằng số thật.**
- Khi sự kiện chạm 80% sức chứa: banner trong console tenant hiện "Sự kiện X đã đủ 80% chỗ (Y/Z khách) — nâng cấp để nhận thêm khách" + nút xem gói. Khi chạm 100%: banner "Z lượt đăng ký đã bị từ chối từ [giờ] — nâng cấp để nhận lại những người sau" (Z = số lượt bị từ chối thật từ bộ đếm `event_rejection_counts`, §3.6 — **chỉ đếm số, không lưu thông tin người bị từ chối**). Đây là nỗi sợ bỏ lỡ có thật, không cần bịa số.
- **Màn chặn 100% có nút thanh toán ngay:** form đăng ký khi sự kiện đủ chỗ thì hiện "Sự kiện đã đủ chỗ" + nút "Nâng cấp để nhận thêm khách" (dẫn tới trang mua gói/nâng cấp, không phải trang lỗi chết).

**3. Dùng thử đảo chiều.**
- Cho khách dùng đủ tính năng gói Nâng cao 14 ngày (Dùng thử, §2.3), rồi hạ về gói Miễn phí giới hạn thay vì khoá (§3.2). Họ đã quen tên miền riêng, nhúng, đẩy dữ liệu — giờ mất đi thì muốn lấy lại ngay. Đòn này cần có gói Miễn phí vĩnh viễn (§2.1, §3.1). Email hết thử (§4.2) nêu rõ những tính năng đã mất + nút nâng cấp.

**4. Xin tiền đúng lúc vui nhất, không phải lúc hết hạn (một phần ở Batch 2).**
- **Batch 2:** ngay sau check-in đầu tiên hoặc khi sự kiện kết thúc, hệ gửi Admin tenant **báo cáo ngắn**: bao nhiêu đăng ký, bao nhiêu đã đến, tỉ lệ theo từng Sàn + liên kết xem báo cáo đầy đủ trong console. Báo cáo ngắn này miễn phí.
- **Để batch sau (KHÔNG làm ở Batch 2):** phần phân tích chi tiết bán thêm (danh sách người chưa đến để gọi lại, so sánh với sự kiện trước). **Không bao giờ khoá dữ liệu của chính khách:** xuất Excel phải luôn mở ở mọi gói (§3.3).

**5. Để người ra quyết định tự thấy (để batch sau, KHÔNG làm ở Batch 2).**
- Link "Kết quả sự kiện" đẹp để Admin gửi cho sếp trong 1 cú bấm (sếp xem số liệu của chính dự án mình thì tự hỏi "cái này là gì, mình mua thế nào"). Cần trang kết quả chia sẻ mới — để batch sau cho gọn Batch 2.

---

## 6. Thanh toán payOS

### 6.1. Tạo đơn & mã đơn

- payOS yêu cầu `orderCode` là **số nguyên int64** (đã kiểm chứng ở mọi SDK chính thức: Python `order_code: int`, Go `OrderCode int64`, .NET/Java `long`). **Cấm** gửi chuỗi `"PICITY-20261116-0001"` làm `orderCode` — API payOS sẽ từ chối.
- **`orders.payosOrderCode` (bigint): số nguyên ngẫu nhiên 52-bit** — lấy 52 bit ngẫu nhiên từ `crypto.randomBytes` (hoặc hàm tương đương), ép thành số nguyên dương < 2^53 (để JSON không mất chính xác khi gửi payOS), **không suy ra được từ thời gian tạo, tenant hay thứ tự đơn**. **Không** dùng chuỗi `"PICITY-…"` hay timestamp làm `orderCode` (payOS yêu cầu số nguyên). Mã này **không phải** mã hiển thị cho khách.
- **Mã hiển thị riêng:** `orders.orderDisplayCode` (chuỗi, chỉ để người đọc): `"PICITY-YYYYMMDD-NNNN"` (NNNN tăng dần theo ngày, unique) — mã này khách thấy trên biên nhận và email, dùng để tra cứu khi liên hệ hỗ trợ. **Không bao giờ gửi cho payOS.** NNNN lấy từ **bộ đếm có khoá**: bảng `order_counters` (`date` PK, `nextSeq`) — trong cùng transaction tạo đơn, khoá dòng của ngày hôm nay (`SELECT ... FOR UPDATE`, chưa có thì tạo dòng mới), tăng `nextSeq`, dùng số đó làm NNNN. 2 đơn tạo cùng lúc không được trùng mã hiển thị (test P2-53). Nội dung chuyển khoản do payOS tự quyết theo link thanh toán; hệ thống không tự đặt nội dung chuyển khoản.
- `payosOrderCode` có unique constraint; trùng thì sinh lại (tối đa 5 lần, quá 5 lần trả lỗi hệ thống, không tạo đơn). **Cấm** dùng Unix timestamp (mili-giây hay giây) làm mã đơn: timestamp đoán được và lộ thời gian tạo đơn (§12 "không đoán được").
- Số tiền: số nguyên VNĐ. **Mô tả gửi payOS: tối đa 9 ký tự** (giới hạn của payOS với tài khoản không liên kết qua payOS — B2-0 đối chiếu tài liệu payOS hiện hành và ghi lại; ví dụ dạng ngắn `"PICITY"` + mã ngắn, ví dụ `"PICITY1A2B"`). **Cấm** dùng mô tả dài hơn 9 ký tự. Mọi chi tiết payOS (giới hạn mô tả, danh sách trạng thái, cách ký webhook, thời gian hết hạn link) **phải đối chiếu tài liệu payOS hiện hành ở B2-0**; chỗ nào tài liệu khác spec thì theo tài liệu và ghi `DECISIONS-LOG.md`.
- **Hết hạn đơn: 15 phút** (`orders.expiredAt = now + 15 phút`). Hết hạn thì đơn chuyển `EXPIRED`; tiền đã vào (nếu có) đi theo đường giao dịch chưa khớp (§7.3).
- **Đồng hồ đếm ngược trên trang thanh toán (thêm ở bản HOÀN CHỈNH — user xác nhận ở §16 quyết định 15):** trang checkout/order hiện đồng hồ đếm ngược trực tiếp tới `expiredAt` ("Link thanh toán hết hạn sau 14:32") và thông báo rõ khi hết hạn ("Đơn đã hết hạn — vui lòng tạo đơn mới. Nếu bạn đã chuyển khoản, hệ thống sẽ đối soát và thông báo qua email."). Mục đích: 15 phút là ngắn; không có đồng hồ thì khách dễ trả sau khi hết hạn và rơi vào giao dịch chưa khớp (§7.3) không cần thiết.
- **Mức tối thiểu payOS:** giá cuối > 0 nhưng dưới mức chuyển tối thiểu của payOS thì không tạo được đơn (lỗi ở bước tạo đơn) — B2-0 xác nhận mức tối thiểu theo tài liệu payOS và ghi `DECISIONS-LOG.md`.

### 6.2. Tạo đơn & link thanh toán (sơ đồ: Phụ lục B.2)

1. Khách (đã đăng nhập, tenant `SELF_SERVE` hoặc `MANUAL` mua thêm) chọn gói + chu kỳ (tháng/năm) → hệ tạo `orders` (trạng thái `PENDING`, snapshot giá từ `plan_prices`, `expiredAt = now + 15 phút` — theo thời gian hết hạn link payOS, B2-0 xác nhận) → gọi payOS `createPaymentLink` (`orderCode` số nguyên §6.1, `amount`, `description`, `returnUrl`, `cancelUrl`) → trả về cho khách link + QR của payOS (ảnh/chuỗi QR lấy từ API cổng, không tự sinh QR "chay"). **1 tenant chỉ có 1 đơn PENDING cùng lúc** (đơn cũ chưa hết hạn thì trả lại link cũ).
1b. **Đơn EVENT (gói lẻ theo sự kiện, §2.6):** khách bấm "Mua gói cho sự kiện này" trên trang sự kiện → hệ tạo `orders` loại `EVENT` (`kind = EVENT`, `eventId` = sự kiện đó, `tier = SINGLE`, `plan` = NULL, `cycle` = NULL, `amountVnd` = giá mức duy nhất hiện hành từ `event_tier_prices` (29.000đ), `validUntil` = **23:59 ngày diễn ra sự kiện** (không phải +30 ngày — §2.6), `expiredAt` = now + 15 phút cho link thanh toán) → gọi payOS như đơn thường. Đơn EVENT **không đổi `tenants.plan`** và không tính vào hạn mức gói tháng. 1 tenant vẫn chỉ có 1 đơn PENDING cùng lúc (quy tắc chung). Không bán đơn EVENT cho sự kiện đã được gói tháng của tenant bao phủ (hệ chặn + báo "Sự kiện này đã được gói của bạn bao phủ") và không bán cho sự kiện đã diễn ra (ngày sự kiện < hôm nay). **Vượt 100 khách thì nâng lên gói tháng (§2.6):** khách mua gói tháng thì số tiền = giá gói tháng − số tiền đã trả cho đơn EVENT (lấy từ snapshot `amountVnd` của đơn EVENT gốc).
2. Khách thấy trang thanh toán với **QR VietQR động** (từ payOS) + số tiền + mã hiển thị `PICITY-YYYYMMDD-NNNN` + đồng hồ đếm ngược 15 phút (§6.1). Khách quét VietQR bằng app ngân hàng bất kỳ (50+ ngân hàng theo payOS) và chuyển đúng số tiền. Hệ thống **không** xác nhận thanh toán bằng ảnh chụp màn hình, không có luồng "gửi bill để duyệt".
3. payOS bắn webhook khi tiền vào → §6.4. Khách bấm "Tôi đã chuyển" cũng chỉ hiện trạng thái chờ xác nhận — không kích hoạt gói.
4. Nếu khách đóng trang mà chưa trả: đơn `PENDING` hết hạn sau 15 phút → `EXPIRED`. Khách quay lại thì thấy nút "Tạo đơn mới" (giá tính lại theo giá hiện tại).

### 6.3. Chuyển thiếu / chuyển thừa / giao dịch chưa khớp

- **Chuyển thiếu:** tiền vào ít hơn số tiền đơn → cộng dồn vào `paidAmount` (đơn chuyển `PARTIALLY_PAID`), chờ khách chuyển thêm cho đủ. **Chuyển bù thuộc đơn nào:** khách chuyển bù qua **link thanh toán mới** do hệ tạo cho cùng đơn (B2-04 trả lại link mới với số tiền còn thiếu `amountVnd − paidAmount`) hoặc Super Admin xác nhận tay (§6.5) — link payOS có số tiền cố định nên không thể chuyển bù vào link cũ. **B2-0 xác minh payOS có hỗ trợ tạo link mới cho phần còn thiếu của cùng đơn không; nếu không hỗ trợ thì phần thiếu đi vào `unmatched_payments`** (kèm `tenantId` + `orderId`, §7.3) để Super Admin áp tay. Đủ tiền thì kích hoạt (§6.4 bước 3). **Không có đường nào để tiền vào mà hệ thống "quên".**
- **Chuyển thừa:** phần thừa ghi vào `payments` (loại `OVERPAID`), đơn kích hoạt bình thường; phần thừa đưa vào hàng đợi `unmatched_payments` để Super Admin xử lý hoàn trả (§7.3). Không tự ý cộng phần thừa vào kỳ sau.
- **Chuyển thiếu rồi đơn hết hạn (quá 15 phút):** đơn chuyển `EXPIRED`, số tiền đã nhận **không biến mất** — chuyển vào `unmatched_payments` (§7.3) để Super Admin đối soát (áp vào đơn mới hoặc hoàn trả). Khách thấy thông báo: "Đã nhận Xđ, đơn đã hết hạn — bạn tạo đơn mới hoặc liên hệ hỗ trợ để được áp số tiền đã chuyển."
- **Giao dịch đến muộn (webhook tới sau khi đơn đã `EXPIRED`):** webhook vẫn được ghi nhận (`payment_webhook_events`) nhưng **không kích hoạt gói** (§6.4 — đơn đã ở trạng thái cuối). Số tiền chuyển vào `unmatched_payments` (§7.3) để Super Admin áp vào đơn mới hoặc hoàn trả. Khách nhận email: "Đã nhận được Xđ của bạn, đơn cũ đã hết hạn — hệ thống sẽ áp số tiền này vào đơn mới hoặc hoàn trả, bộ phận hỗ trợ sẽ liên hệ." Không có đường nào để tiền vào mà không có bản ghi và người xử lý.
- **Xử lý chung:** tiền vào nhưng không khớp đơn nào thì ghi vào `unmatched_payments` (ghi rõ: số tiền, mã tham chiếu ngân hàng `bankRef`, thời gian nhận, ghi chú lý do, **`tenantId` + `orderId` (nếu xác định được)** — §9.1: Super Admin phải biết khoản tiền thuộc khách nào và đơn nào thì mới xử lý được; email "tiền giữ" cũng cần biết gửi cho ai). Hệ thống **không tự kích hoạt** đơn nào từ giao dịch chưa khớp.
- **Super Admin xử lý ở nhóm 11 (§7.3):** xem danh sách giao dịch chưa khớp → chọn 1 giao dịch → **áp vào đơn mới** (tạo đơn mới cho tenant, ghi 1 payment loại `MANUAL` với `bankRef` = mã ngân hàng của giao dịch chưa khớp, số tiền = số tiền giao dịch; đơn sau đó đi theo luồng đã trả/thiếu/thừa bình thường — đủ tiền thì `activateOrder`, thiếu thì `PARTIALLY_PAID` chờ phần còn lại) **hoặc hoàn tiền** (theo §7.6). Mọi thao tác ghi audit.
- **Email thông báo tiền giữ — trường hợp (a) (thêm ở bản HOÀN CHỈNH — user xác nhận ở §16 quyết định 15):** khi đơn hết hạn mà đã nhận được 1 phần tiền (`paidAmount > 0`) và không có webhook đến muộn nào tới sau đó, hệ thống gửi **email thông báo tiền giữ** (test P2-31): "Chúng tôi đã nhận Xđ của bạn. Đơn đã hết hạn nên số tiền này đang được giữ. Bạn có thể dùng số tiền này cho đơn mới hoặc yêu cầu hoàn tiền — liên hệ [email hỗ trợ]." Email thuộc loại `SYSTEM_CRITICAL`, gửi qua mail hệ thống (`resolveEmailRoute`, §11). Lý do: trường hợp (a) khác với trường hợp giao dịch đến muộn ở trên (trường hợp đó FINAL đã có email) — khách chuyển thiếu rồi đóng trang sẽ không quay lại trang đơn để thấy thông báo trên màn hình; email là cách duy nhất chắc chắn khách biết tiền của mình đang ở đâu. (Email này chỉ gửi khi `paidAmount > 0` — đơn hết hạn mà không có tiền vào thì không gửi. Cron chuyển trạng thái (§9.2) gửi email này khi đánh dấu đơn `EXPIRED` có `paidAmount > 0`.)

### 6.4. Webhook payOS — xác thực, chống trùng, chống sai thứ tự, không làm rơi tiền (sơ đồ: Phụ lục B.3)

- Route webhook **không** dùng Supabase Auth (payOS gọi ngoài hệ thống). Kích hoạt gói **chỉ** qua webhook đã xác thực hoặc xác nhận tay (§6.5). **Cấm** kích hoạt từ trang `returnUrl` — trang trả về chỉ để hiển thị trạng thái, không phải bằng chứng thanh toán.
- **Danh sách kiểm tra trước khi kích hoạt (theo đúng thứ tự, thiếu 1 bước thì dừng):**
  1. **Chữ ký:** xác thực checksum với `PAYOS_CHECKSUM_KEY` (server-only) theo tài liệu payOS hiện hành (B2-0 ghi lại cách ký). Chữ ký sai → trả lỗi, không xử lý, ghi log cảnh báo (chữ ký sai lặp lại nhiều lần → cảnh báo Super Admin).
  2. **Mã đơn tồn tại:** `orderCode` trong payload phải khớp 1 đơn trong `orders`. Không khớp → ghi `payment_webhook_events` (loại `UNKNOWN_ORDER`), chuyển số tiền vào `unmatched_payments` (§7.3), cảnh báo Super Admin.
  3. **Số tiền:** đối chiếu `amount` trong payload với `orders.amountVnd` — bằng nhau → đủ tiền, kích hoạt; nhỏ hơn → cộng dồn vào `paidAmount` (đường chuyển thiếu §6.3); lớn hơn → kích hoạt + phần thừa vào `unmatched_payments`. Tiền tệ phải là VNĐ (nếu payload có trường tiền tệ — B2-0 xác nhận).
  4. **Chống trùng:** `payosRef` (mã tham chiếu của payOS — B2-0 chốt tên trường) có unique constraint trong `payment_webhook_events`. Event đã xử lý mà payOS gửi lại → trả thành công ngay, không chạy lại kích hoạt.
  5. **Chống sai thứ tự:** đơn có máy trạng thái — chỉ đơn ở `PENDING`/`PARTIALLY_PAID` mới được chuyển sang `PAID`. Event tới khi đơn đã ở trạng thái cuối (`PAID`/`PAID_MANUAL`/`EXPIRED`/`CANCELLED`) → ghi nhận vào `payment_webhook_events` với `ignoredReason` (`ORDER_ALREADY_PAID` / `ORDER_EXPIRED` / `ORDER_CANCELLED`), **không đổi trạng thái đơn** — trừ trường hợp tiền đã vào cho đơn `EXPIRED` thì đi theo đường giao dịch đến muộn (§6.3).
  6. **Đối chiếu lại với payOS (nếu có):** B2-0 xác nhận API lấy thông tin link thanh toán của payOS (`getPaymentLinkInformation`) có dùng được để đối chiếu trạng thái/số tiền trước khi kích hoạt không; nếu được thì code gọi lại API này trước khi kích hoạt, lệch thì không kích hoạt + cảnh báo. Ghi quyết định vào `DECISIONS-LOG.md`.
- **Kích hoạt là 1 hàm duy nhất** (`activateOrder`) dùng chung cho webhook và xác nhận tay (§6.5): trong 1 transaction — **khoá dòng đơn trước (`SELECT ... FOR UPDATE` trên `orders`) rồi mới kiểm tra trạng thái/số tiền và kích hoạt** (2 webhook tới đồng thời thì 1 webhook chờ khoá, webhook sau thấy đơn đã `PAID` thì bỏ qua theo bước 5 — kết quả cuối vẫn chỉ 1 lần kích hoạt, test P2-42) — đơn → `PAID` (webhook) hoặc `PAID_MANUAL` (xác nhận tay), ghi `payments` (idempotent theo mã tham chiếu ngân hàng — unique theo (`orderId`, `bankRef`), §9.1), ghi `subscriptions` (kỳ mới — chỉ đơn SUBSCRIPTION; đơn EVENT không ghi), cập nhật `tenants.plan/planExpiresAt`, ghi audit. Lỗi ở bước nào → rollback toàn bộ, đơn giữ nguyên để thử lại.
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
- **Tổng quan bán hàng** hiện: doanh thu tháng này / tháng trước (từ `payments` đã xác nhận), số tenant theo trạng thái (`TRIAL`/`FREE`/`ACTIVE`/`GRACE`), số đơn chờ xử lý, số giao dịch chưa khớp, tỉ lệ chuyển đổi thử → trả tiền (số tenant đã trả tiền / số tenant đã hết thử). Số liệu tính từ DB, không hard-code.
- **Cảnh báo bán hàng** dùng cùng nguồn cảnh báo với BT-73 (§0.2): badge "Hệ thống" = số cảnh báo (bell = panel), không tự đếm job thô. Cảnh báo bán hàng gồm: giao dịch chưa khớp mới, đơn chờ xác nhận tay quá 24h, hoàn tiền chờ duyệt, mã khuyến mãi sắp hết hạn (≤ 3 ngày).
- **Menu:** nhóm 11 nằm trong menu Super Admin theo quy tắc §18.17 Phase 1 (tối đa 5 mục menu chính, tối đa 2 cấp, nhãn tối đa 3 từ). Nhóm 11 là 1 mục menu chính "Bán hàng" (2 từ), các mục con là cấp 2. Không vượt 5 mục chính — nếu vượt thì gộp nhóm ít dùng lại (B2-0 xác nhận cấu trúc menu thực tế và ghi `DECISIONS-LOG.md`).

### 7.2. Gói & giá (Super Admin — wireframe: Phụ lục D.3)

- Xem/sửa giá trong `plan_prices` (giá tháng/năm theo gói). Sửa giá **không** đổi giá đơn đã tạo (đơn giữ snapshot giá lúc tạo). Sửa giá ghi audit (giá cũ → giá mới, người sửa, thời gian).
- **Số ngày dùng thử do Super Admin tự đặt:** mặc định **14 ngày**. Super Admin đổi được ở nhóm 11 (mục "Gói & giá"): chọn nhanh **7 / 10 / 14 ngày** hoặc nhập số ngày (**1–30**, trần 30 giữ nguyên). Giá trị lưu ở `platform_settings` (khoá `trialDays`, B2-0 xác nhận bảng tồn tại — xem §0.2); đổi ghi audit (số cũ → số mới, người sửa, thời gian). Số mới chỉ áp cho trial đăng ký SAU khi đổi — trial đã tạo giữ nguyên `planExpiresAt` đã tính. Trang bán, nút thử, email nhắc hết thử và banner đếm ngược trong console hiện đúng số ngày hiện hành (lấy từ B2-01, không hard-code "14 ngày"). Mốc nhắc hết thử tính tương đối theo `trialDays` (§4.2).
- **Giá gói lẻ theo sự kiện — Super Admin tự cấu hình linh động (1 mức duy nhất, §2.6):** Super Admin xem/sửa mức `SINGLE` ở nhóm 11 (mục "Gói & giá") — **giá, số khách tối đa, tên hiển thị, bật/tắt**. Giá lưu ở bảng `event_tier_prices` (`tier` = `SINGLE`, `displayName`, `priceVnd`, `guestCap`, `isActive` — §9.1; mặc định 29.000đ/≤100 khách). **Không có gì cố định trong code** — giá 29.000đ chỉ là giá khởi tạo; Super Admin đổi giá bất cứ lúc nào, đổi là trang bán + trang sự kiện hiện giá mới ngay (đọc từ B2-01). Sửa giá / số khách / tên / bật-tắt không đổi đơn EVENT đã tạo (đơn giữ snapshot). Ghi audit (giá trị cũ → mới, người sửa, thời gian). Tắt mức (`isActive = false`) thì gói lẻ biến khỏi trang bán + trang sự kiện (đơn đã tạo vẫn có hiệu lực tới hết ngày sự kiện).
- **Số khách/sự kiện của từng bậc — Super Admin tự cấu hình (§2.2):** Super Admin đổi được số khách/sự kiện của Dùng thử (30), Miễn phí (30), Cơ bản (500), Nâng cao (5.000) ở nhóm 11 (mục "Gói & giá") — giá trị lưu ở `platform_settings` (B2-0 xác nhận nơi lưu chính xác, ghi `DECISIONS-LOG.md`); đổi có hiệu lực ngay với tenant chưa có `planLimits` ghi đè riêng, ghi audit. Hằng số trong code chỉ là giá trị mặc định lúc khởi tạo (seed). (Sửa ở v2: v1 ghi "hạn mức là hằng số trong code, sửa bằng deploy" — nay Super Admin đổi được trên console theo thiết kế user chốt 2026-11-18.)
- **Nội dung dòng branding "Check-in bởi …" (§5.6):** Super Admin đặt nội dung dòng branding toàn hệ thống ở nhóm 11 (mục "Gói & giá" hoặc "Cài đặt hệ thống" — B2-0 chốt vị trí chính xác, ghi `DECISIONS-LOG.md`). Mặc định: "Check-in bởi Picity". Đổi nội dung thì mọi thiệp/vé/màn chào của bậc miễn phí/lẻ/dùng thử đổi theo ngay (render lúc yêu cầu).
- **Không có "tạo gói mới" / "ngừng bán gói"** ở Batch 2 (4 gói cố định §0.3). Tắt bán 1 gói (ví dụ tạm ngừng bán gói năm) thì dùng cờ `isActive` trên `plan_prices` (gói tắt không hiện trên trang bán, đơn đang chạy không ảnh hưởng).

### 7.3. Đơn hàng & giao dịch chưa khớp (Super Admin)

- **Danh sách đơn hàng (B2-11):** lọc theo trạng thái (`PENDING`/`PARTIALLY_PAID`/`PAID`/`PAID_MANUAL`/`EXPIRED`/`CANCELLED`), theo tenant, theo gói, **theo loại đơn (`SUBSCRIPTION`/`EVENT`)**, theo khoảng ngày. Mỗi đơn hiện: mã hiển thị, tenant, gói, chu kỳ, số tiền, trạng thái, thời gian tạo, mã khuyến mãi (nếu có), **sự kiện được bao phủ + ngày hết hiệu lực (nếu là đơn EVENT)**.
- **Chi tiết đơn:** xem toàn bộ `orders` + `payments` + `subscriptions` liên quan + lịch sử webhook (`payment_webhook_events`) + audit.
- **Xác nhận tay (B2-12, §6.5):** khi webhook lỗi/mất, Super Admin xác nhận đơn đã trả bằng tay (cần: mã tham chiếu ngân hàng + số tiền + ngày giờ chuyển — bắt buộc nhập đủ, không được xác nhận tay khi thiếu bằng chứng). Xác nhận tay tạo `payments` loại `MANUAL` và chạy cùng hàm `activateOrder` (§6.4) → đơn chuyển `PAID_MANUAL`. Mọi xác nhận tay ghi audit (người xác nhận, bằng chứng, thời gian).
- **Hàng đợi giao dịch chưa khớp (§6.3):** mọi khoản tiền vào mà hệ thống chưa áp được vào đơn (chuyển thiếu rồi hết hạn §6.3, chuyển thừa, chuyển sai nội dung/mã đơn) nằm ở `unmatched_payments`: số tiền, mã tham chiếu ngân hàng, thời gian nhận, trạng thái `UNRESOLVED` / `RESOLVED_APPLIED` / `RESOLVED_REFUNDED`, **`tenantId` + `orderId` (nếu xác định được)** — Super Admin phải biết khoản tiền thuộc khách nào và đơn nào thì mới xử lý được. Super Admin xử lý từng giao dịch qua B2-15: áp vào đơn mới của đúng khách (chạy `activateOrder`) — tạo đơn mới cho tenant, ghi payment `MANUAL` với `bankRef` = mã ngân hàng của giao dịch, số tiền = số tiền giao dịch; đơn sau đó đi theo luồng đã trả/thiếu/thừa bình thường (đủ tiền thì `activateOrder`, thiếu thì `PARTIALLY_PAID` chờ phần còn lại) — hoặc hoàn trả theo quy trình hoàn tiền §7.6 (tạo yêu cầu hoàn → phê duyệt → hoàn tất kèm mã tham chiếu + bằng chứng — không đánh dấu hoàn trả bằng ghi chú tự do). Mỗi xử lý ghi audit. **Không có giao dịch nào được xoá khỏi hàng đợi** — chỉ chuyển trạng thái đã xử lý (`RESOLVED_APPLIED` / `RESOLVED_REFUNDED`), không xử lý lần 2.
- **Huỷ đơn:** Super Admin huỷ đơn `PENDING` (cần lý do). Đơn đã `PAID`/`PAID_MANUAL` không huỷ được — muốn trả tiền thì đi theo luồng hoàn tiền §7.6.

### 7.4. Đổi gói, gia hạn — mô hình dữ liệu (v2: bỏ hạ gói / huỷ gói tự phục vụ)

- **Kích hoạt là 1 transaction nguyên tử (`activateOrder`, §6.4):** cập nhật `orders` → `PAID` (webhook) hoặc `PAID_MANUAL` (xác nhận tay) + ghi `payments` (idempotent theo (`orderId`, `bankRef`)) + tạo/cập nhật `subscriptions` (chỉ đơn SUBSCRIPTION; đơn EVENT không ghi) + cập nhật `tenants.plan`/`planExpiresAt` + ghi audit. Lỗi ở bước nào thì rollback toàn bộ — không được kích hoạt nửa vời. **Lỗi gửi email không được rollback kích hoạt gói:** `activateOrder` commit trước; email gửi qua hàng đợi `jobs` sau đó (§11).
- **Tính `planExpiresAt` — ngày hết hạn không bao giờ lùi (test P2-44):**
  - **Gia hạn cùng gói:** `planExpiresAt_mới = max(planExpiresAt_cũ, ngày thanh toán) + chu kỳ` (tháng = 30 ngày, năm = 365 ngày — **quy ước của hệ thống, ghi rõ trong code và tài liệu**; không dùng "1 tháng lịch" vì tháng có 28–31 ngày). Gia hạn sớm **không mất ngày còn lại**.
  - **Nâng gói (Cơ bản → Nâng cao), mua sớm khi đang TRIAL, hoặc mua khi đang Miễn phí:** `planExpiresAt_mới = ngày thanh toán + chu kỳ` — **tính từ ngày thanh toán, không cộng dồn từ hạn cũ** (lỗi ở v1: công thức `max(hạn cũ, ngày trả) + chu kỳ mới` cho phép mua Nâng cao tháng (99.000đ) khi đang còn 11 tháng gói Cơ bản năm thì cả 12 tháng thành Nâng cao). Nâng gói có hiệu lực ngay khi thanh toán xong. Tenant đang `FREE` mua gói thì `planExpiresAt` tính từ ngày thanh toán.
  - **Ngày hết hạn không bao giờ lùi:** `planExpiresAt_mới` phải ≥ `planExpiresAt_cũ` (trừ trường hợp hoàn tiền toàn bộ kỳ hiện tại rút ngắn hạn — §7.6 bước 4, là hành động có chủ đích của Super Admin, không phải tính toán tự động).
- **Gia hạn:** khách tạo đơn mới (§6) — hệ thống tự điền gói + chu kỳ hiện tại, khách chỉ cần thanh toán.
- **Mua sớm khi đang TRIAL:** `TRIAL` → `ACTIVE`, thời gian thử còn lại không cộng dồn, `planExpiresAt` = ngày thanh toán + chu kỳ.
- **Nâng từ gói lẻ lên gói tháng (§2.6):** tenant có đơn EVENT đã `PAID` muốn nâng lên gói tháng thì số tiền phải trả = **giá gói tháng mới − số tiền đã trả cho đơn EVENT** (lấy từ snapshot `amountVnd` của đơn EVENT gốc — **không dùng giá hiện hành**, vì giá hoặc mã khuyến mãi có thể đã đổi sau lúc mua). Trả xong thì gói tháng có hiệu lực ngay từ ngày thanh toán, `planExpiresAt` = ngày thanh toán + chu kỳ.
- **Hạ gói / huỷ gói tự phục vụ — ĐÃ BỎ ở v2:** không có API hạ gói/huỷ gói cho tenant (nhãn B2-08/B2-09 giữ lại nhưng ghi "ĐÃ BỎ — không code", §10). Không có tự trừ tiền nên không cần huỷ tự phục vụ. **Hạ/huỷ do Super Admin đổi gói tay** trong console (nhóm 2, đã có ở Phase 1 §10.8 — đổi `plan` + `planExpiresAt` + `planLimits` của tenant, ghi audit + email thông báo cho tenant). Khi Super Admin hạ gói tay mà hạn mức mới thấp hơn mức đang dùng (ví dụ đang có 6 sự kiện OPEN mà Cơ bản chỉ cho 5): sự kiện đang OPEN **giữ nguyên chạy**, chỉ chặn mở thêm cho tới khi về trong hạn mức.
- **Mọi thay đổi gói đều ghi `subscriptions` (kỳ mới) + audit.**
- **Đơn 0đ (khuyến mãi giảm hết):** kích hoạt ngay qua `activateOrder` với `payments` loại `PROMO_FREE` (số tiền 0), không gọi payOS (§2.5).
- **Gợi ý gói rẻ nhất (thuật toán, §5.6):** hệ tính gói rẻ nhất cho tenant từ **60 ngày dùng gần nhất** (số sự kiện đã tạo, số đăng ký cao nhất/sự kiện, tính năng nâng cao đã dùng) — gợi ý gói tháng rẻ nhất bao được mức dùng đó, hiện ở trang Gói & nâng cấp. Sau lần mua lẻ thứ 2 trong 60 ngày thì gợi ý gói tháng kèm số tiền đã trả (§2.6).

### 7.5. Quản lý mã khuyến mãi (nhóm 11)

- Nhóm 11 có mục "Mã khuyến mãi": danh sách mã (mã, loại giảm, giá trị, gói/chu kỳ, hiệu lực, đã dùng/tổng lượt, trạng thái), tạo mã mới (B2-18), sửa mã (B2-19, theo quy tắc khoá §2.5), tắt/bật mã, xem lịch sử dùng của từng mã (tenant nào, đơn nào, số tiền giảm, thời gian).
- **Kiểm tra mã trước khi thanh toán (B2-17):** khách nhập mã ở bước tạo đơn → hệ kiểm tra qua B2-17 (mã tồn tại, đang bật, còn hiệu lực, đúng gói/chu kỳ, còn lượt dùng, tenant chưa dùng quá giới hạn) → trả về số tiền giảm + giá cuối để khách thấy trước khi quét QR. Mã sai/hết hạn/hết lượt → trả lỗi rõ lý do bằng tiếng người mua (`PROMO_NOT_FOUND` / `PROMO_EXPIRED` / `PROMO_EXHAUSTED` / `PROMO_NOT_APPLICABLE`), không tiết lộ thông tin mã khác.
- Xem thống kê mã: số lượt đã dùng / tổng số lượt, doanh thu mang lại (tổng `originalAmountVnd − amountVnd` của các đơn đã `PAID` dùng mã), danh sách đơn dùng mã.
- Khoá sửa mã đã có lượt dùng (§2.5): chỉ sửa `validTo` và `isActive`.

### 7.6. Quy trình hoàn tiền — kiểm soát 4 bước, phê duyệt 2 người với giao dịch lớn (sơ đồ: Phụ lục B.4)

- Hoàn tiền chỉ do Super Admin thực hiện (nhóm 11). Khách không tự tạo yêu cầu hoàn tiền trên hệ thống ở Batch 2 — khách liên hệ hỗ trợ, Super Admin tạo yêu cầu.
- **Bước 1 — Yêu cầu hoàn (`REQUESTED`, B2-20):** Super Admin A tạo yêu cầu: chọn đơn đã `PAID`/`PAID_MANUAL` hoặc giao dịch chưa khớp (`unmatched_payments`), nhập số tiền hoàn (bắt buộc ≤ số tiền đã trả − số tiền đã hoàn trước đó của đơn/giao dịch đó), lý do hoàn (bắt buộc). Hệ kiểm tra: đơn chưa trả tiền thì không tạo được yêu cầu (`422 NOTHING_TO_REFUND`). **Điều kiện hoàn tiền:** hoàn trong **7 ngày kể từ ngày thanh toán** và (đối với đơn EVENT) **sự kiện chưa diễn ra và chưa có lượt check-in nào** trên sự kiện đó. Quá 7 ngày, hoặc sự kiện đã diễn ra / đã có check-in, thì không hoàn (trừ trường hợp lỗi hệ thống — Super Admin quyết định, ghi audit).
- **Bước 2 — Phê duyệt (`APPROVED` / `REJECTED`, B2-21):**
  - Số tiền hoàn **dưới ngưỡng** (mặc định 500.000đ — **ĐỀ XUẤT, CHƯA CHỐT**, §16 quyết định 12; ngưỡng lưu ở `platform_settings`, Super Admin sửa được, mọi lần sửa ghi audit — B2-0 xác nhận bảng này tồn tại, xem §0.2): Super Admin nào cũng phê duyệt được, kể cả người tạo yêu cầu — nhưng phê duyệt là 1 bước ghi nhận riêng (người + thời gian), không gộp vào bước tạo.
  - Số tiền hoàn **từ ngưỡng trở lên: bắt buộc người thứ hai phê duyệt** — `approvedBy` phải khác `requestedBy`; hệ thống chặn (`422 SELF_APPROVAL_NOT_ALLOWED`) nếu người tạo tự phê duyệt. Nếu hệ thống chỉ có 1 Super Admin thì yêu cầu hoàn lớn không phê duyệt được — màn hình hiện rõ "Cần Super Admin thứ hai phê duyệt — hiện chỉ có 1 Super Admin" (user chỉ định người thứ hai ở §16 quyết định 13).
  - Từ chối: người phê duyệt nhập lý do từ chối; yêu cầu giữ nguyên trong lịch sử (không xoá).
- **Bước 3 — Thực hiện hoàn (`COMPLETED`, B2-22):** người thực hiện chuyển khoản (có thể là A, người phê duyệt, hoặc Super Admin khác) nhập đủ 3 thứ bắt buộc mới hoàn tất được: **mã tham chiếu hoàn tiền** (`refundRef` — mã giao dịch ngân hàng của lệnh hoàn), **thời gian hoàn** (`completedAt` — giờ chuyển khoản thật), **bằng chứng giao dịch** (file ảnh/PDF sao kê hoặc xác nhận chuyển khoản của ngân hàng, JPG/PNG/PDF ≤ 10 MB, tải lên bucket riêng `refund-evidence` — chỉ Super Admin xem được). Thiếu 1 trong 3 thì hệ thống không cho hoàn tất.
- **Bước 4 — Đối soát:** hoàn tất xong, hệ thống tự cập nhật: hoàn toàn bộ (số tiền hoàn = số tiền đã trả của đơn) → kỳ gói của đơn đó bị thu hồi (`subscriptions` → `ENDED`) — **với điều chỉnh đã sửa ở bản HOÀN CHỈNH (so với FINAL):** chỉ rút ngắn `tenants.planExpiresAt` về thời gian hoàn khi đơn đó là đơn đã cấp **kỳ hạn hiện tại (kỳ mới nhất)**. Nếu tenant đã mua thêm kỳ sau (cộng dồn §7.4) thì hoàn đơn cũ chỉ đánh dấu `subscriptions` của đơn đó thành `ENDED`, **không** rút ngắn `planExpiresAt` (vì kỳ hiện tại là của đơn mới, không phải đơn bị hoàn — rút ngắn sẽ tước oan kỳ đã trả sau). Hoàn một phần → gói giữ nguyên, chỉ ghi nhận số tiền đã hoàn. **Hoàn đơn EVENT thì thu hồi phần bao phủ:** hoàn tất đơn EVENT thì sự kiện đó không còn được bao phủ bởi đơn EVENT (trở về hạn mức gói tháng của tenant theo §3.1); nếu sự kiện đang OPEN và vượt hạn mức gói tháng thì sự kiện giữ nguyên chạy tới hết (không đóng giữa chừng), chỉ chặn mở thêm/đăng ký mới vượt hạn mức. Đơn/giao dịch hiện lịch sử hoàn tiền (số tiền, người thực hiện, mã tham chiếu, bằng chứng) để đối soát.
- **Lịch sử không sửa/xoá được:** bảng `refunds` là append-only — không có API sửa/xoá bản ghi hoàn tiền; chỉ có các API chuyển trạng thái theo đúng 4 bước trên. Tạo sai thì từ chối yêu cầu đó và tạo yêu cầu mới (yêu cầu cũ giữ nguyên trong lịch sử). Mọi chuyển trạng thái ghi audit (người thực hiện + thời gian + trạng thái cũ/mới + lý do). Kể cả Super Admin cũng không sửa được số tiền, lý do hay bằng chứng của bản ghi đã tạo.
- **Hoàn tiền không tự động đổi trạng thái tenant thành `SUSPENDED`** — tenant vẫn đăng nhập được, vẫn xem được dữ liệu. Nếu hoàn toàn bộ và `planExpiresAt` bị rút ngắn về quá khứ thì trạng thái tính lại theo §3.2 (GRACE/FREE).
- Email: hoàn tất xong, hệ gửi email loại `SYSTEM_CRITICAL` cho Admin tenant qua `resolveEmailRoute` (§11): số tiền hoàn, mã đơn, mã tham chiếu hoàn tiền, thời gian hoàn.

### 7.7. Đăng ký thử (Super Admin)

- Xem danh sách `trial_signups` ở nhóm 11: email, tên công ty, tên người liên hệ, SĐT, UTM, thời gian đăng ký, trạng thái (chờ xác thực / đã xác thực / hết hạn token), tenant đã tạo (nếu có), `ipHash` + số lượt đăng ký của IP đó, **điểm rủi ro** (§12). **1 `ipHash` có ≥ 5 đăng ký/24 giờ thì hiện cờ "cần xem lại"** để Super Admin xem tay (không tự khoá, không tự chặn — quyết định khoá là của người, có audit). **Điểm rủi ro cao (email dùng 1 lần / SĐT đã dùng cho nhiều trial / IP trùng nhiều) thì hiện cờ "rủi ro cao"** — Super Admin xem tay trước khi tenant đó mua gói (không chặn đăng ký thử, chỉ gắn cờ).
- **Không được xem token thô** — token đã hash, Super Admin chỉ thấy trạng thái.
- Tenant thử đã xác thực xem qua API tenant sẵn có (API #21 Phase 1, lọc `registrationSource = TRIAL`); khoá thử vi phạm dùng cơ chế khoá tay §17.8 Phase 1. FINAL không định nghĩa endpoint riêng cho danh sách đăng ký thử — **B2-0 chốt có cần thêm endpoint không** (nếu cần thì đặt trong gói d, không dùng nhãn B2-23 đã dành cho danh sách hoàn tiền).
- Thống kê: số đăng ký thử theo ngày/tuần, tỉ lệ xác thực email, tỉ lệ chuyển đổi thử → trả tiền (theo kênh UTM).

### 7.8. Email hệ thống (Super Admin)

- Xem log email hệ thống (`system_email_logs` ở nhóm 11, và xem hợp nhất cùng `email_logs` theo cột `Loại` ở Phase 1 §10.8 nhóm 6 — test E-25): `kind` (`CRITICAL`/`NOTICE`), mẫu email (`template`), `route` (`SYSTEM`), người nhận (`toEmail`), trạng thái gửi (`QUEUED`/`SENT`/`FAILED`/`BOUNCED`), thời gian, lỗi (nếu có). Nội dung email (body) không lưu trong log — chỉ lưu mẫu + người nhận + trạng thái (§9, §12).
- **Không được sửa nội dung email hệ thống trên console** ở Batch 2 (nội dung email là code trong repo, sửa bằng deploy). Super Admin chỉ xem log.
- **Email hệ thống gửi qua `resolveEmailRoute` (Phase 1 §8.4, C.11):** không bao giờ rơi về `localhost` khi thiếu cấu hình; mỗi ngày gửi 1 thư thử kiểm tra sức khoẻ hiện lên Trạng thái hệ thống (Phase 1 §28.7) — xem §11 và Gói E1 (§15).

---

## 8. Biên nhận & VAT

- **Biên nhận PDF (không phải hoá đơn VAT):** sau khi đơn `PAID`/`PAID_MANUAL`, hệ thống phát hành **biên nhận PDF**: mã đơn hiển thị, tên gói (tên bán), chu kỳ, số tiền, ngày thanh toán, tên công ty + mã số thuế của khách (nếu khách đã nhập), tên + mã số thuế PI Group. Khách tải lại được ở trang gói của mình (B2-10).
- **Font tiếng Việt:** PDF phải nhúng font có đủ dấu tiếng Việt (đ, ơ, ư, â, ê, ô, á à ả ã ạ…) — kiểm thử bắt buộc: biên nhận có tên công ty đầy đủ dấu phải hiển thị đúng, không lỗi ô vuông/mất dấu (§13 P2-18).
- **Hoá đơn VAT (hoá đơn đỏ) ngoài phạm vi Batch 2.** Hệ thống chỉ có biên nhận; khách cần hoá đơn đỏ thì liên hệ kế toán PI Group theo thông tin trên biên nhận. PI Group tự xuất hoá đơn + kê khai theo NĐ 254/2026. Không tích hợp hệ thống hoá đơn điện tử ở Batch 2.
- **Thông tin người bán trên biên nhận:** tên + mã số thuế PI Group lấy từ cấu hình hệ thống do Super Admin đặt (B2-0 xác nhận nơi lưu chính xác — `platform_settings` hoặc biến môi trường; xem §9). Không hard-code tên/mã số thuế vào code.

---

## 9. Dữ liệu

### 9.1. Bảng mới (16 bảng — tên bảng/cột giữ nguyên theo FINAL, không đổi tên trừ khi B2-0 phát hiện xung đột với Phase 1; sơ đồ quan hệ: Phụ lục C)

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `plan_prices` | `plan` (STANDARD/PREMIUM), `cycle` (MONTHLY/YEARLY), `priceVnd` (số nguyên VNĐ), `effectiveFrom`, `isActive` | Chỉ lưu **giá** của 2 gói bán tự động — **không phải bảng gói**. CUSTOM là "Liên hệ" nên không có dòng giá. Không có `tenantId` (ngoại lệ §17.3, §0.4). Super Admin chỉ sửa được giá (§7.2) |
| `event_tier_prices` | `tier` (`SINGLE` — chỉ 1 mức duy nhất), `displayName` (tên hiển thị: "Lẻ 1 sự kiện"), `priceVnd` (số nguyên VNĐ), `guestCap` (số khách tối đa), `isActive` | Giá mức duy nhất của gói lẻ theo sự kiện (§2.6). Mặc định 29.000đ/≤100 khách. Không có `tenantId` (ngoại lệ §17.3). Super Admin sửa được giá/số khách/tên/bật-tắt (§7.2) — không có gì hard-code. Bảng giữ nguyên tên/cột (v1 có 4 mức, v2 chỉ seed 1 mức `SINGLE`) |
| `subscriptions` | `tenantId`, `plan`, `cycle`, `startedAt`, `expiresAt`, `orderId`, `status` (`ACTIVE`/`ENDED`) | **Lịch sử các kỳ đã trả — không phải nguồn sự thật** (§3.1). Ghi cùng transaction với cập nhật `tenants` |
| `orders` | `tenantId`, `kind` (`SUBSCRIPTION`/`EVENT` — mặc định `SUBSCRIPTION`), `eventId` (nullable — chỉ cho đơn EVENT, §2.6), `tier` (`SINGLE` — nullable, chỉ cho đơn EVENT, §2.6), `validUntil` (nullable — chỉ cho đơn EVENT, 23:59 ngày diễn ra sự kiện, §2.6), `payosOrderCode` (bigint — mã số nguyên **ngẫu nhiên** gửi payOS, §6.1), `orderDisplayCode` (chuỗi `PICITY-YYYYMMDD-NNNN` — chỉ để người đọc, lấy số thứ tự từ bộ đếm có khoá `order_counters`, §6.1), `plan`, `cycle` (NULL với đơn EVENT — đơn lẻ không có gói/chu kỳ), `amountVnd` (giá cuối sau giảm — số tiền gửi payOS), `paidAmount`, `status` (`PENDING`/`PARTIALLY_PAID`/`PAID`/`PAID_MANUAL`/`EXPIRED`/`CANCELLED`), `expiredAt` (tạo + 15 phút), `payosPaymentLinkId`, `payosCheckoutUrl`, `utmSource`/`utmMedium`/`utmCampaign` (nullable, ≤ 100 ký tự — §5.5), `conversionSent` (boolean — đã gửi sự kiện `payment_success` hay chưa, §5.5), `originalAmountVnd`, `discountAmountVnd`, `promoCodeId` (nullable — §2.5) | Đơn đã tạo giữ giá lúc tạo |
| `payments` | `orderId`, `amountVnd`, `bankRef` (mã tham chiếu NH — unique theo **(`orderId`, `bankRef`)**, nullable với đơn 0đ — 1 lần chuyển thừa tạo 2 dòng payment cùng `bankRef` thì không vi phạm unique), `paidAt`, `kind` (`FULL`/`PARTIAL`/`OVERPAID`/`MANUAL`/**`PROMO_FREE`**) | Idempotent theo (`orderId`, `bankRef`) |
| `trial_signups` | `email`, `companyName`, `contactName`, `phone`, `token` (hash, không lưu token thô), `tokenExpiresAt` (24 giờ), `status` (`PENDING`/`VERIFIED`/`EXPIRED`), `ipHash` (SHA-256 của IP — không lưu IP thô, §12), `utmSource`/`utmMedium`/`utmCampaign` (nullable, ≤ 100 ký tự — §5.5), `resendCount`, `termsVersion`, `privacyVersion`, `tenantId` (nullable — ghi sau khi xác thực) | Không có `tenantId` lúc tạo — tạo trước khi có tenant (ngoại lệ §17.3). Token lưu dạng hash như reset mật khẩu Phase 1. `termsVersion`/`privacyVersion` là bổ sung ở bản HOÀN CHỈNH (§4.3 — bằng chứng đồng ý Điều khoản/Chính sách) |
| `unmatched_payments` | `amountVnd`, `bankRef`, `receivedAt`, `status` (`UNRESOLVED`/`RESOLVED_APPLIED`/`RESOLVED_REFUNDED`), `resolvedBy`, `resolvedAt`, `note`, `tenantId` (nullable — ghi khi xác định được khách nào), `orderId` (nullable — ghi khi xác định được đơn nào) | Không bao giờ xoá dòng. `tenantId`/`orderId` để Super Admin biết khoản tiền thuộc khách nào, đơn nào thì mới xử lý được (§6.3, §7.3) |
| `payment_webhook_events` | `payosRef` (unique — chống xử lý trùng), `eventType`, `payload` (JSONB — chỉ lưu ở DB, không log ra log ứng dụng), `receivedAt`, `processedAt`, `orderId` (NULL nếu chưa khớp), `ignoredReason` (NULL hoặc `ORDER_ALREADY_PAID` / `ORDER_EXPIRED` / `ORDER_CANCELLED` / `UNKNOWN_ORDER` — §6.4) | Không có `tenantId` (ngoại lệ §17.3) |
| `tenant_feature_grants` | `tenantId`, `feature` (`WEBHOOK`/`EMBED`/`CUSTOM_EMAIL` — *`CUSTOM_EMAIL` thêm 2026-11-19 theo §3.5*), `grantedAt`, `grantedBy`, `reason` | Tương thích ngược §3.5 (gồm migration backfill `customEmailServerEnabled = true`). Thu hồi được, có audit |
| `system_email_logs` | `scope` (`SYSTEM`), `kind` (`CRITICAL`/`NOTICE` — *thêm 2026-11-19 theo E.6*), `route` (`SYSTEM` — *thêm 2026-11-19 theo E.6*), `template`, `toEmail` (không lưu nội dung nhạy cảm), `status` (`QUEUED`/`SENT`/`FAILED`/`BOUNCED` — *thêm `QUEUED`, `BOUNCED` 2026-11-19 theo E.6*), `sentAt`, `error`, `idempotencyKey` (unique) | Email Batch 2 là email **hệ thống** — không ghi vào `email_logs` của sự kiện (§11); biên nhận cần theo dõi `BOUNCED` qua điểm nhận sự kiện C.8 và đọc hợp nhất ở Phase 1 §10.8 nhóm 6 |
| `promo_codes` | `code` (unique, chữ hoa + số 4–20 ký tự), `discountType` (`PERCENT`/`FIXED_VND`), `discountValue`, `appliesToPlan` (`STANDARD`/`PREMIUM`/`EVENT`/`ALL`), `appliesToCycle` (`MONTHLY`/`YEARLY`/`ALL`), `validFrom`, `validTo`, `maxUses` (NULL = không giới hạn), `maxUsesPerTenant` (mặc định 1), `isActive`, `createdBy`, `note` | Super Admin tự cấu hình (§2.5, §7.5). Không có `tenantId` (ngoại lệ §17.3) |
| `promo_redemptions` | `promoCodeId`, `tenantId`, `orderId`, `discountAmountVnd` (snapshot), `redeemedAt` | Ghi khi đơn `PAID` — không ghi khi chỉ tạo đơn |
| `refunds` | `orderId` (nullable), `unmatchedPaymentId` (nullable — đúng 1 trong 2 phải có), `amountVnd`, `reason` (bắt buộc), `status` (`REQUESTED`/`APPROVED`/`REJECTED`/`COMPLETED`), `requestedBy`, `requestedAt`, `approvedBy`, `approvedAt`, `completedBy`, `completedAt`, `refundRef` (mã tham chiếu hoàn tiền — bắt buộc khi hoàn tất), `evidenceUrl` (đường dẫn file bằng chứng trong bucket `refund-evidence` — bắt buộc khi hoàn tất) | Append-only: không API sửa/xoá (§7.6). Không có `tenantId` trực tiếp (lấy qua đơn/giao dịch) |
| `event_rejection_counts` | `eventId` (PK, FK `events.id`), `rejectedCount` (số lượt đăng ký bị từ chối vì hết chỗ), `lastRejectedAt` | Bộ đếm "cơ hội đã mất" (§3.6, §5.6) — **chỉ đếm số, không lưu thông tin người bị từ chối** |
| `trial_abuse_records` | `emailHash` (SHA-256 của email chuẩn hoá — §12), `phoneHash`, `ipHash`, `tenantId` (nullable — ghi khi tenant bị xoá), `reason`, `recordedAt` | Bảng ghi nhớ vĩnh viễn khi tenant bị xoá (§12) — dùng để chấm điểm rủi ro cho lần đăng ký thử sau. Không lưu email/SĐT/IP thô |
| `order_counters` | `date` (PK, `YYYY-MM-DD`), `nextSeq` (số thứ tự tiếp theo trong ngày) | Bộ đếm có khoá cho mã hiển thị đơn `PICITY-YYYYMMDD-NNNN` (§6.1) — khoá dòng ngày (`SELECT ... FOR UPDATE`) trong transaction tạo đơn |
| `referrals` | — | Chỉ khi chốt Phụ lục A |

- **Không thêm cột vào bảng Phase 1** — mọi cột mới chỉ nằm ở bảng mới của Batch 2.
- Mở rộng: `tenants.registrationSource` thêm `TRIAL`, `SELF` — đúng 2 giá trị Phase 1 §17.11 đã để dành (cùng `MANUAL` đã có, API #21). Không thêm giá trị khác.
- Không đổi tên bảng/cột/endpoint của Phase 1. Không thêm cột `billingStatus` (trạng thái suy ra từ `planExpiresAt`, §3.1).
- **Ghi chú sửa ở bản HOÀN CHỈNH (so với FINAL):** enum `payments.kind` **phải có `PROMO_FREE`** — FINAL §2.5 dùng `PROMO_FREE` cho đơn 0đ nhưng §9.1 liệt kê enum chỉ có `FULL`/`PARTIAL`/`OVERPAID`/`MANUAL`. Bản này đã thêm `PROMO_FREE` vào enum.
- **Ghi chú về `platform_settings`:** ngưỡng hoàn tiền (§7.6), thông tin người bán trên biên nhận (§8) và số ngày dùng thử (`trialDays`, §7.2) dự kiến lưu ở `platform_settings` — bảng này **không có trong danh sách 30 bảng của Phase 1 spec v3** nhưng có trong Dev DB thực tế (chứa `cronHealth`, xem §0.2). **B2-0 xác nhận `platform_settings` tồn tại và lược đồ của nó**; nếu bảng không tồn tại hoặc không phù hợp thì B2-0 quyết định nơi lưu khác (bảng mới `billing_settings` hoặc biến môi trường) và ghi `DECISIONS-LOG.md`. Không được hard-code ngưỡng hoàn tiền, thông tin người bán hay số ngày dùng thử vào code. (Giá gói lẻ theo sự kiện lưu ở bảng `event_tier_prices`, không lưu ở `platform_settings` — xem §2.6.)
- **B2-16 dành sẵn cho referral** (Phụ lục A.2) — không làm ở Batch 2, không tạo bảng `referrals` ở Batch 2.

### 9.2. Cron billing — 2 route riêng, chống trùng, KHÔNG ghi trạng thái

- **Route 1 — đơn hết hạn + kiểm tra hằng đêm** (`POST /api/cron/billing-maintenance`, B2-13): chạy mỗi 15 phút (cần gói Vercel hỗ trợ cron 15 phút — B2-0 xác nhận; nếu gói hiện tại không hỗ trợ thì dùng cron-job.org gọi endpoint này, có `CRON_SECRET` như cron Phase 1). **Chỉ làm 2 việc:** (a) đánh dấu đơn `PENDING` quá `expiredAt` → `EXPIRED` (nhả giữ chỗ mã khuyến mãi khi đơn hết hạn, §2.5; khi đánh dấu đơn `PENDING` → `EXPIRED` mà `paidAmount > 0` thì gửi email thông báo tiền giữ, §6.3 trường hợp a); (b) **kiểm tra hằng đêm (§12):** đối soát đơn/tiền/hạn dùng/sức chứa — tìm lệch (đơn `PAID` mà `planExpiresAt` chưa cập nhật, tiền vào mà không có payment, sức chứa vượt hạn mức) rồi **báo Super Admin** (chuông + email, §7.1) — không tự sửa dữ liệu. **Cron KHÔNG ghi trạng thái billing** — trạng thái tính lại lúc xử lý yêu cầu qua `getBillingStatus` (§3.1); cron không chuyển `TRIAL`/`ACTIVE`/`GRACE`/`FREE`, không tự sửa `tenants.plan`.
- **Route 2 — nhắc dùng thử & gia hạn** (`POST /api/cron/billing-reminders`, B2-14): chạy mỗi giờ. Gửi email nhắc hết thử theo mốc tương đối (`trialDays` − 4, − 1, ngày cuối — §4.2) + nhắc hết hạn gói trả phí 7/1 ngày trước hạn + nhắc GRACE ngày 0/5/7 (§3.2, §11) + nhắc theo ngày sự kiện (3 ngày trước ngày diễn ra, §4.2). Mỗi email có idempotency key (§11) — gửi trùng là lỗi. **Ranh giới với cảnh báo Phase 1:** nhắc MANUAL 30/7/1 ngày là cảnh báo của Phase 1 (§17.10 — chỉ gửi cho tenant MANUAL, nhắc Super Admin xem hạn gói) — nhắc của Batch 2 chỉ gửi cho tenant SELF_SERVE (email nhắc khách nâng cấp/gia hạn). 2 luồng nhắc không được gửi trùng cho cùng 1 tenant cùng 1 mốc (kiểm bằng idempotency key + điều kiện `registrationSource`).
- Hai route riêng, không gộp chung 1 route. Mỗi lần chạy ghi log (số tenant đã nhắc/chuyển, lỗi nếu có) để Super Admin xem được. Không sửa route `/api/cron/jobs` của Phase 1 (route đó vẫn chạy 1 lần/ngày cho job Phase 1).
- **Ghi chú về lịch chạy (đã sửa ở bản HOÀN CHỈNH — xem §0.2):** Phase 1 chỉ có 1 cron `/api/cron/jobs` chạy **1 lần/ngày** (`"0 1 * * *"`), và Vercel gói Hobby chỉ cho cron 1 lần/ngày. **B2-0 phải xác nhận gói Vercel thực tế** (Hobby hay Pro) và ghi `DECISIONS-LOG.md`. Nếu gói Vercel không chạy được 15 phút/lần thì dùng **cron-job.org** cho lịch 15 phút.
- **Mức tối thiểu chấp nhận được là 1 lần/ngày** (không phải 15 phút): mọi chuyển trạng thái và nhắc hết hạn trong Batch 2 đều tính theo **ngày** (nhắc thử theo "còn mấy ngày", hết hạn 7/1 ngày, cảnh báo MANUAL 30/7/1 ngày) — cron ngày vẫn đúng, chỉ chậm tối đa 24h. 15 phút là mục tiêu (để đơn hết hạn sau 15 phút được xử lý nhanh), không phải yêu cầu cứng. Đơn hết hạn 15 phút vẫn được xử lý đúng khi khách quay lại (kiểm tra `expiredAt` lúc đọc đơn), không phụ thuộc cron.
- **Bảo vệ cron:** cron billing chỉ chạy khi `BILLING_ENABLED = true` (trừ webhook — webhook luôn bật, §0.5). Cron dùng `CRON_SECRET` (Phase 1 đã có, dùng chung).

---

## 10. API (B2-01…B2-23 — nhãn cố định; số # xác định ở B2-0, không ghi cứng; Request/Response chi tiết: Phụ lục E)

- **B2-0 đếm lại số nhóm API thực tế trong repo trước khi đánh số** (§0.2). Phase 1 spec ghi 58 nhóm API (#1–#58, 47 gốc + 11 từ §28), và S2 đã thêm `POST /api/admin/events/[id]/test-email` nên số nhóm thực tế ≥ 58 và số đường dẫn phải đếm lại ở B2-0. Trong bảng dưới, cột "#" ghi dạng **N+1, N+2, …** với **N = số nhóm API Phase 1 thực tế đếm được ở B2-0** (N ≥ 58 → B2-01 = N+1, ≥ #59). **Nhãn B2-xx là cố định, không đổi theo N.** Không đổi tên endpoint đã có.
- Tất cả API Batch 2 tuân thủ quy tắc Phase 1: xác thực Supabase Auth, RLS, audit, không tin `tenantId` từ client, lỗi trả mã rõ ràng.

| Nhãn | Số # | Endpoint | Quyền | Ghi chú |
|---|---|---|---|---|
| B2-01 | N+1 | `GET /api/public/pricing` | Công khai | Bảng giá + hạn mức từ `plan_prices` + `getEffectiveLimits` + số ngày dùng thử hiện hành (`trialDays`, §7.2) + mức gói lẻ duy nhất từ `event_tier_prices` (`tier` = `SINGLE`, `displayName`, `priceVnd`, `guestCap` — §2.6, trả 1 đối tượng `eventTier`, không phải mảng); chỉ trả tên bán, không trả mã plan |
| B2-02 | N+2 | `POST /api/public/trial-signup` | Công khai (rate limit + CAPTCHA, §12) | Tạo `trial_signups` PENDING + gửi email xác thực. **Không tạo tenant.** Trả thông báo chung dù email đã tồn tại (§4) |
| B2-03 | N+3 | `GET /api/public/trial-verify?token=…` | Công khai | Xác thực token → tạo Auth user + tenant TRIAL + sự kiện mẫu (§4). Token sai/hết hạn → trang lỗi chung, không tiết lộ lý do |
| B2-04 | N+4 | `POST /api/billing/orders` | Tenant đã đăng nhập | Tạo đơn (§6.2): chọn gói + chu kỳ → snapshot giá → gọi payOS → trả `checkoutUrl` + QR. Nhận thêm `kind` (`SUBSCRIPTION`/`EVENT`) + `eventId` (cho đơn EVENT, §2.6 — đơn lẻ không đổi `tenants.plan`, chỉ bao phủ sự kiện đó tới hết ngày sự kiện, cap theo `guestCap` của mức duy nhất `SINGLE`; không nhận `tier` từ client — server tự đặt `SINGLE`). 1 tenant chỉ có 1 đơn PENDING cùng lúc (đơn cũ chưa hết hạn thì trả lại link cũ) |
| B2-05 | N+5 | `GET /api/billing/orders/[id]` | Tenant sở hữu đơn | Trạng thái đơn + số tiền đã trả + link thanh toán (nếu còn hạn) + biên nhận (nếu đã trả) + sự kiện được bao phủ + ngày hết hiệu lực (nếu là đơn EVENT, §2.6) |
| B2-06 | N+6 | `POST /api/webhooks/payos` | Không Auth — checksum payOS (§6.4) | Bypass RLS có audit (§9). Idempotent theo `payosRef`. Luôn bật dù `BILLING_ENABLED = false` |
| B2-07 | N+7 | `GET /api/billing/subscription` | Tenant đã đăng nhập | Gói hiện tại (tên bán), trạng thái (`TRIAL`/`FREE`/`ACTIVE`/`GRACE` — §3.1), ngày hết hạn, hạn mức đã dùng/còn lại, lịch sử kỳ (`subscriptions`), quyền lợi gỡ dòng "Check-in bởi …" (§5.6) |
| B2-08 | N+8 | `POST /api/billing/cancel` | — | **ĐÃ BỎ ở v2 — không code** (hạ gói / huỷ gói tự phục vụ bị bỏ, §7.4). Nhãn giữ lại để không đánh lại số API |
| B2-09 | N+9 | `POST /api/billing/change-plan` | — | **ĐÃ BỎ ở v2 — không code** (hạ gói / huỷ gói tự phục vụ bị bỏ, §7.4; nâng cấp = tạo đơn mới qua B2-04). Nhãn giữ lại để không đánh lại số API |
| B2-10 | N+10 | `GET /api/billing/receipts/[orderId]` | Tenant sở hữu đơn | Tải biên nhận PDF (§8). Chỉ khi đơn đã `PAID`/`PAID_MANUAL` |
| B2-11 | N+11 | `GET /api/super/billing/orders` | Super Admin (nhóm 11) | Danh sách đơn (lọc trạng thái/khách/gói) + tổng quan doanh thu |
| B2-12 | N+12 | `POST /api/super/billing/orders/[id]/confirm-manual` | Super Admin (nhóm 11) | Xác nhận tay (§6.5): mã tham chiếu NH + số tiền bắt buộc, chạy `activateOrder`, audit |
| B2-13 | N+13 | `POST /api/cron/billing-maintenance` | `CRON_SECRET` | Cron đơn hết hạn + kiểm tra hằng đêm (§9.2 route 1) — **không ghi trạng thái billing** |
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

- **Phân loại & hàm chọn đường gửi duy nhất *(cập nhật 2026-11-19 theo E.4 & Phase 1 §8.4 C.1)*:** mọi email Batch 2 thuộc đúng 1 trong 2 loại email hệ thống — **`SYSTEM_CRITICAL`** hoặc **`SYSTEM_NOTICE`** — và đều đi qua **một hàm chọn đường gửi duy nhất `resolveEmailRoute(kind, tenant, event)`** (dùng danh tính gửi tách biệt `he-thong@…`, không tạo hệ gửi mới, dùng chung hạ tầng Phase 1 v3 và tuyệt đối không rơi về `localhost`, C.11):
  - **`SYSTEM_CRITICAL`** *(ưu tiên cao; thử lại ngay 3 lần ở 1 giây, 5 giây, 30 giây trong cùng yêu cầu hoặc `after()`, sau đó mới vào hàng đợi ưu tiên; không tính vào hạn mức ngày — C.1/C.4)*: xác thực đăng ký thử (riêng email này gửi trực tiếp trong request B2-02, không qua `jobs` — §12), xác nhận thanh toán + biên nhận PDF, thông báo tiền giữ & giao dịch đến muộn (§6.3), thông báo hoàn tiền hoàn tất (§7.6 bước 4).
  - **`SYSTEM_NOTICE`** *(hàng đợi thường)*: nhắc hết thử (`trialDays - 4`, `- 1`, ngày cuối, đã hết → Miễn phí), nhắc GRACE ngày 0 / 5 / 7, nhắc hết hạn gói (7 / 1 ngày), nhắc theo ngày sự kiện (3 ngày trước ngày diễn ra), báo cáo ngắn sau sự kiện (§5.6), thông báo grant tính năng bị thu hồi (§3.5), thông báo đổi gói tay của Super Admin (§7.4, cơ chế Phase 1 §10.8) và email cảnh báo lệch đối soát hằng đêm cho Super Admin (§9.2).
- **Không bị ảnh hưởng bởi nút “Dùng email riêng” hay cấu hình email riêng của tenant (Phase 1 §8.4 C.1, §10.5 — test E-01):** `resolveEmailRoute` cho loại `SYSTEM_*` bỏ qua toàn bộ cấu hình của tenant; mọi email Batch 2 luôn gửi qua `route = SYSTEM`, bất kể tenant đang bật `ACTIVE` hay tắt.
- **Không ghi vào `email_logs` của sự kiện** — dùng bảng riêng `system_email_logs` (§9 — có `kind` `CRITICAL`/`NOTICE`, `route = SYSTEM`, trạng thái `QUEUED`/`SENT`/`FAILED`/`BOUNCED`) vì email này không thuộc về sự kiện nào, và hiện hợp nhất cùng `email_logs` theo cột `Loại` trong Phase 1 §10.8 nhóm 6 (test E-25). Xử lý bounce/khiếu nại dùng chung `email_suppressions` + điểm nhận sự kiện `POST /api/webhooks/email-events` (Phase 1 §8.4 C.8 — cập nhật `system_email_logs.status = BOUNCED`).
- **Lỗi gửi email không được rollback kích hoạt gói:** kích hoạt (`activateOrder`) commit trước; email xác nhận thanh toán + biên nhận gửi `after()` / hàng đợi ưu tiên cao (thử lại ngay 3 lần theo C.1, rồi vào hàng đợi `jobs` với `tenantId` của tenant — không dùng `NULL`), gửi lỗi thì cảnh báo Super Admin (nhóm 11), tenant vẫn dùng gói bình thường.
- **Mọi email nhắc có idempotency key** (tenant + loại nhắc + ngày) — gửi trùng là lỗi. Nội dung email dùng tên bán (§2.1), không dùng mã plan; không chứa link đăng nhập lạ, không chứa Zalo.
- **Email xác nhận thanh toán đính kèm biên nhận PDF** (§8) + hiện mã đơn hiển thị (`orderDisplayCode`).
- **Email hoàn tiền:** hoàn tất xong (§7.6 bước 4), hệ gửi cho Admin tenant: số tiền hoàn, mã đơn, mã tham chiếu hoàn tiền, thời gian hoàn.
- **Danh sách email hệ thống Batch 2 (mọi dòng đều là `SYSTEM_CRITICAL` hoặc `SYSTEM_NOTICE`):**

| Email | Loại (C.1 — thêm 2026-11-19) | Khi nào gửi | Người nhận |
|---|---|---|---|
| Xác thực đăng ký thử | `SYSTEM_CRITICAL` | Sau khi gửi form thử (§4.1 bước 2 — gửi trực tiếp + thử lại 3 lần trong request, không qua `jobs`, §12) | Email đăng ký thử |
| Xác nhận thanh toán + biên nhận (đính kèm PDF) | `SYSTEM_CRITICAL` | Sau khi `activateOrder` thành công (ưu tiên cao + 3 lần thử lại ngay, rồi vào `jobs` nếu vẫn lỗi) | Admin tenant (người tạo đơn) |
| Thông báo tiền giữ (trường hợp a) & giao dịch đến muộn (§6.3) | `SYSTEM_CRITICAL` | Khi đơn hết hạn có tiền vào (`paidAmount > 0`) hoặc có webhook tiền vào sau khi đơn đã `EXPIRED` | Admin tenant (người tạo đơn) |
| Thông báo hoàn tiền | `SYSTEM_CRITICAL` | Sau khi hoàn tiền hoàn tất (§7.6 bước 4) | Admin tenant |
| Nhắc hết thử (còn 4 ngày / còn 1 ngày / ngày cuối / đã hết → Miễn phí) | `SYSTEM_NOTICE` | Cron `billing-reminders` (§4.2) | Admin tenant |
| Nhắc GRACE ngày 0 / 5 / 7 | `SYSTEM_NOTICE` | Cron `billing-reminders` (§3.2) | Admin tenant |
| Nhắc hết hạn gói (7 ngày / 1 ngày) | `SYSTEM_NOTICE` | Cron `billing-reminders` | Admin tenant |
| Nhắc theo ngày sự kiện (3 ngày trước ngày diễn ra) | `SYSTEM_NOTICE` | Cron `billing-reminders` (§4.2) | Admin tenant |
| Báo cáo ngắn sau sự kiện | `SYSTEM_NOTICE` | Khi sự kiện kết thúc (§5.6) | Admin tenant |
| Thông báo grant tính năng bị thu hồi | `SYSTEM_NOTICE` | Khi Super Admin thu hồi 1 grant (§3.5) | Admin tenant |

- **Nội dung email:** dùng đúng nhãn người mua (§18.2 Phase 1, §0.2 BT-09): "Tên miền riêng", "Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác", "Nhúng form vào website của bạn", "Email riêng" — không dùng "webhook / embed / API / SMTP". Không dùng "LCD" (dùng "màn chào sự kiện"), không dùng "duyệt khung giờ" (dùng "chọn khung giờ tham dự").
- **Email nhắc hết thử (§4.2)** có 1 câu kêu gọi hành động rõ ràng + nút "Nâng cấp ngay" dẫn tới trang chọn gói trong console.
- **Log email:** mọi email hệ thống ghi vào `system_email_logs` (§9 — gồm `kind`, `route`, `status`) — mẫu email, người nhận, trạng thái, lỗi. Super Admin xem log ở nhóm 11 (§7.8) và xem hợp nhất cùng `email_logs` ở nhóm 6 (Phase 1 §10.8), không sửa nội dung email trên console.
- **Người nhận email thanh toán/hoàn tiền:** Admin tenant (người tạo đơn). Nếu đơn do Super Admin tạo hộ thì gửi cho Admin tenant (không gửi cho Super Admin).

---

## 12. Bảo mật

- Secret chỉ ở server: `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` (env var, không vào Git/chat/log — như mọi secret Phase 1). Không có secret nào ra client. `SUPABASE_SERVICE_ROLE_KEY` chỉ ở server (theo quy tắc Phase 1).
- `orderCode` gửi payOS là số nguyên ngẫu nhiên (§6.1) — không dùng timestamp, không dùng số thứ tự đoán được. Token đăng ký thử ≥ 32 ký tự ngẫu nhiên, lưu dạng hash.
- **CAPTCHA cho form đăng ký thử (B2-02):** bắt buộc khi nhà cung cấp đã chốt (§16 quyết định 7). Chưa chốt nhà cung cấp thì form vẫn chạy với rate limit + xác thực email (§4). CAPTCHA chỉ đặt ở form thử công khai — không đặt ở luồng đã đăng nhập (tạo đơn B2-04) vì đã có session + rate limit theo tenant.
- **Chống lạm dụng trial (giới hạn cứng — không xây hệ thống phát hiện gian lận phức tạp):**
  - Theo IP: tối đa 5 lượt nộp form thử/giờ/IP, 20 lượt/ngày/IP.
  - Theo email: tối đa 2 dòng `trial_signups` PENDING/24 giờ; tối đa 1 tenant thử đã xác thực/email (vĩnh viễn — đăng ký thử lần 2 bằng cùng email → hiện câu chung §4.1 bước 3, không tạo tenant mới). **Chuẩn hoá email trước khi kiểm trùng:** bỏ phần `+alias` (ví dụ `ten+abc@gmail.com` → `ten@gmail.com`) và bỏ dấu chấm trong tên Gmail (`t.e.n@gmail.com` → `ten@gmail.com`) — không chuẩn hoá thì cùng 1 người đăng ký được nhiều trial bằng biến thể email.
  - Theo SĐT: tối đa 2 tenant thử đã xác thực/SĐT/90 ngày. **Chuẩn hoá SĐT** (bỏ khoảng trắng/dấu, đổi đầu `84` → `0`) trước khi kiểm trùng.
  - Gửi lại email xác thực: tối đa 3 lần/dòng signup/24 giờ.
  - Xác thực token (B2-03): sai token 10 lần/giờ/IP → khoá tạm 1 giờ.
  - Vượt giới hạn → `429` + thông báo chung ("Bạn đã gửi quá nhiều lần, vui lòng thử lại sau.") — không tiết lộ đã chạm giới hạn nào.
  - Lưu `ipHash` (SHA-256 của IP — không lưu IP thô) trong `trial_signups` để đối soát. Super Admin (nhóm 11) xem được danh sách đăng ký thử kèm `ipHash` + số lượt; 1 `ipHash` có ≥ 5 đăng ký/24 giờ thì hiện cờ "cần xem lại" để Super Admin xem tay (không tự khoá, không tự chặn — quyết định khoá là của người, có audit).
  - **Chấm điểm rủi ro khi đăng ký thử (§7.7):** điểm rủi ro = tổng điểm từ: email dùng 1 lần (tên miền nằm trong danh sách tên miền dùng 1 lần do Super Admin cấu hình) + email/SĐT/IP đã có trong bảng `trial_abuse_records` + IP có nhiều đăng ký trong 24 giờ. Điểm cao thì hiện cờ "rủi ro cao" ở nhóm 11 để Super Admin xem tay trước khi tenant đó mua gói — **không chặn đăng ký thử, chỉ gắn cờ** (chặn nhầm khách thật còn hại hơn để lọt vài trial ảo). **Bảng ghi nhớ vĩnh viễn `trial_abuse_records` (§9.1):** khi tenant bị xoá (§21 Phase 1 — Super Admin xoá tay, có lý do), hệ ghi lại hash của email/SĐT/IP đã chuẩn hoá của tenant đó (không lưu giá trị thô) để lần đăng ký thử sau dùng cùng email/SĐT/IP thì bị gắn cờ ngay. Không fingerprint thiết bị, không chặn theo hành vi — các biện pháp trên là đủ cho Batch 2.
- Webhook payOS: xác thực checksum + kiểm tra số tiền + chống trùng/sai thứ tự (§6.4); route không có Auth nhưng không cho phép thao tác nào khác ngoài nhận event. Mọi thao tác tiền ghi audit.
- **Hàng đợi `jobs` Phase 1 (`tenantId` bắt buộc `NOT NULL` theo §17.3 Phase 1 — cập nhật 2026-11-19 theo E.5):** email hệ thống Batch 2 gửi cho tenant đã có tài khoản (xác nhận thanh toán + biên nhận, tiền giữ, hoàn tiền, nhắc hết thử/hết hạn/GRACE/sự kiện, báo cáo sau sự kiện, thu hồi grant) và gửi GA4 server-side cho đơn/sự kiện **không bao giờ ghi `tenantId = NULL` vào `jobs`** — luôn ghi đúng `tenantId` của tenant nhận thư/chủ đơn (`SYSTEM_CRITICAL` chạy ưu tiên cao `priority` + thử lại ngay 3 lần theo C.1 trước khi xếp hàng đợi). Việc gửi GA4 cho sự kiện chưa có tenant (`trial_signup`) gọi trực tiếp fire-and-forget ở server, không tạo job `NULL`. Riêng **email xác thực đăng ký thử** (lúc gửi chưa có tenant): **gửi trực tiếp đồng bộ trong yêu cầu B2-02, tuyệt đối không qua `jobs`**, thử lại ngay 3 lần trong cùng yêu cầu; nếu gửi lỗi hoặc hệ thống chưa cấu hình email (C.11 — cấm rơi về `localhost`), trả lỗi rõ cho người dùng bấm thử lại sau (`"Chưa gửi được email xác thực, thử lại sau"`), **không tạo tenant** và **không tạo việc chờ với `tenantId = NULL`** (test E-22).
- **Bảo vệ dữ liệu cá nhân:** SĐT tuân theo quy tắc che BT-61 (§0.2): đầy đủ cho `ADMIN`/`EVENT_MANAGER`/`VIEWER`, che bằng `maskPhone()` (4 sao) cho `RECEPTIONIST` và cổng công khai/LCD. Super Admin xem đầy đủ thông tin liên hệ của tenant theo "toàn quyền" (§10.8 Phase 1) với audit. Nội dung email (body) không lưu trong `system_email_logs` — chỉ lưu mẫu + người nhận + trạng thái (§9, §11).
- Không tin `tenantId` từ client — mọi API billing lấy tenant từ session. Không đổi tên bảng/cột/endpoint Phase 1. Không Zalo/ZNS/OA ở bất kỳ đâu (§0.1).
- **Không lưu thẻ, không tự động trừ tiền** (§1 mục 6).
- **Cờ `BILLING_ENABLED`:** mặc định `false`; khi `false` thì không có trang giá/đăng ký thử, mọi tenant coi như `MANUAL`, cron billing không làm gì. Webhook payOS luôn bật (§0.5).
- **Đồng hồ giả:** toàn bộ code billing gọi qua hàm `now()` có thể thay trong test; cấm `Date.now()` / `new Date()` trực tiếp trong module billing (§0.5).

---

## 13. Nghiệm thu (P2-01…P2-56 + E-01…E-25)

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
| P2-11 | Hết thử → Miễn phí; hết hạn gói trả tiền → GRACE 7 ngày → Miễn phí (đồng hồ giả) | Hết thử: tenant về `FREE` (1 sự kiện OPEN / 30 đăng ký / tính năng Cơ bản / có dòng "Check-in bởi …"), không qua GRACE, dữ liệu giữ nguyên; GRACE giữ nguyên quyền lợi gói đã trả (không nhảy lên mức Cơ bản); hết GRACE về `FREE`; không có trạng thái `LOCKED` ở bất cứ đâu; check-in/LCD/vé/xuất Excel vẫn chạy ở mọi trạng thái; đăng nhập + trang thanh toán vẫn vào được |
| P2-12 | Tenant MANUAL quá hạn | Không tự chuyển trạng thái; chỉ cảnh báo như Phase 1 |
| P2-13 | Gia hạn sớm | `planExpiresAt` mới = hạn cũ + chu kỳ (không mất ngày còn lại) |
| P2-14 | Hạ gói / huỷ gói tự phục vụ đã bỏ (B2-08/B2-09) | `POST /api/billing/cancel` và `POST /api/billing/change-plan` không tồn tại (404) hoặc trả `410 GONE`; Super Admin đổi gói tay trong console được (nhóm 2): hạ gói thì sự kiện đang OPEN giữ nguyên chạy, chỉ chặn mở thêm; nâng cấp = tạo đơn mới qua B2-04 |
| P2-15 | Hạn mức: DRAFT→OPEN vượt 5 sự kiện; mời user PENDING vượt 10 TK | Cả hai đều chặn `422` đúng mã |
| P2-16 | Webhook/embed *(và Email riêng — xem thêm E-24)* với gói Cơ bản | Gọi API trực tiếp trả `403 PLAN_FEATURE_LOCKED`; tenant có grant từ Phase 1 (`WEBHOOK`/`EMBED`/`CUSTOM_EMAIL`) vẫn dùng được |
| P2-17 | `BILLING_ENABLED = false` | Hệ thống hành xử y hệt Phase 1 (không trang giá/thử); webhook payOS vẫn nhận |
| P2-18 | Biên nhận PDF tiếng Việt | Tên công ty đầy đủ dấu (đ, ơ, ư, â, ê, ô + thanh) hiển thị đúng, không lỗi font |
| P2-19 | Email nhắc hết thử theo "còn mấy ngày" + chống trùng (đồng hồ giả) | Với `trialDays` = 14: nhắc đúng ngày 10/13/14; với `trialDays` = 7: nhắc đúng ngày 3/6/7 (không còn mốc 10/13/14); mỗi nhắc gửi đúng 1 lần; cron chạy lại không gửi trùng |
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
| **P2-34** | **Gói lẻ theo sự kiện — 1 mức duy nhất** (§2.6) | Mua lẻ mức `SINGLE` (29.000đ, ≤100 khách) cho 1 sự kiện → quét VietQR → webhook → sự kiện được bao phủ (tính năng Cơ bản, cap = max(hạn mức tenant, 100)) → sự kiện chạy bình thường → vượt 100 khách thì chặn đăng ký mới + gợi ý nâng lên gói tháng Cơ bản (trả phần chênh lệch = 49.000đ − 29.000đ = 20.000đ) → qua ngày sự kiện thì sự kiện không còn được bao phủ (nhắc mua lại/nâng cấp). Trial user mua lẻ cho sự kiện thứ 2 được (không cần nâng gói tháng, sự kiện mua lẻ không tính vào hạn mức 1 sự kiện OPEN). Không bán đơn EVENT cho sự kiện đã được gói tháng bao phủ hoặc đã diễn ra. |
| **P2-35** | **Gợi ý gói tháng sau lần mua lẻ thứ 2** (§2.6, §5.6) | Tenant đã mua lẻ 2 lần trong 60 ngày (tổng 58.000đ) → trang gói hiện "Bạn đã trả 58.000đ cho 2 lần mua lẻ — gói Cơ bản 49.000đ/tháng rẻ hơn" (số tính đúng từ đơn thật); tenant mua lẻ 1 lần thì không hiện gợi ý. |
| **P2-36** | **Super Admin tự cấu hình mức gói lẻ duy nhất** (§2.6, §7.2) | Super Admin đổi giá mức `SINGLE` từ 29.000đ thành 25.000đ ở nhóm 11 → trang bán + trang sự kiện hiện ngay 25.000đ; đơn EVENT mới mua có giá 25.000đ; đơn EVENT cũ (mua lúc 29.000đ) giữ nguyên giá 29.000đ. Tắt mức (`isActive = false`) → gói lẻ biến khỏi trang bán, đơn EVENT đã tạo vẫn có hiệu lực tới hết ngày sự kiện. |
| **P2-37** | **Bảng thuật ngữ (§1.1) đúng với thân spec** | Đọc từng dòng §1.1 đối chiếu §3/§4/§7: không còn định nghĩa nào trái thân spec (đặc biệt không còn `LOCKED` là trạng thái billing — hết hạn thì về `FREE`, §3.1; đăng ký thử chỉ có 1 ô đồng ý, §4.3) |
| **P2-38** | **Sơ đồ luồng + ERD khớp thân spec (Phụ lục B, C)** | Mở từng sơ đồ Mermaid, đối chiếu từng nhánh với §4/§6/§7.6 và từng quan hệ với §9.1: không nhánh nào thiếu (webhook sai checksum, đơn hết hạn có tiền vào, hoàn tiền ≥ 500.000đ cần 2 người), không quan hệ nào thừa/thiếu (đơn EVENT không tạo `subscriptions`) |
| **P2-39** | **Wireframe khớp nội dung (Phụ lục D)** | 3 màn D.1/D.2/D.3 hiện đúng nội dung §5.2/§2.6/§7 (giá, hạn mức, nút, tab); số ví dụ trong wireframe khớp mức đã chọn (Lẻ 1 sự kiện ≤ 100 khách — 29.000đ, hiệu lực tới hết ngày sự kiện); nhóm 11 là 1 mục menu "Bán hàng" (§7.1) |
| **P2-40** | **API Request/Response khớp §10 (Phụ lục E)** | Gọi thử từng API B2-01…B2-23 trên staging: request/response đúng trường, kiểu, bắt buộc/tùy chọn như Phụ lục E; lỗi trả đúng mã (`PROMO_*` ở B2-17, `422` khi hoàn tiền thiếu `completedAt`/bằng chứng); B2-08/B2-09 không tồn tại |
| **P2-41** | **Bảng trạng thái × hành động** (đồng hồ giả) | Đứng ở từng mốc giờ (TRIAL còn hạn, TRIAL hết hạn → FREE, ACTIVE, GRACE ngày 0/5/7, FREE, SUSPENDED tay): mỗi ô trong bảng (tạo sự kiện, mở sự kiện, đăng ký mới, mời user, bật tên miền/đẩy dữ liệu/nhúng, check-in, xuất Excel) trả đúng cho phép/chặn theo §3.1; GRACE giữ nguyên quyền lợi gói đã trả |
| **P2-42** | **Webhook phát lại / đảo thứ tự / đồng thời** | Gửi trùng webhook PAID 3 lần + gửi webhook PENDING cũ sau khi đơn đã PAID + gửi 2 webhook PAID cùng lúc → kết quả cuối vẫn 1 lần kích hoạt: 1 dòng `subscriptions`, `planExpiresAt` đúng 1 lần, `payments` không trùng |
| **P2-43** | **100 đăng ký cùng lúc vào sự kiện sức chứa 30** | 100 request đăng ký đồng thời vào sự kiện cap 30 (giữ chỗ nguyên tử, §3.6) → đúng 30 đăng ký thành công, 70 bị từ chối; bộ đếm `event_rejection_counts` tăng đúng 70 |
| **P2-44** | **Ngày hết hạn không bao giờ lùi; nâng gói từ gói năm không cộng dồn** | Gia hạn sớm: `planExpiresAt` mới = hạn cũ + chu kỳ; nâng Cơ bản năm (còn 11 tháng) lên Nâng cao tháng: `planExpiresAt` mới = ngày thanh toán + 30 ngày (không cộng 11 tháng còn lại); mọi trường hợp `planExpiresAt` mới ≥ cũ (trừ hoàn tiền toàn bộ kỳ hiện tại, §7.6) |
| **P2-45** | **Hết dùng thử thì hạn mức về Miễn phí đúng lúc** (đồng hồ giả) | Trước hạn thử: 1 sự kiện OPEN / 30 đăng ký / đủ tính năng; qua mốc hết thử: tenant về `FREE` (1 sự kiện / 30 đăng ký / tính năng Cơ bản / có dòng "Check-in bởi …"); cấu hình tính năng nâng cao đã bật cho sự kiện đang OPEN vẫn chạy tới khi sự kiện đóng |
| **P2-46** | **Đổi cấu hình gói Miễn phí thì có hiệu lực ngay** | Super Admin đổi số khách Miễn phí từ 30 thành 50 ở nhóm 11 → tenant `FREE` tạo được đăng ký thứ 31 ngay, không cần deploy, không cần đăng nhập lại |
| **P2-47** | **Check-in luôn chạy ở mọi trạng thái** | Quét QR check-in thành công ở TRIAL, FREE, ACTIVE, GRACE và cả khi tenant đang nợ hạn (FREE sau GRACE); màn chào + trang vé + xuất Excel mở được ở mọi trạng thái |
| **P2-48** | **Dòng branding "Check-in bởi …" — xem trước và trang nâng cấp** (§5.6) | Xem trước thiệp (Wizard Bước 3), trang chi tiết vé và xem trước màn chào sự kiện: hiện dòng branding ở Dùng thử / Miễn phí / sự kiện mua lẻ, ẩn ở gói tháng — xem trước giống hệt bản công khai (cùng hàm template). Trang Gói & nâng cấp: liệt kê "Gỡ dòng 'Check-in bởi …'" là quyền lợi gói tháng kèm nút nâng cấp; ở gói Miễn phí/Lẻ hiện ghi chú "Nâng cấp lên gói tháng để gỡ dòng này". Tenant không có nút bật/tắt dòng branding ở bất cứ đâu |
| **P2-49** | **Giá nâng từ gói lẻ lên gói tháng** (§2.6) | Tenant mua EVENT 29.000đ → nâng lên Cơ bản tháng: chỉ trả 20.000đ (49.000đ − 29.000đ snapshot); đổi giá gói lẻ sau lúc mua (Super Admin đổi thành 25.000đ) thì giá nâng vẫn tính theo 29.000đ đã snapshot, không theo giá mới |
| **P2-50** | **Giao dịch chưa khớp kèm tenant** (§6.3, §7.3) | Webhook PAID tới khi đơn đã `EXPIRED` → tiền vào `unmatched_payments` **có `tenantId` + `orderId`**; Super Admin xem được "tiền của tenant nào, đơn nào" và áp vào đơn mới được; email "tiền giữ" gửi đúng người |
| **P2-51** | **bankRef unique theo (orderId, bankRef); đơn 0đ không có bankRef** (§9.1) | 1 lần chuyển thừa tạo 2 dòng payment (đủ + thừa) cùng `bankRef` → ghi được cả 2, không lỗi unique; đơn 0đ (`PROMO_FREE`) kích hoạt được mà không có `bankRef` |
| **P2-52** | **Mã khuyến mãi chỉ kiểm hết lượt lúc tạo đơn** (§2.5) | Tạo 2 đơn cùng mã 10 lượt khi còn 1 lượt: đơn 1 tạo được, đơn 2 bị chặn; đơn 1 thanh toán thành công ngay cả khi lượt đã bị đơn khác chiếm sau lúc tạo (không chặn lúc kích hoạt) |
| **P2-53** | **2 tab tạo đơn cùng lúc không trùng mã hiển thị** (§6.1) | 2 tab tạo đơn cùng lúc → 2 `orderDisplayCode` khác nhau (bộ đếm có khoá `order_counters`); 2 `orderCode` ngẫu nhiên khác nhau |
| **P2-54** | **Chống lạm dụng trial: chuẩn hoá email + chấm điểm rủi ro** (§12) | Đăng ký thử bằng `ten+abc@gmail.com` rồi `t.e.n@gmail.com` → hệ nhận ra cùng 1 email đã chuẩn hoá, chặn lần 2; tenant bị xoá thì hash email/SĐT/IP vào `trial_abuse_records`; đăng ký lại bằng cùng thông tin thì hiện cờ "rủi ro cao" ở nhóm 11 |
| **P2-55** | **Kiểm tra hằng đêm + cron không ghi trạng thái** (§9.2) | Tạo lệch cố ý (đơn `PAID` mà `planExpiresAt` chưa cập nhật) → cron đêm báo Super Admin (chuông + email), không tự sửa; kiểm tra trạng thái billing trước/sau cron không đổi (cron không chuyển trạng thái) |
| **P2-56** | **GA4 server-side + banner cookie** (§5.5) | `event_created` và `first_checkin` gửi từ server bằng Measurement Protocol (không có `gtag` ở console/màn lễ tân); trang bán có banner đồng ý cookie, chưa đồng ý thì không tải `gtag`; `payment_success` bắn đúng 1 lần/đơn dù webhook trùng |

#### Checklist đồng bộ & an toàn email liên quan Batch 2 (`E-01…E-25` — thêm 2026-11-19 theo Phase 1 v3 §15; ★ là ca an toàn bắt buộc `E-01, E-05…E-10, E-22, E-24`; đối chiếu trực tiếp Batch 2 ở `E-01, E-09, E-10, E-14, E-16, E-17, E-22, E-24`)

| Mã | Gói / Liên quan | Ca | Đạt khi |
|---|---|---|---|
| ★ **E-01** | E1 / **Batch 2 (§11)** | Tenant BẬT email riêng `ACTIVE` rồi gửi biên nhận, email xác thực, quên mật khẩu | Cả ba đi qua mail hệ thống, `route = SYSTEM`, không chạm khoá của tenant |
| E-02 | E1 / Phase 1 (P2-22) | Thiệp mời với email riêng `ACTIVE` | `route = TENANT`, địa chỉ gửi đúng cấu hình tenant |
| E-03 | E1 / Phase 1 (P2-22) | Email riêng đang `UNVERIFIED` hoặc `OFF` | Gửi qua hệ thống, không dùng thông tin riêng của tenant |
| E-04 | E1 / Phase 1 (P2-22) | Sửa mật khẩu SMTP sau khi `ACTIVE` | Về `UNVERIFIED`, thư kế tiếp đi qua hệ thống |
| ★ **E-05** | E1 / Phase 1 (P2-22) | Nhập máy chủ SMTP là `127.0.0.1`, `10.0.0.5`, `169.254.169.254`, `localhost`, tên miền trỏ về địa chỉ nội bộ | Từ chối khi lưu và khi gửi thử |
| ★ **E-06** | E1 / Phase 1 (P2-22) | Cổng `22`, `25`, `3306` | Từ chối |
| ★ **E-07** | E1 / Phase 1 (P2-22) | Tên miền có hai kết quả DNS (một ngoài, một nội bộ), đánh tráo giữa lúc kiểm và lúc kết nối | Không kết nối tới địa chỉ nội bộ |
| ★ **E-08** | E1 / Phase 1 (P2-22) | Máy chủ không mã hoá TLS/STARTTLS | Từ chối gửi mật khẩu |
| ★ **E-09** | E1 / **Batch 2 (dùng thử §4.4 / S2)** | Gửi thử (`settings/email/test` hoặc `test-email`) tới địa chỉ khác email đăng nhập; lần gửi thứ 6 trong 1 giờ | Từ chối; từ chối (`429`) |
| ★ **E-10** | E1 / **Batch 2 (§7, bảo mật)** | Đổi cấu hình email riêng không nhập lại mật khẩu (hoặc thiếu 2FA nếu đã bật) | Từ chối; nhập đúng thì lưu, mọi Admin nhận thông báo `SYSTEM_NOTICE`, audit có |
| E-11 | E2 / Phase 1 (P2-22) | ESP riêng báo từ chối xác thực khi gửi thật | Thư chuyển qua hệ thống một lần, `route = FALLBACK`, Admin nhận một thông báo |
| E-12 | E2 / Phase 1 (P2-22) | ESP riêng hết giờ chờ | Không chuyển ngay; thử lại một lần cùng mã thư; không có thư trùng |
| E-13 | E2 / Phase 1 (P2-22) | 3 lỗi chắc chắn liên tiếp | Sang `DEGRADED`, các thư sau không thử đường riêng; kiểm tra định kỳ thành công thì về `ACTIVE` |
| E-14 | E2 / **Batch 2 (§11)** | `fallbackToSystem = false` rồi ESP lỗi | Thư `EVENT` chờ ở hàng đợi, không gửi qua hệ thống (thư `SYSTEM_*` của Batch 2 không bị ảnh hưởng) |
| E-15 | E2 / Phase 1 (P2-22) | Tenant Miễn phí vượt hạn mức gửi trong ngày | Thư `EVENT` xếp sang ngày sau, không mất; thư `SYSTEM_CRITICAL` vẫn đi |
| E-16 | E2 / **Batch 2 (§4, §11)** | Sự kiện lớn đang gửi hàng loạt, lúc đó có đăng ký dùng thử mới | Email xác thực (`SYSTEM_CRITICAL`) đi trước thư hàng loạt |
| E-17 | E2 / **Batch 2 (§6, §11)** | Gửi lần đầu lỗi khi cron chưa chạy | Thư `SYSTEM_CRITICAL` (xác thực dùng thử / biên nhận) được thử lại ngay trong 1 phút, không chờ tới ngày hôm sau |
| E-18 | E2 / Phase 1 + Batch 2 (§11) | Nhận sự kiện bounce cứng, rồi gửi lại cho địa chỉ đó | Bị bỏ qua, dòng đăng ký hiện `"Email này không nhận được thư"`; biên nhận/log cập nhật `BOUNCED` |
| E-19 | E2 / Phase 1 (P2-22) | Sự kiện bounce giả không có bí mật | Từ chối, không đổi dữ liệu |
| E-20 | E2 / Phase 1 (P2-22) | Tên hiển thị `Picity Ngân hàng <a@b.c>`, tên trùng ngân hàng | Từ chối |
| E-21 | E2 / Phase 1 (P2-22) | Mẫu email gói Miễn phí có liên kết ngoài, thẻ `script`, `iframe` | Liên kết ngoài bị gỡ, thẻ nguy hiểm bị xoá khi lưu |
| ★ **E-22** | E1 / **Batch 2 (§4.1, §12)** | Thiếu cấu hình mail hệ thống | Không rơi về `localhost`; chuông báo Super Admin; form dùng thử báo `"Chưa gửi được email xác thực, thử lại sau"`, không tạo tenant / dòng chờ vô nghĩa |
| E-23 | E2 / Phase 1 (P2-22) | Cùng một địa chỉ đăng ký 4 lần trong ngày vào một sự kiện | Chỉ 3 thư / ngày / địa chỉ / sự kiện |
| ★ **E-24** | E1 / **Batch 2 (§2.3, §3.5)** | Tenant gói Cơ bản chọn "tự nhập máy chủ gửi thư" (`SMTP`); tenant Phase 1 có sẵn BẬT | Cơ bản bị khoá (`403 PLAN_FEATURE_LOCKED`); tenant có sẵn được giữ quyền qua `CUSTOM_EMAIL` grant |
| E-25 | E2 / Phase 1 + Batch 2 (§7.8) | Hai bảng log trong Nhóm 6 (`email_logs` + `system_email_logs`) | Hiện cả hai, đúng cột `"Loại"` (`SYSTEM_CRITICAL` / `SYSTEM_NOTICE` / `EVENT`) |

### 13.2. Test quét tĩnh (chạy trong CI)

- **Quét tên gói hệ thống:** giao diện người mua / email / biên nhận không chứa `STANDARD`/`PREMIUM`/`CUSTOM`/`INTERNAL` (chỉ `planDisplayName` được dùng).
- **Quét chữ cấm:** chữ công khai / giao diện người mua (trang bán, landing, email, form thử, biên nhận, nhãn tính năng ở §2.3) không chứa `"LCD"`, `"duyệt khung giờ"`, `"webhook"`, `"embed"`, `"API"`, `"SMTP"` *(trừ mục nâng cao dành riêng cho kỹ thuật đã quy định trong Phase 1 §10.5 và tài liệu kỹ thuật)*.
- **Quét nguồn hạn mức:** chỉ `getEffectiveLimits` đọc bảng mặc định; không code nào khác đọc trực tiếp.
- **Quét đồng hồ:** module billing không gọi `Date.now()` / `new Date()` trực tiếp (chỉ qua `now()`).
- **Quét giá hard-code:** không có số giá VNĐ hard-code trong code giao diện (giá lấy từ `plan_prices`).
- **Quét trạng thái LOCKED:** code billing không dùng `LOCKED` làm trạng thái billing (chỉ `SUSPENDED` tay của Phase 1 được dùng, §3.1).
- **Quét nội dung branding hard-code:** code render thiệp/vé/màn chào không hard-code nội dung dòng "Check-in bởi …" (nội dung lấy từ cấu hình hệ thống do Super Admin đặt, §5.6); việc hiện/ẩn dòng branding chỉ qua hàm `can()`/kiểm tra gói, không có cờ bật/tắt riêng cho tenant.
- **Quét Zalo:** không có chuỗi "zalo / ZNS / OA / ZCA" trong code Batch 2 (giao diện, email, biến môi trường, comment).
- **Quét secret:** không có `PAYOS_*` / `SUPABASE_SERVICE_ROLE_KEY` trong code client hay log.

### 13.3. Điều kiện nghiệm thu

- Tất cả P2-01…P2-56 và các ca đồng bộ email E-01…E-25 *(Gói E1 + Gói E2, mục §15)* đạt trên **staging** (không tính local).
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
| `EMAIL_WEBHOOK_SECRET` *(thêm 2026-11-19 theo E.7)* | Bí mật chung hoặc khoá kiểm chữ ký của nhà cung cấp email cho điểm nhận `POST /api/webhooks/email-events` (Phase 1 §8.4 C.8, §13); server-only, dùng theo dõi `BOUNCED` trên biên nhận / `system_email_logs` và ghi `email_suppressions` |

- **Cấu hình `EMAIL_FALLBACK_*` (Phase 1 v3 §13, C.11):** tuyệt đối không bao giờ mặc định `localhost` — nếu chưa cấu hình mail hệ thống trong DB (`scope = SYSTEM`) và thiếu `EMAIL_FALLBACK_*`, hệ thống báo lỗi rõ ràng + bật chuông cảnh báo Super Admin, không âm thầm rơi về `localhost` (làm ở Gói E1).

- **Không lưu secret trong code, log, chat, Git.** Secret do user tự nhập qua Secure Vault / Vercel dashboard.
- **B2-0 xác nhận:** tài liệu payOS hiện hành (mức chuyển tối thiểu, định dạng `orderCode`, cách ký webhook), gói Vercel thực tế (cron 15 phút hay phải dùng cron-job.org), CAPTCHA (nếu dùng — §16 quyết định 7), GA4 ID (§16 quyết định 9).

---

## 15. Thứ tự xây (1 gói = 1 commit + typecheck + test + build + F.4)

### 15.0. Đã xong — không làm lại

- Spec Phase 2 này đã viết xong (FINAL, 2026-11-18).
- Các quyết định đã chốt: **payOS** (§1 mục 4, SePay dự phòng); **gói lẻ theo sự kiện §2.6** (1 mức duy nhất `SINGLE` 29.000đ/≤100 khách, Super Admin tự cấu hình giá/số khách/tên/bật-tắt ở nhóm 11); **số ngày dùng thử Super Admin tự đặt** (§7.2, mặc định 14, preset 7/10/14, trần 30 ngày); **phụ lục B** (sơ đồ luồng), **C** (ERD), **D** (wireframe), **E** (API chi tiết Request/Response).
- **Quyết định v2 (2026-11-18, thiết kế giá + vòng đời mới):** 6 bậc theo 3 trục (§2.1); hết thử về gói Miễn phí, bỏ `LOCKED` (§3.1); bỏ hạ gói/huỷ gói tự phục vụ (B2-08/B2-09, §7.4); gói lẻ chỉ 1 mức, hiệu lực tới hết ngày sự kiện (§2.6); 3 bảng `subscriptions`/`unmatched_payments`/`system_email_logs` chuyển từ gói d sang gói c (§15); chiêu bán §5.6 (dòng "Check-in bởi …", bộ đếm cơ hội đã mất, báo cáo ngắn sau sự kiện); thêm P2-41…P2-56 (§13).
- Phase 1 đã được user tuyên bố xong ngày 2026-11-18 (§0.1); các mục còn mở mang theo ở §0.1, không chặn xây.
- Phạm vi xây còn lại: **B2-0 + gói a → Gói E1 → gói b → gói c → gói d → Gói E2 → gói e** dưới đây *(cập nhật 2026-11-19 theo E.8)*.

- **B2-0 (đọc & chốt số, không code tính năng):** đọc repo — ghi số API `#` thật, số migration cuối, trạng thái file Phase 1 trong repo vào `DECISIONS-LOG.md`; **đếm lại số nhóm API + số đường dẫn + danh sách bảng thực tế** (đặc biệt `platform_settings`); xác nhận `maskPhone()`; xác nhận hành vi nhúng BẬT (BT-01/02); xác nhận cấu trúc menu Super Admin (nhóm 11 vừa 5 mục chính); xác nhận nơi lưu ngưỡng hoàn tiền + thông tin người bán + số ngày dùng thử (`trialDays`, §7.2) + nơi lưu số khách/sự kiện của từng bậc (§2.2) + vị trí cấu hình nội dung dòng branding (§5.6); xác nhận bảng `event_tier_prices` cho mức gói lẻ duy nhất (§2.6); xác minh payOS có hỗ trợ tạo link mới cho phần còn thiếu của cùng đơn không (§6.3); đối chiếu tài liệu payOS hiện hành (giới hạn mô tả ≤9 ký tự, thời gian hết hạn link, cách ký webhook, mức chuyển tối thiểu để test P2-05, danh sách trạng thái) và ghi lại; xác nhận gói Vercel hỗ trợ cron 15 phút hay phải dùng cron-job.org; chốt nhà cung cấp CAPTCHA (§16). Đồng thời chốt bật/tắt GA4 (§16 quyết định 9) và xác nhận có gọi lại API payOS để đối chiếu trước khi kích hoạt không (§6.4 bước 6). B2-0 xong mới được code.
- **Gói a — Nền billing:** `BILLING_ENABLED` + `now()` giả + `plan-catalog` (`getEffectiveLimits`, `getBillingStatus`, `planDisplayName`) + `plan_prices` + migration backfill `MANUAL`. Test: P2-17 + quét tĩnh (không code nào đọc trực tiếp bảng mặc định).
- **Gói E1 — Đồng bộ & an toàn email cốt lõi *(thêm 2026-11-19 theo E.8 — BẮT BUỘC làm xong trước gói b)*:** hàm chọn đường gửi duy nhất `resolveEmailRoute` + 3 loại thư (`SYSTEM_CRITICAL`, `SYSTEM_NOTICE`, `EVENT`) + tách 2 danh tính gửi (`he-thong@…` / `thiep@…`, Phase 1 §8.4 C.1); migration thêm 5 cột trạng thái email riêng trên `email_settings` (`customEmailStatus`, `customEmailVerifiedAt`, `customEmailFailStreak`, `customEmailLastErrorAt`, `fallbackToSystem`) + `route`, `fallbackReason` trên `email_logs` (C.2) **và tạo sớm bảng `system_email_logs` *(gồm `scope`, `kind`, `route`, status `QUEUED/SENT/FAILED/BOUNCED` theo §9.1 — chuyển từ Gói c lên E1 để Gói b ghi log email xác thực dùng thử được ngay)***; chặn địa chỉ nội bộ SSRF, chống đánh tráo DNS, chỉ cổng `465/587/2525`, bắt buộc TLS/STARTTLS, mã hoá có xác thực `APP_ENCRYPTION_KEY` (C.5); nút gửi thử & `test-email` chỉ gửi tới email đăng nhập của Admin, 5 lần/giờ/tenant (C.6); đổi cấu hình email riêng bắt buộc nhập lại mật khẩu + 2FA và báo mọi Admin (C.7); kiểm tra sức khoẻ email hệ thống hằng ngày & cấm rơi về `localhost` (C.11); nhãn trạng thái tiếng thường & chọn nhà cung cấp có sẵn (C.11). Test: **E-01…E-10, E-22, E-24** + chạy lại toàn bộ test Phase 1 + F.4; một ca FAIL thì dừng.
- **Gói b — Trang bán + đăng ký thử + landing + tracking:** B2-01, B2-02, B2-03 + trang bán (§5, gồm nội dung landing §5.4) + `trial_signups` (+ `ipHash`, UTM) + email xác thực (loại `SYSTEM_CRITICAL`, gửi trực tiếp với 3 lần thử lại trong request — không qua `jobs` với `tenantId = NULL`, §12; ghi log vào `system_email_logs` đã tạo ở Gói E1) + sự kiện mẫu + chống lạm dụng trial (§12: chuẩn hoá email/SĐT, chấm điểm rủi ro) + tracking (§5.5: `gtag` chỉ ở trang bán, còn lại server-side) + luồng dùng thử đến check-in mẫu (§4.4) + seed `platform_settings.trialDays = 14` (mặc định, §7.2). Test: P2-01…P2-04, P2-21, P2-26, P2-27, P2-28 (phần client), P2-54 (phần chuẩn hoá email), và đối chiếu E-01, E-09, E-22.
- **Gói c — Đơn + payOS + webhook + khuyến mãi:** B2-04, B2-05, B2-06, B2-17 + `orders` (+ UTM, `conversionSent`, `originalAmountVnd`, `discountAmountVnd`, `promoCodeId`, `kind`/`eventId`/`tier`/`validUntil` cho đơn EVENT §2.6) / `event_tier_prices` / `payments` / `payment_webhook_events` (+ `ignoredReason`) / `promo_codes` / `promo_redemptions` / **`subscriptions` / `unmatched_payments`** *(đã chuyển `system_email_logs` lên Gói E1 để Gói b dùng được ngay; Gói c giữ idempotent `CREATE TABLE IF NOT EXISTS` nếu đã tồn tại)* / `order_counters` (bộ đếm có khoá cho mã hiển thị đơn) + `activateOrder` (+ kích hoạt đơn EVENT không đổi `tenants.plan`, §6.4; khoá dòng đơn trước khi kích hoạt) + mã đơn ngẫu nhiên (§6.1) + danh sách kiểm tra webhook (§6.4) + giao dịch đến muộn (§6.3) + mã khuyến mãi (§2.5) + biên nhận PDF (§8) + sự kiện `payment_success` server-side (§5.5). Test: P2-05…P2-10, P2-18, P2-23, P2-24, P2-28 (phần server), P2-29, P2-31, P2-32, P2-34, P2-42, P2-50, P2-51, P2-52, P2-53.
- **Gói d — Quản lý + Super Admin nhóm 11 + cron + chiêu bán:** B2-07, B2-10…B2-16, B2-18…B2-23 (B2-08/B2-09 đã bỏ ở v2, không code) + `tenant_feature_grants` *(thêm `CUSTOM_EMAIL` + migration backfill quét `customEmailServerEnabled = true`, §3.5)* / `refunds` / `event_rejection_counts` / `trial_abuse_records` + bucket `refund-evidence` + máy trạng thái §3 (hàm `can()` duy nhất) + cổng tính năng §3.5 *(tách 2 cờ tên miền web vs email riêng)* + cron 2 route (đơn hết hạn + kiểm tra hằng đêm; nhắc — không ghi trạng thái) + nội dung hướng dẫn xử lý sự cố (§5.3) + danh sách đăng ký thử kèm cờ bất thường (§12) + quản lý mã khuyến mãi (§7.5) + quy trình hoàn tiền (§7.6) + cài đặt số ngày dùng thử ở nhóm 11 (§7.2) + cấu hình mức gói lẻ duy nhất (giá/số khách/tên/bật-tắt) + cấu hình số khách/sự kiện từng bậc (§2.2) + cấu hình nội dung dòng branding (§5.6) + chiêu bán (§5.6: dòng branding, bộ đếm cơ hội đã mất, màn chặn 100%, gợi ý gói tháng sau lần mua lẻ thứ 2, báo cáo ngắn sau sự kiện) + đối chiếu Phụ lục E (Request/Response) trước khi code từng API. Test: P2-11…P2-16, P2-19, P2-20, P2-25, P2-30, P2-33, P2-35, P2-36, P2-40 (phần API), P2-41, P2-43, P2-44, P2-45, P2-46, P2-47, P2-48, P2-49, P2-54 (phần điểm rủi ro), P2-55, P2-56, và E-24.
- **Gói E2 — Dự phòng email, hạn mức, xử lý bounce & chống giả mạo *(thêm 2026-11-19 theo E.8 — BẮT BUỘC làm xong trước khi bật `BILLING_ENABLED = true` ở production)*:** cơ chế dự phòng đúng cách — phân loại lỗi chắc chắn vs timeout `UNKNOWN`, ngắt mạch `DEGRADED` + tự kiểm tra 15 phút, trần dự phòng ngày, tôn trọng `fallbackToSystem` (Phase 1 v3 §10.5 C.3); hạn mức gửi `EVENT` theo ngày, ưu tiên `SYSTEM_CRITICAL` và trần 3 thư/ngày/email/sự kiện (C.4); migration bảng `email_suppressions` + điểm nhận sự kiện `POST /api/webhooks/email-events` (cập nhật `BOUNCED` cho cả `email_logs` lẫn `system_email_logs`) + dòng chân cố định trên thư `EVENT` + cảnh báo khiếu nại thư rác ≥ 1 (C.8); chống giả mạo tên hiển thị, làm sạch HTML mẫu email + công tắc Super Admin tạm dừng gửi thư theo tenant (C.9); trang nhật ký Nhóm 6 đọc hợp nhất `email_logs` + `system_email_logs` kèm cột `Loại` (D.6). Test: **E-11…E-21, E-23, E-25** + chạy lại toàn bộ test Phase 1 + F.4; một ca FAIL thì dừng.
- **Gói e — Nghiệm thu:** chạy đủ P2-01…P2-56 và E-01…E-25 trên staging (kể cả test payOS thật §13 P2-05) + chạy lại toàn bộ test Phase 1 (P2-22). FAIL ở gói nào thì DỪNG ở gói đó, không sang gói sau. Chỉ bật `BILLING_ENABLED = true` ở production sau khi cả Gói E1, Gói E2 và Gói e đều PASS.
- Mỗi gói: code + test của chính gói đó + chạy lại toàn bộ test Phase 1. Không sửa spec để hợp code sai — lệch thì ghi `DECISIONS-LOG.md`.
- **Migration:** mỗi gói 1 migration có số nối tiếp sau migration cuối trong repo; migration backfill dữ liệu là file riêng, chạy lại nhiều lần vẫn cho kết quả như nhau (idempotent); không sửa migration cũ (§24 Phase 1).
- **Bắt đầu gói a ngay — Phase 1 đã xong theo tuyên bố của user (2026-11-18, §0.1).**
- **Không push GitHub** (user tự push bằng tay).

---

## 16. Quyết định còn mở (user chốt trước khi xây — tất cả đều CHƯA CHỐT)

**Đã chốt ở v2 (2026-11-18, thiết kế giá + vòng đời của user — không còn mở):** giá 6 bậc (§2.1: Dùng thử 0đ, Miễn phí 0đ, Lẻ 29.000đ, Cơ bản 49.000đ, Nâng cao 99.000đ, Doanh nghiệp Liên hệ; năm = 10 tháng); số khách/sự kiện từng bậc (§2.2: Dùng thử 30, Miễn phí 30, Lẻ 100, Cơ bản 500, Nâng cao 5.000); GRACE 7 ngày (§3.1); `trialDays` trần 30, preset 7/10/14, mặc định 14 (§7.2); gói lẻ **không có tính năng nâng cao** (chỉ Cơ bản — §2.6); gói Miễn phí có làm (§2.1); hạ gói/huỷ gói tự phục vụ đã bỏ (§7.4); hiệu lực gói lẻ tới hết ngày sự kiện (§2.6).

| # | Quyết định | Ghi chú |
|---|---|---|
| 1 | **Xác nhận giá đã gồm VAT** (kế toán) — giá 6 bậc đã chốt ở v2 (§2.1) | Giá hiện tại là giá user chốt 2026-11-18, không còn là đề xuất. Chỉ còn xác nhận "đã gồm VAT" với kế toán |
| 2 | **Tên ngân hàng PI Group** (chỉ tên, không số tài khoản trong chat) — để hiện trên trang thanh toán | Số tài khoản chỉ nhập qua Secure Vault / Vercel |
| 3 | **Tên miền trang bán** (đề xuất `www.checkin.picity.vn`) | §5.1 |
| 4 | **CUSTOM có giới hạn mặc định không** hay "Liên hệ" (báo giá theo hợp đồng, không bán tự động) | §2.2 |
| 5 | **Giới hạn thử** — ĐÃ CHỐT ở v2: 1 sự kiện OPEN / 30 đăng ký / 1 tên miền / mở tính năng nâng cao trừ Email riêng *(theo ĐỀ XUẤT — CHƯA CHỐT ở §2.3 C.10 / quyết định #16)* (§2.2) | Không còn mở cho giới hạn số lượng; phần Email riêng chờ chốt ở mục #16 |
| 6 | **Có cần hoá đơn cho từng lần mua không** (hỏi kế toán) — khách liên hệ kế toán (ngoài hệ thống) hay có quy trình khác | §8 — tích hợp HĐĐT ngoài Batch 2. Nếu kế toán yêu cầu hoá đơn từng lần mua thì cần quy trình xuất HĐĐT tay của PI Group (NĐ 254/2026) |
| 7 | **Nhà cung cấp CAPTCHA** cho form đăng ký thử (§12) — chốt tên + biến môi trường. (CAPTCHA chỉ đặt ở form thử công khai, không đặt ở luồng đã đăng nhập.) | §12 — chống lạm dụng đăng ký thử |
| 8 | **Cách test payOS bằng chuyển khoản thật** — ai chuyển, chuyển bao nhiêu, chuyển vào tài khoản nào, hoàn lại thế nào | §13 P2-05 — payOS không có sandbox |
| 9 | **GA4 bật/tắt + ID** | §5.5 — không có ID thì không nhúng |
| 10 | **Video demo** — có quay không, ai quay, duyệt khi nào | §5.4 — video ≤ 2 phút, user duyệt |
| 11 | **Chiến dịch khuyến mãi mở bán** — mã nào, giảm bao nhiêu, bao nhiêu lượt, hiệu lực bao lâu | §2.5 — Super Admin tạo bằng console |
| 12 | **Ngưỡng hoàn tiền cần 2 người duyệt** — chốt 500.000đ hay số khác | §7.6 — hiện là **ĐỀ XUẤT, CHƯA CHỐT** |
| 13 | **Chỉ định Super Admin thứ 2** — ai duyệt hoàn tiền cùng (cần 2 người khi ≥ ngưỡng) | §7.6 |
| 14 | **Bảo trì vs trang bán/đăng ký thử** (thêm ở bản HOÀN CHỈNH) — giữ quy tắc §0.2 (form thử tuân theo bảo trì, trang bán vẫn hiện) hay đổi (ví dụ: trang bán cũng ẩn khi bảo trì, hoặc form thử vẫn mở khi bảo trì) | §0.2, §4.1 bước 9, §5.1 |
| 15 | **Hai bổ sung ở bản HOÀN CHỈNH** (thêm ở bản HOÀN CHỈNH) — có làm **email thông báo tiền giữ** (§6.3, test P2-31) và **đồng hồ đếm ngược trên trang checkout** (§6.1, test P2-32) không, hay bỏ 1 trong 2 | §6.1, §6.3, §13 P2-31/P2-32 |
| 16 | **Email riêng có là tính năng trả phí hay mở cho mọi gói** *(thêm 2026-11-19 theo E.9 / §G mục 1 — **ĐỀ XUẤT — CHƯA CHỐT**)* — chốt theo ma trận C.10 (§2.3: nhà cung cấp có sẵn từ Cơ bản trở lên, tự nhập máy chủ SMTP từ Nâng cao trở lên; tenant Phase 1 giữ qua grant `CUSTOM_EMAIL`) hay mở cho mọi gói | §2.3, §3.5, Phase 1 §10.5 |
| 17 | **Hai danh tính gửi tách nhau cho email hệ thống vs email sự kiện** *(thêm 2026-11-19 theo E.9 / §G mục 2 — **CHƯA CHỐT**)* — xác nhận có sẵn tên miền con / địa chỉ tách riêng cho `he-thong@…` và `thiep@…` (và hai khoá gửi riêng ở nhà cung cấp) không | §11, Phase 1 §8.4 C.1 |
| 18 | **Hạn mức gửi `EVENT` theo ngày & nâng gói nhà cung cấp hệ thống** *(thêm 2026-11-19 theo E.9 / §G mục 3 — **ĐỀ XUẤT — CHƯA CHỐT**)* — chốt bảng đề xuất C.4 (Miễn phí 100 / Dùng thử 100 / Lẻ 300 / Cơ bản 1.500 / Nâng cao 6.000; 3 thư/ngày/địa chỉ/sự kiện) và nâng gói ESP hệ thống nếu thấp hơn tổng nhu cầu | Phase 1 §8.4 C.4 |
| 19 | **Cờ `fallbackToSystem` mặc định bật (`true`) hay tắt (`false`)** *(thêm 2026-11-19 theo E.9 / §G mục 4 — **ĐỀ XUẤT — CHƯA CHỐT**)* — đề xuất bật mặc định (`true`) để lỗi chắc chắn ở email riêng tự gửi qua mail hệ thống, tránh rơi thiệp của khách | Phase 1 §9.1, §10.5 C.2/C.3 |

---

## Phụ lục A. Mục chưa chốt — mặc định KHÔNG làm ở Batch 2

| Mục | Trạng thái | Lý do |
|---|---|---|
| **A.1 Gói lẻ theo sự kiện** (1 mức duy nhất `SINGLE` — 29.000đ/≤100 khách, §2.6) | **ĐÃ LÀM ở v2 (2026-11-18)** — là sản phẩm chính thức, xem §2.6 | Đơn mua 1 lần cho 1 sự kiện (không phải gói thứ 5, không đổi `tenants.plan`); là bậc 2 của thang giá trị; chỉ 1 mức, hiệu lực tới hết ngày sự kiện |
| **A.2 Giới thiệu bạn bè (referral)** | Không làm, trừ khi user xác nhận riêng bằng văn bản | Người giới thiệu +1 tháng miễn phí, người được giới thiệu giảm 10% đơn đầu — nếu chốt, thêm bảng `referrals` + API B2-16 và quy tắc chống tự giới thiệu. Kênh tăng trưởng chưa kiểm chứng; funnel thử → trả tiền phải chạy trước |
| **Quét offline + đồng bộ** | Không làm ở Batch 2 (thuộc Batch 1) | Phức tạp cao (hàng đợi trên thiết bị, xung đột đồng bộ), rủi ro cao; fallback là danh sách in/PDF + nhập tay |
| **Tích hợp hoá đơn điện tử** | Không làm ở Batch 2 | Cần tích hợp nhà cung cấp HĐĐT + tuân thủ thuế; PI Group tự xuất (NĐ 254/2026) |
| **CMS cho landing** | Không làm ở Batch 2 (thuộc Phase 3) | Landing tĩnh §5.4 theo thiết kế; CMS là sản phẩm riêng (Phase 3) |
| **SEO/GEO nâng cao** | Không làm ở Batch 2 (thuộc Phase 3) | Phase 3 có phác thảo riêng; Batch 2 chỉ cần meta cơ bản |
| **Zalo / ZNS / OA / ZCA** | Không làm, không bao giờ đưa vào hệ này | Phase 1 email-only (F.2); không có kênh Zalo trong hệ check-in |
| **Tự động trừ tiền / lưu thẻ** | Không làm | Cần PCI + luồng gateway khác; user đã chốt "không tự động trừ tiền" (§1 mục 6) |
| **Gói miễn phí vĩnh viễn** | **ĐÃ LÀM ở v2 (2026-11-18)** — xem §2.1, §3.1 (1 sự kiện OPEN / 30 đăng ký / tính năng Cơ bản / có dòng "Check-in bởi …") | Hết thử về Miễn phí là vòng đời chính (§3.2); đòn "dùng thử đảo chiều" (§5.6) cần có gói miễn phí để hạ về. Đảo ngược quyết định v1 ("không làm gói miễn phí vĩnh viễn") |
| **Phân tích chi tiết bán thêm** (danh sách người chưa đến để gọi lại, so sánh với sự kiện trước — §5.6) | Không làm ở Batch 2 (để batch sau) | Báo cáo ngắn sau sự kiện miễn phí ở Batch 2; phần phân tích chi tiết bán thêm |
| **Link "Kết quả sự kiện" chia sẻ cho sếp** (§5.6) | Không làm ở Batch 2 (để batch sau) | Cần trang kết quả chia sẻ mới; để batch sau cho gọn Batch 2 |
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
    B -->|Gói lẻ| D[Mức duy nhất SINGLE 29.000đ / ≤100 khách trên trang sự kiện]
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
    M -->|Thiếu| O[PARTIALLY_PAID, chờ phần còn lại qua link mới hoặc Super Admin xác nhận tay]
    M -->|Thừa| P[activateOrder + ghi phần thừa (dòng payment OVERPAID)]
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
    O -->|Đủ| P[activateOrder: khoá dòng đơn FOR UPDATE, PAID, ghi payments, gửi payment_success]
    O -->|Thiếu| Q[Ghi payments PARTIAL, đơn PARTIALLY_PAID]
    O -->|Thừa| R[activateOrder + ghi phần thừa (payment OVERPAID)]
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
    A[Super Admin tạo yêu cầu hoàn: lý do bắt buộc] --> A1{Trong 7 ngày kể từ ngày thanh toán? (đơn EVENT: sự kiện chưa diễn ra + chưa check-in)}
    A1 -->|Không| A2[Không hoàn - trừ lỗi hệ thống, Super Admin quyết định, ghi audit]
    A1 -->|Có| B[refunds REQUESTED]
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
    tenants ||--o{ unmatched_payments : "tiền chưa khớp (nullable)"
    events ||--|| event_rejection_counts : "đếm từ chối"
    tenants ||--o{ trial_abuse_records : "ghi nhớ khi xoá"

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
        string bankRef "unique (orderId, bankRef), nullable 0d"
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
        uuid tenantId FK "nullable"
        uuid orderId FK "nullable"
    }
    tenant_feature_grants {
        uuid id PK
        uuid tenantId FK
        string feature "WEBHOOK EMBED CUSTOM_EMAIL"
    }
    system_email_logs {
        uuid id PK
        string kind "CRITICAL NOTICE"
        string route "SYSTEM"
        string template
        string toEmail
        string status "QUEUED SENT FAILED BOUNCED"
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
    event_rejection_counts {
        uuid eventId PK FK
        int rejectedCount
        timestamptz lastRejectedAt
    }
    trial_abuse_records {
        uuid id PK
        string emailHash
        string phoneHash
        string ipHash
        uuid tenantId FK "nullable"
        timestamptz recordedAt
    }
    order_counters {
        string date PK
        int nextSeq
    }
```

- **Quan hệ chính:** 1 tenant có nhiều đơn (`orders`); 1 đơn có nhiều lần trả (`payments`, vì trả thiếu nhiều lần); 1 đơn tạo 1 kỳ (`subscriptions`) khi là đơn gói tháng; 1 đơn EVENT bao phủ đúng 1 sự kiện (`eventId`).
- **Không có FK trực tiếp tới `tenants` ở:** `plan_prices`, `event_tier_prices`, `promo_codes`, `payment_webhook_events`, `system_email_logs` — các bảng này là dữ liệu hệ thống/chung, không thuộc tenant nào (ngoại lệ §17.3). `unmatched_payments` có `tenantId` nullable (ghi khi xác định được, §9.1).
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
|  +------------------+  +------------------+  +------------------+  +------------------+ |
|  | DÙNG THỬ         |  | MIỄN PHÍ         |  | CƠ BẢN           |  | NÂNG CAO  ★ Phổ biến nhất | |
|  | Miễn phí 14 ngày |  | Miễn phí         |  | 49.000đ/tháng    |  | 99.000đ/tháng    | |
|  | 1 sự kiện OPEN   |  | 1 sự kiện OPEN   |  | 5 sự kiện OPEN   |  | 20 sự kiện OPEN  | |
|  | 30 đăng ký       |  | 30 đăng ký       |  | 500 đk/sự kiện   |  | 5.000 đk/sự kiện | |
|  | Đủ tính năng     |  | Cơ bản           |  | Cơ bản           |  | Đủ tính năng     | |
|  | [Dùng thử ngay]  |  |                  |  | [Chọn Cơ bản]    |  | [Chọn Nâng cao]  | |
|  +------------------+  +------------------+  +------------------+  +------------------+ |
|  Doanh nghiệp (trên 20 sự kiện/tháng): [ Liên hệ ]                                |
+----------------------------------------------------------------------------------+
|  CHỈ CẦN 1 SỰ KIỆN? — Gói lẻ theo sự kiện (§2.6) — 1 mức duy nhất                  |
|  [Lẻ 1 sự kiện — ≤100 khách — 29.000đ/sự kiện — tính năng Cơ bản]                   |
|  Hiệu lực tới hết ngày diễn ra sự kiện.                                            |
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
|  Mức duy nhất:                                                                      |
|                                                                                  |
|  (•) Lẻ 1 sự kiện — 29.000đ — ≤100 khách — tính năng Cơ bản                         |
|      (không có tính năng nâng cao: không tên miền riêng, không đẩy dữ liệu, không nhúng) |
|                                                                                  |
|  [ Mua gói cho sự kiện này — 29.000đ ]                                             |
|  Gói có hiệu lực tới hết ngày diễn ra sự kiện (23:59 ngày 10/12/2026).              |
|  Hoàn tiền 7 ngày nếu sự kiện chưa diễn ra và chưa có lượt check-in nào.           |
+----------------------------------------------------------------------------------+
|  (Sau khi mua) Gói lẻ — hiệu lực tới hết ngày 10/12/2026. Đã đăng ký 18/100 khách.  |
|  [ Nâng lên gói Cơ bản — trả thêm 20.000đ ]  (hiện khi sắp đủ 100 khách)             |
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
|  Số ngày dùng thử: [ 14 ngày ▾ ] (chọn nhanh 7/10/14 hoặc nhập 1–30)                 |
|  Số khách/sự kiện từng bậc (§2.2): Dùng thử [ 30 ] | Miễn phí [ 30 ] | Cơ bản [ 500 ] | Nâng cao [ 5.000 ] |
|  Giá gói tháng:                                                                    |
|  | Gói      | Tháng    | Năm      | [Sửa] |                                              |
|  | Cơ bản   | 49.000đ  | 490.000đ |       |                                              |
|  | Nâng cao | 99.000đ  | 990.000đ |       |                                              |
|  Giá gói lẻ theo sự kiện (§2.6) — 1 mức duy nhất:                                   |
|  | Mức    | Tên hiển thị   | Giá      | Số khách tối đa | Bật | [Sửa] |                  |
|  | SINGLE | Lẻ 1 sự kiện   | 29.000đ  | ≤100            | ✓   |       |                  |
|  Nội dung dòng branding "Check-in bởi …" (§5.6): [ Check-in bởi Picity ]             |
|  Ngưỡng hoàn tiền cần 2 người phê duyệt: [ 500.000đ ]                              |
+----------------------------------------------------------------------------------+
|  TAB "ĐƠN HÀNG" (§7.3)                                                             |
|  [Lọc: Trạng thái ▾] [Loại: Tất cả/Gói tháng/Gói lẻ ▾] [Tenant ▾] [Từ ngày – Đến ngày] |
|  | Mã đơn         | Tenant   | Loại     | Gói/Mức | Số tiền   | Trạng thái | Ngày tạo |   |
|  | PICITY-20261118-0001 | Cty A | Gói tháng| Nâng cao| 99.000đ   | PAID       | 18/11    |   |
|  | PICITY-20261118-0002 | Cty B | Gói lẻ   | Lẻ 1 sự kiện | 29.000đ   | PENDING    | 18/11    |   |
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
      "maxOpenEvents": 5, "maxRegsPerEvent": 500, "maxAccounts": 10, "maxCustomDomains": 0 },
    { "name": "Nâng cao", "monthlyVnd": 99000, "yearlyVnd": 990000,
      "maxOpenEvents": 20, "maxRegsPerEvent": 5000, "maxAccounts": 50, "maxCustomDomains": 2 }
  ],
  "trialDays": 14,
  "trial": { "name": "Dùng thử", "maxOpenEvents": 1, "maxRegsPerEvent": 30, "maxAccounts": 3, "maxCustomDomains": 1 },
  "free": { "name": "Miễn phí", "maxOpenEvents": 1, "maxRegsPerEvent": 30, "maxAccounts": 3, "maxCustomDomains": 0 },
  "enterprise": { "name": "Doanh nghiệp", "contactEmail": "…", "contactPhone": "…" },
  "eventTier": { "tier": "SINGLE", "displayName": "Lẻ 1 sự kiện", "priceVnd": 29000, "guestCap": 100 }
}
```
Chỉ trả tên bán + mức đang `isActive`; không trả mã plan (`STANDARD`/`PREMIUM`). `enterprise.contactEmail`/`contactPhone` lấy từ `SALES_CONTACT_EMAIL`/`SALES_CONTACT_PHONE` (§14); giá và hạn mức là giá/hạn mức user chốt 2026-11-18 (§2.1, §2.2).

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
{ "kind": "EVENT", "eventId": "uuid-của-sự-kiện", "promoCode": "CHAOMUNG50" }
```
`promoCode` tùy chọn. `plan`/`cycle` chỉ cho SUBSCRIPTION; `eventId` chỉ cho EVENT. **Không nhận `tier` từ client** — server tự đặt `SINGLE` (chỉ 1 mức, §2.6).
- Response 200:
```json
{ "orderId": "…", "orderDisplayCode": "PICITY-20261118-0001", "amountVnd": 99000,
  "checkoutUrl": "https://pay.payos.vn/…", "qrCode": "…", "expiredAt": "2026-11-18T09:15:00Z" }
```
Nếu đã có đơn PENDING còn hạn thì trả lại link cũ (không tạo đơn mới).
- Response 422: `ORDER_EVENT_COVERED` (sự kiện đã được gói bao phủ), `ORDER_EVENT_PAST` (sự kiện đã diễn ra), mã khuyến mãi không hợp lệ (lý do rõ ràng từ B2-17 — mã `PROMO_*` §2.5).
- Response 200 (đơn 0đ sau giảm — `PROMO_FREE`): `{ "orderId": "…", "status": "PAID", "message": "Đơn đã kích hoạt." }` — không gọi payOS.

### E.5. B2-05 `GET /api/billing/orders/[id]` (tenant sở hữu đơn)

- Response 200:
```json
{ "orderId": "…", "orderDisplayCode": "PICITY-20261118-0001", "kind": "EVENT",
  "tier": "SINGLE", "eventId": "…", "eventName": "Lễ Ra Mắt…",
  "validUntil": "2026-12-10T16:59:59Z", "amountVnd": 29000, "paidAmount": 29000,
  "status": "PAID", "checkoutUrl": null, "receiptUrl": "/api/billing/receipts/…" }
```
`validUntil` của đơn EVENT = 23:59 ngày diễn ra sự kiện (§2.6).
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
  "limits": { "maxOpenEvents": 20, "usedOpenEvents": 3, "maxRegsPerEvent": 5000, "maxAccounts": 50, "usedAccounts": 4 },
  "history": [ { "plan": "Nâng cao", "cycle": "MONTHLY", "startedAt": "…", "expiresAt": "…", "status": "ACTIVE" } ] }
```
`status` ∈ `TRIAL`/`FREE`/`ACTIVE`/`GRACE` (suy ra từ `planExpiresAt` + có từng trả tiền hay chưa, §3.1). `planName` là tên bán, không phải mã plan.

### E.8. B2-08 `POST /api/billing/cancel` + `POST /api/billing/resume` (tenant đã đăng nhập)

**ĐÃ BỎ ở v2 — không code** (hạ gói / huỷ gói tự phục vụ bị bỏ, §7.4). Nhãn giữ lại để không đánh lại số API.

### E.9. B2-09 `POST /api/billing/change-plan` (tenant đã đăng nhập)

**ĐÃ BỎ ở v2 — không code** (nâng cấp = tạo đơn mới qua B2-04; hạ gói do Super Admin đổi tay, §7.4). Nhãn giữ lại để không đánh lại số API.

### E.10. B2-10 `GET /api/billing/receipts/[orderId]` (tenant sở hữu đơn)

- Response 200: file PDF biên nhận (§8). Chỉ khi đơn đã `PAID`/`PAID_MANUAL`.
- Response 403/404: không phải đơn của tenant / đơn chưa trả.

### E.11. B2-11 `GET /api/super/billing/orders` (Super Admin nhóm 11)

- Request query: `?status=PAID&kind=EVENT&tenantId=…&from=2026-11-01&to=2026-11-30&page=1&limit=20`.
- Response 200:
```json
{ "orders": [ { "orderId": "…", "orderDisplayCode": "…", "tenantName": "Cty A",
    "kind": "EVENT", "tier": "SINGLE", "eventName": "…", "validUntil": "…",
    "amountVnd": 29000, "status": "PAID", "createdAt": "…" } ],
  "total": 128, "page": 1, "summary": { "revenueVnd": 12500000, "pendingCount": 3 } }
```

### E.12. B2-12 `POST /api/super/billing/orders/[id]/confirm-manual` (Super Admin nhóm 11)

- Request: `{ "bankRef": "FT263456789", "amountVnd": 99000, "transferredAt": "2026-11-18T08:30:00Z" }` (cả 3 bắt buộc — mã tham chiếu NH + số tiền + ngày giờ chuyển, §6.5).
- Response 200: `{ "orderId": "…", "status": "PAID_MANUAL" }` (chạy `activateOrder`, audit).
- Response 422: đơn không ở trạng thái PENDING/PARTIALLY_PAID; `bankRef` đã dùng rồi (chống trùng).

### E.13. B2-13 `POST /api/cron/billing-maintenance` (header `CRON_SECRET`)

- Request: không body. Chạy đơn hết hạn + kiểm tra hằng đêm (§9.2 route 1): đánh dấu đơn `PENDING` quá `expiredAt` → `EXPIRED`, đối soát đơn/tiền/hạn dùng/sức chứa rồi báo Super Admin. **Không ghi trạng thái billing.**
- Response 200: `{ "expired": 2, "mismatches": 0 }`.

### E.14. B2-14 `POST /api/cron/billing-reminders` (header `CRON_SECRET`)

- Request: không body. Chạy nhắc thử/gia hạn (§9.2 route 2): nhắc thử theo mốc tương đối (`trialDays` − 4, − 1, ngày cuối), nhắc hết hạn gói trả phí 7/1 ngày trước hạn, nhắc GRACE ngày 0/5/7, nhắc theo ngày sự kiện (3 ngày trước ngày diễn ra).
- Response 200: `{ "sent": 8, "failed": 0 }`.

### E.15. B2-15 `POST /api/super/billing/unmatched/[id]/resolve` (Super Admin nhóm 11)

- Request: `{ "action": "APPLY_TO_NEW_ORDER", "tenantId": "…" }` (hệ tạo đơn mới cho tenant theo §7.3 — không truyền `orderId` của đơn cũ) hoặc `{ "action": "MARK_REFUNDED" }` (đánh dấu hoàn trả tay, đi tiếp quy trình hoàn tiền §7.6).
- Response 200: `{ "status": "RESOLVED_APPLIED" }` hoặc `{ "status": "RESOLVED_REFUNDED" }` (audit). Không có API xoá giao dịch khỏi hàng đợi.

### E.16. B2-16 (referral) — chỉ khi chốt Phụ lục A. Không code ở Batch 2.

### E.17. B2-17 `POST /api/billing/promo-validate` (tenant đã đăng nhập)

- Request: `{ "code": "CHAOMUNG50", "plan": "PREMIUM", "cycle": "MONTHLY" }` hoặc `{ "code": "CHAOMUNG50", "kind": "EVENT" }` (đơn EVENT chỉ có 1 mức `SINGLE` nên không cần `tier`).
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

*Hết spec Phase 2 Batch 2 — Bán SaaS (FINAL v3 — cập nhật đồng bộ email 2026-11-19). File này + spec Phase 1 (`spec-phase-1-website-check-in.md`, bản cập nhật đồng bộ email 2026-11-19) là đủ để xây. Mọi lệch khỏi spec ghi vào `DECISIONS-LOG.md` trong repo.*

---

## Nhật ký sửa 2026-11-19 (đồng bộ email Phase 1 + Phase 2 — bản v3)

> Mọi sửa đổi dưới đây áp theo `cap-nhat-dong-bo-email-phase1-phase2.md` (§B, §E, §F, §G) và rà soát đồng bộ chéo. Không đổi số thứ tự mục, số API `B2-01…B2-23` hay tên bảng/cột đã có; các số đề xuất giữ nguyên nhãn `ĐỀ XUẤT — CHƯA CHỐT` và không tự chốt thay user ở §16 (#16–#19).

| Mục | Dòng cũ (file v2) → nội dung v3 | Lý do ngắn |
|---|---|---|
| Đầu tài liệu & **§0.2** | L1–4 & L30 (`v2`, `spec-phase-1-website-check-in.md`, `29 bảng`) → cập nhật thành `v3`, dẫn chiếu `spec-phase-1-website-check-in.md` (bản đồng bộ 2026-11-19) và `30 bảng` (thêm `email_suppressions`) | Đồng bộ tham chiếu tên file Phase 1 chính thức và số bảng |
| **§0.1 & §4.2** *(E.1)* | L17 (`Lệnh sửa code SMTP ... chưa làm — không thuộc phạm vi Batch 2`), L24 (`lệnh sửa SMTP SYSTEM` trong nhóm làm song song) & L312 (`chưa làm, không thuộc phạm vi Batch 2`) → xoá mọi câu tách khỏi Batch 2; đổi thành **`Gói E1 (email, §15) là điều kiện trước gói b`**; L309, L460, L544, L557 dẫn chiếu về `resolveEmailRoute` (`§11`) | Đưa Gói E1 vào lộ trình chặn trước khi chạy luồng đăng ký thử (Gói b) |
| **§2.2, §2.3 & §5.2** *(E.3 / C.10)* | L140, L159–167, L348 (ma trận tính năng, giải thích Dùng thử, trang bán) → thêm 2 dòng tính năng `Email riêng` (`nhà cung cấp có sẵn` và `tự nhập máy chủ gửi thư riêng`, gắn nhãn `ĐỀ XUẤT — CHƯA CHỐT`), bổ sung nhãn `"Email riêng"` vào §5.2 (không dùng chữ cấm `SMTP` ở chữ người mua), cập nhật §2.2 & §16 #5 thống nhất ngoại lệ Dùng thử theo C.10 | Làm rõ gói nào được bật email riêng và bảo vệ người dùng Dùng thử khỏi rủi ro lạm dụng SMTP |
| **§3.5** *(E.2 & E.3)* | L261–267 (`cờ tên miền riêng của tenant (customEmailServerEnabled / cấu hình tên miền theo §17.9)` và `tenant_feature_grants`) → tách thành 2 cờ độc lập **(a) tên miền web** (`feature_flags.custom_domains` + §17.9) và **(b) email riêng** (`customEmailServerEnabled = true` VÀ `customEmailStatus = ACTIVE`); thêm `CUSTOM_EMAIL` vào `tenant_feature_grants` kèm backfill tenant đã bật từ Phase 1; thống nhất cổng chặn ở server với §2.3 và Phase 1 §10.5 | Sửa lỗi gộp nhầm tên miền web với email riêng và giữ quyền cho tenant Phase 1 khi bật gói trả phí |
| **§5.6, §13.1 P2-48** | L406–415 (`màn hình chào LCD` / `màn LCD`), L758 (`màn chào LCD`) → chuẩn hoá thành `màn chào sự kiện` | Nhất quán hoàn toàn với quy tắc sanitize chữ công khai BT-09 (§0.2) |
| **§7.8 & §9.1** *(E.6 & C.10)* | L555–557 (`§7.8`), L584 (`tenant_feature_grants`), L585 (`system_email_logs`), L598 (`29 bảng`) & Phụ lục C L1081–1092 → thêm `CUSTOM_EMAIL` vào `tenant_feature_grants`; thêm `kind` (`CRITICAL`/`NOTICE`), `route` (`SYSTEM`) và 2 trạng thái `QUEUED`, `BOUNCED` vào `system_email_logs`; cập nhật `30 bảng` và ERD Phụ lục C | Theo dõi trả về `BOUNCED` cho email biên nhận/hệ thống và phân biệt loại CRITICAL/NOTICE |
| **§11** *(E.4)* | L650–677 (danh sách email Batch 2) → phân loại rõ mọi email Batch 2 (gồm cả tiền giữ & giao dịch đến muộn §6.3, đối soát hằng đêm §9.2, đổi gói tay §7.4) vào `SYSTEM_CRITICAL` hoặc `SYSTEM_NOTICE`, bổ sung cột `Loại` trong bảng §11, chốt gửi qua hàm duy nhất `resolveEmailRoute` | Đảm bảo email xác thực/biên nhận/hoàn tiền được ưu tiên và tách biệt hoàn toàn với cấu hình email riêng của tenant |
| **§12** *(E.5)* | L696 (`jobs ... tenantId ghi NULL hoặc tenantId của tenant nhận email`) → xoá phương án `NULL`; quy định `jobs.tenantId` luôn `NOT NULL` theo Phase 1 §17.3, email xác thực dùng thử gửi trực tiếp đồng bộ (3 lần thử lại ngay trong request B2-02, lỗi thì báo khách thử lại và không tạo tenant) | Sửa mâu thuẫn `tenantId NULL` giữa Phase 2 và Phase 1 §17.3 |
| **§13 & §14** *(E.7)* | L705, L726, L766–771, L782 & L800 → bổ sung bảng checklist `E-01…E-25` (nêu rõ `★` ca an toàn `E-01, E-05…E-10, E-22, E-24` và các ca liên quan trực tiếp Batch 2 `E-01, E-09, E-10, E-14, E-16, E-17, E-22, E-24`), cập nhật `P2-16` / quét chữ cấm `SMTP` ở §13.2, thêm `EMAIL_WEBHOOK_SECRET` và quy tắc cấm mặc định `localhost` cho `EMAIL_FALLBACK_*` ở §14 | Hoàn thiện tiêu chí nghiệm thu Batch 2 và biến môi trường xác thực điểm nhận bounce |
| **§15** *(E.8)* | L815–822 (`Phạm vi xây còn lại: B2-0 + gói a–e`) → chèn **Gói E1** trước Gói b (gồm tạo sớm bảng `system_email_logs` để Gói b ghi log `B2-02` được ngay) và **Gói E2** trước khi bật `BILLING_ENABLED = true` ở production (trước Gói e), cập nhật Gói b/c/d/e tương ứng | Ép thứ tự triển khai an toàn email trước khi mở luồng tự đăng ký dùng thử và thu tiền thật |
| **§16** *(E.9 & §G)* | Sau L850 → thêm 4 quyết định mở `#16–#19` (`C.10` gói trả phí, 2 danh tính gửi `he-thong@`/`thiep@`, hạn mức ngày `C.4` + nâng gói ESP hệ thống, mặc định `fallbackToSystem`), giữ nguyên `ĐỀ XUẤT — CHƯA CHỐT` | Giữ nguyên thẩm quyền quyết định của user với 4 mục §G |
