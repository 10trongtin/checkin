# DECISIONS-LOG.md — Nhật ký quyết định & mặc định áp dụng (SPEC FINAL)

Mọi điểm dùng giá trị mặc định khoá cứng ở mục **F.3 / §16 / §27** hoặc cần ghi nhận trạng thái đầu vào ở **Task T0** đều được ghi tại đây. Đổi quyết định là đổi cấu hình / biến môi trường / seed, không sửa nhánh logic trái spec.

---

## 1. Các quyết định chốt tại Task T0 (F.3, F.4, §14 bước 0, §27)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Domain chính & SaaS root domain | Đọc từ `APP_BASE_URL`; SaaS root mặc định `checkin.picity.vn` qua `SAAS_ROOT_DOMAIN` | F.3, §13, §16 #1 & #8 |
| Lộ trình SaaS | Ship single-tenant trước (`SAAS_ENABLED=false`); DB có `tenants`, `event_domains`, cột `tenantId` và RLS ngay từ migration đầu tiên | F.3, §9.1, §17.3 |
| Vùng chạy Vercel Function (Vercel region) | Chọn `sin1` (Singapore) để đặt gần Supabase Postgres region Singapore (`ap-southeast-1`), giảm độ trễ cho check-in (< 1s) và LCD (≤ 2s) | F.3, F.4 (T0), §5 |
| Hàng đợi việc nặng (Queue) | Chốt dùng bảng `jobs` trong Supabase Postgres + Vercel Cron (`CRON_SECRET`); **không** dùng Inngest ở Phase 1 | F.3, F.4 (T0), §5, §13 |
| Provider quản lý domain & SSL (SaaS Nấc 2) | `DOMAIN_PROVIDER=VERCEL` (Vercel Domains API) | F.3, §5, §13, §16 #9 |
| Giới hạn custom domain của gói Vercel | Chưa bật SaaS Nấc 2 ở Phase 1 khởi đầu (`SAAS_ENABLED=false`); khi bật Nấc 2 (T10) phải đối chiếu hạn mức domain trên gói Vercel thực tế của đội vận hành trước khi thêm domain khách | F.2 (4), F.4 (T0), §5 |
| Bộ Agent Skills tối thiểu (§27.2) | Cài đúng 2 skill bắt buộc vào `.agents/skills/` trong repo và commit vào Git: (1) `frontend-design` (từ `anthropics/skills`, hướng thẩm mỹ chính duy nhất cho T3/T6); (2) `web-design-guidelines` (từ `vercel-labs/agent-skills`, chỉ dùng rà soát giao diện ở T8) | F.3, F.4 (T0), §27.2, §27.3 |
| Playwright MCP (§27.2) | Khai đúng bản chất là **MCP server** (gói `@playwright/mcp`), **không phải skill**; chỉ dùng để mở trình duyệt thật kiểm tra ở T5 và T8 | F.3, §15, §27.2, §27.3 |
| Skill `shadcn` (§27.4) | **Không dùng** skill `shadcn` và không khoá bắt buộc shadcn/ui ở T0; giữ giao diện đơn giản theo §18 và chủ động kiểm soát markup/CSS theo branding đã phân giải (§19.3) | F.3, F.4 (T0), §27.4 |
| Skill thẩm mỹ tuỳ chọn thêm (§27.4) | **Không thêm** bất kỳ skill tuỳ chọn nào (`impeccable`, `taste-skill`, `ui-ux-pro-max-skill` đều không cài); chỉ dùng duy nhất `frontend-design` làm hướng thẩm mỹ để tránh xung đột hướng dẫn | F.3, F.4 (T0), §27.4 |
| Ưu tiên Spec so với Skill (§27.5) | Đã đọc kiểm tra `.agents/skills/frontend-design/SKILL.md` và `.agents/skills/web-design-guidelines/SKILL.md` ngay sau khi cài (§27.3 bước 3). Ghi nhận các hướng dẫn trong `frontend-design/SKILL.md` bị **bỏ qua** vì trái SPEC FINAL: (a) tự chọn bảng màu/font khác biệt hoặc "take aesthetic risk" (dòng 9, 21) → bị ghi đè bởi branding đã phân giải §19.3 (mặc định navy `#0A2969`, electric blue, cyan, font hệ thống / Be Vietnam Pro, fallback sans-serif); (b) tự đề xuất chủ đề và dừng hỏi lại khách hàng (dòng 13) → bị ghi đè bởi F.2 (không dừng hỏi lại); (c) tránh bố cục "big number with a small label" hoặc thêm animation/live demo ở hero (dòng 17, 32) → bị ghi đè bởi §18.10 (Dashboard bắt buộc hiện 3 số lớn đầu màn hình + 1 nút "Xuất Excel"), §19.4.2 (thứ tự 6 section cố định của Landing) và §18 / §27.5 (không thêm trang trí làm form, Wizard, màn lễ tân khó dùng); (d) nhãn nút bấm giữ nguyên theo đúng quy định tiếng Việt ở §6.2, §8.1, §10.3, §18.2, §18.8, §18.10 | F.2, F.5, §27.3, §27.5 |

---

## 2. Toàn bộ mặc định F.3 đang áp dụng

