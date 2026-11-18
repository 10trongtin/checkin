# DECISIONS-LOG.md — Phase 2 Batch 2 (Bán SaaS)

> Tài liệu ghi nhận các thông số thực tế xác minh từ repo ở bước **B2-0** (theo `spec-phase-2-batch2-ban-saas-FINAL-2026-11-18-v2.md`) và các điểm lệch / quyết định kỹ thuật cần lưu ý.

## 1. Hiện trạng repo Phase 1 (B2-0 — xác minh 2026-11-18)

- **Commit nền:** `ae45e62` (`Polish tenant admin UI and simplify email`).
- **Số đường dẫn API (`app/api/**/route.ts`):** **147** file `route.ts`.
  - Spec Phase 1 liệt kê nhóm `#1–#58` (47 gốc + 11 từ §28), cộng thêm `POST /api/admin/events/[id]/test-email` (S2) $\rightarrow$ số nhóm thực tế $N \ge 58$ (59 nhóm nếu tách `test-email`). Do đó API Batch 2 đánh số `B2-01 = N + 1` ($\ge$ #59), giữ cố định nhãn `B2-01`…`B2-23`.
- **Migration cuối cùng:** `0018_u7_snapshots_restore_dsr.sql` (tổng **18** file migration `0001`–`0018` trong `supabase/migrations/`). Migration tiếp theo của Batch 2 (Gói a) bắt đầu từ `0019_...`.
- **Danh sách bảng thực tế trong `db/schema.ts` (35 bảng `pgTable`):**
  1. `tenants`
  2. `users`
  3. `invitation_templates`
  4. `events`
  5. `event_domains`
  6. `event_assignments`
  7. `agencies`
  8. `attendee_types`
  9. `event_time_slots`
  10. `invite_imports`
  11. `invite_list_entries`
  12. `registrations`
  13. `email_logs`
  14. `email_settings`
  15. `jobs`
  16. `audit_logs`
  17. `event_integrations`
  18. `integration_deliveries`
  19. `registration_consents`
  20. `platform_settings` *(tồn tại ở `db/schema.ts` dòng 691, migration `0008_platform_settings.sql`; có `key`, `operationalDefaults`, `systemBranding`, `cronHealth`, `securityPolicy`)*
  21. `user_sessions`
  22. `auth_tokens`
  23. `auth_rate_limits`
  24. `plan_catalog`
  25. `tenant_announcements`
  26. `support_requests`
  27. `break_glass_sessions`
  28. `support_tickets`
  29. `login_history`
  30. `feature_flags`
  31. `tenant_data_requests`
  32. `totp_backup_codes`
  33. `data_snapshots`
  34. `restore_requests`
  35. `data_subject_requests`
- **Build & Trang tĩnh (64/64 vs 75/75 vs 85/85):** Khác biệt số lượng trang tĩnh trong output `next build` (lần build baseline 2026-11-18 là `85/85` route workers) chỉ do các route chuyển giữa static và `force-dynamic`, không thiếu route.
- **Trạng thái test Phase 1 khi nhận repo:** `npm run typecheck` PASS; `npm test` hiện thiếu `.env.local` (`DATABASE_URL` chưa cấu hình trong workspace local) nên các test tích hợp DB báo lỗi thiếu `DATABASE_URL` khi chạy local không env.

## 2. Xác nhận hành vi Phase 1 liên quan Batch 2

- **`maskPhone()` (`lib/checkin/service.ts` dòng 76–81):** Giữ 3 số đầu + 4 dấu sao `****` + 3 số cuối (ví dụ `090****899`; chuỗi `< 7` ký tự giữ nguyên). Chỉ che ở màn hình/API `RECEPTIONIST` (`lib/admin/registrations.ts`) và cổng công khai / LCD (`lib/checkin/service.ts`); `ADMIN` / `EVENT_MANAGER` / `VIEWER` xem đầy đủ.
- **Nhúng BẬT (`next.config.ts`, `middleware.ts`, `lib/security/embed-csp.ts`):** `next.config.ts` loại trừ `/e/*/embed`, `/embed`, `/embed.js` khỏi header `X-Frame-Options: DENY` và `frame-ancestors 'none'`. `middleware.ts` gọi `/api/public/events/[slug]` với `x-embed-policy: 1`, dùng `buildEmbedFrameAncestorsHeader` trả **chỉ** `Content-Security-Policy: frame-ancestors <allowedOrigins>;` (không gửi `X-Frame-Options`) khi `embedEnabled = true`, và trả HTTP 403 + `frame-ancestors 'none'` + `X-Frame-Options: DENY` khi tắt.
- **Cấu trúc menu Super Admin (`components/super/super-console.tsx`):** Hiện có **5 mục chính**: `Tổng quan`, `Khách thuê`, `Sự kiện`, `Tài khoản`, `Hệ thống` (tối đa 2 cấp theo §18.17). Khi triển khai nhóm 11 `"Bán hàng"` ở Gói d, để không vượt quá 5 mục chính, sẽ gộp `Tài khoản` vào `Khách thuê` (hoặc `Hệ thống`) để giữ đúng 5 mục chính: `Tổng quan`, `Khách thuê`, `Sự kiện`, `Bán hàng`, `Hệ thống`.
- **Xử lý `CUSTOM` khi `planLimits` là `NULL`:** Code Phase 1 (`lib/saas/limits.ts`) hiện dùng `DEFAULT_PLAN_LIMITS.CUSTOM` (`50 / 50000 / 5 / 100`). Theo §2.2 v2, `getEffectiveLimits()` ở Batch 2 dùng hạn mức **`PREMIUM`** (`20` sự kiện OPEN / `5000` đăng ký / `2` custom domain / `50` tài khoản) làm lưới an toàn tạm thời khi `tenants.planLimits` chưa được đặt cho `CUSTOM`.
- **Chế độ bảo trì (`maintenanceMode`):** Khi triển khai trang bán & đăng ký thử ở Gói b, tuân thủ §0.2: form đăng ký thử (`B2-02`) tuân theo `maintenanceMode`, còn trang bán/bảng giá (`B2-01`) là trang marketing vẫn hiển thị bình thường.

## 3. Nơi lưu cấu hình Batch 2 (không thêm cột vào bảng Phase 1)

- Tận dụng bảng `platform_settings` (`key = 'default'`) đã có trong DB:
  - `trialDays` (§7.2, mặc định `14`, preset `7/10/14`, trần `30`): lưu tại `platform_settings.operationalDefaults.trialDays`.
  - Ngưỡng hoàn tiền cần 2 người duyệt (§7.6, đề xuất `500000` VNĐ — chờ user chốt §16 #12): lưu tại `platform_settings.operationalDefaults.refundApprovalThresholdVnd`.
  - Thông tin người bán trên biên nhận (§8): lưu tại `platform_settings.operationalDefaults.sellerInfo`.
  - Số khách/sự kiện từng bậc (§2.2, §7.2): lưu tại `platform_settings.operationalDefaults.tierLimits` (khởi tạo mặc định: Dùng thử `30`, Miễn phí `30`, Cơ bản `500`, Nâng cao `5000`).
  - Nội dung dòng branding `"Check-in bởi …"` (§5.6, §7.2): lưu tại `platform_settings.systemBranding.poweredByText` (mặc định `"Check-in bởi Picity"`).
- Giá gói tháng/năm lưu tại bảng mới `plan_prices` (tạo ở Gói a).
- Giá & cấu hình mức gói lẻ duy nhất (`tier = 'SINGLE'`, mặc định `29.000đ` / `100` khách) lưu tại bảng mới `event_tier_prices` (tạo ở Gói c).

## 4. Đối chiếu kỹ thuật payOS, Vercel, CAPTCHA, GA4

- **payOS (`POST /v2/payment-requests` & Webhook):**
  - `orderCode`: số nguyên `int64` dương (dùng số ngẫu nhiên 52-bit `< 2^53` để an toàn JSON).
  - `description`: tối đa **9 ký tự** với tài khoản ngân hàng thường (ví dụ `"PICITY1A2"`).
  - `expiredAt`: Unix timestamp `Int32` (giây), đặt = `now + 15 phút`.
  - Trạng thái link thanh toán payOS: `PENDING`, `PAID`, `PROCESSING`, `CANCELLED` (và hết hạn theo `expiredAt`).
  - Chữ ký (`signature`): `HMAC-SHA256` với `PAYOS_CHECKSUM_KEY` trên chuỗi key-value sắp xếp theo alphabet.
  - Mức chuyển tối thiểu: VietQR qua payOS thường tối thiểu **2.000đ–3.000đ** tuỳ ngân hàng (chốt dùng ngưỡng kiểm tra `2.000đ` cho validate promo / test P2-05).
  - Tạo link mới cho phần còn thiếu của cùng đơn (§6.3): payOS yêu cầu mỗi payment link có `orderCode` duy nhất, **không** tạo được 2 link trùng `orderCode`. Do đó ở Gói c: nếu chuyển thiếu, phần tiền đã nhận được cộng vào `paidAmount` và đi vào `unmatched_payments` (kèm `tenantId` + `orderId`) để Super Admin áp tay, hoặc sinh `payosOrderCode` phụ riêng cho lần thu bù (ưu tiên đường `unmatched_payments` theo §6.3 để tránh lệch `orderCode` đơn gốc nếu không cần phức tạp thêm).
  - Đối chiếu lại API payOS trước khi kích hoạt (§6.4 bước 6): **Bật** — gọi `getPaymentLinkInformation(orderCode)` để đối chiếu `status === 'PAID'` và `amountPaid` trước khi chạy `activateOrder`.
- **Vercel Cron (§9.2):** `vercel.json` hiện chỉ có 1 cron `"0 1 * * *"` (`/api/cron/jobs`, phù hợp gói Vercel Hobby). Do đó cron billing 15 phút (`/api/cron/billing-maintenance`) và mỗi giờ (`/api/cron/billing-reminders`) ở Gói d sẽ cấu hình gọi qua **cron-job.org** với header `CRON_SECRET` (hoặc Vercel Cron nếu nâng cấp Pro).
- **CAPTCHA (§16 #7):** Chưa chốt nhà cung cấp $\rightarrow$ tạm dùng persistent rate limit + interface `CaptchaVerifier` chờ `CAPTCHA_PROVIDER`.
- **GA4 (§16 #9):** Mặc định tắt khi `NEXT_PUBLIC_GA4_MEASUREMENT_ID` / `GA4_API_SECRET` để trống; bật khi user cấu hình biến môi trường.

## 5. Lệch spec & ghi chú cập nhật qua từng gói

- **BT-77 / S4 unit test (`tests/goi-s4-fixes.test.ts`):** Khi chạy baseline Phase 1 trước khi tạo `DECISIONS-LOG.md`, test này fail do thiếu file `DECISIONS-LOG.md` và một số assertion UI S4/P0.
- **Môi trường local thiếu `.env.local`:** Các test cần kết nối Postgres (`DATABASE_URL`) không chạy được trực tiếp trên máy local nếu chưa có `.env.local`; các unit test logic thuần + static scan vẫn chạy đầy đủ bằng `vitest`.
- **Gói b (`0021_billing_trial_signups.sql`):** Tạo thêm bảng `event_tier_prices` (mức duy nhất `SINGLE`, seed `29.000đ` / `100` khách) sớm ngay ở `0021` thay vì chờ Gói c để `B2-01 GET /api/public/pricing` đọc trực tiếp giá gói lẻ từ DB ở Gói b mà không hard-code; Gói c sẽ giữ idempotent (`CREATE TABLE IF NOT EXISTS`) và bổ sung phần đơn hàng `EVENT`.
- **`BILLING_ENABLED` mặc định `false`:** Giữ nguyên mặc định `false` theo §0.5 sau Gói b; khi `false`, `/pricing`, `/trial`, `B2-01`…`B2-03` trả 404 và trang chủ giữ nguyên Phase 1. Khi bật `BILLING_ENABLED=true` trên Staging, các đường dẫn `/pricing`, `/trial`, `SALES_DOMAIN` và luồng đăng ký thử hoạt động ngay.
- **Ảnh & Video Demo Gói b:** Đã đưa 5 ảnh chụp staging thực tế (không chứa chữ cấm `LCD` / `duyệt khung giờ`) vào `public/images/screenshots/`; file video demo `public/videos/demo.mp4` chờ quay & duyệt trên staging (§16 #10), trang bán hiện khung poster gọn gàng khi chưa có file MP4.
- **Cập nhật dữ liệu cấu hình `checkin-dev` (2026-11-18):** Cập nhật `platform_settings.operationalDefaults.trialDays` từ **`21`** → **`14`** bằng `jsonb_set` (giữ nguyên toàn bộ các khoá khác trong `operationalDefaults`). Lý do: đưa về mặc định theo spec §7.2 đã chốt ngày 2026-11-18 (không đổi schema/code/migration).
- **Gói c (`0022_billing_orders_payos_promo.sql` & thanh toán/biên nhận):**
  - Partial unique index `payments_order_bank_ref_kind_key` trên `("orderId", "bankRef", kind) WHERE "bankRef" IS NOT NULL` cho phép 1 lần chuyển thừa ghi 2 dòng `payments` (`FULL` + `OVERPAID`) dùng chung `bankRef` (P2-51) và đơn 0đ `PROMO_FREE` dùng `bankRef = NULL`.
  - Biên nhận PDF (`lib/billing/receipt.ts`) đọc thông tin đơn vị phát hành từ `platform_settings.operationalDefaults.sellerInfo` hoặc biến môi trường (`SELLER_LEGAL_NAME`/`SELLER_TAX_CODE`/`SELLER_ADDRESS`/`SALES_CONTACT_EMAIL`/`SALES_CONTACT_PHONE`), không hard-code MST/địa chỉ; trang `/checkout` đọc `PAYMENT_BANK_NAME` (hoặc hiển thị hướng dẫn QR ngân hàng chung nếu chưa đặt biến môi trường, §16 #2).
  - Email hệ thống Gói c (`PAYMENT_RECEIPT` đính kèm PDF, `HELD_FUNDS_NOTICE`, `LATE_PAYMENT_NOTICE`) chạy qua `jobs` (`SEND_EMAIL` + `payload.scope = "SYSTEM"`), chỉ ghi vào `system_email_logs` (tách khỏi `email_logs` sự kiện); lỗi SMTP không rollback kích hoạt gói.
  - Nút `"Mua ngay"` trên trang bán (`/pricing`) liên kết tới `/checkout` bằng nhãn UI không chứa mã plan (`STANDARD`/`PREMIUM`).

- **Gói d (`0023_billing_management_refunds_abuse.sql` & Quản lý / Nhóm 11 / Cron / Chiêu bán):**
  - **Storage bucket #3 (`refund-evidence`):** Bucket riêng tư lưu chứng từ hoàn tiền (JPG/PNG/PDF ≤ 10 MB, §0.4 override); đường dẫn ký tạm 5 phút qua Service Role khi Super Admin mở xem.
  - **Ngưỡng duyệt hoàn tiền 2 người:** Đọc động từ `platform_settings.operationalDefaults.refundApprovalThreshold` (dự phòng `refundApprovalThresholdVnd`, hiện trên Dev DB là `750.000đ` theo quyết định trước; Super Admin đổi ngay tại tab Bán hàng → Cấu hình giá & Chính sách). Nếu hệ thống chỉ có 1 Super Admin đang hoạt động, màn hình hiển thị cảnh báo rõ trước khi duyệt khoản đạt ngưỡng.
  - **Đối soát hoàn tiền Step 4:** Giữ nguyên CHECK `orders.status` của `0022` (`PAID` / `PAID_MANUAL`), lưu tổng tiền đã hoàn trong `orders.metadata` và kết hợp bảng `refunds` (`COMPLETED`); với đơn `EVENT` thu hồi ngay bằng `validUntil = now()`; với đơn `SUBSCRIPTION` chuyển `subscriptions.status = 'ENDED'` và chỉ rút `tenants.planExpiresAt` khi hoàn kỳ `ACTIVE` mới nhất đang bao phủ hạn hiện tại.
  - **Menu Super Admin tối đa 5 mục / 2 tầng (§18.17):** Gộp 2 tab `Người dùng theo tổ chức` và `Tài khoản Super Admin` vào nhóm **Khách thuê**, dành vị trí mục cấp 1 thứ 4 cho **Bán hàng** (`11. Bán hàng & Thu tiền`).
  - **Lịch cron ngoài (`cron-job.org` thay cho thêm cron trên Vercel Hobby):**
    - `POST /api/cron/billing-maintenance` — mỗi 15 phút (`*/15 * * * *`), header `Authorization: Bearer <CRON_SECRET>` (quá hạn đơn, tạm giữ thanh toán thiếu sang `unmatched_payments`, quá hạn `trial_signups`, retry job `SYSTEM`).
    - `POST /api/cron/billing-reminders` — mỗi giờ (`0 * * * *`), header `Authorization: Bearer <CRON_SECRET>` (chỉ chạy cho tenant tự đăng ký theo `trialDays` động, không đụng tenant Phase 1 `MANUAL`, kèm tổng kết sau sự kiện & chống trùng qua `system_email_logs`).
    - Cả hai cron gộp kết quả vào `platform_settings.cronHealth.billingMaintenance` / `billingReminders` và giữ nguyên khoá `lastStatus` của `/api/cron/jobs` Phase 1.