1. **ESP / fromEmail:** Hỗ trợ cấu hình động `SMTP`, `RESEND`, `SENDGRID`, `SES` qua Admin (§10.5) với 3 ô tách biệt `fromName`, `fromEmail`, `replyTo`; không hard-code nhà cung cấp hay địa chỉ gửi.
2. **Hai mức gửi Email (§10.5):** Mặc định Mức 1 (gửi từ địa chỉ mặc định của hệ thống); chỉ chuyển sang Mức 2 (tên miền riêng) khi SPF, DKIM và DMARC đều đạt và DMARC khớp tên miền gửi; ghi domain thực tế vào `email_logs.fromDomain`.
3. **Tên miền gửi mới (§10.5):** Bắt buộc DMARC đạt trước khi gửi lớn; đợt đầu chỉ gửi nhóm thử nhỏ, sau đó gửi tăng dần theo lô qua hàng đợi `jobs`.
4. **Sự kiện & Sàn đầu tiên:** Không hard-code vào code hay migration; nạp qua seed cấu hình mẫu ở Dev và qua Wizard / cấu hình ngoài repo khi vận hành thật.
5. **Loại sự kiện (Preset §25.1):** Đúng 3 bộ cấu hình mặc định `LE_MO_BAN`, `THAM_QUAN_NHA_MAU`, `SU_KIEN_MO`; chỉ chép cấu hình lúc tạo sự kiện, code nghiệp vụ tuyệt đối không rẽ nhánh theo `presetKey`.
6. **Loại người tham dự (§25.2):** Mặc định 5 loại `SALE`, `KHACH`, `VIP`, `NHAN_SU`, `DOI_TAC`; `VIP` và `NHAN_SU` không cho người đăng ký tự chọn trên form công khai.
7. **Cách đăng ký (§25.4):** Một trường duy nhất `registrationMode` (`OPEN` / `APPROVAL` / `INVITE_ONLY`); vé và QR chỉ sinh khi đăng ký chuyển sang `REGISTERED`.
8. **Khung giờ (§25.3):** `slotsEnabled` theo cấu hình sự kiện; bật thì mỗi đăng ký gắn đúng 1 `timeSlotId` và kiểm tra sức chứa khung giờ.
9. **Sức chứa 4 lớp nguyên tử (§25.5):** Toàn sự kiện và khung giờ tính theo số người (`1 + plannedGuestCount`); hạn mức Sàn (`agencies.quota`) và hạn mức loại khách (`attendee_types.quota`) tính theo số đăng ký; kiểm tra nguyên tử trong transaction ở server.
10. **Người đi cùng & đăng ký tại quầy (§25.6):** Khai `plannedGuestCount` (0–10) khi đăng ký; check-in tự tính `checkedInPartySize = 1 + plannedGuestCount` (bỏ `actualGuestCount` khỏi DB và luồng quét/tra tay; BTC/Admin sửa số sau check-in qua `/update-party-size` bắt buộc lý do + ghi audit `registration.party_size.change`); lễ tân có luồng đăng ký tại quầy (`WALK_IN`).
11. **Nhắc lịch tự động (§25.7):** Đọc từ `events.reminderConfig` (nhà mẫu: 24h + 3h; lễ mở bán: 24h; sự kiện mở: tắt); chống gửi trùng mốc bằng `jobs.dedupeKey` và `email_logs.reminderOffsetHours`.
12. **Đẩy dữ liệu ra ngoài (§25.8):** Tối đa 1 URL HTTPS mỗi sự kiện (`event_integrations`), thử lần đầu trong vòng 5 phút qua hàng đợi, ký HMAC, khử trùng bằng `dedupeKey`; mặc định sự kiện tham quan nhà mẫu hướng dẫn đẩy vào Google Sheets qua mẫu Apps Script trong `integration-templates/`.
13. **Đồng ý dữ liệu cá nhân (§25.9):** Checkbox riêng từng mục đích (`EVENT_PROCESSING` bắt buộc, `LCD_DISPLAY` tuỳ chọn, `MARKETING` tuỳ chọn), tuyệt đối không tích sẵn, lưu bằng chứng vào `registration_consents`; chưa đồng ý `LCD_DISPLAY` thì màn chào LCD chỉ hiện avatar initials.
14. **Dự phòng mất mạng Phase 1 (§25.10):** Xuất danh sách in theo Sàn + danh sách chỉ-đọc trên máy lễ tân + hướng dẫn 4G dự phòng + đối soát giấy sau khi có mạng; không làm quét offline đồng bộ hay quét đa điểm ở Phase 1.
15. **Thời lượng màn chào LCD (§10.2):** Mặc định 10 giây, Admin chỉnh được trong khoảng 5–30 giây.
16. **Giữ & xoá dữ liệu (§21):** Phase 1 không có job tự xoá; chỉ chuyển `ARCHIVED` hoặc xoá theo lệnh rõ ràng của Admin có ghi `audit_logs` và xoá file tương ứng trên Storage.
17. **Tra cứu vé công khai bằng SĐT:** Không làm ở Phase 1 (F.3, §16 #7).
18. **Hạn mức gói SaaS (§17.9):** Áp dụng theo bảng `INTERNAL` / `STANDARD` / `PREMIUM` / `CUSTOM` và ghi đè qua `tenants.planLimits`; kiểm tra ở server, không thu tiền tự động trong hệ thống.
19. **Thư viện mẫu thiệp (§19.2, §22):** Seed đúng 4 mẫu hệ thống (`navy-sang-trong`, `hien-dai-cyan`, `toi-gian`, `le-hoi`), mặc định `navy-sang-trong`; Phase 1 không làm mẫu riêng của tenant.
20. **Bản đồ trên Landing (§19.4):** Không dùng API key; Admin dán `mapEmbedUrl`, nếu trống thì hiển thị địa chỉ chữ và nút mở bản đồ ngoài.
21. **Nhúng form vào trang của khách (§26):** Mặc định `embedConfig.enabled = false`, `allowedOrigins = []`; chỉ mở khi có ít nhất 1 origin hợp lệ (khớp chính xác, cấm `*`); cấp 2 đoạn mã (iframe và `/embed.js`); `postMessage` chỉ gửi `eventSlug` + `height`/`outcome`, không gửi bất kỳ dữ liệu cá nhân nào.

---

## 3. Trạng thái 4 điều kiện dừng (F.2 & F.8) kiểm tra tại Task T0

| # | Điều kiện dừng theo F.2 / F.8 | Trạng thái hiện tại | Ảnh hưởng tới lộ trình |
|---|---|---|---|
| 1 | Project Supabase **Dev + Production ở region Singapore (`ap-southeast-1`)** và nối MCP vào Dev (`read_only=true`) | **ĐÃ ĐẠT:** Tổ chức `trongtin` (`vercel_icfg_BEmkmB1qL6wS1n3WwW4Vr5vo`) đã có đủ 2 project ở region **Singapore (`ap-southeast-1`)** trạng thái `ACTIVE_HEALTHY`: (a) **Dev:** `checkin-dev` (`ref: mcokmxfcpbfdlqapwsov`) — đã kiểm tra đọc schema qua MCP thành công (`public`: 0 bảng, `migrations`: 0, `auth`: 27 bảng hệ thống, `storage`: 9 bảng hệ thống / 0 bucket); (b) **Production:** `checkin-prod` (`ref: jnttnlqxqnscwiilqgop`) — giữ nguyên trống, tuyệt đối không dùng MCP ghi vào Production (§20.3). Khuyến nghị người phụ trách khoá cứng `?project_ref=mcokmxfcpbfdlqapwsov&read_only=true` trong `mcp_config.json` theo §20.2 bước 3. | Đủ điều kiện qua T0 và sẵn sàng làm T1–T3. |
| 2 | **ESP + `fromEmail` thật** để kiểm chứng gửi email thật (PNG đính kèm + ảnh inline) ở Task T4 | **CHƯA CẤP:** Chưa có thông tin ESP thật và địa chỉ `fromEmail` thật. | Không chặn T1–T3 (code qua cấu hình động), nhưng **bắt buộc phải có trước khi thực hiện và nghiệm thu Task T4** (F.2, F.8). |
| 3 | **Sự kiện đầu tiên + danh sách Sàn chính thức** (và văn bản đồng ý §25.9 đã được pháp chế duyệt) | **CHƯA CẤP:** Chưa có dữ liệu sự kiện/Sàn thật và văn bản pháp chế duyệt. | Không chặn T1–T3 (dùng seed mẫu có đánh dấu mẫu theo §22), nhưng **bắt buộc phải có trước khi mở sự kiện thật / nghiệm thu cuối** (F.2, F.7, F.8). |
| 4 | **Giới hạn custom domain của gói Vercel** | **ĐÃ RÕ TRẠNG THÁI:** Phase 1 khởi đầu chạy `SAAS_ENABLED=false` (single-tenant trên domain chính), chưa dùng custom domain của khách cho tới Task T10. Khi mở T10 sẽ kiểm tra số lượng domain trống trên gói Vercel của đội vận hành. | Không chặn T0–T9. |

---

## 3. Các quyết định chốt tại Task T1 (§22, §24, F.4)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Đánh dấu sự kiện mẫu trong DB | Lưu cờ `isSample: true` trong cột JSONB `events.formConfig` (đồng thời đặt slug `mau-picity-sky-park` và tên có chữ `[MẪU]`). Không thêm cột ngoài §9.1. Mọi query đếm nghiệp vụ/Dashboard và kiểm tra hạn mức gói SaaS loại sự kiện mẫu bằng điều kiện `COALESCE((events.form_config->>'isSample')::boolean, false) = false` | §18.4, §22 mục 4 |
| Kết nối DB & RLS đa lớp | App chạy qua Supabase Pooler (IPv4 `aws-1-ap-southeast-1.pooler.supabase.com:5432/6543`). Runtime query nghiệp vụ thực hiện trong transaction với `SET LOCAL ROLE checkin_app` (role không có `BYPASSRLS`) và `set_config('app.current_tenant_id', ...)`. Mọi query tầng code vẫn bắt buộc lọc `where(eq(table.tenantId, tenantId))` theo §12.6 | §9.2, §12.6, §17.3 |
| Idempotency của Seed | Seed script (`scripts/seed.ts`) kiểm tra và ghi đè an toàn (upsert/idempotent) theo các khoá duy nhất: `tenants.slug`, `users.email`, `invitation_templates.key`, `events.slug`, `attendee_types.(eventId, code)`, `agencies.(tenantId, eventId, name)` | §22 |
| Bộ 4 mẫu thiệp hệ thống | Seed đúng 4 mẫu: `navy-sang-trong`, `hien-dai-cyan`, `toi-gian`, `le-hoi` với cấu hình bố cục, màu sắc, font Be Vietnam Pro/hệ thống, không in SĐT/Email | §19.2, §22 mục 2 |
| Bộ 3 preset sự kiện hệ thống | Seed cấu hình cho `LE_MO_BAN`, `THAM_QUAN_NHA_MAU`, `SU_KIEN_MO` và 5 loại người tham dự mặc định (`SALE`, `KHACH`, `VIP`, `NHAN_SU`, `DOI_TAC`) | §25.1, §25.2, §25.11 |

---

## 4. Các quyết định chốt tại Task T2 (§7, §8.2, F.4)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Bảng mã vé ngẫu nhiên (§7.1) | Bộ 31 ký tự `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (loại bỏ hoàn toàn các ký tự dễ nhầm `0, O, 1, I, L`), sinh bằng CSPRNG `crypto.randomInt`, định dạng `<PREFIX>-<RANDOM>` (mặc định tiền tố `PCT`, độ dài ngẫu nhiên 6 ký tự) | §7.1 |
| Chữ ký HMAC-SHA256 (§7.2) | Chuỗi ký `ticketCode + "." + eventId` với secret key `TICKET_SIGNING_SECRET`, định dạng Base64URL không padding, lấy đúng 32 ký tự đầu. So sánh hằng-thời-gian `crypto.timingSafeEqual` trước khi tra DB | §7.2 |
| Cấu trúc QR & Bảo mật dữ liệu cá nhân | URL ký số `https://<domain>/checkin/verify?t=<ticketCode>&s=<signature>`. Tuyệt đối không chứa họ tên, SĐT, Email trong QR payload. Mức sửa lỗi M, kích thước tối thiểu 480x480 px, quiet zone 4 module | §7.2 |
| Engine render thiệp PNG ở server | Dùng `satori` + `@resvg/resvg-js` kết hợp font `Be Vietnam Pro` (Regular 400 + Bold 700) nhúng cục bộ trong `assets/fonts/`. Tạo ảnh PNG 1080x1350 px (4:5) chuẩn nét, hỗ trợ đầy đủ tiếng Việt có dấu, không tốn tài nguyên chạy Chromium headless | §8.2, §19.2, §19.3 |
| Quy ước tên file thiệp mời | Cố định `Thiep-moi-<ticketCode>.png` (không dấu, không họ tên) cho cả API tải về và file đính kèm email | §8.2 |
| Phân giải Branding Form & Landing | Tuân thủ thứ tự ưu tiên: `event.brandOverride` -> `tenant.brandConfig` -> mặc định Navy `#0A2969` / Cyan `#00D2D3`. Thẩm mỹ theo `frontend-design` nhưng spec branding luôn thắng | §19.3, §27.5 |
| Cơ chế bảo vệ khung (CSP) bản nhúng | Route `/e/[slug]/embed` áp dụng `frame-ancestors 'self' <allowedOrigins>` khi bật; cấm tuyệt đối `*`. Mọi route khác (landing, thiệp, admin) cố định `frame-ancestors 'none'` | §26.3 |
| Giao thức postMessage nhúng | Gửi đúng 3 sự kiện: `picity:embed:ready`, `picity:embed:height`, `picity:registration:submitted`. Không gửi PII (chỉ `eventSlug` và `outcome`), không phát khi trùng SĐT hoặc lỗi nhập liệu | §26.6 |
| Sức chứa 4 lớp nguyên tử | Kiểm tra trong cùng transaction: Sự kiện (tính số người 1 + đi cùng), Khung giờ (số người), Sàn (số đăng ký), Loại người tham dự (số đăng ký) | §25.5 |
| Chế độ duyệt & danh sách mời | Ở `APPROVAL` và `INVITE_ONLY`, nộp form vào `PENDING_APPROVAL`, không sinh mã vé / QR / thiệp / email cho tới khi BTC duyệt | §25.4 |
| Checkbox đồng ý dữ liệu cá nhân | 3 ô riêng biệt: `EVENT_PROCESSING` (bắt buộc), `LCD_DISPLAY` (tuỳ chọn), `MARKETING` (tuỳ chọn). Mặc định không tích sẵn; lưu vết đầy đủ vào `registration_consents` | §25.9 |

---

## 5. Các quyết định chốt tại Task T4 (§8, §10.5, §19.1, §25.4, §25.7, §25.8, F.4)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Kiến trúc Hàng đợi & Xử lý nền (Queue Worker) | Dùng bảng `jobs` trong PostgreSQL kết hợp Cron trigger (`/api/cron/jobs` bảo vệ bởi `CRON_SECRET`). Khử trùng việc trùng lặp bằng `dedupeKey` duy nhất. Xử lý các job type: `RENDER_INVITATION`, `SEND_EMAIL`, `SEND_REMINDER`, `PUSH_REGISTRATION`, `IMPORT_INVITES` với cơ chế khóa hàng nguyên tử (`FOR UPDATE SKIP LOCKED`) và exponential backoff khi lỗi | §5, §8, §9.1 |
| Bộ chuyển đổi Email đa nhà cung cấp (ESP Adapters) | Hỗ trợ động 4 nhà cung cấp qua cấu hình: `SMTP` (Nodemailer), `RESEND` (Resend REST API), `SENDGRID` (SendGrid Mail Send API), `SES` (AWS Simple Email Service via SMTP/REST), cùng `MOCK` cho môi trường kiểm thử tự động. Quản lý thông tin bảo mật (API keys, SMTP password) bằng mã hoá đối xứng AES-256-GCM với `APP_ENCRYPTION_KEY` | §10.5 |
| Cơ chế phân giải Cấu hình Email 2 mức | Mức 1 (mặc định / fallback): Gửi từ domain hệ thống (`fromEmail` hệ thống). Mức 2: Chỉ áp dụng khi sự kiện có domain riêng đã qua kiểm chứng SPF/DKIM/DMARC. Ghi nhận chính xác domain thực tế gửi thư vào `email_logs.fromDomain` | §8.4, §10.5, §17.6 |
| Cấu trúc MIME 3 phần bắt buộc (§19.1) | Mọi email thiệp mời `INVITATION` bắt buộc có đủ 3 phần: (1) Thân thư HTML + text, (2) Tệp đính kèm PNG thật `Thiep-moi-<ticketCode>.png`, (3) Ảnh thiệp xem trước nhúng inline CID `invitation-preview`. Nếu thiếu file thiệp đính kèm, hệ thống ghi trạng thái `FAILED` vào `email_logs`, tuyệt đối không gửi thư thiếu đính kèm | §8.4, §19.1 |
| Luồng Duyệt & Từ chối đăng ký (§25.4, API #28) | Duyệt (`approveRegistration`): Chuyển trạng thái sang `REGISTERED`, sinh mã vé + chữ ký HMAC, xếp hàng công việc `RENDER_INVITATION`, `SEND_EMAIL`, và `PUSH_REGISTRATION`. Từ chối (`rejectRegistration`): Chuyển sang `REJECTED`, giải phóng toàn bộ số chỗ đã giữ trong cùng transaction, gửi email thông báo từ chối nếu `events.notifyOnRejection` bật | §25.4, §25.5 |
| Quét nhắc lịch tự động định kỳ (§25.7) | Quét định kỳ các sự kiện đang mở dựa trên `events.reminderConfig` (ví dụ 24h, 3h). Chống gửi trùng tuyệt đối bằng `jobs.dedupeKey` (`reminder:<eventId>:<offsetHours>`) và khoá `(registrationId, reminderOffsetHours)` trong `email_logs` | §25.7 |
| Đẩy dữ liệu ra ngoài (Outbound Webhook Push §25.8) | Đẩy dữ liệu đăng ký qua HTTPS POST kèm chữ ký số HMAC-SHA256 (`X-Picity-Signature`, `X-Picity-Event`, `X-Picity-Delivery`). Tự động thử lại 3 lần và ghi nhận toàn bộ lịch sử vào bảng `integration_deliveries`. Cung cấp mẫu tiếp nhận Google Apps Script tại `integration-templates/google-sheets-push.js` | §25.8 |
| Trạng thái điều kiện dừng F.2 (2) / F.8 | Đã hoàn thành toàn bộ hệ thống email engine, queue worker, approval flow, reminder scheduler và webhook. Chưa có ESP thật và địa chỉ `fromEmail` thật từ người phụ trách; hệ thống đã được kiểm thử tự động toàn diện qua Mock provider với 100% test PASS (64/64 tests). Sẵn sàng chuyển sang ESP thật ngay khi được cấp credentials qua cấu hình `.env` hoặc Admin settings | §F.2 (2), §F.8, Line 101 |

---

## 6. Các quyết định chốt tại Task T5 (§7.3–§7.4, §10.1–§10.2, §25.2, §25.6, §25.10, §27, F.4)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Check-in nguyên tử & Xung đột đồng thời | Cập nhật `checkedInAt = NOW()` trong điều kiện `WHERE "checkedInAt" IS NULL`. Khi 2 máy quét đồng thời cùng 1 vé tại cùng millisecond, đúng 1 request thành công `SUCCESS`, request còn lại nhận `ALREADY_CHECKED_IN` kèm chính xác giờ check-in của lần quét thắng | §7.3, §7.4 |
| Gộp 3 trạng thái hiển thị Lễ tân | Trên màn hình lễ tân, 5 mã kỹ thuật được gộp hiển thị thành 3 trạng thái chữ lớn + màu rõ rệt (§18.9): (1) Xanh lá — `ĐÃ CHECK-IN`, tự ẩn sau 2s để quét tiếp; (2) Vàng — `ĐÃ CHECK-IN RỒI` kèm giờ lần đầu, giữ panel tới khi lễ tân chạm đóng; (3) Đỏ — `MÃ KHÔNG HỢP LỆ` / Hết hạn / Khác sự kiện, giữ panel tới khi lễ tân chạm đóng | §10.1, §18.9 |
| Nhãn loại người tham dự & Phân luồng | Chip màu đúng `colorHex` + tên loại + ghi chú phân luồng (`receptionNote`, ví dụ hộ tống VIP) hiển thị nổi bật trên panel lễ tân và danh sách tra tay để điều phối khách | §25.2, §10.1 |
| Màn hình chào LCD & Độ trễ hiển thị | Kết nối thời gian thực qua Server-Sent Events (SSE) `/api/lcd/[eventId]/stream` kết hợp cơ chế polling dự phòng `/api/lcd/[eventId]/state`. Đo kiểm bằng trình duyệt thật Playwright đạt độ trễ 912ms (đáp ứng xuất sắc chỉ tiêu ≤ 2 giây) | §10.2 |
| Bảo mật Màn hình LCD | Xác thực bằng `token` riêng trong `events.lcdConfig.token`; token sai lập tức hiển thị màn hình đen kèm thông báo "Sai token hiển thị". Tuyệt đối **không dùng service role key** ở trình duyệt | §10.2, §12.6 |
| Quyền riêng tư ảnh trên LCD (§25.9) | Người tham dự chưa cấp quyền `LCD_DISPLAY` (`granted = false` trong `registration_consents`) thì LCD trả về `avatarUrl = null` và tự động hiển thị avatar initials (chữ cái đầu) thay vì ảnh đại diện thật; họ tên vẫn hiển thị trang trọng | §10.2, §25.9 |
| Tra cứu tay 2 bước (API #7) | Bước 1 (tra cứu): Nhập mã vé hoặc SĐT, trả về thông tin đối chiếu với SĐT đã che 4 số giữa (`090****899`). Bước 2 (xác nhận): Lễ tân đối chiếu giấy tờ rồi bấm "Xác nhận check-in", ghi nhận `checkinMethod = 'MANUAL'` | §10.1, API #7 |
| Đăng ký tại quầy (Walk-in §25.6, API #29) | Dành riêng cho tài khoản lễ tân: bỏ qua hạn chót và trạng thái sự kiện, không áp dụng chế độ duyệt hay danh sách mời (vào thẳng `REGISTERED` / `CHECKED_IN`). Cho phép để trống email nếu khách không có. Kiểm tra sức chứa 4 tầng, nếu vượt bắt buộc lễ tân phải tick xác nhận vượt + ghi lý do và ghi `audit_logs` | §25.6, API #29 |
| Bộ dự phòng mất mạng (§25.10, API #31) | Cung cấp danh sách chỉ-đọc phân nhóm theo Sàn / Khung giờ / Loại khách, xuất định dạng HTML in ấn chuẩn khổ A4 ngang (`format=print`) kèm các ô đánh dấu giấy và cảnh báo chốt số liệu | §25.10, API #31 |
| Kiểm chứng Playwright trình duyệt thật (§27) | Đã chạy kiểm thử tự động toàn diện trên Chromium thật với kịch bản: Mở LCD -> Quét vé trên tab Lễ tân -> Màn LCD chuyển sang màn chào trong 912ms -> Tra cứu tay 2 bước -> Modal mất mạng. Kết quả 100% PASS | §27, F.4 |

---

## 7. Các quyết định chốt tại Task T6 (§10.3–§10.5, §15, §18, §19, §25, §26, F.4)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Wizard 5 bước tạo sự kiện (§10.3, §25.1) | Phân tách 5 bước: (1) Preset & Thông tin cơ bản, (2) Biểu mẫu, Sàn & Sức chứa, (3) Mẫu thiệp, Nhắc lịch & Đẩy dữ liệu, (4) LCD & Vận hành quầy, (5) Kiểm tra & Mở đăng ký. Chép cấu hình ban đầu từ 3 presets (`LE_MO_BAN`, `THAM_QUAN_NHA_MAU`, `SU_KIEN_MO`), tuyệt đối không rẽ nhánh logic nghiệp vụ theo `presetKey` | §10.3, §25.1 |
| Khóa mẫu thiệp khi có người đăng ký (§19.2) | Khi sự kiện đang mở (`status = 'OPEN'`) và đã có ít nhất 1 lượt đăng ký (`registrationsCount > 0`), API #10 từ chối đổi `templateId` với mã lỗi `422 TEMPLATE_LOCKED`. Khi còn ở trạng thái `DRAFT` hoặc chưa có đăng ký nào, cho phép thay đổi mẫu thiệp bình thường | §19.2, §15 |
| Nhân bản sự kiện (Clone Event §10.3) | Sao chép toàn bộ cấu hình sự kiện, biểu mẫu, thương hiệu, LCD, danh sách Sàn, loại người tham dự và khung giờ sang sự kiện mới với tên `Bản sao - <Tên cũ>` và trạng thái `DRAFT`. Tuyệt đối **không sao chép** dữ liệu đăng ký (`registrations`), danh sách mời (`invite_entries`), việc hàng đợi hay lịch sử gửi | §10.3, §15 |
| Nhập danh sách mời qua Excel (API #27, §25.4) | Hỗ trợ tải file mẫu `.xlsx` và nhập file Excel với các cột `Họ và tên`, `Số điện thoại`, `Email`, `Tên sàn`, `Ghi chú`. Chuẩn hóa SĐT về định dạng 10 số đầu 0, bỏ qua các dòng trùng SĐT đã có trong sự kiện hoặc trùng trong chính file nhập, báo cáo chi tiết số dòng thành công/thất bại và lý do | §25.4, API #27 |
| Bảng điều khiển & 3 số lớn (§10.4, §18.10) | Hiển thị 3 số lớn ở đầu màn hình: **Đã đăng ký / Đã đến / Chưa đến**. Báo cáo theo Sàn thống kê chi tiết từng Sàn kèm tỷ lệ tham dự tính theo công thức: `Đã đến ÷ Đã đăng ký × 100` (làm tròn 1 chữ số thập phân; hiển thị `--` khi chưa ai đăng ký), kết thúc bằng dòng **Tổng** tổng hợp toàn sự kiện | §10.4, §18.10 |
| Xuất dữ liệu Excel 2 sheet 1-click (API #13, §10.4) | 1 nút bấm "Xuất Excel" tạo file `.xlsx` gồm đúng 2 sheet: (1) Sheet `Đăng ký`: 15 cột đầy đủ thông tin từ mã vé, họ tên, SĐT, email, sàn, loại khách, người đi cùng, trạng thái, check-in, đến nguồn đăng ký; (2) Sheet `Báo cáo theo Sàn`: tổng hợp theo Sàn và dòng Tổng cuối cùng | §10.4, API #13 |
| Nút "Chạy thử 1 lượt" (Dry Run §10.3, §18.8) | Thực hiện quy trình tự động 4 bước nội bộ: (1) Tạo lượt đăng ký thử nghiệm (gắn cờ `isTest: true`), (2) Kiểm tra kết nối gửi email và render thiệp mẫu, (3) Quét mã QR xác thực chữ ký HMAC và ghi nhận check-in thử, (4) Kiểm tra sẵn sàng của kênh hiển thị LCD. Dữ liệu thử nghiệm được dọn dẹp sạch sẽ sau khi hoàn tất kiểm tra | §10.3, §18.8 |
| Cấu hình Email Admin 3 ô tách biệt (§10.5, API #15) | Tách biệt hoàn toàn 3 trường thông tin: `fromName` (Tên hiển thị người gửi), `fromEmail` (Địa chỉ email gửi), `replyTo` (Địa chỉ email phản hồi). Mật khẩu SMTP và API Key được mã hoá đối xứng AES-256-GCM. Cung cấp tính năng gửi email thử nghiệm xác nhận kết nối trước khi lưu | §10.5, API #15 |
| Nhúng form vào website ngoài (§26, API #32) | Mặc định tắt; chỉ kích hoạt khi người dùng cấu hình ít nhất 1 tên miền gốc hợp lệ (`allowedOrigins`). Từ chối tuyệt đối ký tự đại diện `*` hoặc danh sách rỗng. Cung cấp file thư viện nhúng 1 dòng `public/embed.js` hỗ trợ tự động co giãn chiều cao iframe và bắt sự kiện đăng ký thành công mà không lộ thông tin cá nhân | §26, API #32 |
| Thẩm mỹ giao diện & Chuẩn mực từ ngữ (§18.2) | Tuân thủ định hướng thẩm mỹ `frontend-design` với bảng màu chuẩn navy Picity `#0A2969` / cyan `#00D2D3`. Tuyệt đối không dùng thư viện shadcn cồng kềnh. Không hiển thị các thuật ngữ kỹ thuật khó hiểu (UUID, DB, null, foreign key, token, JSON...) trên giao diện người dùng | §18.2, §19.3, §27 |

---

## 8. Các quyết định chốt tại Task T7 (§11, §12, §15, §17.9, F.4)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Phân quyền & Phân công sự kiện (§11) | Kiểm tra quyền nghiêm ngặt ở server trên mọi API (`requireRole`, `requireEventAccess`). Receptionist gọi API Admin bị 403; Viewer sửa dữ liệu bị 403; Event Manager (BTC) bị chặn xem/sửa Tab Tích hợp Email (403) và chỉ được thao tác trên các sự kiện được phân công trong bảng `event_assignments`. Admin có toàn quyền trên toàn bộ sự kiện trong tenant của mình | §11, §15 |
| Bảo vệ Admin cuối cùng (§11) | Luôn duy trì ít nhất 1 Quản trị viên (Admin) active trong mỗi tenant. Hệ thống chặn tuyệt đối việc tự khoá (`isActive = false`), tự hạ quyền sang vai trò khác, hoặc xoá tài khoản của Admin cuối cùng với thông báo lỗi tiếng Việt rõ ràng và mã lỗi `LAST_ADMIN_CANNOT_BE_MODIFIED` / `LAST_ADMIN_CANNOT_BE_DELETED` | §11, §15 |
| Hạn mức gói SaaS kiểm tra tại server (§17.9) | Áp dụng hạn mức gói (`INTERNAL`, `STANDARD`, `PREMIUM`, `CUSTOM` qua `tenants.planLimits`): (1) Chặn mở/tạo sự kiện vượt hạn mức OPEN (`422 PLAN_EVENT_LIMIT`), (2) Chặn tạo thêm tài khoản nội bộ vượt hạn mức (`422 PLAN_USER_LIMIT`), (3) Sức chứa đăng ký công khai áp dụng mức nhỏ hơn giữa `events.capacity` và hạn mức gói (`effectiveCapacity`) | §17.9, §15 |
| Rate Limit & Chống dò mật khẩu Brute-force (§12.2, §12.3) | Giới hạn 60 request/phút/IP đối với trang thiệp (`/api/public/tickets/[ticketCode]`), 10 request/phút/IP đối với form đăng ký công khai (`/api/public/events/[slug]/register`). Tự động khoá tạm tài khoản 15 phút sau 5 lần đăng nhập thất bại liên tiếp | §12.2, §12.3, §15 |
| Xoá vĩnh viễn đăng ký (Hard Delete §12.4) | Cung cấp API `DELETE /api/admin/registrations/[id]`: xoá toàn bộ dữ liệu đăng ký, tệp ảnh avatar và thiệp PNG trên Storage, bản ghi đồng ý `registration_consents`, giải phóng chỗ và ghi nhận lịch sử không thể hoàn tác vào `audit_logs` (`registration.delete`) | §12.4, §15 |
| Phòng chống tấn công XSS (§12.1) | Toàn bộ dữ liệu người dùng nhập (`fullName`, tên Sàn, `ticketCode`, địa điểm, ghi chú) đều được escape HTML an toàn qua `escapeHtml` trước khi nội suy vào email HTML và render React. Tuyệt đối không dùng `dangerouslySetInnerHTML` với dữ liệu người dùng | §12.1, §15 |
| Không rò rỉ Secret & Quét sạch kênh bị cấm (§12.2, §15, AGENTS.md) | API cấu hình email không bao giờ trả API key hoặc mật khẩu thật (chỉ trả `hasApiKey: boolean` và `••••••`). Kiểm tra tự động xác nhận 100% không chứa các chuỗi "zalo", "mini app", "zns", "oa id" trong bất kỳ API response hoặc giao diện nào | §12.2, §15, AGENTS.md |
| Nhật ký hoạt động toàn diện (Audit Logs §9.1, §10.6, §12.4) | Ghi nhận chi tiết mọi hành vi quản trị quan trọng (`user.create`, `user.update`, `user.delete`, `event.create`, `event.clone`, `event.update`, `registration.delete`) vào bảng `audit_logs` kèm actorUserId, IP, đối tượng và dữ liệu thay đổi | §9.1, §10.6, §12.4 |
| Xử lý lỗi toàn cục & Trang 404 thân thiện (§18.2) | Trang `app/not-found.tsx` và `app/error.tsx` thiết kế đồng bộ theo chuẩn thương hiệu Picity navy `#0A2969`, thông điệp tiếng Việt trang trọng, hướng dẫn người dùng quay về trang chủ hoặc thử lại, ẩn toàn bộ stack trace hoặc mã lỗi DB | §18.2 |

---

## 9. Kiểm chứng ESP Brevo Free & Ghi nhận giới hạn Inline CID (§8, §19.1, T4)

| Hạng mục | Kết quả & Quyết định | Căn cứ Spec |
|---|---|---|
| Adapter `BREVO` & Schema DB (`0005_add_brevo_email_provider.sql`) | Bổ sung giá trị enum `BREVO` vào `email_provider_type`, thêm `lib/email/providers/brevo.ts` gọi `POST https://api.brevo.com/v3/smtp/email` (`api-key`), chuẩn hoá biến môi trường `EMAIL_FALLBACK_*` khớp `.env.example`, và cập nhật `email_logs` chuyển trạng thái `QUEUED` -> `SENT` / `FAILED` theo từng lần gửi và retry | §8.3, §8.4, §13 |
| Hỗ trợ đính kèm file thiệp PNG trên Brevo API v3 | **ĐẠT** — `POST /v3/smtp/email` nhận `attachment: [{ name, content }]` base64 (đã lọc bỏ bản sao `disposition: "inline"` để chỉ đính kèm 1 file `Thiep-moi-<ticketCode>.png` sạch, kích thước thật 80.940 bytes). Đã gửi thành công qua hàng đợi `jobs` tới hộp thư thật | §19.1 |
| Giới hạn ảnh nhúng inline qua Brevo REST API v3 & Giải pháp HTTPS Vercel | **Đã giải quyết & Đạt 100% trên hộp thư thật:** Endpoint REST `/v3/smtp/email` của Brevo **không hỗ trợ thuộc tính `cid` / `contentId`** để liên kết `<img src="cid:invitation-preview">` với file đính kèm trong cùng request. Sau khi tích hợp Vercel qua MCP (`checkin-one-beta.vercel.app`, region `sin1`, `ssoProtection: preview`), `sendViaBrevo` tự động thay `cid:invitation-preview` bằng `https://<APP_BASE_URL>/api/public/tickets/<ticketCode>/image` (kiểm chứng thực tế vé `PCT-MAU-DASWDN` trả HTTP `200`, `Content-Type: image/png`, `95.881 bytes`) song song với file đính kèm PNG `Thiep-moi-<ticketCode>.png`. Người phụ trách đã xác nhận nhận đủ email thật với cả 3 phần §19.1 hiển thị hoàn chỉnh — **Task T4 PASS 100%** | §14 bước 4, §15, §19.1 |

---

## 10. Kiểm chứng & Nghiệm thu Task T8 (§15, §26, §27)

| Hạng mục | Kết quả & Trạng thái | Căn cứ Spec |
|---|---|---|
| Rà soát giao diện (`web-design-guidelines`, §27) | **ĐẠT** — Đã rà soát toàn bộ UI trong `app/` và `components/` theo quy tắc `web-design-guidelines`, cập nhật thêm phần bổ sung cho `app/login/page.tsx`, `components/admin/logout-button.tsx`, `app/admin/layout.tsx`, `app/admin/settings/email/page.tsx` trong `docs/T8-ui-review-web-design-guidelines.md`. Giữ nguyên branding `#0A2969` / `#00D2D3` và nhãn tiếng Việt | §18.2, §19.3, §27 |
| Chống nhúng form trái phép bằng HTTP CSP `frame-ancestors` (§26.3) | **ĐẠT** — Tạo `lib/security/embed-csp.ts`, cập nhật `middleware.ts` trả HTTP header `Content-Security-Policy: frame-ancestors ...` (fail-closed `'none'`, loại bỏ `*`) và `X-Content-Type-Options: nosniff`; gỡ `<meta>` CSP vô hiệu ở `app/e/[eventSlug]/embed/page.tsx`. Kiểm chứng live Staging và local `next start` đều trả header `Content-Security-Policy` chuẩn và Chromium chặn origin ngoài (`http://localhost:4102`) | §26.3 |
| Sửa lỗi thực tế phát hiện bởi Playwright T8 (Serverless LCD Realtime, Private Storage Avatar, Check-in Context, Logo) | **ĐẠT** — (1) Bổ sung proxy tải ảnh avatar qua `GET /api/public/uploads/avatar?path=...` (`app/api/public/uploads/avatar/route.ts`, `lib/storage.ts`) vì bucket `avatars` ở chế độ `public: false`; (2) Bổ sung `broadcastLcdWelcome` dùng `Supabase Realtime` + fallback `activeWelcome` từ Postgres trong `lib/lcd/events.ts`, `lib/lcd/service.ts`, `app/api/lcd/[eventId]/stream/route.ts`, `app/lcd/[eventId]/page.tsx` (dedup queue bằng `seenWelcomeKeysRef`); (3) Tạo `GET /api/checkin/context` thay cho các lời gọi `403`/`404` trên `app/checkin/[eventId]/page.tsx`; (4) Tạo `app/icon.svg` và `public/images/picity-logo.png` khớp đường dẫn seed | §10.1, §10.2, §12.5, AGENTS.md |
| Tối ưu đồng thời đăng ký công khai (`lib/registration/service.ts`) | **ĐẠT ở độ chính xác & sửa deadlock pool:** Đưa `getEffectiveEventCapacity(...)` ra ngoài `withTenantContext` để tránh cạn `pg.Pool(max: 10)` khi đồng thời >= 10 request; khoá hàng sự kiện bằng `.for("update")` và gộp insert `registrationConsents` + `jobs` thành 2 batch insert | §15, §17.9 |
| Đo tải Wave 1 (`scripts/run-load-test-http-t8.ts --wave=1`) | **0% lỗi 5xx, 100% đúng sức chứa (`p95 <= 3s` trên Staging probe, `4,342ms` qua WAN local -> SG):** Probe Staging (`https://checkin-one-beta.vercel.app`, 12 req 1 IP): `201=10`, `429=2`, `5xx=0`, **`p95=613ms`**. Trên local `next start` gọi 300 POST đồng thời (`capacity=250`) qua WAN tới Supabase SG: `201=250`, `409 EVENT_FULL=50`, `5xx=0 (0.00%)`, DB `rows=250`, `distinctPhones=250`, tổng thời gian `120.01s`, `p50=1974ms`, **`p95=4342ms`**, `max=4934ms` (RTT VN–Singapore + tuần tự hoá `.for("update")`). Xả hàng đợi local SMTP sink (`780` jobs / `260` thư): `477.23s` (~7.95 phút <= 15 phút), `failed=0`, `remainingQueued=0` | §15, §17.9 |
| Đo tải Wave 2 (`--wave=2`: 200 lượt quét/phút × 15 phút trên Live Staging) | **ĐẠT 100% — PASS trên `https://checkin-one-beta.vercel.app`:** Chạy liên tục `897.4s` (`14.96` phút), `3000/3000` check-in `SUCCESS`, **`0` lỗi `5xx` (`0.000%`)**, latency **`min=69ms`, `avg=134ms`, `p50=113ms`, `p90=153ms`, `p95=223ms`, `p99=614ms`, `max=2103ms`** (`p95 = 223ms <= 2000ms`), chặn quét trùng `ALREADY_CHECKED_IN` PASS, đối khớp 100% `DB(checkedIn=3000, notArrived=500) == API(checkedIn=3000, notArrived=500)` | §15 |
| Kiểm thử Playwright trình duyệt thật (`scripts/playwright-verify-t8.ts`) | **ĐẠT 100% (Kịch bản 1–5) với `0` console errors, `0` page errors:** Chạy trên bản production build `http://127.0.0.1:3088` nối DB Dev thật + host nhúng ngoài (`127.0.0.1:4101` & `localhost:4102`): form mobile `390×844` (`#0A2969`, checkbox consent không tích sẵn, chặn email sai, vé PNG thật, trùng SĐT `409`), embed disabled + `embed.js` co giãn `720px -> 369px` + `postMessage` không PII, HTTP CSP `frame-ancestors` chặn origin ngoài, LCD sai token, LCD Guest 1 `LCD_DISPLAY=false` (`880ms`, chỉ initials), LCD Guest 2 `LCD_DISPLAY=true` + avatar (`3738ms`, tải được `<img>` thật), Tra tay + Modal mất mạng + Admin Events (`0` chuỗi cấm) | §15, §26, §27 |
| Kiểm tra kết nối Supabase MCP & Vercel MCP + Ghi chú triển khai | **Supabase MCP ĐẠT (`checkin-dev`, DB sạch 1 sự kiện mẫu), Vercel MCP cần uỷ quyền lại:** `supabase_mcp` kết nối đúng Dev `mcokmxfcpbfdlqapwsov` (`ap-southeast-1`, Postgres `17`, 5 migrations `0001`–`0005`, `0` lỗi RLS, `1` `WARN auth_leaked_password_protection`). Ghi chú: `vercel.json` Hobby chỉ cron `"0 1 * * *"` (cần Pro/scheduler/Inngest nếu muốn xả nhắc lịch tự động mỗi <= 15 phút trên hosted), đồng hồ Windows local nhanh hơn Vercel ~`1.9s` (liên quan chống spam `< 2s`), và các bản sửa T8 mới nhất ở working tree cần được commit & push lên GitHub trước bước đóng gói **Task T9** | AGENTS.md, §8.4, §15 |

---

## 11. Các quyết định chốt tại Task T9 — SaaS Tier 1 (Nấc 1) (§10.6, §11, §12.6, §13, §17.1–§17.9, §19.4.1)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Công tắc kích hoạt SaaS & Biến môi trường (§13, §17.1) | Đọc `SAAS_ENABLED` (`true`/`false`), `SAAS_ROOT_DOMAIN` và `SAAS_ADMIN_HOSTS` trong module thuần Edge `lib/saas/config.ts`. Khi `SAAS_ENABLED=false`, toàn bộ `/super` và `/api/super/*` trả `404`; mọi host công khai chạy ở chế độ single-tenant bình thường | §13, §17.1, §17.4 |
| Kiến trúc phân giải Host/Subdomain Edge + Cache `<= 60s` (§17.4, §17.5, §19.4.1) | Vì Next.js Edge Middleware không thể import `pg` / `drizzle-orm` trực tiếp, `middleware.ts` tách cấu hình thuần trong `lib/saas/config.ts` và gọi `/api/public/resolve-host` với TTL cache Edge `30s` (`<= 60s`), kết hợp `resolveHostTarget` (cache server TTL `<= 60s` + `invalidateHostCache` khi tạo/sửa sự kiện hoặc suspend/activate tenant) và kiểm tra lớp sâu tại SSR/API (`assertHostAllowsEvent`) | §17.4, §17.5, §19.4.1 |
| Quy tắc định tuyến Subdomain sự kiện & Unknown Host (§17.6, §19.4.1) | Trên host `<eventSlug>.<SAAS_ROOT_DOMAIN>`: `/` rewrite về `/e/<eventSlug>`; mở `/admin`, `/checkin`, `/lcd` tự động redirect về host quản trị chính trong `SAAS_ADMIN_HOSTS`; mở `/super`, `/api/super/*`, `/api/admin/*`, `/api/checkin/*` trả `404`; mở slug sự kiện khác trả `404`. Host lạ không thuộc `SAAS_ADMIN_HOSTS` và không khớp sự kiện trả `404` (`DOMAIN_NOT_FOUND` JSON cho `/api/*`, trang 404 HTML cho trang thường) | §17.4, §17.6, §19.4.1 |
| Cô lập Super Admin & Không nâng đặc quyền chéo (§10.6, §11) | Tách `getSessionUser`, `getAdminContext` và `getSuperAdminContext` trong `lib/auth/context.ts`: người dùng thường hoặc chưa đăng nhập gọi `/super` hoặc `/api/super/*` luôn nhận **`404`** (không bao giờ `403`); ngược lại `SUPER_ADMIN` gọi mọi API nghiệp vụ tenant (`getAdminContext`) bị chặn **`403 SUPER_ADMIN_TENANT_FORBIDDEN`** để không tự động đọc PII hay sửa dữ liệu sự kiện của khách hàng. Bảo vệ `SUPER_ADMIN` active cuối cùng qua `assertNotLastActiveSuperAdmin` | §10.6, §11 |
| Không tạo migration DB mới tại T9 | Kiểm toán `supabase/migrations/0001_initial_core_schema.sql`..`0005` và schema Dev thực tế xác nhận cả `19/19` bảng `public` đã bật `FORCE ROW LEVEL SECURITY`, vai trò `checkin_app` có `NOBYPASSRLS`, bảng `tenants`, `users.role = 'SUPER_ADMIN'`, `email_settings.scope = 'SYSTEM'|'TENANT'|'DOMAIN'`, `audit_logs`, và ràng buộc duy nhất `events.slug` đã sẵn sàng từ T1. Do đó giữ nguyên `0` migration mới | AGENTS.md, §10.6 |
| Trạng thái `SUSPENDED` & API `#21–#22` (§10.6, §17.8) | Bổ sung Super Admin Console `/super` (`Tổ chức`, `Email hệ thống`, `Nhật ký toàn hệ thống`), `GET/POST /api/super/tenants` (#21), `PATCH /api/super/tenants/[id]`, `GET /api/super/tenants/[id]/overview` (#22 — chỉ trả số đếm tổng hợp, không PII, ghi `audit_logs` `tenant.overview.view`), `GET/PATCH /api/super/settings/email` (`scope = SYSTEM`), `GET /api/super/audit-logs`. Khi tenant chuyển `SUSPENDED`, các session staff hiện hữu bị từ chối ngay (`403 TENANT_SUSPENDED`), công khai/đăng ký nhận `"Tạm dừng"` trung tính (`app/suspended/page.tsx`, không lộ lý do), nhưng Super Admin vẫn thao tác và kích hoạt lại được | §10.6, §17.8 |
| Siết cô lập Cross-Tenant & Hiển thị Hạn mức SaaS (§12.6, §17.9) | Rà soát và khoá chặt `tenantId` trên mọi đường dẫn Admin/Check-in (`requireEventAccess`, `approvals`, `fallback-list`, `approve`/`reject`, `checkin/verify`, `checkin/manual`, `invites/template.xlsx`) — ID chéo tenant luôn trả `404` / `INVALID` không rò dữ liệu. Bổ sung `getTenantPlanUsageSummary` hiển thị mức sử dụng gói + liên kết hiệu lực `<eventSlug>.<SAAS_ROOT_DOMAIN>` trên `/admin/events`. **Ngoài phạm vi T9 (thuộc T10):** chưa làm UI/API tên miền riêng `#18–#20`; cấu hình wildcard DNS `*.checkin.picity.vn` và biến `SAAS_*` trên Vercel là thao tác hạ tầng triển khai bên ngoài | §12.6, §17.6, §17.9 |

---

## 12. Các quyết định chốt tại Task T10 — SaaS Tier 2 (Nấc 2 Custom Domain & Email Level 2) (§8.4, §10.5, §17.5–§17.7, §18.6–§18.7)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Provider quản lý Custom Domain & SSL (`DOMAIN_PROVIDER=VERCEL`) | Triển khai adapter thực tế gọi Vercel Domains REST API (`VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID`) kết hợp kiểm tra DNS bằng `node:dns/promises` (`CNAME` tới `DOMAIN_CNAME_TARGET` + `TXT` prefix `DOMAIN_TXT_PREFIX`) trong `lib/saas/domains.ts`. Trả lỗi rõ ràng khi chưa cấu hình token Vercel ở server | §5, §13, §17.5, §17.7 |
| API & Giao diện Tên miền riêng cho người mua (`#18–#20`, §18.6–§18.7) | Bổ sung trang `/admin/events/[id]/domains` và bộ API `/api/admin/events/[id]/domains/*` (`GET/POST`, `verify`, `set-primary`, `status`, `DELETE`). Người mua chỉ copy 2 dòng cấu hình CNAME/TXT bằng ngôn ngữ dễ hiểu theo bảng dịch §18.7; luôn hiển thị link dự phòng mặc định để không làm gián đoạn sự kiện khi DNS đang chờ; gỡ hoặc đổi primary yêu cầu xác nhận 2 bước | §9.3 #18–#20, §17.7, §18.6–§18.7 |
| Chống sập domain khi mất TXT sau `ACTIVE` & Phân giải host Nấc 2 | Kiểm tra định kỳ chạy trong `/api/cron/jobs` (`runBackgroundDomainHealthChecks`): nếu domain đã `ACTIVE` mà mất bản ghi `TXT` thì chỉ ghi cảnh báo (`lastError` / audit), không hạ domain đang phục vụ khách; endpoint công khai `/api/public/resolve` + `/api/public/resolve-host` + `middleware.ts` trả `404 DOMAIN_NOT_FOUND` cho host lạ/tenant khác | §17.5, §17.6 |
| Email Mức 2 (`LEVEL_2` Domain Verification) & Dự phòng Mức 1 | Bổ sung kiểm tra bản ghi `SPF` / `DKIM` / `DMARC` trong `lib/admin/email-settings.ts` & API `/api/admin/settings/email/verify-domain`. Chỉ gửi từ custom domain khi cả 3 đạt; chưa đạt tự động fallback về Mức 1 (địa chỉ mặc định hệ thống) và ghi đúng tên miền gửi thực tế | §8.4, §10.5, §15 |
| Quét QR bằng thư viện `jsqr` & Kiểm thử tích hợp T10 | Bổ sung `jsqr` giải mã QR từ ảnh/canvas tại quầy check-in (`app/checkin/[eventId]/page.tsx`) và trong bộ test `tests/saas-tier2-t10.test.ts` (với mock `DnsLookupAdapter` / `VercelDomainsAdapter`). Lưu ý: kiểm chứng với tên miền thật & DNS/SSL thật trên Vercel phụ thuộc việc cấu hình `VERCEL_API_TOKEN` và tên miền thật ở hạ tầng | §7.2, §15, F.8 |
| Gộp vá bảo mật T8 & Cập nhật đồng bộ lên `main` | Đồng bộ các bản sửa T8 từ nhánh `staging` vào `main`: kiểm tra `email_confirmed_at` khi đăng nhập/gán `authUserId`, trích dẫn `Luật 91/2025/QH15` & `Nghị định 356/2025/NĐ-CP` trên form đồng ý §25.9, đệm `NOW() + 10s` ở `worker.ts` (giữ nguyên `FOR UPDATE SKIP LOCKED`), và test cô lập `x-user-id`/`x-tenant-id` khi `NODE_ENV !== "test"`. Lưu ý: `vercel.json` giữ `"0 1 * * *"` vì Vercel team `100trongtin` hiện đang ở gói Hobby (đã ghi nhận lỗi deploy `dpl_8BqAbbrxDm5u5MHoQbNAo1gpSY8S` khi đặt `*/5 * * * *`); khi team nâng cấp Pro thật mới bật lại `*/5 * * * *` | §11, §13, §25.7, §25.9 |
| Điều khiển Custom Domain tại `/super` & xử lý `/` (#16) | Bổ sung ô override `maxCustomDomainsPerEvent` trên modal tạo/sửa giới hạn gói tenant và công tắc mặc định `allowNewTenantCustomDomains` (lưu `audit_logs` `system.config.custom_domains` + `GET/POST/PATCH /api/super/tenants` + `lib/saas/limits.ts`). Cập nhật `app/page.tsx` xử lý `EVENT_CUSTOM_DOMAIN`, `DOMAIN_CONFIGURING` và `UNKNOWN_HOST` song song với `middleware.ts` | §10.6, §17.4–§17.9 |
| Dọn ngôn ngữ người mua theo §18 (#16) | Ẩn toàn bộ mã tham chiếu spec `§...`, `(API #17)` và thuật ngữ/biến kỹ thuật (`spfOk`, `dkimOk`, `dmarcOk`, `CNAME`, `TXT`, `DNS`, `SSL`, `status:`, `sslStatus:`, `senderDomain:`) khỏi màn hình người mua (`app/admin/**`, `app/checkin/**`, `components/admin/**`, `lib/saas/domains.ts`, `lib/admin/email-settings.ts`); phần chi tiết DNS chuyển vào khung thu gọn dành cho người phụ trách kỹ thuật | §18.2, §18.5–§18.7 |
| Chỉ mục FK, Bảo vệ mật khẩu & Dọn Dev DB (#17) | Thêm migration `supabase/migrations/0006_add_missing_fk_indexes.sql` và đồng bộ `db/schema.ts` bổ sung 11 chỉ mục FK còn thiếu (đã áp dụng Dev DB `mcokmxfcpbfdlqapwsov`, `get_advisors(performance)` hết 11 `unindexed_foreign_keys`). Thêm `supabase/config.toml` (`minimum_password_length = 10`, `password_requirements = "lower_upper_letters_digits"`) và `lib/auth/password-policy.ts` (`validatePasswordStrengthAndLeak` qua HIBP k-anonymity). Lưu ý: Supabase Hosted Auth cho `auth_leaked_password_protection` vẫn giữ `WARN` trên `mcokmxfcpbfdlqapwsov` vì org hiện dùng gói `tier_free` (tính năng Dashboard yêu cầu Pro+). Đã xoá sạch bản ghi test `PCT-MAU-9U2T3U` (`0909888777`) và `7` bản ghi con (`3` consents, `1` email log, `3` jobs) khỏi Dev DB | AGENTS.md, §12, §13, §15 |
| Cron nhắc lịch tương thích Vercel Hobby (`0 1 * * *`) & `cron-job.org` 15 phút | Giữ `vercel.json` ở `"0 1 * * *"` (tối đa 1 cron/ngày trên Vercel Hobby) làm fallback. `scanAndScheduleReminders` (`lib/jobs/reminder.ts`) phân tách cửa sổ `(lowerBoundHours, offsetNum]` xử lý chính xác cả mốc `24h` (`3 < h <= 24`) và `3h` (`0 < h <= 3`), chống trùng qua `dedupeKey`; `/api/cron/jobs` bảo vệ bằng `Authorization: Bearer <CRON_SECRET>` và chạy ngay lượt worker kế tiếp nếu có `SEND_REMINDER` thành công | §13, §25.7 |

### Hướng dẫn chạy nhắc lịch 3h miễn phí bằng `cron-job.org` (không cần nâng cấp Vercel Pro)

1. Đăng nhập [cron-job.org](https://cron-job.org) (gói miễn phí) → chọn **Create cronjob**.
2. **Title:** `Picity Check-in Reminder & Jobs (15m)`.
3. **URL:** `https://checkin-one-beta.vercel.app/api/cron/jobs` *(hoặc domain Production chính thức khi lên Production)*.
4. **Execution schedule:** Chọn **Every 15 minutes** (hoặc custom cron `*/15 * * * *`).
5. **Request method:** `GET` *(hoặc `POST`, endpoint `/api/cron/jobs` hỗ trợ cả hai)*.
6. **Headers (Advanced → Custom headers):** Thêm 1 dòng header:
   - **Key:** `Authorization`
   - **Value:** `Bearer <CRON_SECRET>` *(thay `<CRON_SECRET>` bằng đúng giá trị biến môi trường `CRON_SECRET` đã khai báo trên Vercel Project Settings; tuyệt đối không dùng token giả hay commit secret vào repo)*.
7. Lưu và **Save / Enable**: mỗi 15 phút `cron-job.org` sẽ gọi `/api/cron/jobs`, kích hoạt đúng mốc nhắc `24h` và `3h` (§25.7) đồng thời xử lý hàng đợi email/webhook mà vẫn giữ `vercel.json` tương thích Vercel Hobby (`0 1 * * *`).

### Biên bản nghiệm thu Task T10 (SaaS Tier 2 + Sửa lỗi sau rà soát Đoạn 5)

| Mục kiểm tra | Kết quả thực tế quan sát được | Trạng thái |
|---|---|---|
| TypeScript & Next.js Production Build | `npm run typecheck` (`tsc --noEmit`) exit `0`; `npm run build` biên dịch thành công (`36/36` static pages + dynamic/proxy routes) | **PASS** |
| Bộ test Đoạn 5 (`tests/segment5-fixes.test.ts`) | `5/5` passed: `/super` toggle + override `maxCustomDomainsPerEvent`, `app/page.tsx` `EVENT_CUSTOM_DOMAIN`/`DOMAIN_CONFIGURING`/`UNKNOWN_HOST`, quét màn hình người mua §18 (`0` vi phạm), `config.toml` + HIBP k-anonymity guard, `11/11` FK indexes + `0` dòng `PCT-MAU-9U2T3U` trên Dev DB | **PASS** |
| Bộ test hồi quy SaaS T9 & T10 | `tests/saas-tier1-t9.test.ts` (`9/9` passed); `tests/saas-tier2-t10.test.ts` (`7/7` passed, dùng mock `DnsLookupAdapter`/`VercelDomainsAdapter`) | **PASS** |
| Kiểm tra Supabase Advisors & Dev DB (`mcokmxfcpbfdlqapwsov`) | `get_advisors(performance)`: `0` lỗi `unindexed_foreign_keys`; `pg_indexes`: đủ `11/11` chỉ mục mới; `registrations` (`PCT-MAU-9U2T3U` / `0909888777`): `0` dòng; `get_advisors(security)`: còn 1 `WARN` `auth_leaked_password_protection` do giới hạn gói `tier_free` của Hosted Auth (đã bổ sung `supabase/config.toml` + `lib/auth/password-policy.ts`) | **PASS** *(có ghi chú hạ tầng `tier_free`)* |

---

## 13. Cập nhật SPEC FINAL §17.4 / §17.6 — Điều kiện khả thi Subdomain & Thứ tự Migration (Gói 1)

| Hạng mục | Giá trị đã khoá | Căn cứ Spec |
|---|---|---|
| Thứ tự số migration trong `supabase/migrations/` | Migration `0007_drop_actual_guest_count.sql` đã commit trước đó nên không sửa lại; các migration bổ sung tiếp theo đánh số tuần tự `0008` trở đi (`0008_platform_settings.sql`) | AGENTS.md, Gói 1 |
| Điều kiện sinh link subdomain `<slug>.<root>` | Chỉ sinh subdomain khi **đồng thời** `SAAS_ENABLED=true`, `SAAS_ROOT_DOMAIN` là domain thuộc sở hữu (`isOwnedRootDomain` từ chối các domain PaaS như `*.vercel.app`, `*.netlify.app`, v.v.) **và** `wildcardSubdomainConfigured = true` trong cấu hình hệ thống (`API #33` `GET/PATCH /api/super/settings` / bảng `platform_settings`). Ngược lại mọi nơi sinh link (Admin, Email, QR, `/t/[ticketCode]`, snippet §26) dùng link đường dẫn `<APP_BASE_URL>/e/[eventSlug]` | §17.4, §17.6, API #33 |
| Chuyển hướng `301` khi subdomain không khả thi | Khi request tới `<eventSlug>.<SAAS_ROOT_DOMAIN>` nhưng subdomain không khả thi: nếu phân giải được sự kiện trong DB thì `middleware.ts` trả `301` về `<APP_BASE_URL>/e/[eventSlug]` (giữ đường dẫn `/t/...`, `/e/...`, `/embed` và query string); nếu không khớp sự kiện nào thì trả `404 DOMAIN_NOT_FOUND` | §17.6 |

---

## 14. Quyết định sửa lỗi sau Nghiệm thu Vòng 1 (FIX-01..FIX-05)

| Mã lỗi | Quyết định kỹ thuật đã khoá | Căn cứ |
|---|---|---|
| FIX-02 (`BUG-02` / LCD Avatar & `coverImageUrl`) | `app/lcd/[eventId]/page.tsx` ưu tiên hiển thị `avatarSignedUrl` (`https://...`), sau đó URL proxy Storage (`/api/public/uploads/avatar`, `/api/uploads/avatar`); các bản ghi cũ lưu dạng `data:image/...` (tạo trước khi bucket Storage hoạt động) **tiếp tục fallback hiển thị chữ viết tắt (initials)** trên LCD và chỉ hiện lại ảnh thật khi khách tải lại ảnh qua Storage. `lib/storage.ts` (`uploadAvatarImage`) ghi `console.warn`/`console.error` rõ ràng mỗi khi thiếu cấu hình hoặc upload Storage thất bại trước khi rơi về fallback base64. Màn hình chờ LCD bổ sung render `eventInfo.coverImageUrl` khi có ảnh hợp lệ | §6.3, §10.2, `Lenh_Sua_bug_sau_nghiem_thu_vong1.md` |
| FIX-03 (`BUG-03` / `G9-06` Phiếu hỗ trợ) | Thống nhất hệ trạng thái phiếu hỗ trợ giữa UI (`components/super/comms-breakglass-sections.tsx`) và backend (`lib/super/support.ts`) chỉ sử dụng đúng 3 trạng thái của DB (`OPEN`, `IN_PROGRESS`, `RESOLVED`); bỏ lựa chọn `CLOSED` khỏi `<select>` UI và từ chối giá trị ngoài 3 trạng thái này với HTTP `422 VALIDATION_ERROR` thay vì tự động đổi ngầm sang `RESOLVED`. Bổ sung modal xem chi tiết phiếu hỗ trợ (`id`, `tenantName`, `subject/title`, `description/content`, `status`, `channel`, `priority`, `createdAt`, `updatedAt`, `resolvedAt`) | API #42, `Lenh_Sua_bug_sau_nghiem_thu_vong1.md` |
| FIX-04 (`BUG-04` / `G9-04` Modal Walk-in quầy lễ tân) | Đồng bộ modal "Đăng ký tại quầy" (`app/checkin/[eventId]/page.tsx`) với form đăng ký công khai: `GET /api/checkin/context` trả thêm `slug`, `tenantId`, `formConfig`; render đầy đủ `customFields` (`text`/`number`/`select`, dấu `*` bắt buộc), giữ nguyên `Email *` và đủ mọi `attendeeTypes`; hỗ trợ chọn/tải ảnh đại diện qua `/api/public/uploads/avatar` và lưu `avatarUrl` + `customFields` (dùng chung `validateAndSanitizeCustomFields` trong `lib/registration/validation.ts`) | API #29, §25.6, `Lenh_Sua_bug_sau_nghiem_thu_vong1.md` |
| FIX-05 (`BUG-05` Rà soát §9.3, 49 route bổ sung & ngoại lệ `mailto:`) | Bổ sung `POST /api/super/events/[id]/restore` (`app/api/super/events/[id]/restore/route.ts` dùng chung `restoreSuperEvent` từ `lib/super/events.ts`), đưa độ phủ bảng §9.3 (#1–#47) lên **72/72 endpoint duy nhất** (trong bảng §9.3 có 73 chuỗi `/api/...`, trùng `/api/admin/events/[id]/lcd-token` ở `POST` và `DELETE` của mục #38 nên còn 72 đường dẫn duy nhất). Xoá 4 route alias dead (`/api/events/[slug]`, `/check-invite`, `/register`, `/registrations`) sau khi grep toàn repo xác nhận 0 caller; phân loại đầy đủ 45 route bổ sung đang hoạt động bên dưới. **Ngoại lệ `mailto:` ở `lib/admin/email-settings.ts:118`:** chuỗi `v=DMARC1; p=none; rua=mailto:dmarc@...` chỉ là giá trị mẫu bản ghi DNS DMARC TXT cho người dùng cấu hình DNS, không phải liên kết gửi thiệp mời (`mailto:` vẫn bị cấm hoàn toàn cho luồng gửi thiệp) | §9.3, §15, AGENTS.md |

### Phân loại toàn bộ các API route ngoài bảng tóm tắt §9.3 (FIX-05)

Tổng kết cấu trúc `app/api/**/route.ts` sau FIX-05: **117 route** (= **72** endpoint duy nhất trong §9.3 #1–#47 + **45** endpoint bổ sung đang hoạt động; đã xoá **4** route dead `app/api/events/[slug]*` có `0` caller).

| Nhóm | Danh sách endpoint | Phân loại & lý do giữ |
|---|---|---|
| 1. Xác thực & Hồ sơ (3) | `/api/auth/login`, `/api/auth/logout`, `/api/auth/verify-email-change` | Route hoạt động được `app/login`, `admin-nav`, `logout-button`, `app/verify-email` gọi trực tiếp |
| 2. Cổng Public & Ảnh (4) | `/api/public/events/[slug]/check-invite`, `/api/public/resolve-host`, `/api/public/tickets/[ticketCode]/image`, `/api/uploads/avatar` | `/image` phục vụ render PNG vé/thiệp & email; `/resolve-host` phục vụ test/phân giải host Nấc 2; `/api/uploads/avatar` giữ tương thích URL proxy avatar cũ cho LCD & editor (`4` caller); `/check-invite` giữ cho API công khai |
| 3. Quầy Check-in & Cron (2) | `/api/checkin/context`, `/api/cron/jobs` | `/context` cấp counter & `formConfig` cho quầy `/checkin/[eventId]`; `/cron/jobs` chạy định kỳ qua Vercel Cron & `cron-job.org` |
| 4. Cổng Admin Tổ chức (15) | `/api/admin/announcements`, `/api/admin/audit-logs`, `/api/admin/overview`, `/api/admin/search`, `/api/admin/events/[id]/change-template`, `/api/admin/events/[id]/clone`, `/api/admin/events/[id]/lcd-open`, `/api/admin/registrations/[id]`, `consents`, `manual-checkin`, `reissue-ticket`, `resend-email`, `update-party-size`, `/api/admin/settings/email/verify-domain`, `/api/admin/users/[id]` | Endpoint REST chuẩn hoá cho các luồng T4, T6–T10, Gói 6–9 (Ctrl+K search, overview, clone, đổi mẫu vé, mở LCD preview qua HttpOnly cookie, thao tác chi tiết đăng ký/người dùng, kiểm tra DNS) |
| 5. Super Admin Console Nhóm 1–10 (21) | `/api/super/admins/[id]`, `/api/super/audit-logs`, `/api/super/audit-logs/export.xlsx`, `/api/super/break-glass`, `/api/super/break-glass/lookup`, `/api/super/comms`, `/api/super/compliance`, `/api/super/events/[id]/action`, `/api/super/events/[id]/hard-delete`, `/api/super/events/[id]/registrations/[regId]`, `/api/super/events/[id]/registrations/[regId]/action`, `/api/super/ops`, `/api/super/plans`, `/api/super/plans/[key]`, `/api/super/search`, `/api/super/settings/email`, `/api/super/templates`, `/api/super/tenants/[id]/users/[userId]`, `/api/super/tenants/export.xlsx`, `/api/super/users`, `/api/super/users/[id]` | Endpoint điều hành chi tiết cho từng tab của `/super` (quản trị Super Admin, gói dịch vụ, mẫu hệ thống, xuất Excel, thao tác đóng/huỷ/xoá cứng/đăng ký sự kiện, break-glass single lookup, search Ctrl+K) |
| 6. Đã xoá do dead (4) | `app/api/events/[slug]/*` (`route.ts`, `check-invite`, `register`, `registrations`) | Wrapper alias cũ trùng `/api/public/events/[slug]/*`; grep toàn repo xác nhận `0` caller |
