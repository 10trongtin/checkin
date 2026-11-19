# SPEC FINAL — Phase 1: Website Check-in Sự kiện (Email-only) — BẢN GIAO AI CODING

> Tài liệu này là nguồn sự thật duy nhất để AI Coding (Antigravity / Claude Code) triển khai.
> Nếu có mâu thuẫn giữa tài liệu này và bất kỳ wireframe / ghi chú nào khác, tài liệu này thắng.
> **Phạm vi Phase 1: CHỈ website link. KHÔNG Zalo, KHÔNG Mini App, KHÔNG ZNS, KHÔNG OA, KHÔNG ZCA ở bất kỳ đâu — kể cả giao diện, API, biến môi trường, comment hay tài liệu.**

- Bản: **FINAL — 12/11/2026**
- Cập nhật đồng bộ email: **v3 — 2026-11-19** *(lưu dưới tên chính thức `spec-phase-1-website-check-in.md`; cập nhật theo `cap-nhat-dong-bo-email-phase1-phase2.md` và rà soát đồng bộ §8, §9.1, §9.3, §10.3–§10.8, §12, §13, §15, §17.6, §18.2, §23, §28.6–§28.12; không đổi số thứ tự mục, số API #1–#58, tên bảng/cột đã có; chi tiết cuối file ở mục `Nhật ký sửa 2026-11-19`)*
- Đối tượng triển khai: **AI Coding (Antigravity / Claude Code)** / dev team — giao thẳng file này, bắt đầu bằng lệnh ở F.6
- Người dùng cuối: sale / đại lý tham dự sự kiện Picity (PI Group), lễ tân, BTC, Admin
- Brand: Picity — navy `#0A2969`, electric blue, cyan; font hệ thống / Be Vietnam Pro nếu có bản quyền tải được, fallback sans-serif


---

## FINAL — PHẦN GIAO VIỆC CHO AI CODING (đọc trước §0, có hiệu lực như §0–§27)

> **Trạng thái: FINAL.** AI Coding (Antigravity / Claude Code) làm thẳng theo spec này, không hỏi lại các quyết định đã chốt ở §16 và không tự mở lại quyết định nào. Gặp điểm chưa rõ: dùng đúng giá trị mặc định đã khoá ở mục F.3, ghi vào `DECISIONS-LOG.md` trong repo, và tiếp tục làm — chỉ dừng khi rơi vào điều kiện dừng ở F.2.
>
### F.1. Thứ tự đọc bắt buộc cho AI

1. Phần FINAL này (F.1–F.8) — biết mình được làm gì, cấm gì, làm theo task nào.
2. §1–§3 — mục tiêu, phạm vi, thuật ngữ, luồng tổng thể.
3. §5 + §13 + §20 — stack đã chốt, biến môi trường, cách nối Supabase MCP.
4. §27 — Agent Skills cho Antigravity: bộ skill tối thiểu được phép dùng, cách cài vào `.agents/skills/` trong repo, và ràng buộc skill không được thắng spec này. Đọc trước khi cài bất kỳ skill nào ở Task T0.
5. §9 — data model + ERD ở §9.1.1 + API contract (nguồn thật cho DB và endpoint; xem ERD trước để nắm quan hệ, rồi đọc chi tiết cột ở §9.1 và §25.11).
6. §6, §7, §8, §10, §11, §12 — nghiệp vụ từng module.
7. §17, §18, §19, §21, §26 — SaaS, UX người mua, mẫu thiệp/branding/landing, giữ-xoá dữ liệu, nhúng form vào trang web có sẵn của khách.
8. §25 — loại sự kiện (bộ cấu hình mặc định), loại người tham dự, danh sách mời & duyệt, khung giờ, sức chứa theo sàn/loại/khung giờ, đăng ký tại quầy, người đi cùng, nhắc lịch tự động, đẩy dữ liệu ra ngoài, đồng ý xử lý dữ liệu cá nhân, dự phòng mất mạng. Các mục §6–§12, §15 đã tích hợp §25; khi có mâu thuẫn về các việc này, §25 thắng.
9. §14 + §15 + §22–§24 — thứ tự build, nghiệm thu, seed, test, migration.

AI phải tạo ở gốc repo 3 file ngay ở Task T0 và giữ chúng luôn khớp spec này: `AGENTS.md` (nội dung ở F.5), `.env.example` (theo §13, không giá trị thật), `DECISIONS-LOG.md` (mọi chỗ dùng mặc định F.3 đều ghi 1 dòng vào đây). Cũng ngay ở Task T0, AI cài bộ skill tối thiểu ở §27.2 vào `.agents/skills/` trong repo, kiểm tra từng file `.agents/skills/<tên>/SKILL.md` tồn tại và commit vào Git cùng repo — không cài skill vào thư mục cá nhân ngoài repo.

### F.2. Lệnh cấm và điều kiện dừng

**Cấm tuyệt đối — làm là FAIL nghiệm thu:**

- Không đưa Zalo / Mini App / ZNS / OA / ZCA trở lại dưới bất kỳ dạng nào, kể cả placeholder, comment, biến môi trường hay nút ẩn (§2.2).
- Không dùng `mailto:` cho nút “Gửi qua Email” (§8.3). Không render thiệp bằng canvas ở client làm nguồn chính.
- Không sửa database Production trực tiếp, không nối MCP có quyền ghi vào Production (§20). Mọi thay đổi DB phải là file migration có số thứ tự, commit vào repo.
- Không để `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `TICKET_SIGNING_SECRET` ra client, vào log, vào `mcp_config.json` hay vào prompt/chat.
- Không tin `tenantId` do client gửi; không query nghiệp vụ nào thiếu lọc `tenantId` ở code (§9.2, §12.6, §17.3). Không được tuyên bố “chỉ RLS là đủ cách ly”.
- Không đổi tên bảng/cột/endpoint/trường API so với §9. Không hard-code tên sự kiện, danh sách Sàn, ESP, fromEmail, domain hay màu/logo vào code — tất cả là dữ liệu/cấu hình.
- Không tự invent tính năng ngoài §2.1. Thiếu trong spec thì ghi `DECISIONS-LOG.md` và dùng mặc định F.3.
- Không viết nhánh code theo loại sự kiện (§25.1): `presetKey` chỉ dùng lúc tạo sự kiện để chép bộ cấu hình mặc định vào các trường cấu hình của sự kiện; mọi logic chạy thật chỉ đọc các trường cấu hình đó, không đọc `presetKey`.
- Không tích sẵn ô đồng ý xử lý dữ liệu cá nhân (§25.9). Chưa có văn bản đồng ý / trang Chính sách quyền riêng tư do pháp chế duyệt thì không mở sự kiện đầu tiên (§25.9).
- Không làm quét offline có ghi check-in và đồng bộ sau ở Phase 1, và không làm quét nhiều điểm (§2.2, §25.10) — Phase 1 dự phòng mất mạng chỉ gồm danh sách in sẵn theo Sàn, danh sách đọc-trên-máy lễ tân và 4G dự phòng.
- Không mở nhúng form ra ngoài danh sách trang được phép của sự kiện (§26): không dùng ký tự thay thế tất cả (`*`) cho danh sách này, cho tiêu đề bảo vệ khung hay cho địa chỉ nhận sự kiện báo về trang của khách; không gửi họ tên, SĐT, Email, mã vé hay mã đăng ký qua kênh báo về đó.
- Không để skill thắng spec (§27): không cài skill ngoài bộ đã chốt ở §27, không cài cả 4 skill chống giao diện na ná AI cùng lúc, không dùng cách cài qua chợ plugin của Claude cho Antigravity, và không cài skill vào thư mục skill cá nhân của Claude hay vào thư mục `.agents/skills` ở thư mục nhà — Antigravity chỉ đọc skill của dự án ở `.agents/skills/` trong repo. Skill không được đổi branding đã phân giải (§19.3), luồng (§6, §25, §26) hay nguyên tắc đơn giản (§18).

**Chỉ dừng và báo người phụ trách khi:** (1) chưa có project Supabase Dev + Production ở region Singapore; (2) chưa có ESP + fromEmail thật để kiểm chứng email ở Task T4; (3) chưa có sự kiện + danh sách Sàn thật để seed kiểm chứng cuối; (4) gói Vercel chạm giới hạn custom domain. Ngoài 4 việc này, không dừng để hỏi lại.

### F.3. Bảng khoá quyết định FINAL — §16 không còn là câu hỏi mở khi code

Mọi dòng ở §16 được khoá như sau. AI dùng đúng các giá trị này; đổi giá trị là đổi cấu hình/biến môi trường/seed, không sửa code:

| Việc | Giá trị FINAL khoá cứng |
|---|---|
| Domain chính | Qua `APP_BASE_URL`; SaaS root mặc định `checkin.picity.vn` qua `SAAS_ROOT_DOMAIN` |
| ESP / fromEmail | Chưa có giá trị thật trong spec này — đây là đầu vào ở Task T0/T4 (F.2). Code phải hỗ trợ SMTP + Brevo/Resend/SendGrid/SES qua cấu hình Admin (§10.5), không hard-code ESP nào |
| Sự kiện + Sàn đầu tiên | Chưa có trong spec — đầu vào ở Task T0. Không hard-code; Admin nhập ở Wizard / seed từ file cấu hình ngoài repo |
| Nhắc lịch | Theo preset (§25.7): nhà mẫu bật 24 giờ + 3 giờ, lễ mở bán bật 24 giờ, sự kiện mở tắt (Admin bấm gửi); Admin sửa được từng sự kiện |
| Màn chào LCD | Mặc định 10 giây, Admin đặt 5–30 giây |
| Giữ dữ liệu | Theo §21: Phase 1 không tự xoá; chỉ archived + xoá theo lệnh Admin có audit |
| Tra cứu vé bằng SĐT công khai | Không làm ở Phase 1 |
| Lộ trình SaaS | Ship single-tenant trước; DB có `tenant_id` + RLS ngay từ migration đầu (§17.3) |
| Provider domain/SSL | `VERCEL` — Vercel Domains API (§5, §13) |
| Hạn mức gói SaaS | Theo bảng §17.9; ghi đè bằng `tenants.planLimits`; không billing trong hệ thống |
| Custom domain | Tính năng cao cấp theo gói (§17.9); subdomain có cho mọi gói |
| Email trên domain riêng | Hai mức gửi ở §10.5: **Mức 1 (mặc định)** — gửi từ địa chỉ mặc định của hệ thống, áp dụng khi khách chưa xác thực tên miền riêng; **Mức 2** — gửi từ tên miền riêng, chỉ bật khi SPF/DKIM/DMARC của tên miền đó đều đạt. Chưa đạt thì bắt buộc ở Mức 1 và ghi domain gửi thực tế vào `email_logs.fromDomain` (§8.4, §17.6) |
| Người gửi email | Ba ô riêng biệt ở Tích hợp Email, không gộp thành một ô: “Tên hiển thị” (`fromName`), “Địa chỉ gửi” (`fromEmail`), “Địa chỉ nhận trả lời” (`replyTo`) — xem §10.5 |
| Tên miền gửi mới | Không gửi một lúc hàng nghìn thư từ tên miền mới: gửi thử cho nhóm nhỏ trước, sau đó gửi dần theo lô qua hàng đợi, và DMARC phải đặt đúng trước khi gửi số lượng lớn (§10.5) |
| Ranh giới tự động / người quyết | Theo §18.3 — không nới ở giao diện |
| Mẫu thiệp seed | 9 mẫu §19.2: 4 mặc định (Navy sang trọng, Hiện đại Cyan, Tối giản, Lễ hội / Mở bán) + 5 premium (Vàng kim, Xanh rêu, Trắng tối giản, Gradient hoàng hôn, Hồng pastel) (§22) |
| Bản đồ landing | Không API key; Admin dán `mapEmbedUrl`; chưa dán thì hiện địa chỉ chữ (§19.4) |
| Nhúng form vào trang của khách (§26) | Công tắc `embedConfig.enabled` **mặc định tắt**; bật thì bắt buộc có ít nhất 1 địa chỉ trang được phép trong `embedConfig.allowedOrigins` (địa chỉ gốc gồm giao thức + tên miền, khớp chính xác, không ký tự thay thế, không gồm `www` nếu chưa liệt kê riêng). Hai cách nhúng đều làm: đoạn mã khung và đoạn mã 1 dòng. Giao diện nhúng chỉ có form + màn thành công, nền trong suốt, branding đã phân giải (§19.3). Sự kiện báo về trang của khách chỉ chứa mã sự kiện (slug) + loại kết quả, không chứa dữ liệu cá nhân |
| Agent Skills cho Antigravity (§27) | Bộ tối thiểu duy nhất cho Phase 1, cài vào `.agents/skills/` trong repo ở Task T0 và commit vào Git: (1) `frontend-design` (repo `anthropics/skills`) là hướng thẩm mỹ chính duy nhất, dùng ở T3/T6; (2) `web-design-guidelines` (repo `vercel-labs/agent-skills`) chỉ để rà soát giao diện đã có, dùng ở T8; (3) Playwright MCP (repo `microsoft/playwright-mcp`, gói `@playwright/mcp`) là MCP server — không phải skill — chỉ để kiểm tra bằng trình duyệt thật, dùng ở T5/T8. Đã kiểm chứng các repo này tồn tại ngày 12/11/2026; số sao chỉ tham khảo, không phải dữ kiện khoá |
| Skill tuỳ chọn thêm (§27) | Mặc định Phase 1 **không** thêm skill nào ngoài bộ tối thiểu. Được chọn thêm **tối đa 1** trong `impeccable` (ưu tiên nếu chọn thêm, vì hỗ trợ Antigravity rõ ràng và có bộ dò lỗi theo quy tắc cố định), `taste-skill`, `ui-ux-pro-max-skill` — chỉ sau khi người phụ trách đã đọc README và ghi chú bảo mật của repo đó và ghi quyết định vào `DECISIONS-LOG.md`. `shadcn` chỉ dùng nếu T0 khoá Tailwind + shadcn/ui trong `DECISIONS-LOG.md`; spec này không khoá Tailwind/shadcn nên mặc định không dùng |
| Mẫu riêng của tenant | Không làm ở Phase 1 (§19.2, §19.3) |
| Hàng đợi | Mặc định bảng `jobs` + Vercel Cron; chỉ đổi sang Inngest khi T0 ghi rõ trong `DECISIONS-LOG.md` |
| Loại sự kiện (preset) | Đúng 3 bộ cấu hình mặc định ở §25.1: `LE_MO_BAN`, `THAM_QUAN_NHA_MAU`, `SU_KIEN_MO`. Sự kiện lưu `presetKey` đã chọn + các trường cấu hình đã chép ra; Admin sửa từng trường sau khi chọn, code không rẽ nhánh theo `presetKey` |
| Loại người tham dự | Mặc định 5 loại ở §25.2 (Sale, Khách, VIP, Nhân sự, Đối tác), mỗi loại có nhãn + màu + hạn mức riêng; VIP và Nhân sự không cho người đăng ký tự chọn ở form công khai |
| Kiểu đăng ký | Một trường duy nhất (§25.4): `registrationMode` = `OPEN` / `APPROVAL` / `INVITE_ONLY`. `OPEN` = đăng ký là có vé ngay; `APPROVAL` = chờ duyệt (`PENDING_APPROVAL`) mới có vé; `INVITE_ONLY` = chỉ SĐT có trong danh sách mời mới đăng ký được, và vẫn chờ duyệt mới có vé. Không có cờ danh sách mời riêng. Vé và QR chỉ phát sau khi đăng ký ở trạng thái hợp lệ theo chế độ này |
| Khung giờ | `slotsEnabled` theo preset (§25.3); bật thì mỗi đăng ký thuộc đúng 1 khung giờ và khung giờ có sức chứa riêng. Đây là khung giờ nhẹ, không phải phiên con / agenda nhiều track |
| Sức chứa | 4 lớp ở §25.5: toàn sự kiện và khung giờ tính theo số người (1 + người đi cùng dự kiến); hạn mức Sàn và hạn mức loại người tham dự tính theo số đăng ký. Kiểm tra nguyên tử ở server như §6.6 |
| Nhắc lịch tự động | Theo `reminderConfig` của sự kiện (§25.7): mẫu nhà mẫu bật sẵn 24 giờ + 3 giờ trước giờ bắt đầu; preset sự kiện mở tắt, Admin bấm gửi. Gửi trùng cùng một mốc cho cùng một đăng ký là lỗi |
| Đẩy dữ liệu ra ngoài | Theo §25.8: 1 địa chỉ nhận (URL HTTPS) cấu hình được cho mỗi sự kiện, thử lần đầu trong vòng 5 phút kể từ khi đăng ký hợp lệ, ký HMAC, thử lại có log. Mặc định cho sự kiện tham quan nhà mẫu là đẩy vào Google Sheets qua mẫu Apps Script do hệ thống cung cấp (Admin dán URL Web App của bảng tính đích). Không tích hợp CRM 2 chiều, không giữ tài khoản Google của tenant ở Phase 1 |
| Đồng ý dữ liệu cá nhân | Theo §25.9: 1 ô đồng ý duy nhất (đồng ý với Chính sách quyền riêng tư), không tích sẵn, ghi lại được để kiểm chứng (đồng ý hay không, phiên bản văn bản, thời gian, IP); trang Chính sách quyền riêng tư (/privacy) viết chi tiết theo Luật 91/2025. Văn bản đồng ý phải được pháp chế duyệt trước khi mở sự kiện đầu tiên — việc này là đầu vào của người phụ trách, AI không tự soạn thay văn bản pháp lý cuối cùng |
| Dự phòng mất mạng (Phase 1) | Theo §25.10: in sẵn danh sách theo Sàn (+ theo khung giờ/loại khi bật), tải danh sách chỉ-đọc về máy lễ tân trước giờ mở quầy, quy trình 4G dự phòng và đối soát giấy sau khi có mạng. Quét offline ghi check-in + đồng bộ và quét nhiều điểm hoãn Phase 2 |
| Vùng deploy | Vercel Function region phải đặt gần Supabase Singapore; ghi region đã chọn vào `DECISIONS-LOG.md` ở T0 |

### F.4. Danh sách task giao AI — làm đúng thứ tự, xong task mới sang task sau

Mỗi task chỉ được coi là xong khi đạt đủ “Xong khi” của task đó và các mục ★ liên quan trong §15. AI báo cáo theo đúng mẫu: `Task — Trạng thái — File/migration đã tạo — Test đã chạy — Mục §15 tương ứng PASS/FAIL`.

| Task | Việc | Theo mục | Xong khi |
|---|---|---|---|
| T0 | Chuẩn bị: repo, `AGENTS.md`, `.env.example`, `DECISIONS-LOG.md`; tạo Supabase Dev + Production (Singapore); nối MCP chỉ vào Dev, `read_only=true`; chốt hàng đợi + Vercel region; kiểm tra giới hạn domain của gói Vercel; cài bộ skill tối thiểu ở §27.2 vào `.agents/skills/` trong repo (kiểm tra từng `SKILL.md` tồn tại, commit vào Git); ghi vào `DECISIONS-LOG.md` có dùng `shadcn` hay không và có chọn thêm skill tuỳ chọn nào hay không | §5, §13, §14 bước 0, §20, §27 | MCP đọc được schema Dev; chưa code tính năng nào; 4 điều kiện dừng ở F.2 đã rõ trạng thái; `.agents/skills/frontend-design/SKILL.md` và `.agents/skills/web-design-guidelines/SKILL.md` tồn tại trong repo đã commit |
| T1 | Khung app + DB: Next.js + TypeScript + Drizzle; migration 0001 tạo đủ bảng §9.1 gồm `tenants`, `event_domains`, `invitation_templates`, `jobs`/`email_logs`, `tenantId` + RLS §9.2; migration tiếp theo tạo bảng §25.11 (`attendee_types`, `event_time_slots`, `invite_list_entries`, `invite_imports`, `event_integrations`, `integration_deliveries`, `registration_consents`) và các cột §25.11 trên `events`/`registrations`/`agencies`/`email_logs`; 2 bucket `avatars`/`invitations`; Supabase Auth nối `users.authUserId`; seed §22 | §5, §9, §11, §17.3, §22, §25.11 | Migration chạy sạch trên Dev từ DB trống; seed chạy lại không trùng; test cách ly tenant cơ bản đạt |
| T2 | Lõi vé: sinh mã vé, HMAC, QR, render thiệp PNG ở server | §7, §8.2 | Unit test ký/kiểm tra, sửa payload → INVALID, sinh 1.000 mã không trùng |
| T3 | Đăng ký công khai + landing + bản nhúng cho trang của khách: form nhúng trên landing, bản nhúng gọn cho trang ngoài (route riêng + đoạn mã 1 dòng), upload avatar, chống trùng, sức chứa 4 lớp, chống spam, chọn loại người tham dự + khung giờ, người đi cùng dự kiến, ô đồng ý (§25.9), chế độ duyệt + đối chiếu danh sách mời. Hướng thẩm mỹ của các bề mặt này theo skill `frontend-design` (§27) — là hướng thẩm mỹ chính duy nhất; branding đã phân giải (§19.3) và §18 thắng skill | §6, §19.4, §25.2–§25.5, §25.9, §26, §27 | API #1–#3, #25 đúng contract; trùng SĐT / đủ chỗ ở bất kỳ lớp nào / qua hạn chặn ở server; đăng ký chờ duyệt chưa có vé/QR; chưa tick đồng ý bắt buộc thì không submit được; bản nhúng tắt thì trả lỗi và không trang nào nhúng được, bật thì chỉ trang trong danh sách mới nhúng được (§26.3); màu/logo/font trên form, landing và bản nhúng khớp branding đã phân giải, không khớp bảng màu/font mẫu của skill |
| T4 | Thiệp + Email qua hàng đợi: worker render + gửi, đính kèm PNG thật + ảnh inline, `email_logs`, gửi lại; phát thiệp + email ngay khi duyệt đăng ký; nhắc lịch tự động theo mốc; đẩy dữ liệu tới địa chỉ nhận cấu hình được | §8, §19.1, §25.4, §25.7, §25.8 | Email thật tới hộp thư thật có đủ 3 phần §19.1; **kiểm chứng riêng với ESP đã chọn: file PNG đính kèm mở/tải được và ảnh thiệp nhúng trong thân thư hiện được trong hộp thư thật (kiểm chứng này làm theo từng ESP, không suy từ tài liệu của nhà cung cấp — ESP không làm được một trong hai thì ghi vào `DECISIONS-LOG.md`, báo người phụ trách và không coi T4 là xong)**; lỗi ESP → FAILED + thử lại được; nhắc lịch không gửi trùng mốc; bản đẩy dữ liệu tới địa chỉ nhận thử trong vòng 5 phút và có log. **Chưa có ESP thật thì dừng ở task này (F.2)** |
| T5 | Lễ tân + LCD: quét camera, tra tay 2 bước, check-in nguyên tử (quét hợp lệ là ghi ngay, không nhập thêm; panel SUCCESS hiện dòng "Đi cùng: n người"), nhãn loại người tham dự để phân luồng, đăng ký tại quầy, bộ dự phòng mất mạng (in theo Sàn + danh sách chỉ-đọc); Realtime + polling dự phòng. Kiểm tra các luồng này bằng trình duyệt thật qua Playwright MCP (§27) trên Staging/Dev, không chỉ đọc code | §7.3–§7.4, §10.1–§10.2, §25.2, §25.6, §25.10, §27 | 2 máy quét đồng thời chỉ 1 SUCCESS; LCD hiện màn chào ≤ 2 giây kèm nhãn loại, không dùng service role key ở trình duyệt; đăng ký tại quầy tạo vé và check-in ngay được; chưa tải ảnh thì LCD không hiện ảnh thật (hiện avatar initials); đã chạy thử quét + tra tay + check-in trong trình duyệt thật và ghi kết quả vào báo cáo task |
| T6 | Admin: Wizard 5 bước + “Chạy thử 1 lượt” (bước 1 chọn loại sự kiện áp bộ cấu hình §25.1), cấu hình trường, loại người tham dự, khung giờ và hạn mức, nhập danh sách mời từ Excel + hàng chờ duyệt, cấu hình nhắc lịch + địa chỉ nhận dữ liệu đẩy ra, brand tenant, chọn mẫu thiệp, soạn landing, Dashboard 3 số, xuất Excel + in danh sách dự phòng, Tích hợp Email 2 mức, cấu hình nhúng form + 2 đoạn mã sao chép cho khách. Hướng thẩm mỹ của Admin theo skill `frontend-design` (§27) như T3; chỉ dùng thêm skill `shadcn` nếu T0 đã khoá Tailwind + shadcn/ui, ngoài trường hợp đó không dựng Admin bằng shadcn/ui | §10.3–§10.5, §18, §19, §25, §26, §27 | Tạo sự kiện mới ≤ 15 phút không sửa code; đổi từng mục cấu hình sau khi chọn preset áp dụng ngay mà không sửa code; mọi màn hình người mua qua rà soát từ cấm §18.2; Admin giữ đơn giản theo §18 — skill không thêm phần trang trí làm Wizard khó dùng |
| T7 | Cứng hoá: phân quyền §11, XSS §12.1, rate limit, audit log, escape dữ liệu người nhập ở mọi bề mặt gồm LCD | §11, §12 | Ma trận quyền test đủ vai trò; test XSS đạt; secret không lộ ở repo/log/response |
| T8 | Nghiệm thu Phase 1 single-tenant trên Staging, rồi cấu hình Production: secret riêng, SPF/DKIM/DMARC, backup Supabase bật. Rà soát giao diện đã có bằng skill `web-design-guidelines` (§27, chỉ rà soát, không sinh giao diện) và kiểm tra lại các luồng chính bằng trình duyệt thật qua Playwright MCP (§27) | §14 bước 8, §15, §23, §24, §27 | Toàn bộ §15 phần Phase 1 PASS, gồm nhóm kiểm tra tải (300 submit đồng thời trong 1 phút; 200 lượt quét/phút duy trì 15 phút), nhóm nhúng form (§26) và nhóm skill (§27), với số liệu p95 ghi trong báo cáo; mục ★ nào FAIL là chưa ship; mọi phát hiện của lần rà soát `web-design-guidelines` thuộc mức chặn ở §15 đã sửa hoặc ghi rõ lý do không sửa vào báo cáo |
| T9 | SaaS Nấc 1: bật `SAAS_ENABLED`, tenant resolution, subdomain, Super Admin, hạn mức gói, thông tin đăng ký gói | §17.4, §17.8–§17.9, §17.11 | §15 nhóm SaaS Nấc 1 PASS, gồm test chéo tenant |
| T10 | SaaS Nấc 2: custom domain qua Vercel Domains API, tab Tên miền riêng copy-paste, job DNS/SSL, email theo domain + fallback | §17.5–§17.7, §18.6–§18.7 | §15 nhóm SaaS Nấc 2 PASS với ít nhất 1 domain thật của đội vận hành |

Không làm T9/T10 trước khi T8 PASS. Không gộp T9+T10 vào một lần làm.

### F.5. File `AGENTS.md` AI phải tạo ở gốc repo (nguyên văn)

```markdown
# AGENTS.md — Luật làm việc cho AI Coding trong repo này
- Nguồn sự thật duy nhất là file SPEC FINAL của dự án. Mâu thuẫn thì spec thắng.
- Stack khoá cứng: Next.js (App Router) + TypeScript trên Vercel; Supabase Postgres
  region Singapore; Drizzle; Supabase Auth; Supabase Storage (avatars, invitations);
  Supabase Realtime cho LCD; hàng đợi jobs + Vercel Cron (trừ khi DECISIONS-LOG ghi Inngest).
- Mọi thay đổi DB là file migration có số thứ tự trong supabase/migrations/, commit vào repo.
  Không sửa DB Production trực tiếp. MCP chỉ nối project Dev, read_only=true khi kiểm tra.
- Mọi query nghiệp vụ phải lọc tenantId lấy từ tenant context ở server. Không tin tenantId từ client.
- Không dùng service role key ở client. Không ghi secret vào log, repo hay chat.
- Cấm: Zalo/Mini App/ZNS/OA/ZCA; mailto: cho gửi thiệp; canvas client làm nguồn render thiệp chính.
- Không rẽ nhánh code theo presetKey của sự kiện (§25.1): preset chỉ chép cấu hình lúc tạo
  sự kiện; logic chạy thật chỉ đọc registrationMode, slotsEnabled,
  companionsEnabled, reminderConfig và các hạn mức. Không tích sẵn ô đồng ý dữ liệu cá nhân.
- Nhúng form (§26): mặc định tắt; chỉ trang trong embedConfig.allowedOrigins mới nhúng được,
  không dùng "*" ở bất kỳ đâu; sự kiện báo về trang của khách chỉ chứa mã sự kiện + loại kết quả,
  không chứa họ tên, SĐT, Email, mã vé hay mã đăng ký.
- Agent Skills (§27): skill của dự án nằm ở .agents/skills/<tên>/SKILL.md trong repo này và
  commit vào Git; AGENTS.md này load mọi lượt, skill chỉ load khi task khớp. Bộ tối thiểu:
  frontend-design (hướng thẩm mỹ chính duy nhất, dùng ở T3/T6) và web-design-guidelines
  (chỉ rà soát giao diện đã có, dùng ở T8). Playwright MCP là MCP server, không phải skill,
  chỉ dùng để kiểm tra bằng trình duyệt thật ở T5/T8. Không cài cả 4 skill chống giao diện
  na ná AI cùng lúc; tối đa chọn thêm 1 skill tuỳ chọn theo §27 và chỉ khi DECISIONS-LOG
  đã ghi quyết định. shadcn chỉ dùng khi T0 đã khoá Tailwind + shadcn/ui trong DECISIONS-LOG.
  Không dùng lệnh chợ plugin của Claude, không cài skill vào ~/.claude/skills hay
  ~/.agents/skills. Skill không thắng spec: branding đã phân giải (§19.3, navy #0A2969)
  và nguyên tắc đơn giản (§18) thắng mọi bảng màu, font và mẫu mặc định của skill;
  skill không được thêm phần trang trí làm form khó dùng và không được đổi luồng §6/§25/§26.
- Làm theo task T0–T10 trong spec, đúng thứ tự. Xong task phải báo: file/migration đã tạo,
  test đã chạy, mục nghiệm thu §15 tương ứng PASS/FAIL.
- Chỗ spec chưa cho giá trị thật (ESP, fromEmail, sự kiện/Sàn đầu tiên) thì để cấu hình/seed,
  không hard-code, không bịa giá trị.
```

### F.6. Lệnh mở đầu copy-paste cho Antigravity (dùng 1 lần khi bắt đầu)

```text
Đọc file SPEC FINAL đính kèm từ phần FINAL (F.1–F.8) tới hết §27.
Chỉ làm Task T0 trước: tạo AGENTS.md theo F.5, .env.example theo §13,
DECISIONS-LOG.md, nối Supabase MCP vào project Dev ở read_only=true theo §20,
cài bộ skill tối thiểu ở §27.2 vào .agents/skills/ trong repo, kiểm tra từng
file .agents/skills/<tên>/SKILL.md tồn tại, commit vào Git,
và báo lại schema Dev đọc được. Chưa code tính năng, chưa tạo bảng ở bước này.
Không hỏi lại các quyết định đã khoá ở F.3. Xong T0 thì dừng và báo theo mẫu ở F.4.
```

Sau T0, mỗi lần giao việc chỉ cần nói: “Làm tiếp Task T{n} theo SPEC FINAL, báo theo mẫu F.4.”

### F.7. Definition of Done toàn dự án

Một bản build chỉ được gọi là xong khi đồng thời: (1) §15 chạy đủ và không còn FAIL ở mục ★ thuộc phạm vi đã bật; (2) email thiệp thật có file đính kèm thật (§19.1); (3) test chéo tenant đạt nếu đã bật SaaS; (4) migration + seed chạy sạch từ DB trống trên Dev và Staging; (5) không còn chuỗi cấm của §2.2 trong code, giao diện, API response và tài liệu người dùng; (6) `DECISIONS-LOG.md` liệt kê đủ mọi mặc định F.3 đã dùng; (7) 3 preset ở §25.1 đều tạo được sự kiện chạy trọn luồng bằng cùng một code (chỉ khác cấu hình), và văn bản đồng ý ở §25.9 đã có xác nhận của pháp chế trong hồ sơ bàn giao. Thiếu một ý là chưa xong, báo rõ ý nào thiếu.

### F.8. Việc người phụ trách phải cấp, AI không tự có được

AI không tự bịa và không tự xin thay: (1) tài khoản/project Supabase Dev + Production; (2) ESP + fromEmail thật + quyền sửa DNS để làm SPF/DKIM/DMARC; (3) tên sự kiện đầu tiên + danh sách Sàn chính thức; (4) domain chính và — khi bật Nấc 2 — một domain thật để test. Thiếu (2) hoặc (3) thì làm tới hết T3 rồi dừng đúng như F.2, không nhảy qua T4/T8.

---

## 0. Cách dùng tài liệu này

1. Đọc §1–§3 trước để hiểu mục tiêu, phạm vi và luồng tổng thể. Nếu triển khai SaaS, đọc thêm §17 trước khi thiết kế DB — `tenant_id` phải có ngay từ migration đầu tiên (§17.3), thêm sau sẽ phải migrate toàn bộ dữ liệu.
2. Triển khai theo thứ tự §14 (thứ tự build) — backend và data model trước, frontend sau. SaaS Nấc 1 (subdomain) và Nấc 2 (custom domain) là bước 9–10 trong §14, làm sau khi lõi Phase 1 đã qua checklist. Landing page, thư viện mẫu thiệp và branding ở §19 làm ở bước 4b và phần Admin tương ứng ở bước 6 trong §14 — không phải giai đoạn rời sau khi ship.
3. Mọi endpoint phải khớp §9 (method, path, request, response, error code). Không tự đổi tên trường. Endpoint domain/tenant nằm ở §9.3 (số 18–22) và §17.7.
4. Mọi quy tắc nghiệp vụ trong §6, §7, §8, §10, §11 là bắt buộc, không phải gợi ý. Quy tắc cách ly tenant trong §17.3 và §12.6, và nguyên tắc UX cho người mua SaaS trong §18, có cùng mức bắt buộc đó — §18 không phải gợi ý về giao diện.
5. Trước khi bàn giao, chạy toàn bộ checklist §15 (gồm cả mục SaaS và mục UX trong §15). Một mục FAIL = chưa xong.
6. Stack Phase 1 đã chốt ở §5 và không mở lại khi triển khai: Vercel + Supabase (Postgres region Singapore, Drizzle, Supabase Auth, Supabase Storage, Supabase Realtime). Trước khi bắt đầu code phải hoàn thành gói chuẩn bị ở §14 bước 0; người phụ trách code bằng Antigravity làm theo §20 (MCP nối vào project Dev ở chế độ chỉ đọc; Production chỉ qua migration đã duyệt).
7. Dữ liệu mẫu trong wireframe (tên sự kiện, tên sale mẫu, số liệu) **không** được hard-code vào production. Production bắt đầu với database rỗng + seed chỉ gồm vai trò hệ thống, tài khoản Super Admin đầu tiên và tenant mặc định do biến môi trường tạo (§17.3, §13).
8. Mọi màn hình dành cho người mua / người tổ chức sự kiện (Admin của tenant, Wizard, tab Domain, Tích hợp Email ở mức người mua) phải tuân §18 trước khi tuân bất kỳ mockup nào: nếu mockup bắt người mua nhập trường kỹ thuật mà §18 yêu cầu hệ thống tự làm hoặc chỉ copy-paste, mockup sai và phải sửa.
9. Trước khi thiết kế form, sức chứa, lễ tân hay email nhắc, đọc §25: loại sự kiện chỉ là bộ cấu hình mặc định chép vào sự kiện lúc tạo (§25.1) — không có 3 nhánh code cho 3 loại sự kiện. Mọi kiểm tra sức chứa, duyệt, khung giờ và nhắc lịch đều đọc cấu hình của chính sự kiện đó.
10. Trước khi thiết kế DB, render thiệp, landing hay email, đọc §19: mẫu thiệp lấy từ thư viện hệ thống (§19.2), branding phân giải theo thứ tự ghi đè sự kiện → brand của tenant → mặc định hệ thống (§19.3), và landing page là bề mặt công khai chính của sự kiện (§19.4). Không hard-code màu/logo/mẫu thiệp cho từng sự kiện trong code.
11. Trước khi làm bề mặt công khai nào ngoài landing của hệ thống, đọc §26: form còn có một bản nhúng gọn để đặt vào trang web có sẵn của khách. Bản nhúng dùng cùng form, cùng API đăng ký và cùng mọi kiểm tra như landing — nó chỉ khác cách trình bày và cách được phép xuất hiện trong trang của người khác, không phải một luồng đăng ký thứ hai.
12. Skill cho AI Coding chỉ là công cụ hỗ trợ có thứ hạng dưới spec này (§27): chỉ dùng bộ skill đã chốt ở §27, cài trong repo ở `.agents/skills/`. Khi hướng dẫn của một skill mâu thuẫn với spec này — về màu, logo, font, bố cục làm form khó dùng, hay về luồng nghiệp vụ — spec này thắng và skill phải nhường, không cần hỏi lại.

## 1. Mục tiêu & bối cảnh

Hệ thống cho phép sale đăng ký tham dự sự kiện qua một link website duy nhất, nhận thiệp mời cá nhân hoá (có ảnh đại diện + QR check-in), tải thiệp về máy hoặc nhận qua Email, và check-in tại quầy bằng QR. Admin tự tạo và cấu hình sự kiện mới trong khoảng 15 phút qua wizard 5 bước mà không cần sửa code.

Vấn đề cần giải quyết:

- Bỏ đăng ký thủ công qua tin nhắn / Sheet rời — dễ trùng, dễ sót, không có QR.
- Bỏ phụ thuộc vào Zalo (Mini App / ZNS / OA): duyệt chậm, xin quyền phức tạp, sửa lỗi phải chờ duyệt lại. Email + link web chạy được trên mọi thiết bị, sửa và deploy ngay.
- Check-in tại quầy phải nhanh (< 3 giây / người), chống check-in trùng, và màn LCD chào mừng phải hiện ảnh sale lớn, trang trọng ở chính giữa.

Khi triển khai dạng SaaS (§17), người mua điển hình là Trưởng phòng Marketing / người tổ chức sự kiện của tenant — không rành kỹ thuật, không có IT riêng túc trực. Họ mua cảm giác “tự làm được, không cần gọi IT”, không mua công nghệ. Mọi quyết định UX cho nhóm này tuân §18: họ chỉ quyết định nội dung (tên sự kiện, ngày, địa điểm, logo, trường đăng ký, mẫu thiệp), còn lại hệ thống tự làm.

Đối tượng người dùng:

| Nhóm | Thiết bị chính | Đặc điểm |
|---|---|---|
| Sale / đại lý (người đăng ký) | Điện thoại di động | Không có tài khoản, không mật khẩu, thao tác ít nhất có thể |
| Lễ tân | Điện thoại / tablet / laptop có camera tại quầy | Quét liên tục nhiều người, cần phản hồi tức thì |
| BTC / Quản lý sự kiện | Laptop | Tạo sự kiện, xem danh sách, xuất Excel |
| Admin (của tenant) | Laptop | Toàn quyền trong tenant của mình, cấu hình tích hợp Email của tenant |
| Xem báo cáo | Laptop | Chỉ xem + xuất Excel |
| Super Admin (chỉ khi bật SaaS, §17) | Laptop | Quản lý tenant trên toàn hệ thống; không thuộc tenant nào; chỉ có khi triển khai multi-tenant |

## 2. Phạm vi

### 2.1. Trong phạm vi Phase 1 (MUST)

- **Landing page công khai cho từng sự kiện (§19.4):** trang giới thiệu đầy đủ của sự kiện (hero + đếm ngược + giới thiệu/agenda + địa điểm/bản đồ + form đăng ký nhúng + footer), chỉnh bằng form không cần code, thẻ SEO/OG tự sinh từ nội dung landing. Quy tắc địa chỉ ở §19.4.1.
- **Nhúng form vào trang web có sẵn của khách (§26):** khi khách không dùng landing của hệ thống mà đã có trang riêng, form đăng ký của sự kiện đặt được vào trang đó bằng đoạn mã khung hoặc đoạn mã 1 dòng. Mỗi sự kiện có công tắc cho phép nhúng (mặc định tắt) và danh sách các trang được phép nhúng; giao diện bản nhúng gọn (chỉ form + màn thành công, nền trong suốt), tự co giãn chiều cao và báo một sự kiện không chứa dữ liệu cá nhân về trang của khách để khách đo chuyển đổi.
- Trang đăng ký công khai theo từng sự kiện: `/e/[eventSlug]` — ở chế độ domain sự kiện, đây đồng thời là landing page; form đăng ký là một section nhúng trên landing (§6, §19.4).
- Form cấu hình động theo sự kiện (bật/tắt/bắt buộc/thứ tự trường).
- Upload ảnh đại diện (tuỳ chọn) + ảnh mặc định dạng initials khi không upload.
- Tạo mã vé + QR ký số, dùng 1 lần, có thời hạn.
- **Thư viện mẫu thiệp mời (§19.2):** hệ thống seed sẵn các mẫu thiệp khác nhau về bố cục/màu/font/vị trí; sự kiện chọn 1 mẫu (`invitationConfig.templateId`), nội dung bắt buộc không đổi theo §8.2. Phase 1 chỉ dùng mẫu hệ thống — tenant không tự tạo mẫu riêng (§19.2).
- **Branding 2 tầng (§19.3):** cấu hình brand của tenant (logo, màu chính/phụ, font) + ghi đè tuỳ chọn theo từng sự kiện; áp dụng đồng bộ cho landing, form, thiệp, email và màn hình chào.
- **Email thiệp mời kèm file thật (§19.1, §8.4):** email gồm phần chữ + **file PNG thiệp đính kèm thật** + ảnh thiệp xem trước inline trong thân email. Chỉ gửi link là chưa đạt.
- Trang thiệp: `/t/[ticketCode]` — xem thiệp, tải PNG, gửi lại qua Email.
- Gửi Email thiệp mời + Email nhắc lịch qua SMTP/ESP cấu hình ở Admin.
- Trang lễ tân quét QR bằng camera + tra cứu tay bằng mã vé / SĐT.
- Trang LCD chào mừng realtime: `/lcd/[eventId]`.
- Admin console: Dashboard, Sự kiện, Wizard 5 bước, Cấu hình trường, Đăng ký, Phân quyền, Tích hợp Email, Thiết lập.
- Xuất Excel danh sách đăng ký / check-in.
- **Loại sự kiện theo bộ cấu hình mặc định (§25.1):** sự kiện có một trường loại, chọn 1 trong 3 bộ cấu hình đặt sẵn (kiểu đăng ký, danh sách mời, khung giờ, người đi cùng, nhắc lịch, trường form). Admin chỉnh từng mục sau khi chọn. Một đường code duy nhất đọc cấu hình — không có nhánh riêng cho từng loại.
- **Loại người tham dự (§25.2):** Sale, Khách, VIP, Nhân sự, Đối tác — mỗi loại có nhãn, màu và hạn mức riêng; nhãn + màu hiện ở lễ tân và LCD để phân luồng.
- **Danh sách mời từ Excel + duyệt đăng ký (§25.4):** nhập danh sách mời bằng file Excel theo mẫu; sự kiện chọn 1 trong 3 chế độ của `registrationMode`: đăng ký mở, phải duyệt mới phát vé, hoặc chỉ người có trong danh sách mời mới đăng ký được.
- **Khung giờ nhẹ (§25.3):** sự kiện bật được khung giờ; mỗi khung giờ có sức chứa riêng và mỗi đăng ký thuộc đúng 1 khung giờ khi đã bật.
- **Sức chứa theo Sàn, theo loại người tham dự, theo khung giờ (§25.5)** — ngoài sức chứa toàn sự kiện.
- **Đăng ký tại quầy (§25.6):** lễ tân đăng ký cho khách đến thẳng bằng chính form đăng ký, bỏ kiểm tra hạn đăng ký cho vai trò lễ tân, tạo vé và check-in ngay.
- **Người đi cùng theo số dự kiến (§25.6):** đăng ký khai số dự kiến (tính vào sức chứa khung giờ, in trên thiệp/email); khi check-in hệ thống tự tính tổng số người dự kiến đã đến `= 1 + plannedGuestCount` — lễ tân không nhập số người thực vào ở luồng quét.
- **Nhắc lịch tự động (§25.7):** theo cấu hình của sự kiện (mặc định của mẫu tham quan nhà mẫu: trước 1 ngày và trước 3 giờ), ngoài cách Admin bấm gửi.
- **Đẩy dữ liệu đăng ký ra ngoài tự động (§25.8):** tới 1 địa chỉ nhận cấu hình được (bảng tính hoặc hệ thống bán hàng có đầu nhận), thử lần đầu trong vòng 5 phút, có ký, thử lại và log.
- **Ô đồng ý xử lý dữ liệu cá nhân trên form (§25.9):** 1 ô duy nhất (đồng ý với Chính sách quyền riêng tư), không tích sẵn, ghi lại kiểm chứng được; ảnh trên màn LCD hiện chỉ khi người dự đã tải ảnh lên.
- **Dự phòng mất mạng ở Phase 1 (§25.10):** tải/in sẵn danh sách theo Sàn trước sự kiện, danh sách chỉ-đọc trên máy lễ tân, hướng dẫn 4G dự phòng và đối soát giấy sau khi có mạng.
- Phân quyền 4 vai trò trong tenant (§11) + vai trò Super Admin khi bật SaaS (§17, §11).
- **Nguyên tắc UX cho người mua SaaS (§18) — áp dụng cho mọi màn hình người mua, kể cả khi chạy single-tenant:** ngôn ngữ không kỹ thuật, mặc định hệ thống tự làm, test đầu-cuối gộp thành 1 nút “Chạy thử 1 lượt”, kỹ thuật chỉ lộ ở custom domain / xác thực domain email dưới dạng copy-paste.
- **Mở rộng SaaS (§17) — làm theo thứ tự §14 bước 9–10, không chặn ship Phase 1:** multi-tenant (Tổ chức → Sự kiện → Đăng ký, 1 codebase + 1 DB, lọc bằng `tenant_id` + RLS); Nấc 1 subdomain tự động `*.checkin.picity.vn` cho từng sự kiện; Nấc 2 custom domain thật cho từng sự kiện (tính năng cao cấp). Chi tiết đầy đủ ở §17; các mục dưới đây trong §2.1 chỉ là tóm tắt phạm vi.

### 2.2. Ngoài phạm vi Phase 1 (MUST NOT — không làm, không để placeholder)

- Zalo Mini App, Zalo OA, ZNS, ZCA, Zalo App ID / Mini App ID / OA ID dưới mọi hình thức.
- Native mobile app (iOS/Android).
- Thanh toán, bán vé thu tiền.
- OTP qua SMS/Email cho người đăng ký (đăng ký không cần tài khoản — xem §6.4 về chống spam thay thế).
- Face recognition.
- Đa ngôn ngữ (chỉ tiếng Việt ở Phase 1).
- Tích hợp CRM ngoài 2 chiều / đồng bộ 2 chiều. Phase 1 chỉ đẩy dữ liệu ra 1 chiều tới 1 địa chỉ nhận cấu hình được (§25.8), cộng xuất Excel.
- Ghế / sơ đồ chỗ ngồi; phiên con / nhiều track agenda / chọn phiên trong agenda. Khung giờ nhẹ ở §25.3 **không** phải phiên con: khung giờ chỉ chia sức chứa và giờ đến, không có nội dung/agenda riêng.
- Mở nhúng form cho mọi trang web: danh sách trang được phép nhúng để trống, dùng ký tự thay thế tất cả, hoặc gửi dữ liệu cá nhân qua sự kiện báo về trang nhúng — đều bị cấm ở §26, không phải tính năng tuỳ chọn.
- Quét tại nhiều điểm vào đồng thời cho cùng 1 sự kiện (nhiều cửa vào phối hợp realtime) — hoãn Phase 2.
- Quét offline: quét QR và ghi check-in khi không có mạng rồi đồng bộ sau — hoãn Phase 2 (§25.10). Phase 1 mất mạng xử lý bằng danh sách in sẵn + đối soát giấy.
- Thu tiền / billing tự động cho tenant SaaS (gói cước, thanh toán online) — ngoài phạm vi Phase 1; giới hạn gói ở §17.9 chỉ là kiểm tra hạn mức ở server, việc thu tiền làm thủ công ngoài hệ thống cho tới khi có spec billing riêng.
- Tách database riêng cho từng tenant — **không làm**; mô hình bắt buộc là 1 DB chung + `tenant_id` + RLS (§17.2).

Nếu Claude Code thấy tính năng ngoài phạm vi trong code mẫu/wireframe cũ: **xoá, không giữ lại dưới dạng tính năng ẩn.**

## 3. Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Sự kiện (Event) | Một buổi sự kiện có ngày giờ, địa điểm, sức chứa, cấu hình form riêng |
| Sàn / Đại lý (Agency) | Đơn vị phân phối mà sale thuộc về; danh sách do Admin quản lý theo từng sự kiện |
| Đăng ký (Registration) | Một người đăng ký tham dự một sự kiện; gắn với đúng 1 vé |
| Vé / Mã vé (Ticket / Ticket code) | Mã định danh duy nhất của đăng ký, ví dụ `PCT-8K2F9A`; là khoá tra cứu công khai duy nhất |
| Thiệp (Invitation) | Ảnh PNG cá nhân hoá gồm ảnh đại diện, tên, sự kiện, mã vé, QR |
| Check-in | Hành động lễ tân quét QR hợp lệ lần đầu, ghi `checkedInAt` |
| LCD | Trang web toàn màn hình hiển thị tại quầy, tự cập nhật khi có check-in mới |
| ESP | Email Service Provider (dịch vụ gửi email qua SMTP hoặc API) |
| SPF / DKIM / DMARC | Bản ghi DNS xác thực tên miền gửi email, chống giả mạo và vào thư rác; cả ba phải đạt và DMARC phải khớp (aligned) với tên miền của địa chỉ gửi thì tên miền gửi mới được coi là đã xác thực |
| Wizard | Luồng 5 bước trong Admin để tạo / nhân bản sự kiện (§10.3) |
| Tenant / Tổ chức (§17) | Một đơn vị khách hàng của hệ thống SaaS (ví dụ PI Group). Tenant → Sự kiện → Đăng ký. Mọi dữ liệu nghiệp vụ thuộc đúng 1 tenant |
| Super Admin (§17) | Vai trò toàn hệ thống, quản lý tenant; không phải Admin của tenant nào |
| Subdomain sự kiện (§17) | Địa chỉ tự động dạng `<eventSlug>.checkin.picity.vn` — Nấc 1, có ngay khi sự kiện được tạo |
| Custom domain (§17) | Tên miền riêng của sự kiện do chủ domain sở hữu, ví dụ `dangky.skyzen.vn` — Nấc 2, phải xác minh DNS + cấp SSL |
| Host header / Tenant resolution (§17) | Cơ chế đọc `Host` của request để xác định tenant + sự kiện trước khi render / xử lý API |
| RLS | Row Level Security của PostgreSQL — chính sách ở tầng DB chặn truy vấn chéo tenant |
| Landing page (§19) | Trang giới thiệu công khai của 1 sự kiện tại domain hiệu lực của sự kiện đó: hero, đếm ngược, giới thiệu/agenda, địa điểm/bản đồ, form đăng ký nhúng và footer |
| Bản nhúng / Trang nhúng (§26) | Bản gọn của form đăng ký tại địa chỉ riêng `/e/[eventSlug]/embed`, chỉ gồm form và màn thành công, được đặt trong một khung trên trang web khác |
| Trang chủ nhúng / Trang của khách (§26) | Trang web có sẵn của khách (ví dụ trang trên `skyzen.vn`) chứa khung bản nhúng; đây là trang của khách, không phải trang của hệ thống |
| Danh sách trang được phép nhúng (§26) | Danh sách địa chỉ gốc (giao thức + tên miền, ví dụ `https://skyzen.vn`) mà sự kiện cho phép đặt khung bản nhúng; ngoài danh sách này không trang nào nhúng được |
| Mẫu thiệp / Thư viện mẫu (§19) | Một bố cục thiệp do hệ thống seed sẵn (bố cục, màu nền, font, vị trí ảnh/QR) mà sự kiện chọn để render mọi thiệp của sự kiện đó; nội dung cá nhân hoá vẫn theo §8.2 |
| Brand / Branding (§19) | Bộ nhận diện gồm logo, màu chính, màu phụ và font. Tầng Tenant là mặc định cho mọi sự kiện của tenant; tầng Sự kiện là ghi đè tuỳ chọn của 1 sự kiện |
| Branding đã phân giải (Resolved branding) | Kết quả áp dụng thứ tự: ghi đè của sự kiện → brand của tenant → mặc định hệ thống; đây là bộ giá trị duy nhất mà landing, form, thiệp, email và LCD được dùng |
| Loại sự kiện / Bộ cấu hình mặc định (Preset) (§25.1) | Một trong 3 bộ cấu hình đặt sẵn (`LE_MO_BAN`, `THAM_QUAN_NHA_MAU`, `SU_KIEN_MO`) được chép vào cấu hình của sự kiện khi tạo; sau đó sự kiện chạy theo cấu hình của chính nó, không theo preset nữa |
| Loại người tham dự (§25.2) | Phân loại của người dự (Sale, Khách, VIP, Nhân sự, Đối tác) có nhãn, màu, hạn mức và ghi chú phân luồng riêng |
| Khung giờ (§25.3) | Một khoảng giờ đến trong sự kiện (ví dụ 09:00–10:30) có sức chứa riêng; không có nội dung riêng |
| Danh sách mời (§25.4) | Danh sách người được mời, nhập từ Excel, dùng để đối chiếu khi đăng ký ở sự kiện ở chế độ `INVITE_ONLY` |
| Chờ duyệt (§25.4) | Trạng thái đăng ký đã nộp nhưng chưa được duyệt; chưa có vé, chưa có QR, chưa tính là khách mời chính thức |
| Đăng ký tại quầy (§25.6) | Đăng ký do lễ tân tạo tại quầy cho khách đến thẳng, dùng cùng form và cùng dữ liệu như đăng ký công khai |
| Người đi cùng — dự kiến (§25.6) | Số người đi cùng khai khi đăng ký (dự kiến, tính vào sức chứa khung giờ, in trên thiệp/email); khi check-in hệ thống tự tính tổng số người dự kiến đã đến `= 1 + plannedGuestCount` — không thu thập số người thực vào ở luồng quét |
| Đẩy dữ liệu ra (§25.8) | Việc hệ thống tự gửi dữ liệu đăng ký/check-in tới 1 địa chỉ nhận ngoài hệ thống do Admin cấu hình |
| Đồng ý xử lý dữ liệu cá nhân (§25.9) | Lựa chọn đồng ý của người đăng ký với Chính sách quyền riêng tư, ghi lại kèm phiên bản văn bản và thời gian để kiểm chứng |

## 4. Luồng người dùng end-to-end

### 4.1. Luồng chính (happy path)

> **Khi bật SaaS (§17):** luồng dưới đây không đổi; chỉ khác ở bước đầu — request tới bất kỳ domain nào cũng qua tenant resolution theo Host header (§17.5) để xác định tenant + sự kiện trước, và link đăng ký / payload QR / địa chỉ gửi email dùng domain đã phân giải của sự kiện đó (§17.6) thay vì một `APP_BASE_URL` duy nhất. Ở chế độ single-tenant, `APP_BASE_URL` chính là domain duy nhất đó.

```text
Admin của tenant đặt branding cấp tenant 1 lần (§19.3, API #23) — các sự kiện sau tự kế thừa
Admin tạo sự kiện bằng Wizard (§10.3): chọn mẫu thiệp (§19.2), ghi đè brand nếu cần (§19.3),
  soạn nội dung landing bằng form (§19.4) → qua “Chạy thử 1 lượt” → trạng thái sự kiện = OPEN
  → Landing page công khai tại domain hiệu lực của sự kiện (§19.4.1):
     https://<domain>/e/[eventSlug]
     (<domain> = APP_BASE_URL ở single-tenant; = subdomain / custom domain của sự kiện khi bật SaaS — §17.6;
      trên subdomain/custom domain, landing cũng mở được ở gốc / của domain đó — §19.4.1)
Khách không dùng landing của hệ thống: Admin bật nhúng + thêm trang của khách vào danh sách
  được phép (§26) → khách dán 1 trong 2 đoạn mã hệ thống cấp vào trang có sẵn của họ →
  form hiện ngay trong trang đó ở bản nhúng gọn; mọi bước đăng ký dưới đây giữ nguyên,
  và khi đăng ký xong trang của khách nhận một sự kiện không chứa dữ liệu cá nhân (§26.6)
Sale mở landing → đọc giới thiệu / agenda / địa điểm → điền form nhúng ngay trên landing (§6):
  chọn loại người tham dự được phép tự chọn, chọn khung giờ (khi sự kiện bật, §25.3),
  khai số người đi cùng dự kiến (khi bật, §25.6), tick ô đồng ý dữ liệu cá nhân (§25.9) → submit
  → Server validate → kiểm tra trùng SĐT → đối chiếu danh sách mời (khi sự kiện ở chế độ `INVITE_ONLY`, §25.4)
  → kiểm tra sức chứa 4 lớp (§25.5) → tạo Registration
  → Nếu sự kiện ở chế độ phải duyệt (§25.4): Registration = chờ duyệt, CHƯA có vé/QR;
    BTC duyệt → mới sinh Ticket + thiệp + email; từ chối → đóng đăng ký, không phát vé
  → Nếu không phải duyệt: sinh Ticket + thiệp PNG + QR (§7, §8) ngay
  → Hệ thống đẩy dữ liệu đăng ký tới địa chỉ nhận đã cấu hình (khi bật, §25.8)
  → Màn hình thành công hiện thiệp ngay + 2 nút: [Tải thiệp về] [Gửi qua Email]
Sale tải PNG về máy HOẶC nhận Email gồm phần chữ + file thiệp PNG đính kèm thật + ảnh xem trước inline (§8, §19.1)
Trước sự kiện: hệ thống gửi Email nhắc lịch — Admin bấm gửi, hoặc job tự động theo mốc
  đã cấu hình của sự kiện, ví dụ trước 1 ngày và trước 3 giờ (§8.4, §25.7)
Ngày sự kiện: sale đến quầy → đưa QR (trên PNG đã tải / mở link thiệp trên điện thoại)
  Khách đến thẳng chưa đăng ký: lễ tân dùng “Đăng ký tại quầy” (§25.6) tạo vé ngay tại quầy rồi check-in
Lễ tân quét QR (§9.4, §10.1) → server kiểm tra ký số + trạng thái + hạn
  → Hợp lệ lần đầu: ghi check-in ngay (không bắt lễ tân nhập gì thêm), hệ thống tự tính `checkedInPartySize = 1 + plannedGuestCount` → trả SUCCESS, panel hiện dòng "Đi cùng: n người" khi có người đi cùng dự kiến
  → Lễ tân thấy màn xanh + tên sale + nhãn màu loại người tham dự (§25.2) để phân luồng;
    LCD chuyển sang màn chào (§10.2) trong ≤ 2 giây, kèm nhãn loại; ảnh chỉ hiện khi
    người dự đã tải ảnh đại diện lên (§25.9)
  → LCD giữ màn chào theo cấu hình (mặc định 10 giây) → quay về màn chờ
Sau sự kiện: BTC xuất Excel, xem Dashboard (§10.4)
```

### 4.2. Sơ đồ trạng thái

Trạng thái đăng ký (`Registration.status`):

```text
(khi sự kiện phải duyệt, §25.4)
PENDING_APPROVAL ──BTC duyệt──► REGISTERED   (lúc này mới sinh vé + QR + thiệp + email)
PENDING_APPROVAL ──BTC từ chối► REJECTED     (trạng thái cuối, không có vé, giải phóng sức chứa đã giữ)

REGISTERED ──quét QR hợp lệ──► CHECKED_IN   (trạng thái cuối, không quay lại)
REGISTERED ──Admin huỷ───────► CANCELLED    (QR bị thu hồi, quét sẽ báo INVALID)
REGISTERED ──hết hạn vé──────► EXPIRED      (tự động theo ticketExpiresAt, quét báo EXPIRED)
```

Đăng ký chờ duyệt giữ chỗ tạm trong các lớp sức chứa (§25.5) cho tới khi được duyệt, bị từ chối, hoặc sự kiện kết thúc; bị từ chối/huỷ thì chỗ giữ được giải phóng ngay.

Trạng thái sự kiện (`Event.status`): `DRAFT → OPEN → CLOSED → ARCHIVED`, cộng 2 trạng thái kết thúc đặc biệt: `CANCELLED` (sự kiện bị hủy — vé đã phát vô hiệu, đăng ký chuyển CANCELLED, không mở lại được) và `DELETED` (xóa mềm bởi Super Admin — ẩn khỏi Tenant Portal, vé vô hiệu, đăng ký chuyển CANCELLED, khôi phục được trong 30 ngày, xem §10.8 nhóm 10). Chỉ `OPEN` mới nhận đăng ký mới. `CLOSED` vẫn cho check-in nếu lễ tân đang mở phiên quét trong ngày sự kiện (xem §6.6). `CANCELLED`/`DELETED` là trạng thái cuối — không chuyển ngược lại DRAFT/OPEN (trừ khôi phục `DELETED` trong 30 ngày về trạng thái trước khi xóa).

### 4.3. Luồng phụ bắt buộc phải có

- Sale mất thiệp: mở lại link thiệp từ Email, hoặc lễ tân tra tay bằng SĐT → hiện mã vé → check-in tay (§10.1).
- Sale đăng ký trùng SĐT: không tạo vé mới, hướng dẫn xem §6.5.
- Sale nhập sai Email: vẫn đăng ký thành công (Email chỉ để gửi thiệp), có nút sửa Email + gửi lại trên trang thiệp sau khi xác thực bằng mã vé + SĐT.
- Mất mạng tại quầy: lễ tân **không** dùng tra cứu tay trên hệ thống (tra cứu tay cần mạng). Lễ tân tra bằng SĐT / họ tên trên **danh sách in sẵn theo Sàn** (§25.10, đã in và đã tải bản chỉ-đọc về máy lễ tân trước giờ mở quầy), đánh dấu giấy ở cột đánh dấu trên bản in, khách vẫn vào; chuẩn bị sẵn 4G dự phòng không dùng chung wifi hội trường để khôi phục kết nối. Có mạng lại thì lễ tân/Admin check-in bổ sung theo danh sách giấy đó (Admin có nút "Check-in hộ" trong chi tiết đăng ký, ghi rõ là đối soát sau mất mạng). Không có quét offline ghi check-in ở Phase 1 (§2.2).

## 5. Kiến trúc & tech stack — ĐÃ CHỐT: Vercel + Supabase

Stack này đã chốt: dev **không** tự thay nhà cung cấp database, auth, storage, realtime hay nền tảng deploy. Muốn đổi phải lên bản spec mới. Lý do chốt: chỉ còn 2 nơi để quản lý (Vercel Dashboard cho web/domain/biến môi trường, Supabase Dashboard cho dữ liệu/auth/file), deploy tự động từ GitHub, và mọi dịch vụ Supabase dùng chung 1 project nên cấu hình, backup và nâng cấp đi theo 1 chỗ.

| Lớp | Đề xuất | Ràng buộc bắt buộc |
|---|---|---|
| Frontend + API | **Next.js (App Router) + TypeScript, deploy trên Vercel (chốt)** — 1 project, nối GitHub, push là tự deploy, có bản xem trước cho từng lần sửa | SSR cho trang đăng ký/thiệp/LCD; không để secret ở client; region của Vercel Function phải đặt gần Supabase (Singapore — xem rủi ro §5) |
| Database | **Supabase Postgres (chốt)** — 1 project Supabase, **region Singapore**; tách 3 project Dev / Staging / Production khi đưa vào vận hành thật (§14 bước 0) | Quan hệ theo §9.1; mọi thay đổi qua migration có số thứ tự, commit vào repo, chạy bằng Supabase CLI (`supabase db push`) — không sửa DB trực tiếp trên Dashboard rồi bỏ qua; unique constraint ở DB, không chỉ ở code |
| ORM | **Drizzle (chốt — không dùng Prisma cho dự án này)** | Lý do: nhẹ trên Vercel serverless và không vướng connection pooling kiểu Prisma khi đi qua Supabase Pooler. Schema Drizzle + file migration SQL là nguồn thật của DB; xem thêm khớp nối Auth/RLS ở §5 |
| Lưu ảnh | **Supabase Storage (chốt)** — đúng 2 bucket: `avatars` (ảnh đại diện) và `invitations` (thiệp PNG); ảnh bìa/branding để trong `avatars` theo tiền tố thư mục của tenant (§17.3) | Ảnh không lưu dạng base64 trong DB. Bucket để private; file phục vụ qua URL ký có hạn hoặc qua route có kiểm tra tenant — URL ký hết hạn phải được làm mới ở trang thiệp/email, không đưa URL ký ngắn hạn vào email làm link bền vững (§5) |
| QR | Thư viện `qrcode` (server-side) | QR render ở server khi tạo thiệp; trang thiệp cũng render QR từ payload §7 |
| Mẫu thiệp & branding (§19) | Cùng engine render thiệp ở §8.2 (HTML/CSS → ảnh) + cấu hình `invitation_templates.layout` / `tenants.brandConfig` / `events.brandOverride` | Không dựng engine render riêng cho từng mẫu; mẫu chỉ là dữ liệu bố cục/màu/font. Branding đã phân giải được tính ở server và truyền xuống mọi bề mặt, không để mỗi bề mặt tự suy ra màu/logo |
| Landing page (§19) | Cùng Next.js app, SSR trên domain hiệu lực (§17.6) | Landing và form dùng chung route `/e/[eventSlug]`; nội dung landing là dữ liệu `events.landingConfig`, không phải trang tĩnh/code riêng cho từng sự kiện |
| Bản nhúng form (§26) | Cùng Next.js app: route riêng `/e/[eventSlug]/embed` + tệp đoạn mã 1 dòng phục vụ tại `/embed.js` trên domain hiệu lực | Bản nhúng dùng cùng component form, cùng API #1/#2 và cùng kiểm tra ở server như landing; chỉ route bản nhúng mới được đặt trong khung của trang khác, và chỉ khi sự kiện đã bật nhúng + trang đó nằm trong danh sách được phép (§26.3). Không mở quyền truy cập chéo tên miền (CORS) cho API đăng ký vì form chạy bên trong khung cùng nguồn với trang nhúng |
| Quét QR (lễ tân) | `html5-qrcode` hoặc BarcodeDetector API + fallback | Chạy trên trình duyệt di động phổ biến; xin quyền camera qua HTTPS |
| Email | ESP qua SMTP/API (Nodemailer / Resend / SendGrid / Amazon SES) — ESP cụ thể vẫn cấu hình ở Admin (§10.5), không hard-code | Cấu hình qua Admin (§10.5), credential mã hoá khi lưu, hỗ trợ file đính kèm PNG. Gửi email và render thiệp **không** chạy đồng bộ trong request đăng ký — đi qua hàng đợi ở dòng dưới |
| Realtime LCD | **Supabase Realtime (chốt làm cơ chế chính)** — lễ tân quét xong, sự kiện check-in được đẩy về LCD qua Realtime | LCD cập nhật ≤ 2 giây sau check-in. **Khớp nối bắt buộc:** LCD đăng nhập bằng LCD token (§10.2), không phải tài khoản Supabase Auth — vì vậy Realtime phải chạy qua kênh công khai đã uỷ quyền bằng token ở server, hoặc qua route phát sự kiện của app có kiểm tra LCD token; không cấp khoá service role cho trình duyệt LCD. Polling `GET /api/lcd/[eventId]/state` (§9.3 #8) giữ làm đường dự phòng khi Realtime mất kết nối |
| Auth Admin | **Supabase Auth (chốt)** — email + mật khẩu do Supabase Auth quản lý (không tự lưu `passwordHash`); session qua Supabase Auth | **Khớp nối bắt buộc:** danh tính lấy từ Supabase Auth; vai trò + `tenantId` + gán sự kiện vẫn lấy từ bảng `users`/`event_assignments` ở §9.1 (bảng `users` liên kết với tài khoản Supabase Auth qua `authUserId`, cột `passwordHash` không còn dùng). Phân quyền vẫn kiểm tra ở server mọi request theo §11 — Supabase Auth chỉ trả lời “đây là ai”, không thay ma trận quyền §11 |
| Xuất Excel | `exceljs` (server-side) | File `.xlsx`, tiếng Việt không lỗi font, xem §10.4 |
| Tenant resolution (SaaS, §17) | Next.js Middleware (`middleware.ts`) đọc Host header → tra `event_domains` / subdomain → gắn `tenantId` + `eventId` vào request context | Chạy trước mọi route public + API; không tin `tenantId` do client gửi lên (§17.5) |
| Khung giờ, duyệt, danh sách mời (§25) | Cùng Postgres + Drizzle; nhập Excel bằng `exceljs` ở server qua hàng đợi khi file lớn | Không có service riêng cho từng loại sự kiện: preset chỉ là dữ liệu cấu hình (§25.1). Kiểm tra sức chứa đa lớp và giữ chỗ chờ duyệt phải nguyên tử trong cùng transaction với tạo đăng ký (§25.5) |
| Nhắc lịch tự động + đẩy dữ liệu ra (§25.7, §25.8) | Cùng hàng đợi việc nặng ở dòng dưới (job nhắc theo mốc + job đẩy dữ liệu có thử lại) | Không thêm nhà cung cấp riêng ở Phase 1. Địa chỉ nhận dữ liệu đẩy ra là URL HTTPS do Admin cấu hình; hệ thống không giữ tài khoản Google / CRM của tenant |
| Hàng đợi việc nặng (mới, bắt buộc) | **Inngest, hoặc bảng `jobs` trong Supabase Postgres + Vercel Cron chạy worker (chốt 1 trong 2 ở bước 0 §14; mặc định tạm dùng: bảng `jobs` + Cron vì không thêm nhà cung cấp mới)** | Render thiệp PNG 1080×1350, gửi email thiệp/nhắc lịch hàng loạt và tạo lại thiệp khi đổi mẫu **bắt buộc** đi qua hàng đợi: API đăng ký chỉ ghi đăng ký + tạo việc rồi trả kết quả. Trạng thái việc bám `email_logs` (§8.4) và có thử lại khi lỗi; không để các việc này chạy trong request đăng ký vì giới hạn thời gian của Vercel Function  |
| Domain & SSL (SaaS Nấc 2, §17) | **Vercel Domains API** — vì app đã deploy trên Vercel; không dùng Cloudflare for SaaS cho dự án này | Cấp/gia hạn SSL tự động; hệ thống không tự ký chứng chỉ thủ công; trạng thái domain lấy từ Vercel, không tự suy đoán. Giới hạn số domain của gói Vercel phải được kiểm tra ở bước 0 (§14, §5) — chạm giới hạn thì custom domain là việc phải nâng gói Vercel, không phải lỗi code |

Cấu trúc thư mục gợi ý (Next.js):

```text
app/
  e/[eventSlug]/page.tsx          # form đăng ký công khai
  e/[eventSlug]/embed/page.tsx    # bản nhúng gọn cho trang của khách (§26)
  t/[ticketCode]/page.tsx         # trang thiệp
  checkin/[eventId]/page.tsx      # trang lễ tân (cần đăng nhập, vai trò Lễ tân+)
  lcd/[eventId]/page.tsx          # trang LCD (token riêng, chỉ đọc)
  admin/                          # console (cần đăng nhập)
  super/                          # Super Admin Console (§10.8)
  api/                            # route handlers theo §9.3
public/
  embed.js                        # đoạn mã 1 dòng: tự tạo khung + tự co giãn chiều cao (§26.2)
lib/
  ticket.ts                       # sinh mã vé, ký HMAC, tạo QR + thiệp
  email.ts                        # gửi email qua cấu hình ESP
  permissions.ts                  # ma trận quyền §11
  tenant.ts                       # (SaaS §17) phân giải Host → tenant/event, kiểm tra hạn mức gói
  domains.ts                      # (SaaS §17) gọi provider domain/SSL, kiểm tra DNS
middleware.ts                     # (SaaS §17) tenant resolution — xem §17.5
supabase/migrations/              # migration SQL có số thứ tự (Supabase CLI) — nguồn thật của DB
drizzle/schema.ts                 # schema Drizzle khớp §9.1 (thay cho Prisma)
```

Môi trường: `development` / `staging` / `production` — mỗi môi trường là 1 project Supabase riêng + 1 môi trường tương ứng trên Vercel (§14 bước 0). Mọi secret qua biến môi trường (§13), không hard-code. Backup: bật backup tự động của Supabase cho project Production; bản deploy cũ trên Vercel giữ để khôi phục bằng 1 nút khi bản mới lỗi.

Nguyên tắc nâng cấp giữ nguyên khi lên Vercel + Supabase: API giữ version `v1` (thêm trường mới thì thêm, không đổi tên trường cũ); migration phải tương thích ngược (thêm cột cho phép trống trước, code mới đọc được DB cũ, rồi mới bỏ cột cũ ở migration sau); tính năng mới làm thành module mới, không sửa lõi đăng ký/vé/QR; bật/tắt tính năng theo tenant/sự kiện bằng cờ cấu hình để thử cho 1 sự kiện trước.

## 6. Module 1 — Form đăng ký (public)

Route: `GET /e/[eventSlug]`. Không cần đăng nhập. Mobile-first (≥ 90% sale mở bằng điện thoại).

**Quan hệ với landing page (§19.4):** form này là một section nhúng trên landing page của sự kiện (neo `#dang-ky`), không phải trang tách rời bắt sale chuyển trang. Mở `/e/[eventSlug]` là mở landing với form nằm trong đó; mọi quy tắc validate, chống trùng, sức chứa và API đăng ký (#2) trong mục này áp dụng nguyên vẹn cho form nhúng. Khi landing bị Admin tắt các section giới thiệu, trang vẫn phải hiện tối thiểu hero rút gọn + form. Branding của form lấy từ branding đã phân giải (§19.3).

### 6.1. Trường dữ liệu

Trường cố định (luôn có, Admin không xoá được, chỉ đổi được nhãn hiển thị của Sàn):

| # | Trường | Key | Kiểu | Bắt buộc | Validate |
|---|---|---|---|---|---|
| 1 | Họ tên | `fullName` | text, 2–80 ký tự | Có | Trim, không rỗng, không chứa HTML |
| 2 | Số điện thoại | `phone` | text | Có | Chuẩn hoá về `0xxxxxxxxx` (10 số, bắt đầu bằng 0); chấp nhận nhập có khoảng trắng / `+84` → chuyển về dạng `0...`; regex sau chuẩn hoá: `^0[0-9]{9}$` |
| 3 | Email | `email` | email | **Có** | Regex email chuẩn + tối đa 120 ký tự; trim + lowercase phần domain; lỗi định dạng báo ngay tại trường, không cho submit |
| 4 | Sàn / Đại lý | `agencyId` | select | Có | Phải chọn 1 giá trị trong danh sách Sàn đang active của sự kiện; không gõ tay |
| 5 | Ảnh đại diện | `avatar` | file image | Không | Xem §6.3 |
| 6 | Loại người tham dự | `attendeeTypeId` | select | Có | Chọn 1 trong các loại đang bật và được phép tự chọn của sự kiện (§25.2); VIP và Nhân sự không hiện cho người tự đăng ký |
| 7 | Khung giờ | `timeSlotId` | select | Có khi sự kiện bật khung giờ | Chọn 1 khung giờ còn chỗ (§25.3); sự kiện không bật khung giờ thì trường này không tồn tại |
| 8 | Ô đồng ý dữ liệu cá nhân | `consents` | 1 checkbox duy nhất | Đồng ý với Chính sách quyền riêng tư là bắt buộc | Xem §25.9 — không tích sẵn, chưa tick thì không submit được |

**Quy tắc hiển thị trên form (rà soát 16/11/2026):**
- Dropdown **Sàn / Đại lý** luôn bắt đầu bằng lựa chọn trống "— Chọn sàn —", **không chọn sẵn** sàn nào. Người đăng ký phải tự chọn.
- **Loại người tham dự** là trường riêng (dòng 6), **không** nằm trong danh sách Sàn. Không nhét lựa chọn loại khách vào dropdown Sàn.
- Mục gấp **"Thêm thông tin"** chỉ được ghi những trường thật sự có trong đó: nhãn ghi có gì thì mở ra phải có đủ thứ đó (loại khách, số người đi cùng — **không** gồm ảnh đại diện, vì ảnh đại diện có mục riêng luôn hiện theo §6.3). Trường "Số người đi cùng dự kiến" (`plannedGuestCount`) khi bật thì hiện ô nhập số 0–10 ngay trong mục này, không giấu ở chỗ khác.
- Nút gửi form khi bị khóa (chưa tick đồng ý bắt buộc) phải hiện 1 dòng giải thích ngay dưới nút ("Tick vào ô đồng ý để gửi đăng ký"), không để nút mờ mà không nói lý do. Nút cuộn xuống form ở đầu trang không được trùng tên với nút gửi form — đặt tên khác ("Điền thông tin đăng ký ↓").

Trường tuỳ biến (Admin bật/tắt/bắt buộc/sắp xếp theo từng sự kiện, §10.2):

| Trường | Key | Kiểu | Mặc định |
|---|---|---|---|
| Mã sale | `saleCode` | text ≤ 30 ký tự | Tắt |
| Số người đi cùng dự kiến | `plannedGuestCount` | number 0–10 (trường lõi, không còn là trường tuỳ biến) | Theo preset (§25.1); bật ở mẫu nhà mẫu |
| Vai trò | `role` | select (giá trị do Admin khai) | Tắt |
| Khu vực | `area` | select / text | Tắt |
| Kênh biết đến | `source` | select | Tắt |
| Ghi chú | `note` | textarea ≤ 500 ký tự | Tắt |
| Trường tuỳ chỉnh | `custom_<id>` | text / select / number / phone | Admin tự thêm, tối đa 10 trường/sự kiện |

Thứ tự hiển thị mặc định: Họ tên → SĐT → Email → Sàn → Loại người tham dự → Khung giờ (khi bật) → Ảnh → Số người đi cùng (khi bật) → các trường tuỳ biến theo thứ tự Admin xếp → ô đồng ý (§25.9) → nút submit.

### 6.2. UX bắt buộc

- Một cột duy nhất, nhãn trên ô nhập, ô nhập cao ≥ 48px, nút submit cố định cuối form, chữ nút mặc định: **"Đăng ký & Nhận thiệp mời"** (Admin sửa được).
- Lỗi validate hiện ngay dưới trường tương ứng bằng tiếng Việt, ví dụ: "Số điện thoại chưa đúng định dạng", "Email chưa đúng định dạng", "Vui lòng chọn Sàn".
- **Cảnh báo ngay khi nhập sai, không chờ tới lúc submit:** mỗi trường được kiểm tra ngay khi người dùng rời khỏi ô đó (on blur) — sai định dạng, thiếu trường bắt buộc, hoặc logic sai (ví dụ chọn khung giờ đã hết chỗ, số người đi cùng vượt giới hạn cho phép) thì hiện cảnh báo ngay dưới trường đó bằng tiếng Việt, trường lỗi viền đỏ + icon cảnh báo. Không để người dùng điền xong cả form rồi mới báo lỗi dồn ở cuối.
- **Nút submit bị khoá phải nói rõ lý do:** khi nút submit bị vô hiệu (thiếu trường bắt buộc, còn trường lỗi, hoặc chưa tick ô đồng ý bắt buộc), hiện 1 dòng giải thích ngay dưới nút nêu đúng việc còn thiếu (ví dụ "Còn thiếu: Số điện thoại chưa đúng định dạng" hoặc "Tick vào ô đồng ý để gửi đăng ký"). Không để nút mờ mà không nói lý do.
- **Lỗi từ server sau submit cũng phải giữ dữ liệu và chỉ rõ chỗ sai:** nếu submit bị server từ chối (trùng SĐT §6.5, hết chỗ, không trong danh sách mời), hiện thông báo rõ ở đầu form + tự cuộn tới trường liên quan, giữ nguyên mọi dữ liệu đã nhập (không xoá form, không bắt nhập lại).
- Đang submit: nút disable + spinner, chống double-submit.
- Đầu trang hiện: tên sự kiện, ngày giờ, địa điểm, ảnh bìa (nếu Admin có tải), số chỗ còn lại nếu Admin bật hiển thị sức chứa.
- Nếu sự kiện không ở trạng thái `OPEN` hoặc đã qua hạn đăng ký: thay form bằng thông báo "Đăng ký đã đóng" + thông tin sự kiện. Nếu slug không tồn tại: trang 404 thân thiện.
- Sau submit thành công: chuyển ngay sang màn hình thành công (§8.1) trong cùng phiên, đồng thời điều hướng được tới `/t/[ticketCode]`. Không yêu cầu sale đăng ký tài khoản hay xác thực OTP.

### 6.3. Upload ảnh đại diện

- Định dạng: JPG / PNG / WebP. Dung lượng tối đa 5 MB (kiểm tra cả ở client và server).
- **Mục ảnh luôn hiện rõ, không thu gọn mặc định:** mục ảnh đại diện hiện sẵn trên form (không giấu sau mục gấp "Thêm thông tin"), tiêu đề mục là **"Ảnh đại diện của bạn"** — không ghi "Thêm thông tin (ảnh đại diện…)" bị cắt. Mục này là lý do khách tải ảnh lên nên phải thấy ngay.
- **Vùng tải ảnh to, rõ, dễ bấm:** 1 khung kéo-thả full chiều rộng form, cao ≥ 160px, viền đứt nét, icon máy ảnh lớn ở giữa + dòng chữ **"Tải ảnh đại diện lên — kéo thả ảnh vào đây hoặc bấm để chọn"**, bên dưới ghi rõ "Ảnh vuông, rõ mặt. JPG/PNG, tối đa 5MB." Kèm 1 câu giải thích lợi ích: "Ảnh của bạn sẽ hiện trên màn hình chào đón khi check-in — giúp lễ tân nhận ra bạn nhanh hơn."
- **Sau khi tải:** xem trước lớn (vòng tròn ≥ 120px) + nút "Đổi ảnh" / "Xoá ảnh". Không dùng vòng tròn xem trước nhỏ (~48px) làm cách tải ảnh duy nhất.
- Sau upload: server crop về hình vuông từ tâm (hoặc theo vùng người dùng chọn nếu có crop UI đơn giản), resize về 600×600, nén WebP/JPG chất lượng 82, lưu object storage, lưu URL vào `Registration.avatarUrl`.
- Nếu không upload: tạo avatar mặc định = initials (1–2 chữ cái đầu của họ tên) trên nền navy, dùng cùng một ảnh này trên thiệp và LCD. Sale không bị chặn đăng ký vì thiếu ảnh.
- Từ chối file không phải ảnh (kiểm tra magic bytes, không chỉ dựa vào extension/MIME client gửi). File lỗi → báo lỗi rõ ràng, giữ nguyên các trường đã nhập.

### 6.4. Chống spam / lạm dụng (không có OTP)

- Rate limit theo IP + theo SĐT: tối đa 5 lần submit / 10 phút / IP; tối đa 3 đăng ký / SĐT / sự kiện — giới hạn 3 lần này chỉ áp dụng khi Admin đã bật "Cho phép đăng ký trùng SĐT" (§6.5); khi chặn trùng (mặc định), 1 SĐT chỉ có tối đa 1 đăng ký chưa huỷ và lần trùng xử lý theo §6.5, không tính là spam.
- Honeypot field ẩn + kiểm tra thời gian điền form tối thiểu 3 giây (bot điền nhanh hơn sẽ bị từ chối lặng).
- Tuỳ chọn bật CAPTCHA nhẹ (Turnstile / reCAPTCHA) theo cấu hình sự kiện; mặc định Tắt, Admin bật khi bị spam.
- Mọi submit đều ghi log IP + user-agent + thời gian (phục vụ tra soát, §12).

### 6.5. Đăng ký trùng — cảnh báo ngay khi nhập, Admin chọn cho phép hay chặn

**Tuỳ chọn của Admin (theo từng sự kiện):** trường `events.allowDuplicatePhone` (bool, mặc định `false`), đặt ở Wizard bước 2 (§10.3) và sửa lại ở tab Cấu hình của sự kiện. `false` = **chặn trùng** (mặc định): 1 SĐT chỉ có tối đa 1 đăng ký chưa huỷ cho sự kiện này. `true` = **cho phép trùng**: 1 SĐT được đăng ký lại, tối đa 3 lần/SĐT/sự kiện theo giới hạn chống spam §6.4. API #1 trả `allowDuplicatePhone` để form công khai biết chế độ đang áp dụng.

**Cảnh báo trùng ngay khi nhập (không chờ submit):** khi khách rời khỏi ô Số điện thoại (on blur) và SĐT đã đúng định dạng, form gọi kiểm tra trùng (API #2 chế độ `validateOnly`, chỉ gửi `phone` — server kiểm tra SĐT đã có đăng ký chưa huỷ cho sự kiện này chưa, không tạo đăng ký):
- Nếu trùng **và sự kiện đang chặn trùng** (`allowDuplicatePhone = false`): hiện cảnh báo ngay dưới ô SĐT — "Số điện thoại này đã đăng ký cho sự kiện" + tên đã đăng ký che bớt (ví dụ "Nguyễn V** A*") + link **"Xem thiệp của tôi"** (mở `/t/[ticketCode]` của đăng ký cũ) — và **khoá nút submit** cho tới khi khách đổi sang SĐT khác. Không cho khách điền xong cả form rồi mới báo trùng.
- Nếu trùng **và sự kiện cho phép trùng** (`allowDuplicatePhone = true`): hiện ghi chú nhẹ dưới ô SĐT — "SĐT này đã đăng ký trước đó — bạn vẫn có thể đăng ký thêm" — và vẫn cho submit bình thường.
- Không lộ toàn bộ họ tên / Email của đăng ký cũ cho người đang nhập (chỉ che một phần như trên). Kiểm tra trùng không được làm lộ danh sách SĐT đã đăng ký (chỉ trả có/không + tên che bớt của đúng SĐT đang nhập).

**Chặn ở server khi submit (lưới an toàn, không thay kiểm tra trên):** khi submit mà SĐT trùng trong cùng sự kiện, đăng ký cũ chưa bị huỷ, và sự kiện đang chặn trùng:
- KHÔNG tạo đăng ký/vé mới, KHÔNG ghi đè thông tin cũ.
- Trả về màn hình riêng: "Số điện thoại này đã đăng ký cho sự kiện" + hiện tên đã đăng ký (che bớt: ví dụ "Nguyễn V** A*") + nút **"Xem thiệp của tôi"** (mở `/t/[ticketCode]` của đăng ký cũ) + nút **"Gửi lại thiệp qua Email"**. API #2 trả `409 { error.code: "DUPLICATE_PHONE", existingTicketUrl }`.
- Không lộ toàn bộ họ tên / Email của đăng ký cũ cho người đang nhập (chỉ che một phần như trên).

Khi đăng ký cũ ở trạng thái `CANCELLED`: cho phép đăng ký mới bình thường (tạo vé mới), không tính là trùng.

**Cách thực thi khoá trùng:** quy tắc trùng phụ thuộc vào `allowDuplicatePhone` của từng sự kiện nên **không** dùng unique constraint cứng `(eventId, phone)` ở DB. Server kiểm tra trùng trong cùng transaction với lúc tạo đăng ký: khoá dòng sự kiện (`SELECT ... FOR UPDATE` trên `events`) rồi kiểm tra đăng ký chưa huỷ có cùng `(eventId, phone)` rồi mới insert — 2 submit cùng SĐT cùng lúc chỉ 1 thắng, submit còn lại nhận `DUPLICATE_PHONE`.

### 6.6. Sức chứa & hạn đăng ký

- Nếu `Event.capacity` có đặt và **tổng số người đã giữ chỗ** (tổng `1 + plannedGuestCount` của các đăng ký ở `PENDING_APPROVAL`/`REGISTERED`/`CHECKED_IN`) ≥ capacity: form hiện "Đã đủ số lượng đăng ký" và khoá submit (trừ khi Admin bật danh sách chờ — Phase 1 mặc định không có danh sách chờ, chỉ hiện thông báo). **Chú ý:** sức chứa tính theo **số người**, không phải số đăng ký — bản cũ ghi "số đăng ký chưa huỷ ≥ capacity" là sai, đã sửa theo §25.5 lớp 1 (cả `events.capacity` và `event_time_slots.capacity` đều tính theo người).
- Nếu `now > Event.registrationDeadline`: khoá submit, hiện thông báo đóng đăng ký.
- Hai kiểm tra này phải thực hiện lại ở server tại thời điểm submit (không chỉ ẩn nút ở client), tránh race condition vượt sức chứa: dùng transaction / atomic increment khi tạo đăng ký.
- Đây chỉ là 2 lớp đầu (toàn sự kiện + hạn). Khi sự kiện bật khung giờ / hạn mức Sàn / hạn mức loại người tham dự, submit phải kiểm tra đủ các lớp ở §25.5 trong cùng transaction; thiếu một lớp là chưa đạt.

### 6.7. Form ở bản nhúng vào trang của khách

Form còn xuất hiện ở một bề mặt thứ hai: bản nhúng đặt trong trang web có sẵn của khách (§26). Bản nhúng dùng **đúng form này** — cùng trường (§6.1), cùng validate, chống trùng (§6.5), sức chứa (§6.6, §25.5), chống spam (§6.4), chế độ duyệt / danh sách mời (§25.4) và ô đồng ý (§25.9) — submit qua đúng API #2. Khác biệt duy nhất nằm ở trình bày và ở quyền được đặt trong khung của trang khác, khai ở §26. Không có trường, đường tắt hay kiểm tra nào được bỏ riêng cho bản nhúng.

## 7. Module 2 — Mã vé, QR & bảo mật vé

Đây là phần an toàn cốt lõi. Làm sai phần này = vé giả / quét trùng. Không được đơn giản hoá.

### 7.1. Sinh mã vé (ticket code)

- Định dạng: `<PREFIX>-<RANDOM>` — ví dụ tiền tố mặc định `PCT` (Admin đặt theo sự kiện, 2–5 ký tự chữ/số), phần ngẫu nhiên 6 ký tự từ bảng chữ **[A–Z, 2–9] trừ các ký tự dễ nhầm `0, O, 1, I, L`**, sinh bằng CSPRNG (`crypto.randomInt` / `randomBytes`), không dùng `Math.random()`.
- Ví dụ: `PCT-8K2F9A`.
- Mã vé là duy nhất toàn hệ thống: unique constraint ở DB; nếu sinh trùng thì sinh lại (tối đa 5 lần, sau đó báo lỗi hệ thống).
- Mã vé hiển thị dạng chữ dưới QR trên mọi thiệp (để lễ tân tra tay khi QR mờ/hỏng).

### 7.2. Payload QR & ký số

QR **không** chứa thông tin cá nhân (không chứa họ tên, SĐT, Email). Payload là URL có chữ ký:

```text
https://<domain>/checkin/verify?t=<ticketCode>&s=<signature>
```

`<domain>` ở đây là **domain hiệu lực của sự kiện tại thời điểm tạo vé** (§17.6): single-tenant = `APP_BASE_URL`; SaaS = custom domain đã `ACTIVE` của sự kiện nếu có, ngược lại subdomain sự kiện, ngược lại domain chính của tenant. Chữ ký không phụ thuộc domain (vẫn tính trên `ticketCode + "." + eventId`), nên cùng một vé quét được trên mọi domain hợp lệ của cùng sự kiện — lễ tân quét ở domain chính vẫn ra `SUCCESS` dù QR in domain riêng, và ngược lại. Tuyệt đối không vì đổi domain mà cấp lại toàn bộ vé đã phát.

Trong đó:

```text
signature = Base64URL( HMAC-SHA256( key = TICKET_SIGNING_SECRET,
                                    message = ticketCode + "." + eventId ) )[0..32 ký tự]
```

Quy tắc:

- `TICKET_SIGNING_SECRET`: biến môi trường, tối thiểu 32 ký tự ngẫu nhiên, khác nhau giữa dev/production, không commit vào repo (§13).
- Server kiểm tra chữ ký bằng so sánh hằng-thời-gian (`timingSafeEqual`) trước khi tra cứu trạng thái vé.
- Chữ ký sai / payload bị sửa → kết quả `INVALID`, không tiết lộ lý do chi tiết cho lễ tân ngoài thông báo chung "Mã không hợp lệ".
- QR render với mức sửa lỗi (error correction) **M hoặc Q**, kích thước tối thiểu 480×480 px trên thiệp PNG, có vùng trắng (quiet zone) đủ 4 module quanh QR.

### 7.3. Dùng 1 lần & thời hạn

- Vé chỉ check-in thành công **1 lần**: lần quét hợp lệ đầu tiên ghi `checkedInAt` + `checkedInBy` (tài khoản lễ tân) trong **một transaction nguyên tử** (update có điều kiện `WHERE checkedInAt IS NULL`; nếu 2 lễ tân quét cùng lúc, chỉ 1 request thắng, request còn lại nhận `ALREADY_CHECKED_IN` kèm giờ check-in lần đầu).
- Thời hạn vé: `ticketExpiresAt` mặc định = cuối ngày sự kiện + 12 giờ (Admin sửa được theo sự kiện). Quét sau hạn → `EXPIRED`.
- Thu hồi vé: Admin huỷ đăng ký (`CANCELLED`) → quét báo `INVALID` với ghi chú nội bộ "đã huỷ". Admin cấp lại vé = tạo mã vé mới cho cùng đăng ký, mã cũ chuyển `REVOKED` và quét báo `INVALID`. Mọi lần thu hồi/cấp lại đều ghi audit log (§12).

### 7.4. Kết quả kiểm tra vé (dùng thống nhất ở API, lễ tân, LCD)

| Code | Ý nghĩa | Màu lễ tân | LCD |
|---|---|---|---|
| `SUCCESS` | Hợp lệ, check-in lần đầu thành công | Xanh lá | Hiện màn chào |
| `ALREADY_CHECKED_IN` | Vé đã được quét trước đó (kèm `checkedInAt` lần đầu) | Vàng | Không hiện màn chào |
| `INVALID` | Chữ ký sai / mã không tồn tại / đã huỷ / đã thu hồi | Đỏ | Không hiện |
| `EXPIRED` | Vé hết hạn | Đỏ | Không hiện |
| `WRONG_EVENT` | Vé thuộc sự kiện khác với phiên quét hiện tại | Đỏ | Không hiện |

## 8. Module 3 — Thiệp mời & Email

### 8.1. Màn hình thành công sau đăng ký

Hiện ngay sau submit thành công, gồm:

- Thiệp xem trước (ảnh PNG §8.2) hiển thị vừa màn hình điện thoại.
- Nút chính 1: **"Tải thiệp về"** — tải file PNG về máy (xem cơ chế tải §8.3).
- Nút chính 2: **"Gửi qua Email"** — gửi thiệp tới Email vừa đăng ký (xem §8.3 — đây là gửi thật qua server, **không** dùng `mailto:`).
- Dòng trạng thái gửi email: sau khi hệ thống tự gửi email lần đầu (§8.4), hiện "Đã gửi thiệp tới email <email đã che một phần>". Nếu gửi lỗi: hiện cảnh báo + nút "Gửi lại".
- Link thiệp bền vững: `/t/[ticketCode]` — sale mở lại bất cứ lúc nào để xem/tải/gửi lại thiệp. Trang này không cần đăng nhập; mã vé đóng vai trò khoá truy cập (vì vậy mã vé phải đủ ngẫu nhiên theo §7.1).
- **Tối giản — chỉ 3 thứ, không thêm gì khác:** màn hình thành công chỉ gồm (1) thiệp xem trước, (2) 2 nút chính "Tải thiệp về" / "Gửi qua Email", (3) dòng trạng thái gửi email + link thiệp `/t/[ticketCode]`. Không thêm quảng cáo, không thêm form khác, không thêm nút phụ, không thêm mục giới thiệu dài. Thứ tự từ trên xuống: thiệp → 2 nút (to, rõ, cao ≥ 48px, dễ bấm trên điện thoại) → trạng thái email + link thiệp. Một màn hình, không cuộn dài — khách nhìn là biết phải làm gì tiếp theo.
- Ở bản nhúng (§26.5): màn hình thành công hiện ngay trong khung, nhưng nút **"Tải thiệp về"** mở trang thiệp `/t/[ticketCode]` ở **tab mới** thay vì tải file ngay trong khung — tải trực tiếp trong khung trên iPhone dễ bị trình duyệt chặn. Nút "Gửi qua Email" giữ nguyên cơ chế §8.3 ngay trong khung.

### 8.2. Thiệp PNG — thông số kỹ thuật

Thiệp được render **ở server** tại thời điểm tạo đăng ký (và render lại khi mẫu thiệp của sự kiện thay đổi theo đúng quy trình khoá/tạo lại ở §19.2, hoặc khi Admin sửa ảnh/tên qua Admin), lưu object storage, URL lưu ở `Registration.invitationImageUrl`.

**Mẫu thiệp quyết định hình thức, không quyết định nội dung (§19.2):** bố cục, màu nền, font và vị trí ảnh/QR lấy từ mẫu mà sự kiện đã chọn (`events.invitationConfig.templateId` → `invitation_templates.layout`), kết hợp branding đã phân giải (§19.3). Bảng dưới đây là nội dung và ràng buộc bắt buộc cho **mọi** mẫu; một mẫu không được bỏ, thêm trường cá nhân hay đổi thứ tự thông tin bắt buộc ngoài những gì `layout` của mẫu cho phép.

| Thuộc tính | Giá trị |
|---|---|
| Kích thước | Mặc định 1080 × 1350 px (tỉ lệ 4:5, dọc). Kích thước có thể khác nhau **theo mẫu** nếu `layout` của mẫu khai kích thước riêng, nhưng 1 sự kiện chỉ dùng đúng 1 mẫu/kích thước tại một thời điểm và mọi thiệp của sự kiện đó phải cùng kích thước |
| Định dạng | PNG (bắt buộc có bản PNG; có thể thêm JPG nhẹ hơn cho email) |
| Nội dung bắt buộc | Logo/tên Picity hoặc ảnh bìa sự kiện; tên sự kiện; ngày giờ; địa điểm; ảnh đại diện sale (tròn, giữa-trên, nổi bật); họ tên sale; tên Sàn; mã vé dạng chữ; QR (§7.2) lớn, rõ, ở vùng trung tâm-dưới |
| Nội dung cấm | SĐT đầy đủ và Email của sale **không** in lên thiệp (tránh lộ thông tin khi sale chia sẻ ảnh thiệp) |
| Màu | Theo branding đã phân giải (§19.3) + bảng màu riêng của mẫu đã chọn (§19.2): màu chính (mặc định hệ thống navy `#0A2969` khi không có brand/ghi đè), màu phụ/nhấn, màu chữ. Admin đổi ở Wizard bước 3 và xem trước trực tiếp; đổi màu thuộc quy trình xem trước + hoàn tác §18.12 |
| Tên file khi tải / đính kèm email | `Thiep-moi-<ticketCode>.png` (không dấu, không chứa họ tên) — dùng đúng tên này cho cả nút tải về (§8.3) và file đính kèm trong email (§8.4, §19.1) |

Render bằng HTML/CSS → ảnh (ví dụ `satori` + `sharp`, hoặc Puppeteer/Chromium headless, hoặc `@vercel/og`). Dù dùng cách nào: font tiếng Việt phải nhúng đầy đủ dấu (test với tên có dấu nặng/ mũ: "Nguyễn Thị Thuý Hằng"), QR không bị co méo, ảnh đại diện không bị kéo giãn (dùng `object-fit: cover`).

**Chuẩn thẩm mỹ (xem §19.2):** mọi mẫu thiệp phải đạt chuẩn thiệp thiết kế chuyên nghiệp — như thiệp thiết kế bằng Photoshop hay thiệp in giấy luxury của các sự kiện lớn: bố cục cân đối, khoảng trắng hợp lý, chữ lớn đọc được, tên khách nổi bật, QR lớn rõ, tối đa 3 màu chính, không dùng màu chói, không nhồi nhét chữ. Thiệp xấu / khó đọc là FAIL nghiệm thu (§15).

### 8.3. Hai hành động thiệp — cơ chế đúng (quan trọng, dễ làm sai)

| Hành động | Cơ chế bắt buộc | Cơ chế CẤM |
|---|---|---|
| **Tải thiệp về** | Nút bấm → tải trực tiếp file PNG từ `invitationImageUrl` (header `Content-Disposition: attachment`). Trên iOS Safari nơi download bị hạn chế: mở PNG ở tab mới + hướng dẫn "Nhấn giữ ảnh → Lưu vào Ảnh". | Không vẽ thiệp bằng canvas ở client làm nguồn chính (chất lượng/QR không kiểm soát được); canvas client chỉ được dùng làm fallback hiển thị khi server render lỗi, và phải báo lỗi để render lại. |
| **Gửi qua Email** | Nút bấm → gọi `POST /api/registrations/[id]/send-email` → **server** gửi email thật qua ESP đã cấu hình (§10.5) tới `Registration.email`, đính kèm thiệp PNG + nội dung §8.4 → trả trạng thái gửi. | **CẤM dùng `mailto:`** / mở ứng dụng thư của người dùng. `mailto:` không đính kèm được file, không kiểm soát được nội dung, không ghi được trạng thái gửi/bounce, và phụ thuộc máy sale có cấu hình app mail hay không. |

### 8.4. Email — loại, nội dung, trạng thái

**Ba loại thư, mỗi loại một quy tắc (C.1 — thêm 2026-11-19):**

| Loại | Ví dụ | Đường gửi | Danh tính gửi | Thử lại |
|---|---|---|---|---|
| `SYSTEM_CRITICAL` | xác thực dùng thử, mời đặt mật khẩu, quên mật khẩu, biên nhận, hoàn tiền | **Luôn mail hệ thống**, bỏ qua mọi cấu hình của tenant | `he-thong@…` | Ưu tiên cao; thử lại ngay 3 lần (1 giây, 5 giây, 30 giây) trong cùng yêu cầu hoặc `after()`, sau đó mới vào hàng đợi; không tính vào hạn mức |
| `SYSTEM_NOTICE` | nhắc hết hạn, báo cáo sau sự kiện, thông báo email riêng lỗi | Luôn mail hệ thống | `he-thong@…` | Hàng đợi thường |
| `EVENT` | thiệp mời, nhắc lịch, gửi lại thiệp | Tên miền sự kiện → email riêng của tenant (chỉ khi BẬT và ĐANG CHẠY — `customEmailStatus = ACTIVE`) → mail hệ thống | `thiep@…` hoặc địa chỉ của tenant | Theo cơ chế dự phòng C.3 (§10.5) |

- **Hai danh tính gửi tách nhau:** tách hai địa chỉ (`he-thong@…` và `thiep@…` / địa chỉ của tenant — tốt nhất hai tên miền con và hai khoá gửi riêng ở nhà cung cấp) để một đợt thư hàng loạt bị xếp vào thư rác không kéo theo email đặt lại mật khẩu và biên nhận.
- **Một hàm chọn đường gửi duy nhất:** trong mã chỉ có một hàm `resolveEmailRoute(kind, tenant, event)` trả về `{ route, credentials, from, replyTo }`. Loại `SYSTEM_*` không bao giờ đi qua phần chọn của tenant (test E-01).

Các loại email sự kiện (`EVENT`):

| Loại | Thời điểm gửi | Đính kèm |
|---|---|---|
| `INVITATION` — Thiệp mời | Tự động ngay sau đăng ký thành công; và khi sale/Admin bấm gửi lại | **Thiệp PNG đính kèm thật** (`Thiep-moi-<ticketCode>.png`) **+ ảnh thiệp xem trước inline trong thân email** (§19.1) |
| `REMINDER` — Nhắc lịch | Admin bấm gửi hàng loạt trong Admin, **hoặc** job tự động theo mốc trong `reminderConfig` của sự kiện (§25.7; mốc nhắc lấy từ `reminderConfig` đã chép từ preset lúc tạo sự kiện — nhà mẫu bật sẵn trước 24 giờ và trước 3 giờ, lễ mở bán bật sẵn trước 24 giờ, sự kiện mở tắt; Admin sửa được từng sự kiện — không có mặc định tắt áp cho mọi sự kiện) | Thiệp PNG đính kèm thật (tuỳ chọn theo mẫu) — nếu đính kèm thì cùng quy tắc tên file + inline ở §19.1 |
| `THANK_YOU` — Cảm ơn sau sự kiện | Admin bấm gửi sau sự kiện (tuỳ chọn, mặc định không tự gửi) | Không |

Mẫu email thiệp mời (biến trong ngoặc `{{ }}` do hệ thống điền; Admin sửa được tiêu đề và thân mẫu ở Tích hợp Email, không sửa được danh sách biến):

- Tiêu đề mặc định: `Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}`
- Thân mặc định (HTML + bản plain-text tự sinh): lời chào `{{fullName}}`, **khối "Thông tin sự kiện" trình bày trực quan (bảng/khung rõ ràng, không phải đoạn chữ dài):** tên sự kiện, ngày giờ `{{eventDateTime}}`, địa điểm `{{eventLocation}}` (+ link bản đồ khi có), SĐT hotline liên hệ của BTC, mã vé dạng chữ, hướng dẫn đưa QR khi check-in, **ảnh thiệp xem trước inline** (xem §19.1), nút CTA **"Xem thiệp mời"** → `{{ticketUrl}}`, và dòng ghi rõ thiệp đã đính kèm dạng file ở email này để sale lưu về máy/in ra. Các trường số liệu về sự kiện (ngày giờ, địa điểm, mã vé, hotline) phải hiện dạng bảng/khung trực quan để khách đọc lướt là thấy, không giấu trong đoạn văn.
- **Đính kèm là bắt buộc, link không thay được đính kèm (§19.1):** mọi email `INVITATION` phải mang theo file thiệp PNG thật của đúng đăng ký đó dưới dạng attachment của ESP/SMTP. Gửi email chỉ có chữ + link thiệp mà không có file đính kèm là lỗi gửi (`FAILED` với lỗi nội bộ thiếu attachment), không được tính là gửi thành công ở Dashboard.
- Email gửi từ: ba giá trị riêng biệt do Admin cấu hình ở Tích hợp Email (§10.5) — tên hiển thị (`fromName`, ví dụ "Picity Events"), địa chỉ gửi (`fromEmail`) và địa chỉ nhận trả lời (`replyTo`); địa chỉ thật lấy từ cấu hình ESP, không hard-code, không gộp ba giá trị này thành một chuỗi.
- **Mức gửi (§10.5):** khách chưa xác thực tên miền riêng thì email gửi ở **Mức 1** — từ địa chỉ mặc định của hệ thống. Chỉ khi tên miền riêng có SPF/DKIM/DMARC đều đạt mới gửi ở **Mức 2** — từ địa chỉ trên tên miền riêng đó.
- **Khi bật SaaS (§17.6):** hàm `resolveEmailRoute(kind, tenant, event)` chọn đường gửi cho thư `EVENT` theo thứ tự ưu tiên: cấu hình theo custom domain của sự kiện (`scope = DOMAIN` — **chỉ dùng** khi domain đó đã đạt đủ SPF/DKIM/DMARC **và** có credential hợp lệ được phép gửi từ domain đó: credential `TENANT` đang `ACTIVE`, hoặc credential `SYSTEM` nếu cấu hình hệ thống hỗ trợ & đã xác thực domain khách) → cấu hình Email riêng của tenant (**chỉ khi** nút "Dùng email riêng" `customEmailServerEnabled = true` **VÀ** `customEmailStatus = ACTIVE` theo §10.5/C.2) → cấu hình hệ thống (`SYSTEM`). Link `{{ticketUrl}}` trong email phải dùng đúng domain hiệu lực của sự kiện. Nếu domain riêng chưa đạt đủ 3 bản ghi hoặc thiếu credential hợp lệ cho domain đó, hoặc email riêng của tenant đang `OFF` / `UNVERIFIED` / `DEGRADED`, **bắt buộc dùng/dự phòng về mail hệ thống** (Mức 1, trừ khi tenant tắt `fallbackToSystem` cho đường `TENANT` theo §10.5 C.3) và ghi rõ `route` (`SYSTEM` / `TENANT` / `DOMAIN` / `FALLBACK`), `fallbackReason` và `fromDomain` vào `email_logs` — không gửi từ domain chưa xác thực hoặc thiếu credential hợp lệ.

Trạng thái gửi (`EmailLog.status`): `QUEUED → SENT / FAILED / BOUNCED` (và `UNKNOWN` khi hết giờ chờ gửi qua email riêng chưa rõ kết quả theo C.3 §10.5 — thêm 2026-11-19). Mỗi lần gửi (kể cả gửi lại) tạo 1 dòng `EmailLog` riêng với thời gian, loại email, địa chỉ nhận, `route`, `fallbackReason`, message-id của ESP (nếu có), lỗi (nếu FAILED). Dashboard đọc số liệu từ `EmailLog`, không đếm ước lượng (§10.4).

**Hạn mức gửi và ưu tiên hàng đợi (C.4 — thêm 2026-11-19):**

- `SYSTEM_CRITICAL` luôn đi trước (`priority` cao hơn trên hàng đợi `jobs` / thử lại ngay 3 lần ở C.1) và **không** tính vào hạn mức gửi theo ngày.
- Hạn mức gửi `EVENT` theo ngày cho mỗi tenant, nằm trong cấu hình Super Admin (cạnh hạn mức gói): **ĐỀ XUẤT — CHƯA CHỐT** (tính từ "3 thư/khách" = thiệp + 2 nhắc): Miễn phí **100**, Dùng thử **100**, Lẻ **300**, Cơ bản **1.500**, Nâng cao **6.000** (không viết cứng trong mã — lưu cấu hình Super Admin). Tenant dùng email riêng đang `ACTIVE` không bị tính vào hạn mức này.
- Vượt hạn mức ngày: thư xếp sang ngày hôm sau (qua `jobs.runAfter`), **không bỏ**; giao diện Admin hiện `"Còn n thư chờ — nâng cấp hoặc dùng email riêng để gửi ngay"`.
- Mỗi địa chỉ nhận tối đa **3 thư / ngày / sự kiện** (chống bị lợi dụng gửi thư rác tới người lạ qua form đăng ký công khai).
- Hạn mức gửi/ngày của nhà cung cấp email hệ thống (Brevo hoặc ESP hệ thống đang chọn) thấp hơn tổng nhu cầu thì phải nâng gói nhà cung cấp trước khi mở bán; kiểm tra số hiện hành trên trang giá của nhà cung cấp.
- Thư gửi ngay lập tức (nhất là `SYSTEM_CRITICAL`), lỗi mới xếp hàng đợi `jobs`; cron chạy 1 lần/ngày chỉ quét bù, không phải đường gửi chính.

**Thư bị trả về, khiếu nại và danh sách loại trừ (C.8 — thêm 2026-11-19):**

- Bảng mới `email_suppressions` (§9.1) lưu các địa chỉ bị loại trừ (`id`, `tenantId NULL`, `emailNormalized`, `reason` enum `HARD_BOUNCE, COMPLAINT, UNSUBSCRIBED`, `createdAt`). Dòng có `tenantId = NULL` áp toàn hệ thống (khiếu nại thư rác `COMPLAINT`).
- **Điểm nhận sự kiện từ nhà cung cấp:** `POST /api/webhooks/email-events` (công khai, không có phiên đăng nhập, nhưng bắt buộc kiểm tra bí mật chung `EMAIL_WEBHOOK_SECRET` hoặc chữ ký của nhà cung cấp theo §13; sai bí mật/chữ ký → từ chối ngay, test E-19). Điểm nhận khớp mã thư với `email_logs` (và `system_email_logs` ở Phase 2), cập nhật trạng thái `BOUNCED`, và thêm địa chỉ vào `email_suppressions` khi gặp bounce cứng (`HARD_BOUNCE`) hoặc khiếu nại (`COMPLAINT`).
- **Kiểm tra trước khi gửi:** mọi lần gửi thư đều kiểm tra bảng `email_suppressions` (theo tenant hoặc dòng toàn hệ thống `tenantId IS NULL`); nếu có thì **bỏ qua không gửi** (test E-18). Dòng đăng ký tương ứng trong Admin hiện `"Email này không nhận được thư"` để nhân viên gọi điện thay thế.
- **Dòng chân cố định trên mỗi thư `EVENT` (không sửa được):** *"Bạn nhận thư này vì đã đăng ký sự kiện … Không phải bạn? Bấm đây để dừng nhận thư"* (bấm liên kết xác nhận → thêm địa chỉ vào `email_suppressions` với lý do `UNSUBSCRIBED`).
- Cảnh báo chủ động §28.12 bổ sung điều kiện `"khiếu nại thư rác ≥ 1"` cho Super Admin (bên cạnh `"bounce > 5%"` đã có).

Giới hạn gửi lại: sale tự bấm gửi lại qua API `#5` tối đa 5 lần / vé / ngày, **nhưng mọi lần gửi đều phải kiểm tra `email_suppressions` trước (địa chỉ đã loại trừ theo C.8 thì từ chối/bỏ qua, không gửi) và tuân thủ trần tối đa 3 thư / ngày / địa chỉ nhận / sự kiện (C.4 — áp dụng trước giới hạn 5 lần/vé, chạm trần trả `429`)**; Admin gửi lại không bị giới hạn 5 lần của sale nhưng vẫn qua kiểm tra `email_suppressions`, hạn mức ngày của gói, trần 3 thư/ngày/địa chỉ nhận/sự kiện và đều ghi log.

## 9. Data model & API

### 9.1. Entities (PostgreSQL)

Tên bảng/cột dùng đúng như dưới đây. `id` là UUID v4 trừ khi ghi khác. Mọi bảng có `createdAt`, `updatedAt` (timestamptz, UTC).

> **Quy tắc `tenant_id` (SaaS, §17.3 — áp dụng ngay cả khi mới chạy single-tenant):** mọi bảng nghiệp vụ (`events`, `agencies`, `registrations`, `users`, `event_assignments`, `email_logs`, `email_settings`, `audit_logs`) đều có cột `tenantId uuid FK → tenants` + index trên `tenantId`. Cột này là `NOT NULL` ở mọi bảng, **trừ** 3 ngoại lệ có chủ đích: `users.tenantId` NULL chỉ cho Super Admin, `email_settings.tenantId` NULL chỉ cho dòng `scope = SYSTEM`, `audit_logs.tenantId` NULL cho hành động tầng hệ thống (chi tiết ở từng bảng dưới đây). Ở chế độ single-tenant, tất cả dòng nghiệp vụ thuộc tenant mặc định duy nhất. Không có truy vấn nghiệp vụ nào được phép thiếu điều kiện `tenantId` (trừ truy vấn của Super Admin có ghi audit). Chi tiết RLS và migration ở §17.3.

**`tenants`** (SaaS §17 — ở single-tenant bảng này có đúng 1 dòng tenant mặc định)

| Cột | Kiểu | Ràng buộc / ghi chú |
|---|---|---|
| id | uuid PK | |
| name | text | Tên tổ chức, 2–150 ký tự |
| slug | text UNIQUE | Kebab-case, dùng dự phòng định danh; không đổi sau khi đã có sự kiện OPEN |
| status | enum `ACTIVE,SUSPENDED` | SUSPENDED = khoá toàn bộ form đăng ký + Admin của tenant (Super Admin vẫn vào được) |
| plan | enum `INTERNAL,STANDARD,PREMIUM,CUSTOM` | Gói hiện tại; hạn mức suy ra từ plan theo §17.9 |
| planLimits | jsonb NULL | Ghi đè hạn mức riêng — đúng 4 hạn mức của §17.9: `{ maxOpenEvents, maxRegistrationsPerEvent, maxCustomDomainsPerEvent, maxUsers }` (số nguyên ≥ 0; trường nào vắng thì dùng mặc định của plan, NULL = dùng toàn bộ mặc định của plan) |
| primaryDomain | text NULL | **Không dùng để định tuyến ở Phase 1.** Chỉ lưu để tham khảo (domain chính tenant đã dùng trước đây, nếu có); domain hiệu lực của sự kiện luôn tính theo §17.6, không đọc cột này. Để NULL trừ khi Super Admin ghi chú rõ lý do |
| contactName | text NULL | Người liên hệ chính của tenant (người đăng ký gói / người phụ trách vận hành) — khác với Admin đầu tiên ở §17.8 (hai người có thể trùng nhau, nhưng là 2 vai trò khác nhau, không được gộp) |
| contactPhone | text NULL | SĐT liên hệ chính, chuẩn hoá `0xxxxxxxxx` khi là số Việt Nam; bắt buộc khi tạo tenant (§17.11) |
| contactEmail | text NULL | Email liên hệ chính của tenant (nhận thông báo vận hành: domain sắp hết hạn, tenant sắp bị khoá, đổi gói) — khác với `adminEmail` (tài khoản đăng nhập của Admin đầu tiên); bắt buộc khi tạo tenant (§17.11) |
| address | text NULL | Địa chỉ tổ chức (để liên hệ / xuất chứng từ ngoài hệ thống); không bắt buộc |
| notes | text NULL | Ghi chú nội bộ của Super Admin về tenant (nguồn khách, thoả thuận riêng); chỉ Super Admin thấy, không hiện cho tenant |
| registrationSource | text NULL | Nguồn đăng ký gói: `MANUAL` (Super Admin tạo tay — giá trị duy nhất ở Phase 1, vì Phase 1 **không** có form tự đăng ký gói cho khách; tự đăng ký là Phase 2). Ghi `MANUAL` mặc định, không để trống ở tenant tạo sau spec này |
| planStartedAt / planExpiresAt | timestamptz NULL | Ngày bắt đầu / hết hạn của gói hiện tại. NULL = không có ngày hết hạn (gói INTERNAL và gói thu tiền thủ công ngoài hệ thống). Hết hạn không tự khoá tenant ở Phase 1 — Super Admin phải chủ động tạm khoá (§17.8); ngày hết hạn chỉ để hiển thị + cảnh báo trước 30/7/1 ngày |
| allowCustomDomains | bool NOT NULL (mặc định `true`) | Tenant có được tự thêm custom domain không (§10.6). Super Admin tắt được theo từng tenant; tắt thì tab “Tên miền riêng” của tenant đó ẩn nút thêm mới (domain đã ACTIVE giữ nguyên) |
| maxCustomDomainsPerEvent | int NULL | Ghi đè số custom domain tối đa / sự kiện cho riêng tenant này (§10.6, §17.9). NULL = dùng hạn mức của plan; 0 = cấm thêm custom domain mới cho tenant này |
| suspendedAt / suspendedBy / suspendedReason | timestamptz NULL / uuid NULL / text NULL | Thời điểm + người + lý do tạm khoá gần nhất (§17.8). Lý do là nội bộ (không hiện cho khách đăng ký — form chỉ hiện trang “Tạm dừng” chung). Mở lại thì 3 cột giữ nguyên lịch sử lần khoá gần nhất, không xoá |
| brandConfig | jsonb NOT NULL (mặc định `{}`) | Branding cấp tenant (§19.3): `{ logoUrl, primaryColor, secondaryColor, fontKey }` — trường nào trống thì rơi về mặc định hệ thống khi phân giải. Logo lưu ở object storage dưới tiền tố `tenants/<tenantId>/branding/` (§17.3) |
| createdBy | uuid NULL | Super Admin tạo; NULL với tenant mặc định seed |

**`event_domains`** (SaaS §17 — 1 sự kiện có 0..n custom domain + đúng 1 subdomain hệ thống suy ra từ slug, không lưu thành dòng riêng)

| Cột | Kiểu | Ràng buộc / ghi chú |
|---|---|---|
| id | uuid PK | |
| tenantId | uuid FK → tenants | Phải khớp `events.tenantId` của sự kiện |
| eventId | uuid FK → events | |
| hostname | text UNIQUE | FQDN thường (lowercase, không scheme, không path), ví dụ `dangky.skyzen.vn` |
| type | enum `CUSTOM` | Subdomain hệ thống không lưu ở bảng này (suy ra từ `events.slug` + root domain §13) |
| isPrimary | bool | Đúng 1 domain `ACTIVE` được đặt primary / sự kiện; domain primary quyết định link + QR mới phát (§17.6) |
| status | enum `PENDING_DNS,PENDING_VERIFY,SSL_PENDING,ACTIVE,FAILED,DISABLED` | Vòng đời §17.5; chỉ `ACTIVE` mới phục vụ traffic |
| txtToken | text NULL | Token xác minh sở hữu (ngẫu nhiên ≥ 32 ký tự); xoá sau khi ACTIVE |
| providerDomainId | text NULL | ID domain ở Vercel Domains API (provider Vercel Domains API) |
| sslStatus | text NULL | Trạng thái chứng chỉ do provider trả về, lưu nguyên văn để hiển thị |
| lastCheckedAt / lastError | timestamptz NULL / text NULL | Kết quả kiểm tra DNS/SSL gần nhất |
| verifiedAt | timestamptz NULL | |

Unique: `(hostname)` toàn hệ thống — một hostname không thuộc 2 sự kiện/tenant. Partial unique index: đúng 1 `isPrimary = true AND status = 'ACTIVE'` cho mỗi `eventId`.

**`events`** (thêm `tenantId` theo quy tắc đầu §9.1)

| Cột | Kiểu | Ràng buộc / ghi chú |
|---|---|---|
| id | uuid PK | |
| tenantId | uuid FK → tenants | NOT NULL; mọi truy vấn lọc theo cột này |
| name | text | Bắt buộc, 3–150 ký tự |
| slug | text UNIQUE | Sinh từ tên (bỏ dấu, kebab-case) + hậu tố ngẫu nhiên 4 ký tự nếu trùng; Admin sửa được trước khi OPEN. Giữ UNIQUE toàn hệ thống (không nới thành unique theo tenant) vì slug còn là nhãn subdomain `<slug>.checkin.picity.vn` ở §17.4 — trùng slug giữa 2 tenant sẽ trùng subdomain |
| description | text NULL | |
| startsAt / endsAt | timestamptz | endsAt > startsAt |
| location | text | Bắt buộc |
| coverImageUrl | text NULL | Ảnh bìa hiện ở form + thiệp |
| capacity | int NULL | NULL = không giới hạn. Tính theo số người (1 + plannedGuestCount), xem §25.5 |
| presetKey | enum `LE_MO_BAN,THAM_QUAN_NHA_MAU,SU_KIEN_MO` NULL | Loại sự kiện đã chọn lúc tạo (§25.1); chỉ để biết sự kiện được tạo từ bộ nào — logic chạy thật không đọc cột này |
| registrationMode | enum `OPEN,APPROVAL,INVITE_ONLY` | Một trường duy nhất cho cách đăng ký (§25.4); mặc định chép từ preset (§25.1). `INVITE_ONLY` = chỉ SĐT trong danh sách mời + chờ duyệt mới có vé. Không có cột cờ danh sách mời riêng |
| slotsEnabled | bool | Mặc định chép từ preset (§25.3) |
| companionsEnabled | bool | Mặc định chép từ preset (§25.6) |
| allowDuplicatePhone | bool | Cho phép 1 SĐT đăng ký nhiều lần cho cùng sự kiện (§6.5). Mặc định `false` (chặn trùng). Admin đặt ở Wizard bước 2 / tab Cấu hình. Khi `false`: 1 SĐT chỉ có tối đa 1 đăng ký chưa huỷ; khi `true`: cho phép đăng ký lại, tối đa 3 lần/SĐT/sự kiện theo §6.4. |
| reminderConfig | jsonb | `{ autoEnabled: bool, offsetsHours: number[] }` — mặc định chép từ preset (§25.7) |
| notifyOnRejection | bool | Gửi email thông báo khi từ chối đăng ký chờ duyệt (§25.4); mặc định chép từ preset (bật ở 2 preset phải duyệt) |
| consentConfig | jsonb | `{ textVersion: text, checkboxLabel: text }` — văn bản đồng ý đang áp dụng (1 ô duy nhất, §25.9), lấy từ văn bản pháp chế đã duyệt; trang Chính sách quyền riêng tư dùng cùng `textVersion` |
| registrationDeadline | timestamptz | Mặc định = startsAt |
| ticketPrefix | text | Mặc định `PCT` |
| ticketExpiresAt | timestamptz NULL | NULL = dùng mặc định cuối ngày sự kiện + 12h |
| status | enum `DRAFT,OPEN,CLOSED,ARCHIVED,CANCELLED,DELETED` | Mặc định DRAFT. `CANCELLED` = hủy sự kiện, `DELETED` = xóa mềm (khôi phục trong 30 ngày, §10.8 nhóm 10) |
| cancelledReason | text NULL | Lý do hủy sự kiện (bắt buộc khi chuyển CANCELLED) |
| deletedAt | timestamptz NULL | Thời điểm xóa mềm (NULL khi chưa xóa) |
| deletedBy | uuid NULL (FK → `users.id`) | Super Admin đã xóa mềm |
| deleteReason | text NULL | Lý do xóa (bắt buộc khi xóa) |
| formConfig | jsonb | Cấu hình trường §10.2 (bật/tắt/bắt buộc/thứ tự/nhãn/tuỳ chọn select) |
| invitationConfig | jsonb | Màu thiệp, logo, bật/tắt từng khối nội dung thiệp, và `templateId` (FK logic → `invitation_templates.id`, §19.2) — sự kiện chưa chọn mẫu thì dùng mẫu mặc định của hệ thống khi phân giải, không để null khi render |
| landingConfig | jsonb NOT NULL (mặc định `{}`) | Nội dung landing page (§19.4): `{ heroTitle, heroSubtitle, heroImageUrl, countdownEnabled, introHtml (đã làm sạch), agenda: [{time, title, description}], locationText, mapEmbedUrl, footerContact, formAnchorVisible }` — nội dung do Admin soạn bằng form; `mapEmbedUrl` là link nhúng bản đồ do Admin dán vào, hệ thống không tự sinh (§16 câu 15) |
| brandOverride | jsonb NULL | Ghi đè branding riêng của sự kiện (§19.3): cùng hình dạng `brandConfig`; NULL hoặc trường trống = kế thừa tầng dưới. Chỉ các trường có giá trị mới ghi đè |
| embedConfig | jsonb NOT NULL (mặc định `{"enabled": false, "allowedOrigins": []}`) | Cấu hình nhúng form vào trang của khách (§26): `{ enabled: bool, allowedOrigins: string[] }` — `allowedOrigins` là danh sách địa chỉ gốc đã chuẩn hoá (giao thức + tên miền + cổng nếu có, không đường dẫn, không ký tự thay thế), tối đa 10 mục; `enabled = true` mà danh sách rỗng là cấu hình không hợp lệ và server đối xử như đang tắt cho tới khi có ít nhất 1 mục hợp lệ |
| lcdConfig | jsonb | Thời lượng màn chào (giây, mặc định 10), nội dung màn chờ, hiện số liệu tổng hay không |
| createdBy | uuid FK → users | |

**`invitation_templates`** (thư viện mẫu thiệp hệ thống, §19.2 — seed dữ liệu hệ thống, không phải dữ liệu sự kiện)

| Cột | Kiểu | Ràng buộc / ghi chú |
|---|---|---|
| id | uuid PK | |
| key | text UNIQUE | Khoá ổn định dùng trong cấu hình/seed, ví dụ `navy-sang-trong`, `hien-dai-cyan`, `toi-gian`, `le-hoi` (danh sách mặc định ở §16 câu 14) |
| name | text | Tên hiển thị cho Admin chọn, bằng ngôn ngữ người dùng (§18.2) |
| layout | jsonb | Bố cục của mẫu: kích thước thiệp, vùng/vị trí ảnh đại diện, QR, tên, sự kiện; bảng màu riêng của mẫu; `fontKey`. Chỉ khác nhau ở các thành phần này (§19.2) |
| isSystem | bool | Phase 1 mọi dòng đều `true` |
| tenantId | uuid FK → tenants NULL | Phase 1 luôn NULL (mẫu hệ thống dùng chung). Cột để dành cho phase sau; **không** dùng để cho tenant tự tạo mẫu ở Phase 1 (§19.2) |
| isActive | bool | Mẫu đã bị tắt không chọn mới được, nhưng thiệp đã render bằng mẫu đó vẫn giữ nguyên cho tới khi tạo lại |
| sortOrder | int | Thứ tự hiện trong bộ chọn mẫu |

Seed các mẫu này cùng seed hệ thống ở §14 bước 1. Việc seed mẫu hệ thống không mâu thuẫn với §0 mục 6: mục 6 cấm hard-code dữ liệu mẫu của wireframe (tên sự kiện/sale/số liệu) vào production, còn thư viện mẫu là cấu hình sản phẩm.

**`agencies`** (Sàn theo từng sự kiện): `id`, `tenantId FK`, `eventId FK`, `name`, `isActive bool`, `sortOrder int`, `quota int NULL` (hạn mức số đăng ký của Sàn trong sự kiện, §25.5; NULL = không đặt hạn mức riêng). Unique (tenantId, eventId, name).

**`registrations`**

| Cột | Kiểu | Ràng buộc / ghi chú |
|---|---|---|
| id | uuid PK | |
| eventId | uuid FK → events | |
| agencyId | uuid FK → agencies | |
| fullName | text | |
| phone | text | Dạng đã chuẩn hoá `0xxxxxxxxx` |
| email | text | |
| avatarUrl | text NULL | NULL = dùng avatar initials sinh động |
| customFields | jsonb | Giá trị các trường tuỳ biến theo key §6.1 |
| status | enum `PENDING_APPROVAL,REGISTERED,CHECKED_IN,CANCELLED,EXPIRED,REJECTED` | Đồng bộ với checkedInAt: CHECKED_IN ⇔ checkedInAt NOT NULL. `PENDING_APPROVAL`/`REJECTED` chỉ xuất hiện khi sự kiện bật chế độ duyệt (§25.4); hai trạng thái này `ticketCode` để NULL cho tới khi được duyệt |
| attendeeTypeId | uuid FK → attendee_types | Loại người tham dự (§25.2); bắt buộc với mọi đăng ký |
| timeSlotId | uuid FK → event_time_slots NULL | Khung giờ (§25.3); NOT NULL khi sự kiện bật khung giờ, NULL khi không bật |
| plannedGuestCount | int NOT NULL (mặc định 0) | Số người đi cùng dự kiến (§25.6); luôn 0 khi sự kiện tắt người đi cùng |
| checkedInPartySize | int NULL | Tổng số người dự kiến đã đến = 1 + `plannedGuestCount`, hệ thống tính tự động và ghi cùng lúc check-in (§25.6); NULL = chưa check-in. **Không có cột `actualGuestCount` trong bảng này ở bất kỳ migration nào** — số người thực vào không thu thập ở luồng quét (§10.1); nếu sau này cần số chính xác thì BTC sửa `checkedInPartySize` trong chi tiết đăng ký, có ghi audit (§10.4) |
| registrationSource | enum `PUBLIC,WALK_IN,ADMIN` | Nguồn tạo đăng ký; `WALK_IN` = đăng ký tại quầy (§25.6) |
| inviteEntryId | uuid FK → invite_list_entries NULL | Dòng danh sách mời đã đối chiếu khớp (§25.4) |
| approvedBy / approvedAt / rejectionReason | uuid FK → users NULL / timestamptz NULL / text NULL | Kết quả duyệt (§25.4) |
| ticketCode | text UNIQUE NULL | §7.1; NULL khi đang chờ duyệt / bị từ chối (§25.4) — chỉ sinh khi đăng ký chuyển sang REGISTERED |
| ticketSignature | text | Chữ ký hiện hành; đổi khi cấp lại vé |
| ticketVersion | int | Bắt đầu 1, +1 mỗi lần cấp lại |
| invitationImageUrl | text NULL | PNG thiệp đã render |
| checkedInAt | timestamptz NULL | |
| checkedInBy | uuid FK → users NULL | Lễ tân thực hiện; NULL nếu check-in hộ bởi Admin vẫn phải ghi user Admin đó |
| checkinMethod | enum `QR,MANUAL,ADMIN` NULL | |
| sourceIp / userAgent | text NULL | Log chống spam §6.4 |

Unique constraint: `(eventId, phone)` với điều kiện status NOT IN ('CANCELLED','REJECTED','EXPIRED') — triển khai bằng partial unique index (Postgres) để cho phép đăng ký lại sau khi huỷ / bị từ chối (§6.5, §25.4).

**`users`** (tài khoản nội bộ — quản lý đầy đủ ở §11.1/§11.2, §12.3)

| Cột | Kiểu | Ràng buộc / ghi chú |
|---|---|---|
| id | uuid PK | |
| tenantId | uuid FK → tenants NULL | NULL **chỉ** dành cho Super Admin — tài khoản không thuộc tenant nào; mọi user còn lại bắt buộc có tenantId |
| authUserId | uuid UNIQUE NULL | Liên kết tài khoản Supabase Auth (§12.3). NULL chỉ khi tài khoản vừa tạo, chưa gửi lời mời đặt mật khẩu xong — không được dùng để đăng nhập khi NULL. **Không có cột `passwordHash` trong bảng này ở bất kỳ migration nào** — mật khẩu do Supabase Auth giữ, app không tự lưu hash |
| name | text | Họ tên hiển thị (bắt buộc khi tạo; user tự sửa được ở trang cá nhân §11.1) |
| email | text UNIQUE | Duy nhất toàn hệ thống (§17.3) — một email chỉ thuộc 1 tài khoản; dùng để đăng nhập + nhận email mời/quên mật khẩu |
| phone | text NULL | SĐT của user (chuẩn hoá `0xxxxxxxxx` khi là số Việt Nam); để Admin/Super Admin liên hệ khi user quên mật khẩu hoặc bị khoá; user tự sửa được |
| avatarUrl | text NULL | Ảnh đại diện user (tuỳ chọn, upload theo §6.3); chỉ hiện trong Admin, không hiện trên LCD/thiệp của khách |
| role | enum `SUPER_ADMIN,ADMIN,EVENT_MANAGER,RECEPTIONIST,VIEWER` | Vai trò hệ thống (§11) |
| isActive | bool | `false` = tài khoản bị khoá (Admin/Super Admin khoá) hoặc chưa đặt mật khẩu xong — không đăng nhập được, session hiện hữu bị thu hồi ngay |
| inviteState | enum `PENDING,ACCEPTED,EXPIRED,FAILED` NOT NULL (mặc định `PENDING`) | Trạng thái lời mời đặt mật khẩu (§17.8, §11.1): `PENDING` = đã gửi, chờ đặt (link 48 giờ); `ACCEPTED` = đã đặt xong; `EXPIRED` = quá 48 giờ; `FAILED` = gửi email lỗi. Tài khoản chỉ `ACCEPTED` mới đăng nhập được |
| inviteExpiresAt | timestamptz NULL | Hạn link mời đặt mật khẩu hiện hành (48 giờ từ lúc gửi/gửi lại); hết hạn thì link cũ vô hiệu ngay |
| mustChangePassword | bool NOT NULL (mặc định `false`) | `true` = lần đăng nhập tới bắt buộc đổi mật khẩu trước khi vào Admin (dùng khi Admin đặt lại mật khẩu cho user, §11.2) |
| passwordChangedAt | timestamptz NULL | Lần đổi mật khẩu gần nhất (để Super Admin kiểm tra tài khoản lâu không đổi mật khẩu) |
| failedLoginCount | int NOT NULL (mặc định 0) | Số lần đăng nhập sai liên tiếp; về 0 khi đăng nhập đúng (§12.3) |
| lockedUntilAt | timestamptz NULL | Khoá tạm do sai mật khẩu nhiều lần (§12.3): tới thời điểm này thì không đăng nhập được; NULL = không bị khoá tạm. Admin/Super Admin mở khoá sớm được (§11.1) |
| lastLoginAt | timestamptz NULL | Lần đăng nhập thành công gần nhất (hiện ở danh sách user + chi tiết tenant §10.6) |
| createdBy | uuid NULL | Người tạo tài khoản (Admin của tenant / Super Admin); NULL với tài khoản seed |

Ràng buộc ở DB: `role = 'SUPER_ADMIN' ⇔ tenantId IS NULL`. Lễ tân/BTC được gán vào sự kiện qua bảng **`event_assignments`**: `id`, `tenantId FK` (phải khớp tenant của event và của user), `eventId FK`, `userId FK`, `assignmentRole` (vai trò trong sự kiện đó, mặc định = users.role), unique (eventId, userId).

**`email_logs`**: `id`, `tenantId FK`, `registrationId FK`, `eventId FK`, `type` enum `INVITATION,REMINDER,THANK_YOU`, `reminderOffsetHours int NULL` (mốc nhắc tự động đã gửi, ví dụ 24 hoặc 3 — dùng để chống gửi trùng mốc, §25.7), `toEmail`, `fromDomain NULL` (domain gửi thực tế sau phân giải §17.6 — NULL ở bản ghi cũ/single-tenant thì hiểu là `APP_BASE_URL`), `route` enum `SYSTEM,TENANT,DOMAIN,FALLBACK` *(thêm 2026-11-19 theo C.2)*, `fallbackReason` text NULL *(thêm 2026-11-19 theo C.2 — lý do chuyển sang hệ thống hoặc lỗi giữ chờ)*, `subject`, `status` enum `QUEUED,SENT,FAILED,BOUNCED,UNKNOWN` *(thêm `UNKNOWN` 2026-11-19 theo C.3 khi hết giờ chờ)*, `providerMessageId NULL`, `errorMessage NULL`, `sentBy` enum `SYSTEM,USER_SELF,ADMIN`, `createdAt`, `sentAt NULL`.

**`email_suppressions`** *(thêm 2026-11-19 theo C.8)*: `id`, `tenantId FK NULL` (`NULL` = áp toàn hệ thống khi có khiếu nại thư rác `COMPLAINT`; NOT NULL theo từng tenant khi `HARD_BOUNCE` hoặc `UNSUBSCRIBED`), `emailNormalized text NOT NULL` (chuẩn hoá chữ thường, bỏ khoảng trắng), `reason` enum `HARD_BOUNCE,COMPLAINT,UNSUBSCRIBED`, `createdAt`. Unique theo `(tenantId, emailNormalized, reason)` với `NULLS NOT DISTINCT` (hoặc partial unique index cho trường hợp `tenantId IS NULL`). Kiểm tra trước khi gửi ở §8.4.

**`email_settings`**: phạm vi cấu hình theo `scope` — ở single-tenant có đúng 1 dòng `scope = SYSTEM`. Khi bật SaaS (§17.6): mỗi tenant có tối đa 1 dòng `scope = TENANT`, và mỗi custom domain đã xác thực có tối đa 1 dòng `scope = DOMAIN` (chỉ chứa `fromName`/`fromEmail`/`replyTo` và trạng thái xác thực SPF/DKIM/DMARC; credential ESP vẫn dùng của tenant — chỉ áp dụng khi dòng `TENANT` đang `ACTIVE`, hoặc credential `SYSTEM` nếu cấu hình hệ thống hỗ trợ domain khách đã xác thực; nếu chưa có credential hợp lệ cho domain riêng thì `resolveEmailRoute` rơi về đường `SYSTEM` để tránh lỗi DMARC). Cột: `id`, `tenantId FK NULL` (NULL chỉ khi `scope = SYSTEM`), `scope` enum `SYSTEM,TENANT,DOMAIN`, `eventDomainId FK NULL` (bắt buộc khi `scope = DOMAIN`), `providerType` enum `SMTP,RESEND,SENDGRID,SES,BREVO` (BREVO thêm bởi migration 0005 — spec cũ ghi thiếu, bổ sung cho khớp code), `customEmailServerEnabled bool NOT NULL (mặc định `false`)` — giữ nguyên là ý muốn bật/tắt "Dùng email riêng" của người dùng ở §10.5, chỉ có ý nghĩa với dòng `scope = TENANT`, **`customEmailStatus` enum `OFF,UNVERIFIED,ACTIVE,DEGRADED` NOT NULL (mặc định `OFF` — thêm 2026-11-19 theo C.2)** — trạng thái thật của đường gửi riêng (chỉ `ACTIVE` mới được dùng để gửi; mọi trạng thái khác gửi qua hệ thống hoặc giữ chờ nếu `fallbackToSystem = false`), **`customEmailVerifiedAt` timestamptz NULL *(thêm 2026-11-19)* — lần gửi thử thành công gần nhất**, **`customEmailFailStreak` int NOT NULL (mặc định `0` — thêm 2026-11-19)* — số lỗi chắc chắn liên tiếp**, **`customEmailLastErrorAt` timestamptz NULL *(thêm 2026-11-19)* — lần lỗi gần nhất**, **`fallbackToSystem` bool NOT NULL (mặc định `true` [ĐỀ XUẤT — CHƯA CHỐT, xem Phase 2 §16] — thêm 2026-11-19 theo C.2)* — tenant chọn: lỗi chắc chắn thì tự gửi qua hệ thống (mặc định) hay chỉ báo lỗi, không gửi**, `fromName`, `fromEmail`, `smtpHost NULL`, `smtpPort NULL`, `smtpUser NULL`, `smtpPassEncrypted NULL`, `apiKeyEncrypted NULL`, `replyTo NULL`, `invitationSubject`, `invitationBodyHtml`, `reminderSubject`, `reminderBodyHtml`, `thankYouSubject NULL`, `thankYouBodyHtml NULL`, `updatedBy`, `updatedAt`. Chuyển trạng thái `customEmailStatus`: tắt nút → `OFF`; bật nút hoặc sửa bất kỳ thông tin kết nối nào (host, cổng, tài khoản, khoá, địa chỉ gửi) → `UNVERIFIED`; `UNVERIFIED` + gửi thử thành công → `ACTIVE` và ghi `customEmailVerifiedAt`; `ACTIVE` + 3 lỗi chắc chắn liên tiếp hoặc > 30% lỗi trong 20 thư gần nhất → `DEGRADED` và báo Admin một lần; `DEGRADED` + kiểm tra định kỳ mỗi 15 phút thành công (chỉ kết nối và xác thực, không gửi thư) → tự về `ACTIVE`. Partial unique index: 1 dòng / (scope, tenantId) và 1 dòng / eventDomainId. Credential lưu mã hoá có xác thực bằng `APP_ENCRYPTION_KEY` (mỗi bản ghi một nonce ngẫu nhiên riêng và mã phiên bản khoá, §12/§13), không bao giờ trả về client (API chỉ trả `hasApiKey: true/false`), không ghi log. Chỉ Admin của tenant sửa được dòng của tenant mình (khi lưu thay đổi email riêng bắt buộc xác nhận lại mật khẩu + 2FA theo C.7); dòng `SYSTEM` chỉ Super Admin sửa (§11, §17.8).

**`jobs`** (hàng đợi §5): `id`, `tenantId FK` *(luôn NOT NULL theo quy tắc đầu §9.1 / §17.3)*, `type` enum `RENDER_INVITATION,SEND_EMAIL,SEND_REMINDER,PUSH_REGISTRATION,IMPORT_INVITES`, **`priority` int NOT NULL (mặc định `0` — thêm 2026-11-19 theo C.1/C.4: thư `SYSTEM_CRITICAL` có mức ưu tiên cao hơn, luôn xử lý trước thư hàng loạt `EVENT`)**, `payload jsonb`, `dedupeKey text NULL` (unique khi có — chống tạo trùng việc nhắc lịch / đẩy dữ liệu), `status` enum `QUEUED,RUNNING,SUCCEEDED,FAILED`, `attempts int`, `lastError text NULL`, `runAfter timestamptz` *(dùng dời sang ngày hôm sau khi vượt hạn mức ngày C.4 hoặc trần dự phòng C.3)*, `createdAt`, `updatedAt`.

Các bảng của §25 (`attendee_types`, `event_time_slots`, `invite_list_entries`, `invite_imports`, `event_integrations`, `integration_deliveries`, `registration_consents`) khai ở §25.11 — cùng quy tắc `tenantId` ở đầu mục này.

**`audit_logs`**: `id`, `tenantId FK NULL` (tenant bị tác động; NULL với hành động ở tầng hệ thống), `actorUserId FK NULL` (NULL = hành động public/hệ thống), `action` text (ví dụ `event.open`, `ticket.revoke`, `ticket.reissue`, `registration.cancel`, `registration.manual_checkin`, `registration.party_size.change` (§25.6 — sửa `checkedInPartySize`, ghi giá trị cũ/mới + lý do), `email.resend`, `settings.email.update`, `event.embed.update`, `user.role.change`, và khi bật SaaS: `tenant.create`, `tenant.suspend`, `tenant.plan.change`, `domain.add`, `domain.verify`, `domain.primary.change`, `domain.remove` — §17.8; và khi bật Super Admin toàn quyền (§10.8): `event.update` (Super Admin sửa sự kiện của tenant, kèm giá trị trước/sau), `event.close`, `event.cancel`, `event.delete`, `event.hard_delete`, `event.restore`, `super.event.view` (Super Admin xem chi tiết sự kiện/đăng ký của tenant — ghi tóm tắt, không ghi SĐT/Email vào audit), `break_glass.start`, `break_glass.end`, `tenant.data_request.create`, `tenant.data_request.execute`, `announcement.send`, `feature_flag.change`), `entityType`, `entityId`, `detail jsonb` (giá trị trước/sau ở mức cần thiết, **không** ghi password/secret, **không** ghi SĐT/Email của người đăng ký vào audit), `ip`, `createdAt`.

**Các bảng của Super Admin toàn quyền (§10.8) — thêm ở migration mới (đánh số tiếp theo sau migration gần nhất, cùng migration với `events.status` mở rộng CANCELLED/DELETED; không sửa migration cũ, xem §24):**

**`tenant_announcements`**: `id`, `tenantId FK NULL` (NULL = gửi tất cả tenant), `planTarget text NULL` (chỉ gửi tenant dùng gói này — dùng khi `tenantId` NULL), `title`, `body`, `createdBy FK → users.id` (Super Admin), `isActive bool` (mặc định true), `expiresAt timestamptz NULL` (NULL = hiện tới khi tắt), `createdAt`. Banner hiện trong Tenant Admin Portal khi Admin đăng nhập, tới khi `isActive = false` hoặc quá `expiresAt`. Không lưu trạng thái đã đọc theo user ở Phase 1.

**`support_tickets`**: `id`, `tenantId FK`, `title`, `content`, `status` enum `OPEN,IN_PROGRESS,RESOLVED` (mặc định OPEN), `createdBy FK → users.id NULL` (NULL = ghi lại từ email ngoài hệ thống), `resolvedBy FK → users.id NULL`, `resolvedAt timestamptz NULL`, `createdAt`, `updatedAt`. Phase 1: tenant gửi yêu cầu qua email ngoài hệ thống, Super Admin ghi lại nội dung + trạng thái xử lý ở đây (API #42); không có chat hỗ trợ trong hệ thống.

**`login_history`**: `id`, `userId FK → users.id`, `tenantId FK NULL` (NULL = Super Admin), `ip`, `userAgent text NULL`, `success bool`, `createdAt`. Ghi **mọi** lần đăng nhập (thành công + thất bại) — dùng cho cảnh báo đăng nhập bất thường ở §10.8 nhóm 7 (≥ 5 lần sai / 1 tài khoản / 15 phút, hoặc IP chưa từng dùng cho tài khoản đó). Không ghi mật khẩu hay token. Giữ 90 ngày, quá hạn xóa theo batch ở cron (không phải job tự xóa dữ liệu đăng ký — §21 chỉ cấm tự xóa dữ liệu đăng ký/khách, không cấm xoay vòng log đăng nhập; thời hạn 90 ngày ghi rõ ở đây, không tự đổi).

**`feature_flags`**: `id`, `tenantId FK`, `featureKey text` (ví dụ `custom_domains`, `embed`, `walk_in`), `enabled bool`, `updatedBy FK → users.id`, `updatedAt`. Unique (`tenantId`, `featureKey`). Công tắc tính năng theo tenant ở §10.8 nhóm 5 — mặc định mọi tính năng bật, Super Admin chỉ tắt khi cần (ví dụ tắt custom domain cho tenant dùng thử).

**`break_glass_sessions`**: `id`, `superAdminId FK → users.id`, `tenantId FK`, `reason text` (bắt buộc, không được trống), `startedAt`, `expiresAt` (tối đa `startedAt + 30 phút`), `endedAt timestamptz NULL` (NULL = đang mở), `createdAt`. Mọi hành động trong phiên gắn cờ `break_glass=true` trong `audit_logs` (§10.8 nhóm 9). Một Super Admin chỉ có tối đa 1 phiên đang mở cho 1 tenant tại 1 thời điểm.

**`tenant_data_requests`**: `id`, `tenantId FK`, `type` enum `EXPORT,DELETE` (xuất dữ liệu / xóa dữ liệu 1 tenant theo Luật Bảo vệ DLCN 91/2025), `status` enum `PENDING,APPROVED,EXECUTED,REJECTED` (mặc định PENDING), `requestedBy FK → users.id`, `decidedBy FK → users.id NULL`, `reason text`, `executedAt timestamptz NULL`, `createdAt`, `updatedAt`. `DELETE` chỉ thực thi sau xác nhận 2 bước của Super Admin + ghi audit `tenant.data_request.execute`; `EXPORT` trả file qua kênh an toàn, không gửi qua email thường.

**Các bảng của §28 (U6 + U7) — thêm ở migration U6/U7 (đánh số tiếp theo sau migration gần nhất, không sửa migration cũ, xem §24):**

**`totp_backup_codes`**: `id`, `userId FK → users.id`, `codeHash text` (mã dự phòng 2FA đã băm, dùng 1 lần), `usedAt timestamptz NULL` (NULL = chưa dùng), `createdAt`. (§28.4)

**`data_snapshots`**: `id`, `tenantId FK`, `createdAt`, `type` enum `AUTO,MANUAL`, `storagePath text` (đường dẫn file mã hoá trong bucket riêng), `sizeBytes int`, `registrationCount int`, `eventCount int`. (§28.10)

**`restore_requests`**: `id`, `tenantId FK`, `requestedBy FK → users.id`, `scope` enum `TENANT,EVENT`, `eventId FK NULL`, `snapshotId FK NULL`, `reason text`, `status` enum `PENDING,APPROVED,REJECTED,DONE` (mặc định PENDING), `handledBy FK → users.id NULL`, `handledAt timestamptz NULL`, `createdAt`. (§28.10)

**`data_subject_requests`**: `id`, `tenantId FK`, `registrationId FK NULL`, `requesterName text`, `requesterContact text` (SĐT/email, che bớt khi hiển thị), `type` enum `DELETE,CORRECT,EXPORT`, `detail text`, `status` enum `PENDING,IN_PROGRESS,DONE,REJECTED` (mặc định PENDING), `dueAt timestamptz`, `handledBy FK → users.id NULL`, `handledAt timestamptz NULL`, `note text`, `createdAt`. (§28.11)

### 9.1.1. Sơ đồ quan hệ dữ liệu (ERD) — đọc để hiểu nhanh toàn bộ DB

Mục này là bản đồ hình của §9.1 và §25.11, để người đọc và AI Coding nắm quan hệ trước khi đọc chi tiết từng cột. ERD không thay thế §9.1 / §25.11: kiểu dữ liệu, ràng buộc, unique, mặc định và ghi chú nghiệp vụ lấy đúng ở hai mục đó. Nếu ERD và §9.1 / §25.11 khác nhau, §9.1 / §25.11 thắng và ERD phải sửa theo.

Cách đọc sơ đồ (ký pháp crow's foot của Mermaid):

- `||--o{` = một-nhiều bắt buộc ở phía một: 1 dòng ở bảng trái liên kết tới 0, 1 hoặc nhiều dòng ở bảng phải.
- `|o--o{` = một-nhiều tuỳ chọn: phía một có thể không có, vì khoá ngoại ở phía nhiều được phép NULL.
- `||--||` = một-một bắt buộc cả hai phía; `||--o|` = một–không/một: phía trái có tối đa 1 dòng liên kết ở phía phải (ví dụ 1 sự kiện có tối đa 1 cấu hình đẩy dữ liệu, có thể chưa có cấu hình nào).
- `PK` = khoá chính, `FK` = khoá ngoại, `UK` = unique. Cột không ghi gì là cột thường.
- Trong sơ đồ chỉ liệt kê khoá chính, khoá ngoại và các cột định hình quan hệ / trạng thái chính. Toàn bộ cột còn lại (jsonb cấu hình, nội dung, mốc thời gian phụ) nằm ở §9.1 / §25.11.

30 bảng chia thành 5 nhóm để đọc *(cập nhật 2026-11-19: 29 → 30 do bổ sung `email_suppressions`)*:

| Nhóm | Bảng | Vai trò trong 1 câu |
|---|---|---|
| Tổ chức & sự kiện | `tenants`, `users`, `event_assignments`, `events`, `event_domains`, `invitation_templates`, `email_settings` | Ai dùng hệ thống, thuộc tổ chức nào, được gán vào sự kiện nào, sự kiện mở ở domain nào |
| Đăng ký & check-in | `agencies`, `attendee_types`, `event_time_slots`, `registrations`, `invite_imports`, `invite_list_entries`, `registration_consents` | Ai đăng ký, thuộc Sàn / loại / khung giờ nào, có vé chưa, đã vào chưa, đã đồng ý với Chính sách quyền riêng tư chưa |
| Gửi & tích hợp | `email_logs`, `email_suppressions`, `jobs`, `event_integrations`, `integration_deliveries` | Thiệp / email / nhắc lịch đã gửi chưa, địa chỉ bị loại trừ (trả về / khiếu nại / dừng nhận), việc nền đang chạy, dữ liệu đã đẩy ra ngoài chưa |
| Kiểm soát | `audit_logs` | Ai đã làm gì, lên dòng nào, lúc nào — chỉ ghi, không sửa |
| Super Admin toàn quyền (§10.8) | `tenant_announcements`, `support_tickets`, `login_history`, `feature_flags`, `break_glass_sessions`, `tenant_data_requests`, `totp_backup_codes`, `data_snapshots`, `restore_requests`, `data_subject_requests` | Thông báo cho tenant, yêu cầu hỗ trợ, lịch sử đăng nhập, công tắc tính năng, phiên break-glass, yêu cầu xuất/xóa dữ liệu, mã dự phòng 2FA, snapshot sao lưu, yêu cầu khôi phục, yêu cầu về dữ liệu của người dự |

Điểm neo của toàn bộ sơ đồ: `tenants` ở trên cùng và `events` ở giữa. Mọi bảng nghiệp vụ đều mang `tenantId` trỏ về `tenants` (quy tắc đầu §9.1), và hầu hết bảng vận hành đều trỏ thêm về `events`. `registrations` là bảng trung tâm của luồng người dùng: nó nhận khoá ngoại từ sự kiện, Sàn, loại người tham dự, khung giờ, danh sách mời và người duyệt / người check-in.

**Sơ đồ 1 — Lõi: tổ chức, sự kiện, đăng ký và check-in**

```mermaid
erDiagram
    tenants ||--o{ events : "owns"
    tenants |o--o{ users : "contains (NULL only for SUPER_ADMIN)"
    users ||--o{ events : "creates (createdBy)"
    users ||--o{ event_assignments : "is assigned via"
    events ||--o{ event_assignments : "has staff"
    events ||--o{ event_domains : "has custom domains"
    tenants ||--o{ event_domains : "scopes"
    events ||--o{ agencies : "has agencies"
    events ||--o{ attendee_types : "has attendee types"
    events ||--o{ event_time_slots : "has time slots"
    events ||--o{ registrations : "has registrations"
    agencies ||--o{ registrations : "groups"
    attendee_types ||--o{ registrations : "classifies"
    event_time_slots |o--o{ registrations : "schedules (NULL if slots off)"
    users |o--o{ registrations : "approves / checks in"
    registrations ||--o{ registration_consents : "has consent records"

    tenants {
        uuid id PK
        text slug UK
        enum status
        enum plan
    }
    users {
        uuid id PK
        uuid tenantId FK "NULL only if SUPER_ADMIN"
        uuid authUserId "link to Supabase Auth"
        text email UK
        enum role
    }
    event_assignments {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        uuid userId FK
        text assignmentRole
    }
    events {
        uuid id PK
        uuid tenantId FK
        text slug UK
        enum status
        enum registrationMode
        enum presetKey "copied-from only, logic never reads it"
        jsonb embedConfig "enabled + allowedOrigins, in-row config"
        uuid createdBy FK
    }
    event_domains {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        text hostname UK
        enum status
        bool isPrimary
    }
    agencies {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        text name
        int quota "NULL = no limit"
    }
    attendee_types {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        text code UK "unique per event"
        text colorHex
        int quota "NULL = no limit"
        bool publicSelectable
    }
    event_time_slots {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        text label
        int capacity "NULL = event capacity only"
    }
    registrations {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        uuid agencyId FK
        uuid attendeeTypeId FK
        uuid timeSlotId FK "NULL if slots off"
        uuid inviteEntryId FK "NULL unless matched"
        uuid approvedBy FK "NULL until approved"
        uuid checkedInBy FK "NULL until checked in"
        text phone
        text ticketCode UK "NULL while pending / rejected"
        enum status
        enum registrationSource
        int plannedGuestCount
        int checkedInPartySize "NULL until checked in; = 1 + plannedGuestCount"
    }
    registration_consents {
        uuid id PK
        uuid tenantId FK
        uuid registrationId FK
        enum purposeKey
        bool granted
        text textVersion
        enum source
    }
```

Đọc sơ đồ 1 theo luồng thật: `tenants` tạo ra `events`; mỗi sự kiện tự định nghĩa Sàn (`agencies`), loại người tham dự (`attendee_types`) và khung giờ (`event_time_slots`) của riêng mình — không dùng chung giữa các sự kiện. Một `registrations` luôn thuộc đúng 1 sự kiện, 1 Sàn và 1 loại; thuộc 1 khung giờ chỉ khi sự kiện bật khung giờ. `users` chạm vào đăng ký ở đúng 2 vai: người duyệt (`approvedBy`) và người check-in (`checkedInBy`), cả hai đều NULL cho tới khi việc đó xảy ra.

**Sơ đồ 2 — Danh sách mời, email, hàng đợi, đẩy dữ liệu và kiểm soát**

```mermaid
erDiagram
    events ||--o{ invite_imports : "imports invite files into"
    users ||--o{ invite_imports : "imports (importedBy)"
    invite_imports ||--o{ invite_list_entries : "produces"
    events ||--o{ invite_list_entries : "has invite entries"
    agencies |o--o{ invite_list_entries : "pre-assigns (optional)"
    attendee_types |o--o{ invite_list_entries : "pre-assigns (optional)"
    event_time_slots |o--o{ invite_list_entries : "pre-assigns (optional)"
    invite_list_entries |o--o| registrations : "matches at most 1 registration"
    events ||--o{ email_logs : "sends"
    registrations ||--o{ email_logs : "receives"
    tenants |o--o{ email_suppressions : "suppresses (NULL = global complaint)"
    tenants ||--o{ jobs : "queues jobs for"
    events ||--o| event_integrations : "has at most 1 push config"
    event_integrations ||--o{ integration_deliveries : "delivers"
    registrations |o--o{ integration_deliveries : "is pushed as (NULL for TEST)"
    tenants |o--o{ email_settings : "configures (SYSTEM row has NULL tenant)"
    event_domains |o--o{ email_settings : "DOMAIN scope only"
    tenants |o--o{ audit_logs : "is audited in (NULL for system actions)"
    users |o--o{ audit_logs : "acts (NULL = public / system)"
    invitation_templates |o--o{ events : "selected via invitationConfig.templateId (logical, no DB FK)"
    tenants |o--o{ tenant_announcements : "receives (NULL = all tenants)"
    tenants ||--o{ support_tickets : "files support requests"
    users ||--o{ login_history : "logs in"
    tenants ||--o{ feature_flags : "has feature switches"
    tenants ||--o{ break_glass_sessions : "is accessed via break-glass"
    tenants ||--o{ tenant_data_requests : "requests export / deletion"
    tenants ||--o{ data_snapshots : "is snapshotted"
    tenants ||--o{ restore_requests : "requests restore"
    tenants ||--o{ data_subject_requests : "files data requests"
    users ||--o{ totp_backup_codes : "has backup codes"

    invite_imports {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        uuid importedBy FK
        int totalRows
        int importedCount
    }
    invite_list_entries {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        uuid importId FK
        uuid agencyId FK "NULL if not pre-assigned"
        uuid attendeeTypeId FK "NULL if not pre-assigned"
        uuid timeSlotId FK "NULL if not pre-assigned"
        uuid registrationId FK "NULL until claimed"
        text phone
        enum status "INVITED or CLAIMED"
    }
    email_logs {
        uuid id PK
        uuid tenantId FK
        uuid registrationId FK
        uuid eventId FK
        enum type "INVITATION REMINDER THANK_YOU"
        enum route "SYSTEM TENANT DOMAIN FALLBACK"
        text fallbackReason "NULL unless fallback or wait"
        enum status "QUEUED SENT FAILED BOUNCED UNKNOWN"
        int reminderOffsetHours "NULL unless reminder"
    }
    email_suppressions {
        uuid id PK
        uuid tenantId FK "NULL = global complaint"
        text emailNormalized
        enum reason "HARD_BOUNCE COMPLAINT UNSUBSCRIBED"
        timestamptz createdAt
    }
    jobs {
        uuid id PK
        uuid tenantId FK
        enum type
        int priority "default 0, critical higher"
        enum status
        text dedupeKey UK "unique when present"
        jsonb payload "carries event / registration ids"
    }
    event_integrations {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK "UNIQUE - one config per event"
        bool enabled
        text destinationUrl
    }
    integration_deliveries {
        uuid id PK
        uuid tenantId FK
        uuid eventId FK
        uuid integrationId FK
        uuid registrationId FK "NULL for TEST"
        enum eventKind
        text dedupeKey UK
        enum status
    }
    email_settings {
        uuid id PK
        uuid tenantId FK "NULL only if scope SYSTEM"
        enum scope "SYSTEM TENANT DOMAIN"
        uuid eventDomainId FK "required if scope DOMAIN"
        enum customEmailStatus "OFF UNVERIFIED ACTIVE DEGRADED"
        timestamptz customEmailVerifiedAt
        int customEmailFailStreak
        timestamptz customEmailLastErrorAt
        bool fallbackToSystem
        text fromName
        text fromEmail
        text replyTo
    }
    audit_logs {
        uuid id PK
        uuid tenantId FK "NULL for system-level actions"
        uuid actorUserId FK "NULL = public / system"
        text action
        text entityType
        uuid entityId "logical ref, no FK"
    }
    tenant_announcements {
        uuid id PK
        uuid tenantId FK "NULL = all tenants"
        text planTarget "NULL = all plans"
        text title
        bool isActive
    }
    support_tickets {
        uuid id PK
        uuid tenantId FK
        enum status "OPEN IN_PROGRESS RESOLVED"
    }
    login_history {
        uuid id PK
        uuid userId FK
        uuid tenantId FK "NULL = Super Admin"
        text ip
        bool success
    }
    feature_flags {
        uuid id PK
        uuid tenantId FK
        text featureKey
        bool enabled
    }
    break_glass_sessions {
        uuid id PK
        uuid superAdminId FK
        uuid tenantId FK
        text reason
        timestamptz expiresAt "max startedAt + 30 min"
    }
    tenant_data_requests {
        uuid id PK
        uuid tenantId FK
        enum type "EXPORT DELETE"
        enum status "PENDING APPROVED EXECUTED REJECTED"
    }
    data_snapshots {
        uuid id PK
        uuid tenantId FK
        enum type "AUTO MANUAL"
        text storagePath
    }
    restore_requests {
        uuid id PK
        uuid tenantId FK
        enum scope "TENANT EVENT"
        enum status "PENDING APPROVED REJECTED DONE"
    }
    data_subject_requests {
        uuid id PK
        uuid tenantId FK
        enum type "DELETE CORRECT EXPORT"
        enum status "PENDING IN_PROGRESS DONE REJECTED"
    }
    totp_backup_codes {
        uuid id PK
        uuid userId FK
        timestamptz usedAt "NULL = unused"
    }
    invitation_templates {
        uuid id PK
        text key UK
        uuid tenantId FK "always NULL in Phase 1"
        bool isSystem
        bool isActive
    }
```

Đọc sơ đồ 2 theo việc vận hành: danh sách mời đi `invite_imports` → `invite_list_entries` → khớp tối đa 1 `registrations`. Mọi email đều để lại 1 dòng `email_logs` cho 1 đăng ký. Mọi việc nền (render thiệp, gửi email, nhắc lịch, đẩy dữ liệu, nhập danh sách mời) đều là 1 dòng `jobs` của 1 tenant; chi tiết sự kiện / đăng ký của việc nằm trong `payload`, bảng `jobs` không có khoá ngoại riêng tới `events` hay `registrations`. Đẩy dữ liệu ra ngoài có đúng 1 cấu hình cho mỗi sự kiện (`event_integrations.eventId` UNIQUE) và mỗi lần đẩy là 1 dòng `integration_deliveries`.

**Bảng tra quan hệ — mọi khoá ngoại trong DB**

| Quan hệ | Cardinality | Ý nghĩa nghiệp vụ |
|---|---|---|
| `tenants` → `events`, `agencies`, `attendee_types`, `event_time_slots`, `invite_imports`, `invite_list_entries`, `jobs`, `event_integrations`, `integration_deliveries`, `registration_consents`, `tenant_announcements`, `support_tickets`, `feature_flags`, `break_glass_sessions`, `tenant_data_requests`, `data_snapshots`, `restore_requests`, `data_subject_requests` | 1 – nhiều | Mọi dòng nghiệp vụ thuộc đúng 1 tenant; đây là đường cách ly dữ liệu (§12.6, §17.3) |
| `users` → `totp_backup_codes` | 1 – nhiều | Mã dự phòng 2FA của user, dùng 1 lần (§28.4) |
| `users` → `restore_requests` (`requestedBy` / `handledBy`), `data_subject_requests` (`handledBy`) | 1 – nhiều | Yêu cầu khôi phục do ai tạo/xử lý; yêu cầu về dữ liệu do ai xử lý (§28.10, §28.11) |
| `users` → `login_history` | 1 – nhiều | Mỗi lần đăng nhập là 1 dòng; Super Admin xem toàn hệ thống qua API #43 |
| `users` → `break_glass_sessions` (`superAdminId`) | 1 – nhiều | Phiên break-glass do Super Admin nào mở, cho tenant nào (§10.8 nhóm 9) |
| `users` → `tenant_announcements`, `support_tickets`, `tenant_data_requests` (`createdBy` / `requestedBy` / `decidedBy`) | 0/1 – nhiều | Ai tạo thông báo / ghi yêu cầu hỗ trợ / yêu cầu và quyết định xuất-xóa dữ liệu |
| `tenants` → `users` | 0/1 – nhiều | User thường thuộc 1 tenant; Super Admin là ngoại lệ duy nhất với `tenantId` NULL |
| `tenants` → `email_settings`, `audit_logs` | 0/1 – nhiều | NULL chỉ cho dòng `SYSTEM` của email và hành động tầng hệ thống của audit |
| `tenants` → `email_suppressions` *(thêm 2026-11-19)* | 0/1 – nhiều | NULL = khiếu nại thư rác toàn hệ thống (`COMPLAINT`); có `tenantId` = `HARD_BOUNCE` hoặc `UNSUBSCRIBED` theo tenant (§8.4, §9.1) |
| `events` → `agencies`, `attendee_types`, `event_time_slots` | 1 – nhiều | Sàn, loại và khung giờ định nghĩa riêng cho từng sự kiện, không dùng chung |
| `events` → `registrations` | 1 – nhiều | Một sự kiện có nhiều đăng ký; một đăng ký thuộc đúng 1 sự kiện |
| `agencies` / `attendee_types` → `registrations` | 1 – nhiều | Mỗi đăng ký thuộc đúng 1 Sàn và đúng 1 loại; quota kiểm tra theo hai đường này (§25.5) |
| `event_time_slots` → `registrations` | 0/1 – nhiều | Chỉ có khi sự kiện bật khung giờ; tắt thì `timeSlotId` NULL |
| `users` → `event_assignments` ← `events` | Nhiều – nhiều qua bảng nối | Lễ tân / BTC được gán vào sự kiện nào thì mới làm việc được ở sự kiện đó (§11) |
| `users` → `registrations` (`approvedBy`, `checkedInBy`) | 0/1 – nhiều, 2 khoá ngoại riêng | Cùng 1 bảng `users`, hai vai khác nhau: người duyệt và người check-in |
| `invite_list_entries` ↔ `registrations` | 0/1 – 0/1 | 1 dòng mời khớp tối đa 1 đăng ký đang hiệu lực, qua `registrations.inviteEntryId` và `invite_list_entries.registrationId` (§25.4) |
| `registrations` → `registration_consents` | 1 – nhiều | Mỗi lần đồng ý / rút lại là 1 dòng (mục đích duy nhất `PRIVACY_POLICY`); rút lại đồng ý thêm dòng mới, không sửa dòng cũ (§25.9) |
| `registrations` → `email_logs`, `integration_deliveries` | 1 – nhiều | Mỗi lần gửi email và mỗi lần đẩy dữ liệu đều là 1 dòng riêng để đếm và thử lại được |
| `events` → `event_integrations` | 1 – 0/1 | Mỗi sự kiện có tối đa 1 địa chỉ nhận đẩy dữ liệu (§25.8) |
| `events` → `event_domains` | 1 – nhiều | 1 sự kiện có nhiều custom domain nhưng đúng 1 domain `ACTIVE` được đặt primary |
| `invitation_templates` → `events` | 1 – nhiều, tham chiếu logic | Sự kiện chọn mẫu qua `events.invitationConfig.templateId` trong jsonb — không phải khoá ngoại ở DB (§19.2) |
| `jobs.payload`, `audit_logs.entityId` | Tham chiếu logic | Trỏ tới sự kiện / đăng ký / entity liên quan bằng id trong jsonb / cột thường — không phải khoá ngoại, DB không tự chặn khi entity bị xoá |

**Những điều ERD không hiện — vẫn bắt buộc như §9.1 / §25.11 ghi**

- Cột `tenantId` có ở mọi bảng nghiệp vụ và luôn phải lọc ở code (§9.2, §12.6). ERD chỉ vẽ đường `tenantId` ở các bảng lõi để sơ đồ đọc được; việc không có đường vẽ tới `tenants` trong sơ đồ 2 không có nghĩa là bảng đó thiếu `tenantId`.
- Ba unique từng phần không vẽ được bằng ký pháp ERD: đúng 1 domain primary `ACTIVE` cho mỗi sự kiện; `(eventId, phone)` của đăng ký chỉ tính khi trạng thái chưa huỷ / từ chối / hết hạn; 1 SĐT chỉ có 1 dòng mời đang chờ trong 1 sự kiện.
- Các cột jsonb (`events.formConfig`, `invitationConfig`, `landingConfig`, `brandOverride`, `lcdConfig`, `consentConfig`, `embedConfig`, `tenants.brandConfig`, `registrations.customFields`) là cấu hình nằm trong dòng, không phải bảng riêng — không tạo bảng con cho chúng. Danh sách trang được phép nhúng nằm trong `events.embedConfig.allowedOrigins`, không tạo bảng riêng cho danh sách này.
- Quan hệ sức chứa không phải khoá ngoại: 4 lớp ở §25.5 (toàn sự kiện, khung giờ, Sàn, loại) là phép đếm trên `registrations` trong cùng 1 transaction, không có bảng đếm riêng.
- Kiểm tra cho AI Coding ở Task T1: migration tạo xong, đối chiếu lại 2 sơ đồ này — đủ 30 bảng *(cập nhật 2026-11-19: 29 → 30 do thêm `email_suppressions`)*, đủ các khoá ngoại ở bảng tra trên, và `tenantId` có ở mọi bảng nghiệp vụ. Thiếu 1 bảng, 1 khoá ngoại hoặc 1 cột `tenantId` là chưa xong T1.

### 9.2. Quy tắc dữ liệu chung

- Xoá mềm cho sự kiện và đăng ký (đổi trạng thái, không `DELETE` vật lý) trừ dữ liệu nháp do Admin chủ động xoá hẳn khi sự kiện chưa từng OPEN.
- Mọi thời gian lưu UTC, hiển thị theo múi giờ `Asia/Ho_Chi_Minh`.
- SĐT và Email không bao giờ xuất hiện trong URL trừ payload QR đã ký (và payload đó cũng không chứa SĐT/Email — §7.2).
- **Cách ly tenant (SaaS §17.3):** bật Row Level Security trên mọi bảng có `tenantId`; mỗi request đặt `app.current_tenant_id` từ tenant context đã phân giải ở server (session của user nội bộ, hoặc Host header với request public) — không bao giờ lấy `tenantId` từ body/query do client gửi. Policy RLS: `tenantId = current_setting('app.current_tenant_id')::uuid`; riêng Super Admin dùng role DB bypass có chủ đích và mọi truy vấn đó phải ghi audit log.
- **Khớp nối Supabase:** kết nối qua `DATABASE_URL` dạng pooler của Supabase thường chạy bằng vai trò sở hữu bảng và **vượt qua RLS**. Vì vậy RLS ở đây là lớp phòng thủ thứ hai cho các truy vấn đi qua Supabase JS client bằng khoá publishable/anon kèm JWT của Supabase Auth; lớp cách ly chính vẫn là lọc `tenantId` ở code (§12.6) trên mọi query Drizzle. Không được viết trong tài liệu bàn giao rằng “chỉ cần RLS là đủ cách ly” khi app chính đi qua `DATABASE_URL`. Chế độ pooler phải là **transaction mode** cho các thao tác nguyên tử ở §7.3/§6.6 và không dựa vào biến phiên (session variable) giữ qua nhiều request — `app.current_tenant_id` phải đặt trong cùng transaction với query của request đó .

### 9.3. API contracts

Base: `/api`. JSON. Lỗi luôn theo mẫu: `{ "error": { "code": "STRING_CODE", "message": "Thông báo tiếng Việt" } }` + HTTP status đúng nghĩa. Public = không cần đăng nhập; các endpoint còn lại cần session + quyền theo §11 (ghi ở cột Quyền).

| # | Method & Path | Quyền | Request chính | Response thành công |
|---|---|---|---|---|
| 1 | `GET /api/public/events/[slug]` | Public | — | `{ event: {name, startsAt, endsAt, location, coverImageUrl, capacityLeft}, formConfig, agencies: [{id,name}], attendeeTypes: [{id, code, name, colorHex}] (chỉ loại được phép tự chọn), timeSlots: [{id, label, startsAt, endsAt, capacityLeft}] (rỗng khi tắt khung giờ), registrationMode, companionsEnabled, allowDuplicatePhone (§6.5), consentPurposes: [{key, label, required, text, textVersion}], landingConfig, branding: {logoUrl, primaryColor, secondaryColor, fontKey}, invitationTemplateKey }` — `landingConfig` + `branding` đã phân giải theo §19.3/§19.4 để landing render trong 1 lần gọi; khung giờ / loại đã hết hạn mức không trả `capacityLeft` chi tiết của Sàn/loại (tránh lộ hạn mức nội bộ), chỉ đánh dấu hết chỗ khi người dùng chọn; không trả dữ liệu đăng ký |
| 2 | `POST /api/public/events/[slug]/register` | Public | multipart (có avatar) hoặc JSON + avatar đã upload: `{fullName, phone, email, agencyId, attendeeTypeId, timeSlotId?, plannedGuestCount?, consents: [{purposeKey: "PRIVACY_POLICY", granted}], customFields}` | Không phải duyệt: `201 { registrationId, ticketCode, ticketUrl, invitationImageUrl }`. Phải duyệt: `202 { registrationId, status: "PENDING_APPROVAL" }` — không có ticketCode. Lỗi riêng: chưa tick đồng ý bắt buộc → `422 CONSENT_REQUIRED`; không có trong danh sách mời khi sự kiện ở chế độ `INVITE_ONLY` → `422 NOT_INVITED` (thông báo chung, không tiết lộ danh sách); hết chỗ ở bất kỳ lớp nào → `409 EVENT_FULL` / `SLOT_FULL` / `AGENCY_QUOTA_FULL` / `TYPE_QUOTA_FULL`; trùng → `409 { error.code: "DUPLICATE_PHONE", existingTicketUrl }` (existingTicketUrl chỉ có khi đăng ký cũ đã được duyệt). **Chế độ kiểm tra trùng theo thời gian thực (§6.5):** gửi cùng endpoint với `{ validateOnly: true, phone }` (chỉ cần `phone`, các trường khác tuỳ chọn) — server chỉ kiểm tra các trường đã gửi và trả lỗi như khi submit (đặc biệt `409 DUPLICATE_PHONE` kèm tên che bớt + `existingTicketUrl`) mà không tạo đăng ký; `validateOnly` không tạo `registrationId`/`ticketCode` và không ghi log đăng ký. |
| 3 | `POST /api/public/uploads/avatar` | Public | multipart file | `200 { avatarUrl }` (validate §6.3) |
| 4 | `GET /api/public/tickets/[ticketCode]` | Public (biết mã vé) | — | `{ fullName (đầy đủ cho chính chủ giữ mã), agencyName, event: {...}, status, checkedInAt, invitationImageUrl, emailMasked }` |
| 5 | `POST /api/public/tickets/[ticketCode]/send-email` | Public (biết mã vé) + rate limit §8.4 | `{ type: "INVITATION" }` | `200 { emailLogId, status: "QUEUED"\|"SENT" }` / `429` nếu chạm trần 3 thư/ngày/địa chỉ/sự kiện (C.4) hoặc 5 lần/vé/ngày / `422` nếu địa chỉ nằm trong `email_suppressions` (C.8) / `502 { error.code: "EMAIL_SEND_FAILED" }` |
| 6 | `POST /api/checkin/verify` | Lễ tân+ (theo sự kiện) | `{ payload }` (chuỗi quét được từ QR) **hoặc** `{ ticketCode, eventId }` (tra tay) — **không nhận `actualGuestCount`** (đã bỏ khỏi spec này; request nào gửi kèm trường đó thì server bỏ qua, không lỗi, không ghi) | `200 { result: "SUCCESS"\|"ALREADY_CHECKED_IN"\|"INVALID"\|"EXPIRED"\|"WRONG_EVENT", fullName, agencyName, attendeeType: {name, colorHex, receptionNote}, avatarUrl (NULL khi người dự chưa tải ảnh lên — §25.9), plannedGuestCount, checkedInPartySize, checkedInAt }` — quét QR hợp lệ là ghi check-in ngay, không bắt lễ tân nhập gì thêm: chỉ SUCCESS mới ghi check-in, và hệ thống tự tính `checkedInPartySize = 1 + plannedGuestCount` ghi cùng transaction; tra tay cần thêm bước xác nhận (xem #7) |
| 7 | `POST /api/checkin/manual` | Lễ tân+ | `{ eventId, ticketCode }` hoặc `{ eventId, phone }` + `confirm: true` — **không nhận `actualGuestCount`** | Như #6 với `checkinMethod: MANUAL`. Bước 1 (chưa confirm) chỉ tra cứu, trả thông tin để lễ tân đối chiếu mặt người/ giấy tờ rồi mới bấm xác nhận; bấm xác nhận là check-in ngay, không nhập thêm số người |
| 8 | `GET /api/lcd/[eventId]/stream` | LCD token | Supabase Realtime (đường chính, uỷ quyền bằng LCD token ở server — §5) / SSE tương thích | Events: `welcome {fullName, agencyName, attendeeTypeName, attendeeTypeColorHex, avatarUrl (NULL khi chưa tải ảnh lên — §25.9), checkedInAt, checkedInPartySize}`, `stats {registered, checkedIn, checkedInPeople}`. Fallback: `GET /api/lcd/[eventId]/state` trả check-in mới nhất + stats để polling |
| 9 | `GET/POST /api/admin/events` | BTC+ / Admin | POST: body theo Wizard bước 1 | Danh sách / tạo sự kiện (status DRAFT) |
| 10 | `GET/PATCH /api/admin/events/[id]` | BTC+ (sự kiện được gán) | PATCH từng phần: thông tin, formConfig, invitationConfig (gồm `templateId`), lcdConfig, landingConfig, brandOverride, embedConfig, status | Sự kiện đã cập nhật. Đổi status → OPEN phải qua kiểm tra §10.3. Đổi `templateId` khi sự kiện đã OPEN bị từ chối ở luồng thường (`422 TEMPLATE_LOCKED`) và phải đi qua luồng đổi mẫu ở §19.2 (xem trước + tạo lại + gửi lại). GET trả thêm `branding` đã phân giải + `invitationTemplateKey` |
| 11 | `GET /api/admin/events/[id]/registrations` | Lễ tân+ (xem) | Query: `search, agencyId, status, page, pageSize` | Phân trang `{ items, total }` — SĐT/Email đầy đủ chỉ cho BTC+; Lễ tân thấy SĐT che 3 số cuối; mỗi dòng kèm `emailSuppressed: boolean` *(thêm 2026-11-19 theo C.8)* để Admin/BTC hiển thị `"Email này không nhận được thư"` |
| 12 | `POST /api/admin/registrations/[id]/cancel` / `/reissue-ticket` / `/manual-checkin` / `/resend-email` / `/update-party-size` | BTC+ / BTC+ / Admin / BTC+ / BTC+ | `/update-party-size`: `{ checkedInPartySize, reason }` (§25.6) — chỉ với đăng ký đã `CHECKED_IN`, `reason` bắt buộc, `checkedInPartySize` ≥ 1 | Trạng thái mới; mọi hành động ghi audit log (`registration.party_size.change` ghi giá trị cũ/mới + lý do) |
| 13 | `GET /api/admin/events/[id]/export.xlsx` | Xem báo cáo+ | — | File xlsx (§10.4) |
| 14 | `GET /api/admin/events/[id]/stats` | Xem báo cáo+ | — | Số liệu Dashboard §10.4, tính từ DB + email_logs tại thời điểm gọi, kèm `byAgency: [{ agencyId, agencyName, registered, checkedIn, attendanceRatePct }]` — báo cáo theo Sàn ở §10.4 (tỉ lệ đến là số phần trăm đã làm tròn 1 chữ số thập phân, `null` khi Sàn chưa có đăng ký hợp lệ) |
| 15 | `GET/PATCH /api/admin/settings/email` + `POST /api/admin/settings/email/test` | Admin only | PATCH cấu hình §9.1 *(đổi cấu hình email riêng bắt buộc nhập lại mật khẩu + 2FA nếu có theo C.7)*; test: `{ }` *(cập nhật 2026-11-19 theo C.6: không nhận `toEmail` từ client — nếu gửi kèm địa chỉ khác email đăng nhập của Admin đang bấm thì từ chối `422`, chỉ gửi tới email của chính Admin đang bấm, giới hạn 5 lần/giờ/tenant)* | Test gửi 1 email thật ("Email kiểm tra") tới chính Admin và trả kết quả gửi (nếu thành công khi `UNVERIFIED` → chuyển `customEmailStatus = ACTIVE`) |
| 16 | `GET/POST/PATCH /api/admin/users` + `POST /api/admin/users/[id]/resend-invite` + `POST /api/admin/users/[id]/reset-password` + `POST /api/admin/users/[id]/unlock` | Admin only (trong tenant mình; Super Admin dùng API #21/#22/#34 cho user của tenant) | POST tạo user (§11.1): `{ name, email, phone?, role, eventIds? }` — tạo Supabase Auth + `users` (`isActive = false`, `inviteState = PENDING`) + gửi email mời đặt mật khẩu (48 giờ); email đã thuộc tài khoản khác → `409 USER_EMAIL_TAKEN`; vượt hạn mức tài khoản của gói (§17.9) → `422 PLAN_USER_LIMIT`. PATCH: đổi tên/SĐT/vai trò/gán sự kiện/khoá-mở (`isActive`); đổi email phải xác minh email mới trước khi áp dụng. Resend-invite: gửi lại lời mời (link mới 48 giờ, link cũ vô hiệu). Reset-password: gửi email đặt lại mật khẩu cho user + đặt `mustChangePassword = true` (§11.2) — Admin không thấy/đặt mật khẩu thay user. Unlock: mở khoá tạm do sai mật khẩu (`failedLoginCount = 0`, `lockedUntilAt = NULL`) | Danh sách user kèm trạng thái đầy đủ (§11.1) + trang chi tiết user: thông tin cá nhân, sự kiện được gán, nhật ký hoạt động của user đó (từ `audit_logs` lọc `actorUserId`), số phiên đang hoạt động. Không tự khoá được chính mình; không hạ quyền/khoá Admin cuối cùng → `422 LAST_TENANT_ADMIN`. Mọi thao tác ghi audit |
| 35 | `POST /api/auth/forgot-password` (public) + `POST /api/auth/reset-password` (public, có token) | Public | Forgot: `{ email }` — luôn trả thông báo chung, không tiết lộ email có tồn tại hay không (§11.2); gửi email link 1 lần, hết hạn 1 giờ, chỉ khi tài khoản `isActive = true` và `inviteState = ACCEPTED`. Reset: `{ token, newPassword }` — token sai/hết hạn/đã dùng → `422 RESET_TOKEN_INVALID`; mật khẩu mới không đạt chính sách → `422 WEAK_PASSWORD` | Forgot: `200 { message }` chung. Reset: đổi xong → thu hồi mọi session cũ, trả `200 { ok: true }`. Rate limit: 5 yêu cầu/giờ/email, 20 yêu cầu/giờ/IP → `429`. Mọi lần gọi ghi audit (forgot: ghi email đã chuẩn hoá, không ghi token; reset thành công: `user.password.reset.self`) |
| 36 | `GET/PATCH /api/auth/me` + `POST /api/auth/change-password` + `GET/DELETE /api/auth/sessions` | Đã đăng nhập (chính mình) | PATCH me: sửa họ tên/SĐT/ảnh đại diện của chính mình (không sửa được email/vai trò/tenant). Change-password: `{ currentPassword, newPassword, newPasswordConfirm }` — sai mật khẩu hiện tại → `422 WRONG_CURRENT_PASSWORD` (tính vào `failedLoginCount`); đổi xong thu hồi session ở thiết bị khác. Sessions: xem phiên của chính mình; DELETE 1 phiên hoặc tất cả phiên trừ phiên hiện tại | Trả thông tin cá nhân đã cập nhật + danh sách phiên (thiết bị/trình duyệt, IP, hoạt động cuối). Không user nào xem/sửa được phiên hay thông tin của user khác qua API này — sai `userId` thì `404` |
| 17 | `POST /api/admin/events/[id]/send-reminders` | BTC+ | `{ type: "REMINDER"\|"THANK_YOU" }` | Gửi hàng loạt theo hàng đợi, trả `{ queued, skipped }`; gửi nền, có tiến độ qua stats/email_logs |
| 18 | `GET/POST /api/admin/events/[id]/domains` + `DELETE /api/admin/events/[id]/domains/[domainId]` + `POST /api/admin/events/[id]/domains/[domainId]/set-primary` | Admin của tenant (BTC chỉ xem) | POST: `{ hostname }` | GET: danh sách domain của sự kiện kèm `status`, hướng dẫn DNS cần trỏ (CNAME target + TXT record) (§17.5, §17.7). POST tạo dòng `PENDING_DNS` + sinh `txtToken`, trả `{ domainId, hostname, cnameTarget, txtName, txtValue }`; vượt hạn mức gói → `422 { error.code: "PLAN_DOMAIN_LIMIT" }`; hostname đã thuộc sự kiện/tenant khác → `409 { error.code: "DOMAIN_TAKEN" }`. DELETE: gỡ domain (revoke ở provider trước, rồi `DISABLED` → xoá mềm); nếu là primary thì phải chọn primary khác trước, trừ khi sự kiện chưa OPEN. Set-primary: chỉ domain `ACTIVE` mới đặt được |
| 19 | `POST /api/admin/events/[id]/domains/[domainId]/verify` + `GET /api/admin/events/[id]/domains/[domainId]/status` | Admin của tenant | — | Verify: kiểm tra CNAME + TXT ở DNS thật, nếu đạt thì đăng ký domain với provider (§5) và chuyển trạng thái theo §17.5, trả `{ status, sslStatus, lastError }`. Status: đọc trạng thái đã lưu + làm mới từ provider (poll, không cache quá 60 giây). Kiểm tra nền định kỳ cũng cập nhật cùng các trường này (§17.5) |
| 20 | `GET /api/public/resolve` | Public (nội bộ cho middleware) | Header `Host` (server tự đọc, client không truyền tenantId) | `{ tenantId, eventId, eventSlug, domainType: "PRIMARY"\|"SUBDOMAIN"\|"CUSTOM"\|"ADMIN", effectiveBaseUrl }` — dùng cho tenant resolution §17.5; Host không khớp domain nào → `404 { error.code: "DOMAIN_NOT_FOUND" }`; khớp sự kiện ở domain tenant khác → vẫn `404` (không lộ tồn tại, §12.6) |
| 21 | `GET/POST /api/super/tenants` + `PATCH /api/super/tenants/[id]` + `POST /api/super/tenants/[id]/resend-invite` | Super Admin only | POST (tạo tenant, §17.11): `{ name, slug, plan, contactName, contactPhone, contactEmail, address?, notes?, registrationSource: "MANUAL", planStartedAt?, planExpiresAt?, allowCustomDomains?, maxCustomDomainsPerEvent?, adminEmail, adminName }` — `contactPhone`/`contactEmail` bắt buộc; `slug` kebab-case, 3–100 ký tự, duy nhất toàn hệ thống; lỗi: slug trùng → `409 TENANT_SLUG_TAKEN`, adminEmail đã thuộc tenant khác → `409 ADMIN_EMAIL_TAKEN`, thiếu trường bắt buộc → `422 VALIDATION_ERROR`. GET danh sách: query `search, plan, status, page, pageSize` (mặc định 20/trang). PATCH: sửa thông tin tenant + đổi `plan`/`planLimits`/`planExpiresAt`/`allowCustomDomains`/`maxCustomDomainsPerEvent`/`status` (suspend bắt buộc kèm `suspendedReason`); đổi `slug` chỉ cho phép khi tenant chưa có sự kiện OPEN. Resend-invite: gửi lại email mời đặt mật khẩu cho Admin đầu tiên, trả trạng thái lời mời mới | GET: danh sách tenant kèm mỗi dòng: tên, slug, gói, trạng thái, người liên hệ + SĐT, ngày tạo, `planExpiresAt`, số sự kiện (tổng/OPEN), số đăng ký tháng dương lịch hiện tại (`Asia/Ho_Chi_Minh`), mức sử dụng so với hạn mức (`{ used, limit }` cho sự kiện OPEN / đăng ký / tài khoản / custom domain). POST: trả tenant đã tạo + `inviteStatus: { sent: true/false, inviteState: "PENDING", expiresAt }` — `sent: false` là chưa xong, phải gửi lại. Mọi thao tác ghi audit (§17.8). User thuộc tenant gọi vào đây → `403` (route `/super` thì 404 theo §10.6, riêng API trả 403) |
| 22 | `GET /api/super/tenants/[id]/overview` | Super Admin only | — | Tổng quan 1 tenant (§10.6): (1) thông tin đăng ký gói đầy đủ (§17.11) + lịch sử đổi gói; (2) chỉ số tổng hợp: sự kiện (tổng/OPEN/DRAFT/CLOSED/CANCELLED/ARCHIVED/DELETED), đăng ký (tổng/tháng này/đã đến/tỉ lệ đến), email tháng này (đã gửi/thất bại), domain + trạng thái SSL; (3) danh sách user của tenant (tên, email, vai trò, `isActive`, `lastLoginAt`, trạng thái lời mời `PENDING`/`ACCEPTED`/`EXPIRED`/`FAILED`); (4) audit của tenant. Endpoint này chỉ trả chỉ số tổng hợp, **không** trả dữ liệu đăng ký chi tiết — dữ liệu khách chi tiết của tenant đi qua API #47 (sự kiện) và API #11 (đăng ký, khi gọi với quyền Super Admin), theo quyết định "Super Admin toàn quyền" (§10.8 nhóm 10, §12.6, §17.8) |
| 33 | `GET/PATCH /api/super/settings` | Super Admin only | PATCH các nhóm cấu hình hệ thống (§10.6 — Super Admin **toàn quyền** cấu hình, không mục nào chỉ đọc ở giao diện mà không sửa được ở đâu khác): (1) **SaaS:** `allowNewTenantCustomDomains`, `defaultMaxCustomDomainsPerEvent`, `defaultPlan` cho tenant mới; riêng `SAAS_ROOT_DOMAIN` **không** sửa được qua API này — nó là biến môi trường deploy (§13), đổi thì phải đổi env + redeploy, giao diện chỉ hiện giá trị hiện tại kèm cảnh báo này; (2) **Email hệ thống:** cấu hình `scope = SYSTEM` (theo §9.1 `email_settings`), 2 danh tính gửi tách biệt `he-thong@…` / `thiep@…` (C.1), hộp thư vận hành cho kiểm tra sức khoẻ hằng ngày (C.11), hạn mức gửi `EVENT`/ngày theo gói (C.4 — *ĐỀ XUẤT — CHƯA CHỐT*), danh sách tên thương hiệu/ngân hàng/cơ quan chặn giả mạo (C.9) + mẫu email hệ thống (mời đặt mật khẩu, quên mật khẩu, thông báo domain sẵn sàng) — mẫu chỉ sửa được nội dung chữ, không sửa được link/token trong mẫu; (3) **Bảo mật tài khoản:** thời hạn link mời (mặc định 48 giờ), thời hạn link quên mật khẩu (mặc định 1 giờ), số lần sai mật khẩu trước khi khoá tạm (mặc định 5), thời gian khoá tạm (mặc định 15 phút), thời hạn session (mặc định 12 giờ), nhắc đổi mật khẩu sau bao nhiêu ngày (mặc định 180); (4) **Mặc định vận hành:** thời lượng màn chào LCD mặc định (5–30 giây, mặc định 10), thời hạn vé mặc định, bật/tắt chế độ bảo trì (bật thì toàn bộ form công khai hiện trang “Hệ thống đang bảo trì”, Admin vẫn vào được), công tắc tổng đẩy dữ liệu ra ngoài `dataPushEnabled` (mặc định `true` — tắt thì dừng toàn bộ việc đẩy dữ liệu trên toàn hệ thống, §25.8) | Trả toàn bộ cấu hình hệ thống hiện tại (chia nhóm như request, giá trị env chỉ hiện không sửa được). Mọi thay đổi ghi audit `system.config.change` kèm người đổi + nhóm cấu hình + giá trị trước/sau. Đổi cấu hình bảo mật thì áp dụng ngay cho lần đăng nhập/lời mời tiếp theo, không áp dụng ngược cho link đã gửi |
| 34 | `GET/POST/PATCH /api/super/admins` | Super Admin only | POST: `{ name, email }` (tạo Super Admin khác, gửi email mời đặt mật khẩu 48 giờ như §17.8); PATCH: khoá/mở tài khoản Super Admin | Danh sách Super Admin (tên, email, `lastLoginAt`, `isActive`). Tự khoá / tự hạ quyền Super Admin cuối cùng → `422 LAST_SUPER_ADMIN` (§11). Mọi thao tác ghi audit |
| 23 | `GET/PATCH /api/admin/settings/brand` | Admin của tenant only (BTC chỉ xem branding đã phân giải qua API #10) | PATCH: `{ logoUrl, primaryColor, secondaryColor, fontKey }` (từng phần; màu dạng `#RRGGBB`, logo qua upload §6.3 mở rộng cho branding) | GET: `brandConfig` của tenant + branding đã phân giải ở tầng tenant (đã áp mặc định hệ thống cho trường trống). PATCH ghi `tenants.brandConfig`, áp dụng cho mọi sự kiện không có ghi đè (§19.3); ghi audit `settings.brand.update`. User tenant khác gọi → 404 theo §12.6 |
| 24 | `GET /api/admin/invitation-templates` | BTC+ | — | Danh sách mẫu thiệp hệ thống đang active: `[{ id, key, name, previewImageUrl, width, height }]` sắp theo `sortOrder` — dùng cho bộ chọn mẫu ở Wizard bước 3 (§19.2). Không có POST/PATCH/DELETE cho tenant ở Phase 1 |
| 25 | `GET/POST/PATCH /api/admin/events/[id]/attendee-types` | BTC+ (sửa: Admin/BTC được gán) | POST/PATCH: `{ code?, name, colorHex, quota?, publicSelectable, receptionNote?, sortOrder, isActive }` | Danh sách loại người tham dự của sự kiện (§25.2). Xoá = tắt `isActive` khi đã có đăng ký dùng loại đó |
| 26 | `GET/POST/PATCH /api/admin/events/[id]/time-slots` | BTC+ | POST/PATCH: `{ label, startsAt, endsAt, capacity?, sortOrder, isActive }` | Danh sách khung giờ (§25.3); giảm capacity xuống dưới số người đã giữ chỗ trong khung → `422 SLOT_CAPACITY_BELOW_BOOKED` |
| 27 | `POST /api/admin/events/[id]/invites/import` + `GET /api/admin/events/[id]/invites` + `GET /api/admin/events/[id]/invites/template.xlsx` | BTC+ | Import: multipart file `.xlsx` theo mẫu (Họ tên, SĐT bắt buộc, Email, Sàn, Loại người tham dự, Khung giờ) | Import trả `{ importId, totalRows, imported, skippedDuplicate, errors: [{row, reason}] }` (file lớn chạy qua job `IMPORT_INVITES`, GET import theo id để xem kết quả); GET danh sách phân trang + trạng thái đã đăng ký hay chưa (§25.4); template là file mẫu trống đúng cột |
| 28 | `GET /api/admin/events/[id]/approvals` + `POST /api/admin/registrations/[id]/approve` + `POST /api/admin/registrations/[id]/reject` | BTC+ (được gán) | Reject: `{ reason? }` | Hàng chờ duyệt (§25.4). Approve: sinh vé + thiệp + email + đẩy dữ liệu trong cùng luồng như đăng ký mở, trả trạng thái mới. Reject: chuyển `REJECTED`, giải phóng chỗ đã giữ, ghi audit |
| 29 | `POST /api/checkin/walk-in` | Lễ tân+ (theo sự kiện) | Như body API #2, cộng `consents` do khách tick ngay trên máy lễ tân và `checkInNow: bool` | Đăng ký tại quầy (§25.6): bỏ kiểm tra hạn đăng ký và chế độ duyệt/danh sách mời cho vai trò lễ tân; `201/202` như #2 nhưng `registrationSource = WALK_IN`; `checkInNow = true` thì check-in ngay trong cùng phiên và trả kết quả như #6 — `checkedInPartySize` tự tính `= 1 + plannedGuestCount`, lễ tân không nhập số người đi cùng. Vượt sức chứa chỉ khi lễ tân tick xác nhận vượt + lý do — ghi audit |
| 30 | `GET/PATCH /api/admin/events/[id]/integration` + `POST /api/admin/events/[id]/integration/test` + `GET /api/admin/events/[id]/integration/deliveries` + `POST /api/admin/integration-deliveries/[id]/retry` | Admin only (xem: BTC+) | PATCH: `{ enabled, destinationUrl, events: [...] }` (`events` là danh sách `eventKind` theo §25.11: `REGISTRATION_CREATED` / `REGISTRATION_APPROVED` / `CHECKED_IN` / `TEST`) + khoá ký đặt riêng, không trả lại giá trị thật | Cấu hình đẩy dữ liệu (§25.8). Test: gửi 1 bản ghi thử có đánh dấu thử tới địa chỉ nhận và trả kết quả thật. Deliveries: log từng lần đẩy + thử lại thủ công |
| 31 | `GET /api/admin/events/[id]/fallback-list` | Lễ tân+ | Query: `groupBy=agency\|slot\|type`, `format=xlsx\|print` | Danh sách dự phòng mất mạng (§25.10): file in được, nhóm theo Sàn (mặc định), có mã vé, họ tên, loại, khung giờ, cột trống để đánh dấu giấy; header ghi thời điểm xuất và cảnh báo số liệu chốt tại thời điểm đó |
| 32 | `GET/PATCH /api/admin/events/[id]/embed` | Admin only (BTC chỉ xem) | PATCH: `{ enabled, allowedOrigins: string[] }` — server chuẩn hoá từng mục về địa chỉ gốc (thêm `https://` khi Admin chỉ gõ tên miền, bỏ đường dẫn và dấu `/` cuối, viết thường tên miền, loại trùng); mục chứa ký tự thay thế hoặc không phải tên miền hợp lệ → `422 EMBED_ORIGIN_INVALID`; bật mà danh sách sau chuẩn hoá rỗng → `422 EMBED_ORIGIN_REQUIRED` | GET: `{ embedConfig, embedUrl, iframeSnippet, scriptSnippet }` — `embedUrl` dựng từ domain hiệu lực (§17.6) + `/e/[eventSlug]/embed`; hai đoạn mã dựng sẵn theo §26.2 để Admin sao chép, Admin không tự gõ địa chỉ khung. PATCH ghi `events.embedConfig` + audit `event.embed.update`. User tenant khác gọi → 404 theo §12.6 |
| 37 | `GET/POST/PATCH /api/admin/events/[id]/agencies` | BTC+ (sửa: Admin/BTC được gán) | POST/PATCH: `{ name, quota?, isActive }` — `quota` = hạn mức đăng ký của Sàn (§25.5 lớp 3, NULL = không đặt) | Danh sách Sàn của sự kiện (§25.5). Xoá = tắt `isActive` khi đã có đăng ký dùng Sàn đó (không xoá cứng). Sàn tắt thì form công khai không hiện Sàn đó nữa, đăng ký cũ giữ nguyên |
| 38 | `POST /api/admin/events/[id]/lcd-token` + `DELETE /api/admin/events/[id]/lcd-token` | Admin only (BTC chỉ xem trạng thái) | POST: `{ rotate?: bool }` — cấp mới hoặc xoay mã màn chào | Trả `{ lcdToken, lcdUrl, expiresAt }` — mã màn chào (§10.2) để mở trang LCD mà không cần tài khoản đăng nhập; token chỉ hiện **1 lần** lúc cấp/xoay, hệ thống chỉ lưu hàm băm. DELETE: thu hồi token ngay (LCD đang mở bị ngắt). Xoay token ghi audit `event.lcd_token.rotate` |
| 39 | `POST /api/admin/events/[id]/dry-run` | BTC+ (sự kiện được gán) | `{ }` — không nhận dữ liệu test từ client; hệ thống tự sinh dữ liệu test từ `formConfig` của chính sự kiện (§18.8) | Chạy thử 4 bước (§10.3, §18.8): đăng ký thử → gửi email thử → quét thử → kiểm tra màn chào. Trả `{ steps: [{ step, status: "PASSED"\|"FAILED"\|"SKIPPED", message, fixAction? }] }` — mỗi bước lỗi báo đúng tên trường/nguyên nhân + đúng 1 nút tới đúng chỗ sửa (§18.11). Dữ liệu test có `isTest = true`, tự xoá sau test |
| 40 | `GET /api/super/overview` | Super Admin only | Query: `month?` (mặc định tháng hiện tại, `Asia/Ho_Chi_Minh`) | 6 số lớn của §10.8 nhóm 1 (tổng tenant ACTIVE/SUSPENDED, sự kiện OPEN hôm nay, đăng ký tháng này, đã check-in hôm nay, email gửi lỗi 24h, việc trong hàng đợi đang chờ/quá hạn) + danh sách cảnh báo cần xử lý (tenant sắp hết hạn ≤ 30 ngày, vượt hạn mức, email hệ thống lỗi, hàng đợi tắc, đăng nhập sai tăng đột biến). Tính từ các bảng đã có, không cần bảng riêng |
| 41 | `GET/POST/PATCH/DELETE /api/super/announcements` | Super Admin only | POST: `{ tenantId?, planTarget?, title, body, expiresAt? }` — `tenantId` NULL + `planTarget` NULL = tất cả tenant; chỉ 1 trong 2 được đặt | Danh sách + tạo/sửa/tắt thông báo cho tenant (§10.8 nhóm 8, bảng `tenant_announcements`). DELETE = tắt `isActive` (không xoá cứng — giữ lịch sử đã gửi). Banner hiện trong Tenant Admin Portal khi Admin đăng nhập |
| 42 | `GET/POST/PATCH /api/super/support-tickets` | Super Admin only | POST: `{ tenantId, title, content }`; PATCH: `{ status }` (`OPEN`/`IN_PROGRESS`/`RESOLVED`) | Danh sách + ghi lại yêu cầu hỗ trợ của tenant (§10.8 nhóm 8, bảng `support_tickets`). Phase 1 tenant gửi qua email ngoài hệ thống — console chỉ ghi lại nội dung + trạng thái xử lý |
| 43 | `GET /api/super/login-history` | Super Admin only | Query: `userId?, tenantId?, success?, page, pageSize` | Lịch sử đăng nhập toàn hệ thống (§10.8 nhóm 7, bảng `login_history`): ai, lúc nào, IP, thiết bị, thành công/thất bại + cờ cảnh báo bất thường (≥ 5 lần sai / 1 tài khoản / 15 phút, hoặc IP chưa từng dùng cho tài khoản đó) |
| 44 | `GET/PATCH /api/super/feature-flags` | Super Admin only | PATCH: `{ tenantId, featureKey, enabled }` | Công tắc tính năng theo tenant (§10.8 nhóm 5, bảng `feature_flags`). GET: danh sách cờ của 1 tenant hoặc tất cả tenant. Mọi thay đổi ghi audit `feature_flag.change` |
| 45 | `POST /api/super/break-glass/start` + `POST /api/super/break-glass/end` + `GET /api/super/break-glass/sessions` | Super Admin only | Start: `{ tenantId, reason }` — `reason` bắt buộc, không được trống | Mở/kết thúc phiên break-glass (§10.8 nhóm 9, bảng `break_glass_sessions`): phiên tối đa 30 phút, tự hết hạn; mọi hành động trong phiên gắn cờ `break_glass=true` trong audit; hệ thống tự gửi email báo Admin tenant khi mở phiên. Một Super Admin chỉ có tối đa 1 phiên đang mở cho 1 tenant |
| 46 | `POST /api/super/tenants/[id]/data-requests` + `GET /api/super/data-requests` | Super Admin only | POST: `{ type: "EXPORT"\|"DELETE", reason }` | Yêu cầu xuất/xóa dữ liệu 1 tenant (§10.8 nhóm 7, bảng `tenant_data_requests`, Luật Bảo vệ DLCN 91/2025). `DELETE` chỉ thực thi sau xác nhận 2 bước + ghi audit `tenant.data_request.execute`; `EXPORT` trả file qua kênh an toàn |
| 47 | `GET /api/super/events` + `GET/PATCH/DELETE /api/super/events/[id]` + `POST /api/super/events/[id]/restore` | Super Admin only | Query (GET danh sách): `search, tenantId, status, page, pageSize` (mặc định 20/trang). PATCH: mọi trường của sự kiện (kể cả khi đã OPEN — chỉ áp dụng cho đăng ký mới). DELETE: `{ reason, confirmName }` — `confirmName` phải đúng tên sự kiện | Danh sách + xem/sửa/đóng/hủy/xóa sự kiện của mọi tenant (§10.8 nhóm 10). Đóng (CLOSED) / hủy (CANCELLED, vé vô hiệu, đăng ký → CANCELLED) đều bắt buộc nhập lý do. DELETE = xóa mềm (DELETED, khôi phục trong 30 ngày qua `restore`); sau 30 ngày nút **Xóa cứng** hiện — xóa cứng thủ công, xác nhận 2 bước, ghi audit `event.hard_delete`; không có job tự xóa (§21). Mọi thao tác ghi audit + tự gửi email báo Admin tenant. Không được xóa sự kiện đang OPEN khi chưa đóng/hủy → `422 EVENT_MUST_CLOSE_FIRST` |
| 48 | `GET /api/super/action-items` | Super Admin only | — | Danh sách việc chờ xử lý (§28.1): ticket quá 24h, job FAILED, tenant sắp hết hạn/hết trial, yêu cầu xoá/khôi phục đang chờ, lockdown đang bật. Trả tổng số theo từng loại. Không trả dữ liệu cá nhân của khách. |
| 49 | `GET /api/super/search?q=` + `GET /api/admin/search?q=` | Super Admin / Tenant Admin (chỉ tenant mình) | `q` tối thiểu 3 ký tự | Tìm đăng ký theo mã vé/SĐT/email, sự kiện theo tên/slug, tenant theo tên/slug (§28.2). Tối đa 8 kết quả, ≤ 1 giây. Kết quả gợi ý không hiện SĐT/Email đầy đủ. Rate limit 30 lần/phút/tài khoản → `429`. |
| 50 | `POST /api/auth/totp/setup` + `POST /api/auth/totp/verify` + `POST /api/auth/totp/disable` + `POST /api/auth/totp/reset-for-user` | Đã đăng nhập / Super Admin only (reset) | setup: — (trả QR + secret 1 lần); verify: `{ code }`; disable: `{ code, password }`; reset: `{ userId, reason }` | 2FA TOTP cho Super Admin (§28.4, bắt buộc) và Tenant Admin (tuỳ chọn). Secret mã hoá, không trả qua API sau khi tạo; mã dự phòng chỉ hiện 1 lần lúc bật. Sai mã 5 lần → khoá tạm 15 phút. |
| 51 | `GET /api/super/trash` + `POST /api/super/trash/[id]/restore` + `POST /api/super/trash/[id]/hard-delete` + `GET /api/admin/trash` + `POST /api/admin/trash/[id]/restore` | Super Admin / Tenant Admin (chỉ tenant mình) | restore: — ; hard-delete: `{ reason, confirmName }` | Thùng rác (§28.5): liệt kê đăng ký/sự kiện đã xoá mềm trong 30 ngày, khôi phục 1 click, xoá cứng sau 30 ngày (thủ công, xác nhận 2 bước). Ghi audit + báo tenant khi Super Admin khôi phục. |
| 52 | `POST /api/super/lockdown` + `GET /api/super/lockdown` | Super Admin only | POST: `{ enabled, reason }` (`reason` bắt buộc) | Bật/tắt lockdown (§28.6): chặn đăng nhập (trừ Super Admin qua 2FA), thu hồi phiên, form/LCD hiện bảo trì, API công khai trả `503`. Ghi audit `system.lockdown.on/off`. |
| 53 | `GET /api/super/health` | Super Admin only | — | Trạng thái hệ thống (§28.7): Vercel/DB/Auth/Storage/Email/payOS + độ trễ + lần kiểm tra cuối; khối Database, Job & email, uptime 30 ngày. Chỉ xem. |
| 54 | `POST /api/super/registrations/bulk-approve` + `POST /api/super/registrations/bulk-reject` | Super Admin only | `{ registrationIds (tối đa 100), reason? }` (từ chối bắt buộc có `reason`) | Duyệt/từ chối nhiều đăng ký 1 lần (§28.8). Xử lý từng cái trong 1 transaction, trả kết quả từng cái `{ id, ok, error? }`, lỗi 1 cái không dừng cả loạt. Ghi audit từng cái. |
| 55 | `GET /api/super/security-events` | Super Admin only | Query: `actor, ip, tenantId, type, from, to, page, pageSize` (20/trang) | Nhật ký bảo mật (§28.9): lọc từ `audit_logs` + `login_history`, đủ các loại sự kiện bảo mật. Xuất Excel. |
| 56 | `GET /api/super/snapshots?tenantId=` + `POST /api/super/snapshots/[id]/preview-restore` + `POST /api/super/snapshots/[id]/restore` + `POST /api/admin/snapshots/request-restore` + `GET /api/super/restore-requests` + `POST /api/super/restore-requests/[id]/resolve` | Super Admin / Tenant Admin (request) | preview: — ; restore: `{ confirm: true }`; request: `{ scope, eventId?, reason }`; resolve: `{ action: "APPROVE"\|"REJECT", snapshotId?, reason? }` | Snapshot theo tenant + khôi phục có xem trước (§28.10). Snapshot mỗi 6 giờ, lưu mã hoá, giữ 30 ngày. Khôi phục chỉ ảnh hưởng tenant đó, ghi audit + báo tenant. PITR toàn bộ vẫn ở Supabase Dashboard. |
| 57 | `GET /api/super/data-subject-requests` + `POST /api/super/data-subject-requests` + `PATCH /api/super/data-subject-requests/[id]` + `GET/POST /api/admin/data-subject-requests` | Super Admin / Tenant Admin (chỉ tenant mình) | POST: `{ registrationId?, requesterName, requesterContact, type: "DELETE"\|"CORRECT"\|"EXPORT", detail }`; PATCH: `{ status, note? }` | Hàng đợi yêu cầu xoá dữ liệu của người dự (§28.11). Hạn xử lý mặc định 30 ngày (cấu hình được); quá hạn tự tạo mục KHẨN. Khác API #46 (xoá toàn bộ tenant). |
| 58 | `GET /api/super/alerts` + `POST /api/super/alerts/[id]/acknowledge` + `GET/PATCH /api/super/alert-rules` | Super Admin only | acknowledge: — ; PATCH rules: `{ ruleKey, enabled, threshold? }` | Cảnh báo chủ động (§28.12): 7 điều kiện (trial ≤ 3 ngày, hết hạn gói ≤ 30 ngày, sự kiện 24h tới 0 đăng ký, email lỗi > 10/24h hoặc bounce > 5% **hoặc khiếu nại thư rác ≥ 1** *(thêm 2026-11-19 theo C.8)*, vượt hạn mức, job FAILED ≥ 3 lần, đăng nhập sai ≥ 20/giờ). Hiện chuông + "Cần xử lý ngay". Ngưỡng cấu hình được, mặc định bật tất cả. |

**Endpoint bổ sung đồng bộ email *(thêm 2026-11-19 — không đánh lại số #1–#58 để B2-0 đếm tổng thực tế trong repo)*:**
- `POST /api/webhooks/email-events` *(Public — không có phiên đăng nhập, xác thực bí mật chung `EMAIL_WEBHOOK_SECRET` hoặc chữ ký của nhà cung cấp §13)*: nhận sự kiện trả về / khiếu nại từ ESP (C.8), khớp `email_logs` (và `system_email_logs` ở Phase 2), cập nhật `BOUNCED` và ghi `email_suppressions`.
- `POST /api/admin/events/[id]/test-email` *(Admin only — đã bổ sung từ S2)*: gửi thử thiệp từ Wizard bước 3 — áp dụng đầy đủ quy tắc C.6 (chỉ gửi tới email đăng nhập của chính Admin đang bấm, 5 lần/giờ/tenant, nội dung cố định "Email kiểm tra", ghi log).
- Công tắc tạm dừng gửi thư theo tenant *(Super Admin nhóm 6, C.9 — dùng `feature_flags` API #44 hoặc endpoint riêng không khoá tài khoản tenant, ghi audit)*: chặn gửi thư `EVENT` của tenant vi phạm.


Validation lỗi (form): `422 { error: { code: "VALIDATION_ERROR", fields: { phone: "...", email: "..." } } }`. Rate limit: `429`. Chưa đăng nhập: `401`. Thiếu quyền: `403`. Không tồn tại: `404`.

### 9.4. Ghi chú triển khai check-in

- Endpoint #6 phải hoàn thành trong < 1 giây ở điều kiện mạng sự kiện bình thường; tránh render thiệp hay gửi email đồng bộ trong request này.
- Sau SUCCESS, phát sự kiện LCD (Supabase Realtime theo §5, hoặc ghi DB để polling đọc khi Realtime mất kết nối) trong cùng transaction / ngay sau commit.
- Lễ tân quét liên tục: client tự reset camera sau 1,5 giây từ khi có kết quả, không cần bấm lại (§10.1).

## 10. Module 4 — Lễ tân, LCD & Admin

### 10.1. Trang lễ tân (`/checkin/[eventId]`)

- Cần đăng nhập, vai trò Lễ tân trở lên **và** được gán vào sự kiện đó. Chọn sự kiện nếu được gán nhiều sự kiện.
- Màn hình chính: khung camera quét QR chiếm phần lớn màn hình, nút bật/tắt đèn pin (nếu thiết bị hỗ trợ), trạng thái kết nối.
- Sau mỗi lần quét: hiện panel kết quả toàn chiều ngang theo màu §7.4 kèm ảnh đại diện nhỏ + họ tên + Sàn (với SUCCESS), hoặc lý do + giờ check-in lần đầu (với ALREADY_CHECKED_IN). Ở giao diện lễ tân, 5 mã §7.4 được gộp hiển thị thành 3 trạng thái màu + chữ lớn theo §18.9 (Đã check-in / Đã check-in rồi / Mã không hợp lệ) — mã đầy đủ chỉ ghi ở log và màn hình chi tiết của BTC/Admin. Panel tự ẩn sau 2 giây, camera quét tiếp — lễ tân không phải bấm "Tiếp" (trừ ALREADY_CHECKED_IN / INVALID thì giữ panel tới khi lễ tân chạm để đóng, tránh bỏ sót trường hợp cần xử lý).
- Panel kết quả (SUCCESS) hiện kèm **nhãn loại người tham dự**: chip màu đúng `colorHex` của loại + tên loại + ghi chú phân luồng của loại đó (ví dụ việc cần làm riêng cho VIP) (§25.2). Lễ tân phân luồng theo nhãn này; nhãn cũng hiện ở danh sách tra tay và danh sách check-in gần nhất.
- Chế độ **Đăng ký tại quầy** (§25.6): nút riêng mở cùng form đăng ký (cùng trường, cùng ô đồng ý) trên máy lễ tân cho khách đến thẳng; nộp xong tạo vé ngay và có nút check-in luôn. Chế độ này chỉ có khi đã đăng nhập vai trò lễ tân — form công khai không có đường vòng này.
- Quét QR hợp lệ là ghi check-in ngay — lễ tân **không phải nhập gì thêm**, không có bước nhập số người đi cùng ở luồng quét hay tra tay. Panel kết quả SUCCESS hiện dòng **“Đi cùng: n người”** (n = `plannedGuestCount` của đăng ký; chỉ hiện dòng này khi sự kiện bật người đi cùng và n > 0) để lễ tân biết số khách cần cho vào — dòng này chỉ để đọc, không có nút bấm, không sửa được tại quầy. Hệ thống tự tính `checkedInPartySize = 1 + plannedGuestCount` và ghi cùng lúc check-in (§25.6). Nếu số người thực tế khác số dự kiến, lễ tân không xử lý tại quầy — BTC sửa `checkedInPartySize` trong chi tiết đăng ký sau đó, có ghi audit (§10.4).
- Góc màn hình có mục **“Danh sách dự phòng khi mất mạng”** (không đặt tên "Khi mất mạng"): mở ra hướng dẫn ngắn §25.10 + nút mở danh sách chỉ-đọc đã tải sẵn trên máy này (nếu lễ tân đã tải trước) — danh sách này chỉ để đối chiếu, không ghi check-in.
- Góc màn hình có nút **"← Về quản trị"** (chỉ hiện với tài khoản có quyền Admin/BTC — máy quầy ở chế độ lễ tân thuần thì ẩn). Trang lễ tân không được là đường cụt: luôn có đường về dashboard.
- **Tra cứu tay chính là ô tìm kiếm** ("Tìm khách bằng số điện thoại hoặc mã vé") — không có nút "Tra tay" riêng mở thêm cửa sổ nhập lại cùng 1 thứ. Nhãn "2 bước" chỉ dùng khi thật sự có 2 bước (nhập → xác nhận check-in); không ghi "2 bước" lên thao tác chỉ có 1 bước. Không có nút "Mở lễ tân toàn màn hình" riêng — trang lễ tân vốn đã toàn màn.
- Form **Đăng ký tại quầy** dùng cùng trường và cùng quy tắc bắt buộc như form công khai (§6): hiện đủ các loại người tham dự đã cấu hình cho sự kiện (không chỉ 1 loại); Email bắt buộc như form công khai (không được tuỳ chọn tại quầy trong khi bắt buộc trên form công khai).
- Tab/chế độ **Tra cứu tay**: nhập mã vé hoặc SĐT → hiện thông tin đăng ký (tên, Sàn, ảnh, trạng thái) → lễ tân đối chiếu → bấm **"Xác nhận check-in"** (gọi API #7). Tra cứu tay dùng khi: sale quên QR, QR mờ, mất mạng camera — nhưng vẫn cần mạng để gọi API; mất mạng hoàn toàn thì xử lý theo §4.3.
- Góc màn hình: bộ đếm realtime "Đã check-in: X / Tổng đăng ký: Y" của sự kiện.
- Âm thanh phản hồi tuỳ chọn: tiếng "bíp" ngắn khi SUCCESS, âm khác khi lỗi (mặc định bật, tắt được).

### 10.2. Trang LCD (`/lcd/[eventId]`)

- Truy cập bằng **LCD token** riêng theo sự kiện (chuỗi ngẫu nhiên dài, Admin tạo/thu hồi ở cấu hình sự kiện — API #38 cấp/xoay/thu hồi mã màn chào; token chỉ hiện **1 lần** lúc cấp/xoay, hệ thống chỉ lưu hàm băm; truyền qua query `?token=` ở lần mở đầu rồi lưu sessionStorage). Không dùng tài khoản người. Token sai → màn hình đen + dòng "Sai token hiển thị".
- Thiết kế toàn màn hình 16:9, tự chạy trên trình duyệt TV, không cần thao tác sau khi mở.
- **Màn chờ** (mặc định): logo Picity, tên sự kiện, ngày giờ/địa điểm, tổng đã đăng ký / đã check-in (nếu lcdConfig bật), danh sách 3–5 người vừa check-in gần nhất (tên + Sàn, ảnh nhỏ).
- **Màn chào** (khi có check-in SUCCESS mới): **ảnh đại diện của sale ở chính giữa, lớn và trang trọng** — khung tròn/viền nổi bật theo brand, là yếu tố thị giác lớn nhất màn hình; bên dưới: dòng "Trân trọng chào mừng", họ tên cỡ chữ lớn nhất, tên Sàn, giờ check-in, và **chip loại người tham dự** (đúng màu + nhãn của loại, §25.2) để người dự và lễ tân nhận luồng. Không hiện SĐT/Email/mã vé đầy đủ trên LCD (mã vé có thể hiện 4 ký tự cuối nếu Admin bật).
- **Ảnh trên màn chào (§25.9) quyết định bởi việc tải ảnh:** người dự chưa tải ảnh đại diện lên thì màn chào **không hiện ảnh thật** — hiện avatar initials thay thế (họ tên vẫn hiện, trừ khi văn bản đồng ý đã duyệt quy định khác); đã tải ảnh thì hiện ảnh thật. Người dự liên hệ BTC để yêu cầu không hiện ảnh thì các lần hiện LCD sau đó dùng initials. Lễ tân vẫn thấy ảnh ở panel của mình theo quyền §11; riêng bề mặt LCD công cộng áp dụng quy tắc này.
- Thời lượng màn chào: theo `lcdConfig` (mặc định 10 giây, Admin đặt 5–30 giây). Nếu có check-in mới trong lúc đang chào: vào hàng đợi, hiện lần lượt tối đa 3 người, sau đó về màn chờ (tránh LCD bị chiếm dụng khi đoàn đông đến cùng lúc; bộ đếm vẫn cập nhật ngay).
- Độ trễ từ lúc quét thành công tới lúc LCD hiện màn chào: **≤ 2 giây**.
- **Nút "Mở màn chào" (mở màn hình LCD thật):** dashboard sự kiện và wizard bước 4 đều có **1 nút duy nhất** tên đúng "Mở màn chào" — bấm vào mở trang LCD của sự kiện ở tab mới bằng chuyển hướng phía server (không hiện token, **không tạo link mới, không giết link cũ**). Không có đường nào khác mở màn chào; nút mang tên màn chào mà mở trang cấu hình là sai.
- **Xoay mã (tạo link mới) phải xác nhận 2 bước:** bấm "Tạo link màn chào mới" → hiện hộp thoại ghi rõ **"Link màn chào đang dùng sẽ ngừng hoạt động ngay — TV/màn hình đang mở bằng link cũ sẽ hiện 'Sai token hiển thị'. Bạn có chắc muốn tạo link mới không?"** + 2 nút [Tạo link mới] [Giữ link cũ]. Chỉ khi bấm [Tạo link mới] mới xoay mã. Hai nút "Tạo link màn chào mới" và "Ngắt kết nối" không được đặt cạnh nhau; nút "Ngắt kết nối" phải nằm riêng, có xác nhận riêng.
- Trạng thái link màn chào đang dùng luôn hiện rõ ("Đang hoạt động") kèm nút "Mở màn chào"; nút "Sao chép link" chỉ hiện trong khung 1 lần lúc cấp/xoay, kèm nút "Mở màn chào ↗".
- Mọi dữ liệu người dùng hiện trên LCD (tên, Sàn) phải được **escape** khi render (dùng cơ chế escape mặc định của framework, không chèn HTML thô từ dữ liệu người dùng — xem thêm §12 XSS).

### 10.3. Admin — Wizard tạo sự kiện 5 bước

Mục tiêu: Admin/BTC tự tạo sự kiện mới trong ~15 phút, không cần dev và không cần hiểu kỹ thuật (§18). Có 2 đường vào: **Tạo mới từ đầu** và **Nhân bản** từ sự kiện cũ (sao chép formConfig, invitationConfig, lcdConfig, danh sách Sàn; không sao chép đăng ký). Mỗi bước chỉ làm 1 việc (§18.7); các giá trị kỹ thuật (slug, tiền tố mã vé, token LCD, subdomain) hệ thống tự sinh và chỉ hiện dạng đã xong, không bắt người dùng tự đặt — người dùng chỉ sửa được khi bấm vào mục nâng cao có xem trước (§18.5, §18.12). Mọi link tới wizard phải mở đúng bước được chỉ định (`?step=N` phải được tôn trọng khi tải trang); nút thao tác nhanh "Màn hình chào LCD" mở đúng bước 4, không mở bước 1.

| Bước | Tên | Nội dung bắt buộc | Kiểm tra để qua bước |
|---|---|---|---|
| 1 | Thông tin sự kiện + loại sự kiện | **Chọn loại sự kiện trước** bằng 3 thẻ mô tả thường (§25.1): Lễ mở bán / Tham quan nhà mẫu / Sự kiện mở — chọn thẻ là hệ thống áp bộ cấu hình mặc định của loại đó vào các bước sau; người dùng không phải tự đặt từng mục từ đầu. Tên, ngày giờ bắt đầu/kết thúc, địa điểm, sức chứa (tuỳ chọn), hạn đăng ký, tiền tố mã vé, ảnh bìa (tuỳ chọn), **ghi đè nhận diện riêng cho sự kiện này (tuỳ chọn, thu gọn mặc định — §19.3)**: logo riêng, màu chính/phụ riêng; không điền thì tự dùng nhận diện của brand. Cùng bước này Admin soạn nội dung landing ở mục riêng bên dưới (§19.4): tiêu đề/phụ đề hero, ảnh hero, bật đếm ngược, giới thiệu, agenda, địa điểm + link bản đồ, liên hệ ở footer — tất cả bằng form, xem trước landing trực tiếp | Tên + địa điểm + thời gian hợp lệ; nội dung landing thiếu thì dùng mặc định suy ra từ tên/ngày/địa điểm sự kiện, không chặn qua bước |
| 2 | Trường đăng ký, Sàn, loại khách, khung giờ & cách đăng ký | Bật/tắt/bắt buộc/sắp xếp trường (§6.1 + mục dưới); quản lý danh sách Sàn + hạn mức từng Sàn; **loại người tham dự** (nhãn, màu, hạn mức, loại nào khách tự chọn được — §25.2); **khung giờ** khi loại sự kiện dùng khung giờ (giờ bắt đầu/kết thúc + sức chứa từng khung — §25.3); **cách đăng ký**: ai có link cũng đăng ký được / phải duyệt mới có vé / chỉ khách trong danh sách mời — trình bày bằng câu thường theo §18, tương ứng 3 giá trị của `registrationMode` ở §25.4; khi dùng danh sách mời, có nút tải file mẫu và nhập danh sách từ Excel ngay ở bước này; **đăng ký trùng SĐT** (§6.5): 1 công tắc "Cho phép 1 SĐT đăng ký nhiều lần" (mặc định TẮT = chặn trùng) + dòng giải thích "Tắt: 1 SĐT chỉ đăng ký 1 lần, khách nhập trùng sẽ được cảnh báo ngay. Bật: cho phép đăng ký lại, tối đa 3 lần/SĐT." | Ít nhất 1 Sàn active; trường Email/SĐT/Họ tên luôn bật (khoá, không tắt được); bật khung giờ thì phải có ít nhất 1 khung giờ hợp lệ; chọn chế độ chỉ khách trong danh sách mời (`INVITE_ONLY`) thì phải đã nhập ít nhất 1 dòng danh sách mời hoặc xác nhận “sẽ nhập sau” (form vẫn khoá cho tới khi có danh sách) |

**Trình bày mục Trường đăng ký ở bước 2 phải rõ ràng (UX, §18):** chia 2 nhóm — "Trường bắt buộc (khoá, không tắt được)" (Họ tên, SĐT, Email, Sàn) và "Trường tuỳ chọn" (các trường còn lại); mỗi trường hiện tên + 1 dòng giải thích ngắn (khách sẽ thấy gì trên form) + công tắc Bật/Tắt + công tắc Bắt buộc + nút "Xem trên form khách" (xem trước trường đó hiện ra sao trên form công khai). Trường "Ảnh đại diện khách mời" ghi rõ nó điều khiển mục ảnh ở form khách (§6.3). Không để Admin phải đoán 1 trường bật lên thì khách sẽ thấy gì.
| 3 | Thiệp, Email, nhắc lịch & gửi dữ liệu | **Nhắc lịch tự động** (§25.7): bật/tắt + các mốc nhắc (mặc định theo loại sự kiện); **gửi dữ liệu đăng ký tới nơi khác** (§25.8): bật/tắt + dán 1 địa chỉ nhận + nút gửi thử — với sự kiện tham quan nhà mẫu, mục này mặc định hướng tới Google Sheets: hiện hướng dẫn từng bước bằng câu thường (mở bảng tính đích → dán mẫu Apps Script hệ thống cung cấp → triển khai dạng Web App → dán URL Web App vào ô địa chỉ nhận → bấm gửi thử) — trình bày bằng câu thường, chi tiết ký/kỹ thuật nằm ở mục nâng cao. **Thiệp và Email:** chọn mẫu thiệp từ thư viện (§19.2, API #24):** lưới mẫu với ảnh xem trước, chọn 1 mẫu là xem trước thiệp trực tiếp đổi theo mẫu đó với dữ liệu giả lập (tên mẫu ghi rõ là mẫu); chọn màu thiệp trong phạm vi branding đã phân giải; xem mẫu Email thiệp mời + nhắc lịch (nội dung lấy từ Tích hợp Email, sửa nhanh tại đây sẽ lưu vào mẫu của hệ thống, tuân thủ quy tắc làm sạch mẫu & dòng chân cố định §8.4/§10.5) — bản xem trước email phải hiện rõ **file thiệp đính kèm + ảnh xem trước inline** (§19.1); nút **"Gửi thử cho tôi"** (`POST /api/admin/events/[id]/test-email` — *cập nhật 2026-11-19 theo C.6 §10.5*: chỉ gửi tới email đăng nhập của chính Admin đang bấm, tối đa 5 lần/giờ/tenant, nội dung cố định ghi rõ "Email kiểm tra", ghi log) | Gửi thử thành công ít nhất 1 lần (email test phải có file đính kèm) **hoặc** Admin chủ động bấm "Bỏ qua — dùng cấu hình Email hiện tại" (hệ thống ghi nhận đã bỏ qua) |
| 4 | Màn hình chào, Lễ tân & dự phòng mất mạng | Thời lượng màn chào, nội dung màn chờ, gán tài khoản lễ tân vào sự kiện; **khu vực dự phòng ngày sự kiện** (§25.10): nút tải danh sách in theo Sàn, nhắc tải danh sách về máy lễ tân, dòng hướng dẫn chuẩn bị 4G dự phòng — tất cả bằng câu thường, không phải cấu hình kỹ thuật. Việc tạo mã mở màn hình chào hệ thống tự làm — giao diện gọi là “Mã mở màn hình chào”, không dùng từ token | Ít nhất 1 lễ tân được gán **hoặc** xác nhận "Tôi sẽ gán sau" — quy tắc này chỉ áp dụng khi tạo mới sự kiện chưa mở; sự kiện đã OPEN thì không chặn sửa bước 4 vì chưa gán lễ tân (chỉ nhắc nhẹ) |
| 5 | Kiểm tra lại tất cả + Mở đăng ký | Màn **“Kiểm tra lại tất cả”** (§18.15): 1 bảng tóm tắt 4 bước trước — mỗi bước 1 dòng (tên sự kiện + ngày giờ + địa điểm; trường đăng ký đã bật; mẫu thiệp + nhắc lịch; màn chào + lễ tân) kèm nút **Sửa** quay về đúng bước đó — rồi mới tới 1 nút **“Chạy thử 1 lượt”** (§18.8) + nút "Mở đăng ký" | Đã xem lại đủ 4 bước + chạy thử đạt → nút "Mở đăng ký" mới enable |

**Phía người mua chỉ có 1 nút “Chạy thử 1 lượt” (§18.8, API #39) — không hiện 4 test rời.** Bấm nút này, hệ thống tự chạy lần lượt 4 kiểm tra nội bộ dưới đây bằng dữ liệu test có đánh dấu `isTest` (tự xoá sau test), tự đăng ký thử, tự gửi email thử tới chính email của Admin, tự quét thử và tự kiểm tra màn chào, rồi chỉ báo 1 kết quả cuối bằng ngôn ngữ người dùng: “Đã sẵn sàng mở đăng ký” hoặc câu lỗi dễ hiểu kèm việc hệ thống đã tự làm / việc duy nhất người dùng cần làm (§18.11). Chi tiết từng bước kiểm tra chỉ hiện trong mục nâng cao / nhật ký dành cho người vận hành kỹ thuật, không hiện mặc định cho người mua.

4 kiểm tra nội bộ (không đổi so với trước, chỉ đổi cách trình bày cho người mua):

1. Đăng ký thử bằng form thật → tạo được vé. Dữ liệu đăng ký thử sinh từ chính `formConfig` của sự kiện (§18.8) — mọi trường bắt buộc đều có giá trị mẫu hợp lệ, không dùng dữ liệu mẫu cố định.
2. Email test tới email Admin → trạng thái SENT.
3. Quét thử QR của vé test bằng trang lễ tân → SUCCESS.
4. LCD (mở ở tab/iframe xem trước) hiện màn chào của vé test trong ≤ 2 giây.

4 bước chạy nối tiếp, bước 1 là đầu vào của 3 bước sau: bước 1 lỗi thì 3 bước sau chưa chạy được, phải báo là "chưa chạy" (không phải "chưa đạt") và chỉ rõ nguyên nhân ở bước 1 — không hiện 4 dòng "Chưa đạt" gây hiểu lầm là 4 lỗi riêng (§18.11).

Đạt cả 4 → bấm "Mở đăng ký": `status: DRAFT → OPEN`, hiện link đăng ký + QR của link đăng ký (QR này chỉ chứa URL form, do hệ thống render để Admin tải về in ấn — đây là QR mở link, khác QR vé cá nhân §7) kèm nút sao chép link. Nếu sự kiện đã bật nhúng form (§26), màn hình này hiện thêm 2 đoạn mã nhúng của §26.2 để Admin gửi cho khách dán vào trang có sẵn của họ; chưa bật thì hiện một dòng dẫn tới mục “Nhúng form vào trang web khác” ở trang chi tiết sự kiện, không hiện đoạn mã.

**Domain của sự kiện khi bật SaaS (§17) — không thêm bước Wizard thứ 6:** ngay khi tạo sự kiện ở bước 1, hệ thống đã cấp subdomain `<eventSlug>.checkin.picity.vn` và link đăng ký ở bước 5 dùng subdomain đó (Nấc 1, không cần thao tác gì thêm). Custom domain (Nấc 2) cấu hình **sau** khi sự kiện đã OPEN, ở tab riêng "Domain" trong trang chi tiết sự kiện (§17.7) — cố ý không đưa vào Wizard vì chờ DNS/SSL có thể mất 15 phút tới 24 giờ, không được chặn việc mở đăng ký. Sự kiện dùng subdomain vẫn mở đăng ký và chạy bình thường trong lúc custom domain đang `PENDING_*`.

Sự kiện đã OPEN vẫn sửa được nội dung hiển thị (tên, địa điểm, mẫu thiệp) nhưng **không** đổi được slug và tiền tố mã vé (tránh làm hỏng vé đã phát).

### 10.4. Admin — Cấu hình trường, Dashboard, danh sách, xuất Excel

**Cấu hình trường đăng ký** (trong Wizard bước 2 và sửa lại sau ở tab Cấu hình của sự kiện): mỗi trường có công tắc Bật/Tắt, công tắc Bắt buộc, kéo-thả thứ tự, sửa nhãn hiển thị; trường dạng select sửa được danh sách lựa chọn. Các trường Họ tên / SĐT / Email / Sàn bị khoá ở trạng thái Bật + Bắt buộc (Email là bắt buộc theo quyết định Phase 1 — không cho tắt, không cho chuyển thành tuỳ chọn). Thêm trường tuỳ chỉnh: chọn kiểu (text/select/number/phone/textarea) + nhãn + bắt buộc hay không. Thay đổi cấu hình chỉ áp dụng cho đăng ký mới; đăng ký cũ giữ nguyên dữ liệu đã thu.

**Trình bày mục cấu hình trường phải rõ ràng (UX, §18):** chia 2 nhóm — "Trường bắt buộc (khoá)" (Họ tên, SĐT, Email, Sàn — luôn Bật + Bắt buộc, không tắt được) và "Trường tuỳ chọn" (các trường còn lại). Mỗi trường hiện: tên trường + 1 dòng giải thích ngắn (khách sẽ thấy gì trên form công khai) + công tắc Bật/Tắt + công tắc Bắt buộc + nút "Xem trên form khách" (xem trước trường đó hiện ra sao). Trường "Ảnh đại diện khách mời" ghi rõ nó điều khiển mục ảnh ở form khách (§6.3 — Bắt buộc = khách phải tải ảnh mới đăng ký được; Không bắt buộc = mục ảnh chỉ hiện ở phần "Ảnh đại diện của bạn"). Không để Admin phải đoán 1 trường bật lên thì khách sẽ thấy gì.

**Dashboard** (theo sự kiện đang chọn + tổng quan đa sự kiện) — theo §18.10, màn hình đầu tiên chỉ hiện 3 số lớn: **Đã đăng ký / Đã đến / Chưa đến**, và 1 nút **“Xuất Excel”** tải ngay file §10.4 mà không hỏi chọn cột / định dạng. Các chỉ số dưới đây nằm ở phần chi tiết bên dưới, không chen lên màn hình đầu:

- **Số liệu luôn ghi rõ đơn vị:** "Đã đến" hiện cả 2 số — "3 lượt đăng ký (4 người)": số lượt đăng ký đã check-in + tổng số người dự kiến đã đến (`checkedInPartySize`). Không để 2 con số trần trụi (lượt vs người) cạnh nhau mà không ghi đơn vị. Thẻ số ở Tổng quan hệ thống ghi rõ phạm vi ("Toàn hệ thống" hay tên sự kiện); nút nhanh "Quét QR" / "Xuất Excel" ở Tổng quan hệ thống phải mở danh sách chọn sự kiện trước, không mở thẳng 1 sự kiện mặc định.
- **Chỉ có 2 nút xuất dữ liệu:** (1) "Xuất Excel đầy đủ" (file 2 sheet §10.4); (2) "Danh sách dự phòng khi mất mạng" (Excel + bản in trong 1 cửa sổ, §25.10). Không thêm nút xuất/in trùng chức năng ở dashboard hay trang lễ tân.

- KPI chi tiết: tổng đăng ký, đã check-in, chưa đến (đăng ký − check-in), tỉ lệ đến (%), email thiệp đã gửi thành công, email lỗi/bounce.
- Biểu đồ: đăng ký theo Sàn; check-in theo khung giờ (30 phút/khung); phễu Đăng ký → Nhận email thành công → Check-in.
- Danh sách check-in mới nhất (realtime như LCD).
- Mọi số liệu tính trực tiếp từ `registrations` + `email_logs` tại thời điểm tải; ghi rõ thời điểm cập nhật; nút làm mới thủ công + tự làm mới 30 giây ở trang Dashboard.

**Quản lý đăng ký**: bảng phân trang, tìm theo tên/SĐT/mã vé, lọc theo Sàn/trạng thái; xem chi tiết (đầy đủ trường + thiệp + lịch sử email + lịch sử check-in); hành động theo quyền (§11): gửi lại email, cấp lại vé, huỷ đăng ký, check-in hộ. *(Thêm 2026-11-19 theo C.8 §8.4: nếu địa chỉ email của đăng ký nằm trong `email_suppressions`, dòng đăng ký hiện `"Email này không nhận được thư"` để nhân viên gọi điện thay thế.)* BTC/Admin sửa được **“Tổng người dự kiến đã đến” (`checkedInPartySize`)** trong chi tiết đăng ký — chỉ với đăng ký đã `CHECKED_IN`, phải nhập lý do, ghi audit `registration.party_size.change` kèm giá trị cũ/mới + người sửa + lý do (§25.6). Mọi tên/SĐT/Email hiển thị trong Admin đều qua escape (§12).

**Xuất Excel**: 1 file `.xlsx`, 2 sheet — sheet 1 "Đăng ký" gồm cột: STT, Mã vé, Họ tên, SĐT, Email, Sàn, Loại người tham dự, Khung giờ, Người đi cùng dự kiến, Tổng người dự kiến đã đến (tức `checkedInPartySize`, trống khi chưa check-in), Trạng thái (gồm Chờ duyệt / Đã từ chối), Nguồn đăng ký (Công khai / Tại quầy / Admin), các trường tuỳ biến đang bật, Giờ đăng ký, Giờ duyệt, Giờ check-in, Người check-in, Kênh check-in (QR/Tay/Admin). Tên file: `dang-ky-<eventSlug>-<YYYYMMDD-HHmm>.xlsx`. Sheet 2 "Báo cáo theo Sàn" gồm đúng các cột của bảng báo cáo theo Sàn dưới đây, tính tại thời điểm xuất.

**Hàng chờ duyệt & danh sách mời (tab riêng trong sự kiện, §25.4):** danh sách đăng ký chờ duyệt với nút Duyệt / Từ chối (từ chối có ô lý do tuỳ chọn); số chờ duyệt hiện ở Dashboard. Tab danh sách mời: nhập Excel (API #27), xem từng dòng đã khớp đăng ký chưa, tải file mẫu, tải báo cáo dòng lỗi.

**Số liệu bổ sung ở phần chi tiết Dashboard:** đăng ký + đã đến theo loại người tham dự, theo khung giờ; **“Tổng người dự kiến đã đến”** (tổng `checkedInPartySize` của đăng ký đã check-in — số theo đăng ký, không phải số đếm tại cửa) cạnh số vé đã check-in; số chờ duyệt; trạng thái đẩy dữ liệu ra ngoài (đã đẩy / đang chờ / lỗi gần nhất, từ `integration_deliveries`).

**Báo cáo theo Sàn (bắt buộc ở §10.4 — hiện ở phần chi tiết Dashboard và ở sheet 2 "Báo cáo theo Sàn" của file Excel):** một bảng, mỗi Sàn một dòng, đúng 3 số liệu:

| Sàn | Đã đăng ký | Đã đến | Tỉ lệ đến (%) |
|---|---|---|---|
| *(mỗi Sàn của sự kiện một dòng)* | *(theo công thức dưới)* | *(theo công thức dưới)* | *(theo công thức dưới)* |

- **Đã đăng ký** của một Sàn = số đăng ký của Sàn đó đang ở `REGISTERED` hoặc `CHECKED_IN`. Không tính `PENDING_APPROVAL`, `REJECTED`, `CANCELLED`, `EXPIRED`.
- **Đã đến** của một Sàn = số đăng ký của Sàn đó đang ở `CHECKED_IN`.
- **Tỉ lệ đến (%)** = Đã đến ÷ Đã đăng ký × 100, làm tròn 1 chữ số thập phân. Sàn có Đã đăng ký = 0 thì hiện `—` (không hiện 0%).
- Dòng cuối của bảng là dòng **Tổng** cộng cả sự kiện theo cùng công thức. Số liệu tính trực tiếp từ `registrations` tại thời điểm tải/xuất, không đếm ước lượng; API #14 trả cùng số này ở `byAgency`.

**Danh sách dự phòng mất mạng:** nút “Tải danh sách dự phòng” (API #31) ở trang sự kiện và ở trang lễ tân — xuất bản in được nhóm theo Sàn (và tách theo khung giờ khi bật), chốt số liệu tại thời điểm tải, ghi rõ thời điểm đó trên đầu danh sách (§25.10).

**Nhúng form vào trang web khác (mục riêng trong trang chi tiết sự kiện, §26):** một công tắc “Cho phép nhúng vào trang web khác” (mặc định tắt), bên dưới là ô danh sách “Các trang được phép nhúng” — Admin gõ mỗi trang một dòng, chỉ cần gõ tên miền (ví dụ `skyzen.vn`), hệ thống tự chuẩn hoá và hiện lại dạng đầy đủ để Admin kiểm tra trước khi lưu. Bật mà chưa có trang nào trong danh sách thì hệ thống không cho bật và nói rõ lý do bằng câu thường. Khi đã bật, mục này hiện 2 khối sao chép sẵn, mỗi khối có nút sao chép riêng: “Đoạn mã nhúng khung” và “Đoạn mã 1 dòng (tự co giãn chiều cao)” (API #32, §26.2), kèm bản xem trước bản nhúng ngay bên cạnh. Giao diện người mua không hiện tên cơ chế kỹ thuật bên dưới các đoạn mã này (§18.2, §18.6 mở rộng ở §26.7); đổi công tắc hoặc danh sách là thay đổi ở bề mặt công khai nên có xem trước + xác nhận + hoàn tác trong phiên theo §18.12, và ghi audit.

### 10.5. Admin — Tab "Tích hợp Email"

Chỉ vai trò Admin. Tab này **chỉ** có Email.

**Hai mức gửi email — ghi rõ, không suy ra:**

| Mức | Địa chỉ gửi | Khi nào áp dụng |
|---|---|---|
| **Mức 1 — Gửi từ địa chỉ mặc định của hệ thống (mặc định)** | Địa chỉ trên tên miền gửi của hệ thống, do hệ thống cấp, khách không sửa được địa chỉ này | **Là mức mặc định cho mọi khách chưa xác thực tên miền riêng**, và là mức dự phòng mỗi khi xác thực tên miền riêng chưa đạt hoặc bị lỗi |
| **Mức 2 — Gửi từ tên miền riêng của khách** | Địa chỉ trên tên miền riêng của khách | Chỉ bật khi tên miền riêng đã xác thực xong: SPF, DKIM và DMARC đều đạt, và DMARC khớp với tên miền của địa chỉ gửi. Chưa đủ ba điều kiện này thì hệ thống tự ở Mức 1, không gửi từ tên miền chưa xác thực |

**Người gửi — ba ô riêng biệt ở mọi mức:** khối “Người gửi” của tab này luôn có đúng 3 ô tách riêng, không gộp thành một ô dạng “Tên <địa chỉ>” và không tách chuỗi gộp ở server:

1. **Tên hiển thị** (`fromName`) — tên người nhận thư nhìn thấy, ví dụ “Picity Events”. Khách tự đặt ở cả hai mức.
2. **Địa chỉ gửi** (`fromEmail`) — địa chỉ thư gửi đi. Ở Mức 1 ô này hiện địa chỉ mặc định của hệ thống ở dạng chỉ đọc; ở Mức 2 hiện địa chỉ trên tên miền riêng đã xác thực.
3. **Địa chỉ nhận trả lời** (`replyTo`) — địa chỉ nhận thư khi người nhận bấm trả lời; độc lập với địa chỉ gửi, khách tự đặt ở cả hai mức. Để trống thì thư trả lời về chính địa chỉ gửi.

Ba ô được lưu vào ba cột riêng `fromName` / `fromEmail` / `replyTo` của `email_settings` (§9.1) và kiểm tra riêng từng ô ở server: tên hiển thị không chứa ký tự xuống dòng, hai địa chỉ còn lại phải là địa chỉ email hợp lệ, và ở Mức 2 địa chỉ gửi phải thuộc đúng tên miền đã xác thực.

**Mức người mua (mặc định, theo §18):** người mua không bị hỏi nhà cung cấp gửi, máy chủ gửi, cổng gửi hay khoá kết nối — cả lúc đăng ký dùng hệ thống lẫn lúc tạo sự kiện. Mặc định email gửi ở **Mức 1** từ hạ tầng của hệ thống với trạng thái “Email đã sẵn sàng gửi, hạn chế vào thư rác đã được hệ thống lo”. Người mua chỉ quyết định: tên hiển thị, địa chỉ nhận trả lời, và nội dung mẫu email; địa chỉ gửi hiện thành ô riêng ở dạng chỉ đọc như trên. Tab có 1 nút bật/tắt **“Dùng email riêng”** (mặc định TẮT, lưu vào `customEmailServerEnabled` §9.1): TẮT = email sự kiện dùng mail hệ thống (Mức 1), toàn bộ mục nhà cung cấp bị ẩn; BẬT = hiện mục chọn nhà cung cấp có sẵn (hoặc tuỳ chọn nâng cao) + địa chỉ gửi sửa được + nút kiểm tra (xem mức nâng cao dưới đây). Khi nút đang TẮT, khối “Gửi bằng địa chỉ email tên miền riêng” (Mức 2) không hiện. Khi nút đang BẬT và địa chỉ gửi nằm trên tên miền riêng của tenant, giao diện mới hiện khối copy-paste (§18.6): “Copy 3 dòng này gửi cho IT / bên quản lý tên miền” — 3 dòng đó là ba bản ghi xác thực SPF, DKIM và DMARC — hệ thống tự kiểm tra mỗi 30 giây và báo 1 trong 3 trạng thái bằng ngôn ngữ người dùng (§18.7): chưa xong / đang chờ tên miền cập nhật / đã sẵn sàng — không hiện tên bản ghi kỹ thuật như một trường người mua phải nhập.

- **Dễ dùng ở giao diện người mua *(C.11 — thêm 2026-11-19)*:**
  - Trên giao diện chỉ hiện **một thẻ trạng thái** bằng tiếng thường, không hiện tên cờ/mã kỹ thuật: `"Đang gửi bằng email hệ thống"` / `"Đang gửi bằng email của bạn (đã kiểm tra lúc …)"` / `"Email của bạn gặp lỗi — đang tự gửi qua hệ thống"` / `"Chưa kiểm tra xong"`.
  - Chọn nhà cung cấp từ danh sách có sẵn (Brevo, Gmail Workspace, Zoho, Microsoft 365…) thì hệ thống tự điền máy chủ và cổng; người dùng chỉ nhập tài khoản và mật khẩu / khoá kết nối.
  - Có **một nút `"Kiểm tra và bật"`**: gửi thư kiểm tra tới chính email đăng nhập của Admin (theo C.6); nếu bật không thành công thì giữ nguyên email hệ thống, nói rõ lý do bằng tiếng thường.
  - **Quyền sử dụng theo gói SaaS *(thêm 2026-11-19 theo Phase 2 §2.3 C.10 và §3.5 — ĐỀ XUẤT — CHƯA CHỐT)*:** ở chế độ Phase 1 độc lập dùng theo cấu hình tenant; khi bật bán SaaS (Phase 2), tính năng `"Email riêng — nhà cung cấp có sẵn (Brevo/Resend/SendGrid/SES)"` mở từ gói **Cơ bản** trở lên, còn `"Email riêng — tự nhập máy chủ gửi thư"` chỉ mở từ gói **Nâng cao** trở lên (các gói chưa trả tiền gồm Dùng thử / Miễn phí / Lẻ và gói Cơ bản cho tuỳ chọn tự nhập máy chủ đều bị khoá ở server, trừ khi tenant được giữ quyền từ Phase 1 qua `tenant_feature_grants` loại `CUSTOM_EMAIL` theo Phase 2 §3.5).

**Mức nâng cao (thu gọn mặc định, chỉ Admin có vai trò kỹ thuật mở ra):** các mục dưới đây giữ nguyên về kỹ thuật nhưng phải nằm trong khu vực thu gọn ghi rõ “Chỉ dành cho người phụ trách kỹ thuật”, có xem trước thay đổi và hoàn tác (§18.5, §18.12). Việc thu gọn này không thay đổi quyền §11 và không làm yếu kiểm tra ở server.

- Trạng thái tên miền gửi (nâng cao): kiểm tra xác thực tên miền gửi (nút “Kiểm tra lại” cho người mua; chi tiết từng bản ghi chỉ ở mức nâng cao) và báo Đạt/Chưa đạt **cho từng bản ghi SPF, DKIM và DMARC**; tên miền chỉ được coi là đã xác thực — và chỉ khi đó Mức 2 mới bật — khi cả ba đều Đạt và DMARC khớp với tên miền của địa chỉ gửi. Chưa đạt vẫn gửi được ở Mức 1 qua domain chính dự phòng (§17.6, §18.11) nhưng hiện cảnh báo dễ hiểu về nguy cơ vào thư rác.
- Nút bật/tắt **“Dùng email riêng”** (nâng cao — nằm trong khu vực thu gọn “Chỉ dành cho người phụ trách kỹ thuật”): mặc định TẮT, lưu vào `customEmailServerEnabled` (§9.1) như **ý muốn bật/tắt của người dùng**, kết hợp với 5 cột trạng thái thật ở §9.1 *(C.2 — thêm 2026-11-19)*: `customEmailStatus` (`OFF`, `UNVERIFIED`, `ACTIVE`, `DEGRADED`), `customEmailVerifiedAt`, `customEmailFailStreak`, `customEmailLastErrorAt`, `fallbackToSystem` (mặc định `true` — *ĐỀ XUẤT — CHƯA CHỐT*). Chuyển trạng thái: tắt nút → `OFF`; bật nút hoặc sửa bất kỳ thông tin kết nối nào (host, cổng, tài khoản, khoá, địa chỉ gửi) → `UNVERIFIED`; `UNVERIFIED` + gửi thử thành công → `ACTIVE` và ghi `customEmailVerifiedAt`; `ACTIVE` + 3 lỗi chắc chắn liên tiếp hoặc hơn 30% lỗi trong 20 thư gần nhất → `DEGRADED`, báo Admin một lần (không báo từng thư); `DEGRADED` + kiểm tra định kỳ thành công (mỗi 15 phút, chỉ kết nối và xác thực, không gửi thư) → tự về `ACTIVE`. **Chỉ `ACTIVE` mới được dùng để gửi; mọi trạng thái khác gửi qua mail hệ thống (hoặc chỉ báo lỗi nếu `fallbackToSystem = false`).**
  - **Cổng kiểm tra gửi thử *(C.6 — cập nhật 2026-11-19)*:** nút gửi thử (`POST /api/admin/settings/email/test`, nút `"Kiểm tra và bật"`, và `POST /api/admin/events/[id]/test-email` ở Wizard bước 3) **chỉ gửi tới email đăng nhập của chính Admin đang bấm** (không cho nhập địa chỉ khác), giới hạn tối đa **5 lần / giờ / tenant**, nội dung cố định ghi rõ `"Email kiểm tra"`, ghi `email_logs` + `audit_logs` (test E-09). Gửi thử lỗi thì hiện rõ lỗi, giữ nguyên gửi qua mail hệ thống, không chuyển `customEmailStatus` sang `ACTIVE`.
  - **Dự phòng đúng cách *(C.3 — thay đoạn dự phòng cũ, cập nhật 2026-11-19)*:**
    1. **Chỉ chuyển sang hệ thống khi lỗi chắc chắn:** từ chối xác thực, hết hạn mức, không kết nối được, DNS lỗi, nhà cung cấp trả mã lỗi (test E-11). **Hết giờ chờ hoặc không rõ kết quả thì không gửi lại ngay** (vì có thể thư đã đi, gửi lại là gửi trùng): thử lại cùng đường đúng một lần với cùng mã thư, vẫn không rõ thì ghi `UNKNOWN` và báo Admin (test E-12).
    2. **Trần dự phòng:** lượng thư dự phòng của một tenant trong ngày không vượt hạn mức gửi ngày của gói (§8.4 C.4). Quá trần thì xếp sang ngày hôm sau (`jobs.runAfter`) và hiện banner.
    3. **Ngắt mạch:** khi `customEmailStatus = DEGRADED`, mọi thư đi thẳng qua hệ thống (`FALLBACK`), không thử đường riêng từng thư một (test E-13).
    4. Khi dự phòng, địa chỉ gửi (`From`) là địa chỉ hệ thống, `Reply-To` vẫn là của tenant.
    5. Tenant tắt `fallbackToSystem = false` (vì yêu cầu pháp lý hoặc thương hiệu) thì thư lỗi chờ ở hàng đợi, không gửi qua hệ thống (test E-14), Admin thấy số thư đang chờ.
  - **Cảnh báo địa chỉ miễn phí:** nếu địa chỉ gửi nằm trên tên miền thư miễn phí công cộng (gmail.com, yahoo.com, outlook.com, hotmail.com, …) thì hiện cảnh báo dễ hiểu: “Địa chỉ này dễ vào thư rác vì không xác thực được tên miền. Nên dùng địa chỉ trên tên miền công ty của bạn.” — cảnh báo, không chặn lưu. **Phạm vi:** nút + ESP riêng chỉ áp dụng cho email sự kiện (`EVENT` — thiệp mời, nhắc lịch). Email hệ thống (`SYSTEM_CRITICAL` và `SYSTEM_NOTICE` — mời đặt mật khẩu, quên mật khẩu, thông báo thanh toán/hoàn tiền Batch 2) **luôn** dùng cấu hình hệ thống qua `resolveEmailRoute` (§8.4 C.1, §10.6, Phase 2 §11), không bị ảnh hưởng bởi nút này (test E-01).
- Nhà cung cấp (nâng cao — chỉ hiện khi nút “Dùng email riêng” đang BẬT): chọn `SMTP` hoặc ESP API (Brevo/Resend/SendGrid/SES); nhập host/port/user/pass (SMTP) hoặc API key (ESP); danh sách nhà cung cấp có sẵn tự điền host/port (C.11).
  - **An toàn khi nhập SMTP/API riêng *(C.5 — thêm 2026-11-19)*:**
    - Máy chủ SMTP: phân giải tên miền rồi **từ chối ngay nếu ra địa chỉ nội bộ** (`127.x`, `10.x`, `172.16–31.x`, `192.168.x`, `169.254.x` kể cả địa chỉ metadata đám mây, `::1`, `fc00::/7`, `fe80::/10` — kiểm cả khi lưu lẫn khi gửi thử/gửi thật, test E-05). Kết nối thẳng tới địa chỉ IP đã kiểm (không phân giải lại lúc kết nối, chống đánh tráo DNS — test E-07).
    - Cổng chỉ được phép **`465`, `587`, `2525`** (từ chối cổng khác như 22, 25, 3306 — test E-06). Bắt buộc mã hoá (TLS ngầm hoặc STARTTLS); từ chối gửi mật khẩu qua kết nối không mã hoá (test E-08). Thời gian chờ kết nối tối đa **10 giây**, không đi theo chuyển hướng.
    - Nhà cung cấp API (Brevo, Resend, SendGrid, SES): địa chỉ URL gọi là cố định trong mã, người dùng không nhập; SES chỉ nhận vùng (region) trong danh sách cho phép.
    - Khoá và mật khẩu mã hoá có xác thực bằng `APP_ENCRYPTION_KEY` (mỗi bản ghi một giá trị ngẫu nhiên riêng và có mã phiên bản khoá để xoay khoá sau này), hiển thị dạng `••••••`, không bao giờ trả về client và không ghi vào bất kỳ log nào.
- **Đổi cấu hình email riêng *(C.7 — thêm 2026-11-19)*:** bấm Lưu cấu hình email riêng thì bắt buộc yêu cầu nhập lại mật khẩu hiện tại (và mã 2FA nếu tài khoản có bật — test E-10). Sau khi lưu thành công: gửi thông báo loại `SYSTEM_NOTICE` cho mọi Admin của tenant (*"Cấu hình email riêng vừa được đổi lúc …, nếu không phải bạn hãy đổi mật khẩu ngay"*), đồng thời ghi audit `email.settings.change` (chỉ ghi tên trường đổi, tuyệt đối không ghi giá trị mật khẩu/API key).
- Người gửi (nâng cao): vẫn là 3 ô riêng `fromName`, `fromEmail`, `replyTo` như khối “Người gửi” ở trên — mức nâng cao chỉ mở thêm quyền sửa địa chỉ gửi trong phạm vi tên miền đã xác thực, không đổi cấu trúc ba ô. Ở mức người mua, ba ô hiện lần lượt dạng “Tên hiển thị”, “Địa chỉ gửi” và “Địa chỉ nhận trả lời”.
  - **Chống giả mạo *(C.9 — thêm 2026-11-19)*:**
    - `fromName` (tên hiển thị): độ dài **2–60 ký tự**, không chứa `@`, `<`, `>`, URL/đường dẫn; chặn tên trùng thương hiệu hệ thống và danh sách tên ngân hàng/cơ quan do Super Admin quản lý (test E-20).
    - Mẫu email HTML: làm sạch (sanitize) ngay khi lưu — chỉ giữ các thẻ đoạn, đậm, nghiêng, danh sách, tiêu đề, liên kết; xoá bỏ thẻ nguy hiểm (`script`, `iframe`, trình xử lý sự kiện…) (test E-21). Gói Miễn phí, Dùng thử và Lẻ chỉ sửa chữ và biến, **không thêm liên kết ngoài**; gói Cơ bản trở lên được thêm liên kết `https`.
    - Super Admin có công tắc tạm dừng gửi thư của một tenant trong Nhóm 6 (§10.8) mà không cần khoá cả tài khoản.
- **Tên miền gửi mới — gửi dần, không gửi ồ ạt:** tên miền mới xác thực (kể cả tên miền của hệ thống khi mới đưa vào dùng) chưa có lịch sử gửi; gửi một lúc hàng nghìn thư từ tên miền như vậy thường bị Gmail xếp vào thư rác. Vì vậy: (1) DMARC phải đặt đúng và đạt kiểm tra trước khi gửi số lượng lớn từ tên miền đó; (2) đợt gửi đầu tiên từ một tên miền mới chỉ gửi thử cho một nhóm nhỏ (địa chỉ nội bộ / nhóm thử do Admin chọn) và xem kết quả tới hộp thư đến hay thư rác trước; (3) các đợt sau tăng dần số lượng theo lô qua hàng đợi, không phát toàn bộ danh sách trong một lần, và theo dõi tỉ lệ lỗi/bounce ở thống kê gửi của tab này — tỉ lệ bất thường thì dừng tăng và báo Admin. Giao diện hiện cảnh báo này bằng câu thường ở khối tên miền riêng chừng nào tên miền còn ở giai đoạn gửi đầu, không hiện thành trường kỹ thuật bắt người mua nhập.
- Mẫu email: sửa tiêu đề + thân (HTML cơ bản đã qua làm sạch theo C.9, có xem trước + danh sách biến cho phép; **mọi thư `EVENT` luôn gắn dòng chân cố định không sửa được theo C.8 §8.4**) cho 3 loại sự kiện ở §8.4. Bản xem trước của email thiệp mời phải thể hiện đủ 3 thành phần ở §19.1 — phần chữ, ảnh thiệp xem trước ngay trong thân, và dòng/file đính kèm `Thiep-moi-<ticketCode>.png` — để Admin thấy đúng thứ sale sẽ nhận, không chỉ thấy thân chữ.
- Thống kê gửi: tổng đã gửi / thành công / lỗi / bounce (từ `email_logs`, lọc theo thời gian), danh sách email lỗi gần nhất kèm lý do (`route`, `fallbackReason`), số thư đang chờ vượt hạn mức ngày hoặc chờ khi tắt `fallbackToSystem` (C.3, C.4).
- Nút kiểm tra *(C.6 — thay thế quy tắc "tới địa chỉ Admin nhập" cũ, cập nhật 2026-11-19)*: chỉ có nút `"Kiểm tra và bật"` / `"Gửi email kiểm tra"` — **chỉ gửi tới email đăng nhập của chính Admin đang bấm** (không có ô nhập địa chỉ khác), giới hạn 5 lần/giờ/tenant, nội dung cố định ghi rõ `"Email kiểm tra"`, ghi `email_logs`.
- Chỉ Admin sửa được cấu hình tích hợp này (BTC không thấy tab này).
- Khi bật SaaS: tab này của Admin tenant chỉ sửa cấu hình `scope = TENANT` và `scope = DOMAIN` của tenant mình (§9.1); cấu hình `scope = SYSTEM` (tách danh tính hệ thống `he-thong@…` / `thiep@…` và kiểm tra sức khoẻ hằng ngày C.1, C.11) chỉ Super Admin sửa ở console §10.6. Trạng thái SPF/DKIM/DMARC kiểm tra riêng cho từng from-domain, gồm cả custom domain của sự kiện.

### 10.6. Super Admin console (chỉ khi bật SaaS — §17.8, §17.11)

Route: `/super` — chỉ session có `role = SUPER_ADMIN` mới vào được; user tenant vào route này nhận 404 (không phải 403, tránh lộ tồn tại).

- **Danh sách tenant (API #21 GET):** mỗi dòng hiện: tên, slug, gói, trạng thái (`ACTIVE`/`SUSPENDED`), người liên hệ + SĐT liên hệ (§17.11), ngày tạo, ngày hết hạn gói (`planExpiresAt`, hiện cảnh báo khi còn ≤ 30 ngày), số sự kiện (tổng / đang OPEN), số đăng ký **tháng dương lịch hiện tại** (tính theo múi giờ `Asia/Ho_Chi_Minh`, từ 00:00 ngày 1 tới thời điểm xem), mức sử dụng so với hạn mức gói (sự kiện OPEN / đăng ký / tài khoản / custom domain — dạng `đã dùng / hạn mức`, vượt hạn mức hiện đỏ). Có tìm kiếm theo tên/slug/người liên hệ/SĐT/email, lọc theo gói + trạng thái, sắp xếp theo ngày tạo / số đăng ký tháng này, phân trang 20 dòng/trang. Nút: Tạo tenant / Xem chi tiết / Tạm khoá / Mở lại / Đổi gói.
- **Chi tiết 1 tenant (API #22):** trang riêng cho 1 tenant, gồm 4 khối — (1) **Thông tin đăng ký gói** (§17.11): toàn bộ trường `tenants` (kể cả `notes` nội bộ — chỉ Super Admin thấy), kèm lịch sử đổi gói (ngày đổi, gói cũ → gói mới, người đổi, ghi trong `audit_logs`); Super Admin sửa được tên, người liên hệ, SĐT, email liên hệ, địa chỉ, ghi chú (API #21 PATCH — không sửa được `slug` sau khi tenant đã có sự kiện OPEN, §9.1); (2) **Chỉ số tổng hợp:** sự kiện (tổng/OPEN/DRAFT/CLOSED), đăng ký (tổng/tháng này/đã đến/tỉ lệ đến), email (đã gửi/thất bại tháng này), domain + trạng thái SSL — mọi chỉ số bấm được tới đúng danh sách/sự kiện đã tạo ra nó; Super Admin xem được chi tiết từng sự kiện và từng đăng ký của tenant này (§10.8 nhóm 10 — toàn quyền xem chi tiết, mọi lần xem đều ghi audit); (3) **Tài khoản của tenant:** danh sách user (tên, email, vai trò, trạng thái active, lần đăng nhập cuối, trạng thái lời mời đặt mật khẩu: `PENDING`/`ACCEPTED`/`EXPIRED`) + nút gửi lại email mời (§17.8); (4) **Lịch sử:** audit của tenant đó (tạo tenant, đổi gói, tạm khoá/mở lại, thêm/xoá domain).
- **Cấu hình hệ thống (API #33) — Super Admin toàn quyền cấu hình:** 4 nhóm, không nhóm nào chỉ xem — (1) SaaS: cho phép tenant mới tự thêm custom domain, giới hạn custom domain mặc định, gói mặc định cho tenant mới; riêng `SAAS_ROOT_DOMAIN` là biến môi trường deploy (§13) nên giao diện chỉ hiện giá trị hiện tại + cảnh báo “đổi thì phải đổi env và deploy lại”, không có ô sửa giả tạo; (2) Email hệ thống: cấu hình `scope = SYSTEM`, 2 danh tính tách nhau (`he-thong@…` / `thiep@…` — C.1), hộp thư nhận kiểm tra sức khoẻ hằng ngày (C.11), hạn mức gửi `EVENT`/ngày theo gói (C.4 — *ĐỀ XUẤT — CHƯA CHỐT*), danh sách tên thương hiệu/ngân hàng/cơ quan chặn giả mạo (C.9) + mẫu email hệ thống (mời đặt mật khẩu, quên mật khẩu, domain sẵn sàng); (3) Bảo mật tài khoản: thời hạn link mời (48 giờ), link quên mật khẩu (1 giờ), số lần sai trước khi khoá tạm (5), thời gian khoá tạm (15 phút), thời hạn session (12 giờ), nhắc đổi mật khẩu sau 180 ngày; (4) Mặc định vận hành + chế độ bảo trì (bật thì form công khai hiện trang “Hệ thống đang bảo trì”, Admin vẫn vào được). Mọi thay đổi ghi audit `system.config.change` kèm người đổi + giá trị trước/sau. Đổi cấu hình bảo mật áp dụng ngay cho lần đăng nhập/lời mời tiếp theo, không áp dụng ngược cho link đã gửi.
- **Quản lý user liên kết chặt với Dashboard (§11.1/§11.2):** Dashboard Super Admin không phải bảng số chết — mọi con số đều bấm được tới đúng người đã tạo ra nó: số tenant mới tháng này → danh sách tenant + người tạo; số tài khoản chưa đặt mật khẩu → danh sách user `PENDING`/`EXPIRED` kèm nút gửi lại lời mời; số lần đăng nhập sai/khoá tạm → danh sách user bị khoá kèm nút mở khoá; số email hệ thống lỗi → danh sách user nhận lỗi. Chi tiết 1 tenant (§10.6 khối 3) hiện danh sách user của tenant đó kèm trạng thái lời mời + lần đăng nhập cuối + nút gửi lại mời/đặt lại mật khẩu/mở khoá; bấm vào 1 user thì sang trang chi tiết user với nhật ký hoạt động của chính user đó (từ `audit_logs` lọc `actorUserId`). Super Admin **không** đăng xuất hộ user, không đặt mật khẩu thay user, không xem được mật khẩu của ai — mọi can thiệp vào tài khoản người khác chỉ qua gửi lại lời mời / gửi link đặt lại / khoá-mở tài khoản, và đều ghi audit.
- **Quản lý tài khoản Super Admin (API #34):** danh sách Super Admin (tên, email, lần đăng nhập cuối, trạng thái active) + tạo / khoá tài khoản Super Admin khác. Chặn tự khoá / tự hạ quyền Super Admin cuối cùng (§11) — gọi API cũng bị chặn `422 LAST_SUPER_ADMIN`, không chỉ vô hiệu hoá nút ở giao diện.
- **Audit toàn hệ thống:** xem `audit_logs` lọc theo tenant / actor / action / khoảng ngày, gồm mọi hành động của Super Admin.
- Super Admin **có toàn quyền xem/sửa/xóa sự kiện của mọi tenant** (§10.8 nhóm 10 — xem chi tiết từng sự kiện và từng đăng ký, sửa mọi trường của sự kiện, đóng/hủy sự kiện, xóa sự kiện). Check-in hộ và gửi email thay tenant thì **không** làm từ console này — việc đó làm qua tài khoản Admin của tenant đó (được tenant cấp), để ranh giới vận hành luôn rõ.

### 10.7. Hai bảng điều khiển quản trị + IAM — tóm tắt 1 trang, thực dụng, bắt buộc phải có

> Cả 2 bảng điều khiển + nhóm tài khoản người dùng gọi chung là **Hệ thống quản trị** (Admin System / Backoffice / Management Console). Nhóm chức năng thông tin user, đổi mật khẩu, quên mật khẩu, phiên đăng nhập, phân quyền gọi chung là **IAM** — *Identity & Access Management* (Quản lý định danh và truy cập); phân quyền theo vai trò gọi là **RBAC** (*Role-Based Access Control*). Trong code, IAM nằm trong module `auth` / `account` / `users`; 2 bảng điều khiển là 2 bề mặt riêng trên cùng module đó, không phải 2 hệ thống rời.

| Bảng điều khiển | Route | Ai vào | Quản lý cái gì (bắt buộc phải có) | Không được làm gì |
|---|---|---|---|---|
| **Super Admin Console** — bảng của chủ nền tảng (người bán SaaS) | `/super` | Chỉ `role = SUPER_ADMIN` | Đủ **10 nhóm chức năng theo §10.8** (đếm theo §10.8, không đếm lại theo cách khác): (1) Tổng quan vận hành, (2) Khách thuê, (3) Gói (4 giá trị cố định §17.9), (4) Tài khoản toàn hệ thống, (5) Cấu hình hệ thống, (6) Giám sát & vận hành, (7) Bảo mật & tuân thủ, (8) Hỗ trợ & truyền thông, (9) Break-glass, (10) Quản lý sự kiện mọi tenant — xem chi tiết từng sự kiện và từng đăng ký, sửa mọi trường của sự kiện, đóng/hủy sự kiện, xóa sự kiện | Không check-in hộ, không gửi email thay tenant (làm qua tài khoản Admin của tenant); không đặt mật khẩu thay user; không đăng xuất hộ user; xóa sự kiện bắt buộc nhập lý do + xác nhận + báo cho Admin của tenant đó |
| **Tenant Admin Portal** — bảng của từng khách thuê | `/admin` (các trang §10.1–§10.5) | `role = ADMIN` trở lên, chỉ trong tenant của mình | (1) Sự kiện: Wizard 5 bước, mở/đóng đăng ký; (2) Đăng ký: duyệt, danh sách, báo cáo theo Sàn, xuất Excel; (3) Người dùng của tenant (§11.1): tạo user bằng lời mời, khóa/mở, mở khóa tạm, gán sự kiện, xem chi tiết 1 user; (4) Vận hành ngày sự kiện: lễ tân quét QR, màn LCD; (5) Cấu hình của tenant: Tích hợp Email, tên miền riêng, mẫu thiệp, branding; (6) Trang "Hướng dẫn nhanh" 6 việc (§18.16) | Không vào được `/super` (nhận 404); không thấy/sửa tenant khác; không sửa cấu hình hệ thống (API #33); không đặt mật khẩu thay user |

- **IAM — chức năng dùng chung ở cả 2 bảng, chỉ khác phạm vi:** đăng nhập/đăng xuất; trang cá nhân (sửa tên/SĐT/avatar của chính mình); đổi mật khẩu khi đang đăng nhập; quên mật khẩu `/forgot-password` (API #35: link 1 lần, hết hạn 1 giờ, thông báo chung không lộ email tồn tại, rate limit 5/giờ/email + 20/giờ/IP); danh sách phiên đăng nhập + đăng xuất từng thiết bị/toàn bộ; chính sách mật khẩu §12.3 (tối thiểu 10 ký tự hoa+thường+số, không trùng 3 mật khẩu gần nhất, nhắc đổi sau 180 ngày, khóa tạm 15 phút sau 5 lần sai); vòng đời tài khoản: mời → kích hoạt → khóa/mở → thu hồi phiên ngay khi khóa; mọi can thiệp vào tài khoản người khác chỉ qua gửi lại lời mời / gửi link đặt lại / khóa-mở tài khoản — **không ai được đặt mật khẩu thay người khác, không ai xem được mật khẩu của ai** — và mọi can thiệp đều ghi audit.
- **Ranh giới dữ liệu (luật cứng, đã cập nhật theo quyết định của chủ nền tảng 2026-11-16):** Super Admin có toàn quyền xem/sửa/xóa sự kiện và xem chi tiết từng đăng ký của mọi tenant (§10.8 nhóm 10) — vì chủ nền tảng chịu trách nhiệm toàn bộ hệ thống và dữ liệu của các tenant trong cùng công ty. Mọi lần Super Admin xem/sửa/xóa sự kiện hay đăng ký của tenant đều ghi audit (ai, lúc nào, xem/sửa/xóa cái gì). Tenant Admin chỉ thấy dữ liệu trong tenant của mình; mọi truy vấn đều lọc `tenant_id` ở server (§17.3, §12.6). Break-glass (§10.8 nhóm 9) chỉ còn dùng cho thao tác thay tenant không có sẵn trong console (ví dụ gửi email với tư cách tenant) — xem/sửa/xóa sự kiện không cần break-glass nữa, vì đã là quyền trực tiếp của Super Admin.

### 10.8. Super Admin — toàn quyền: bản đồ chức năng đầy đủ (suy nghĩ chuyên sâu)

> "Toàn quyền" nghĩa là: Super Admin làm được **mọi việc ở tầng nền tảng** — tạo/sửa/khóa bất kỳ tenant, tài khoản, gói, cấu hình, mẫu hệ thống nào; **xem/sửa/xóa sự kiện và xem chi tiết từng đăng ký của mọi tenant** (nhóm 10); xem mọi số liệu, nhật ký, hàng đợi, lỗi của toàn hệ thống; bật/tắt chế độ bảo trì; can thiệp khẩn cấp khi tenant gặp sự cố. Toàn quyền **không** có nghĩa là làm việc không để lại dấu vết. 4 giới hạn cứng của toàn quyền (vi phạm là FAIL nghiệm thu): (1) không xem/không đặt/không đổi mật khẩu của bất kỳ ai — chỉ gửi link đặt lại; (2) không xóa, không sửa nhật ký audit — audit là bất biến, kể cả với Super Admin; (3) không tự khóa/tự hạ quyền Super Admin cuối cùng (`422 LAST_SUPER_ADMIN`); (4) xóa sự kiện bắt buộc nhập lý do + xác nhận bằng cách gõ tên sự kiện + hệ thống tự báo cho Admin của tenant đó — không được xóa lặng lẽ. Mọi hành động của Super Admin đều ghi audit kèm người làm + thời gian + giá trị trước/sau; Super Admin không tắt được audit.

**Nhóm 1 — Tổng quan vận hành (Platform Overview, màn hình đầu tiên của `/super`, API #40):** 6 số lớn — tính trực tiếp từ các bảng đã có (`tenants`, `events`, `registrations`, `email_logs`, `jobs`), không cần bảng riêng: tổng tenant (ACTIVE/SUSPENDED), sự kiện OPEN hôm nay, đăng ký tháng này, đã check-in hôm nay, email gửi lỗi 24h qua, việc trong hàng đợi đang chờ/quá hạn. Bên dưới: cảnh báo cần xử lý (tenant sắp hết hạn gói ≤ 30 ngày, tenant vượt hạn mức, email hệ thống lỗi, hàng đợi tắc, đăng nhập sai tăng đột biến) — mỗi cảnh báo 1 nút tới đúng chỗ xử lý. Mọi con số bấm được tới đúng danh sách đã tạo ra nó (§10.6). Khối "Cần xử lý ngay" (§28.1, API #48) là khối đầu tiên của Dashboard này; cảnh báo chủ động (§28.12, API #58) cũng hiện ở đây.

**Nhóm 2 — Quản lý khách thuê (Tenant Management, API #21/#22):** tạo tenant (1 transaction với Admin đầu tiên, §17.11); sửa thông tin tenant + liên hệ (không sửa được `slug` sau khi tenant đã có sự kiện OPEN); đổi gói (ghi lịch sử đổi gói + audit `tenant.plan.change`); tạm khóa/mở lại tenant (bắt buộc nhập lý do, thu hồi session ngay, tenant bị khóa thấy trang `/suspended`); xem chi tiết tenant 4 khối (§10.6); tìm kiếm/lọc/phân trang 20/trang; ghi chú nội bộ per tenant (chỉ Super Admin thấy); xuất danh sách tenant ra Excel. Bảng tenant nhanh + thao tác 1 click trên dòng (§28.8).

**Nhóm 3 — Quản lý gói (Plan):** gói là **4 giá trị cố định** trong DB (`tenants.plan` enum `INTERNAL, STANDARD, PREMIUM, CUSTOM`, §9.1) — **không có bảng gói, không có "tạo gói mới" hay "ngừng bán gói" ở Phase 1**. Super Admin chỉ được: (a) xem bảng 4 gói + 4 hạn mức của từng gói (§17.9); (b) đổi gói của 1 tenant sang 1 trong 4 giá trị đó (API #21 PATCH, ghi audit `tenant.plan.change` + hiện lịch sử đổi gói ở chi tiết tenant); (c) ghi đè 4 hạn mức của riêng 1 tenant qua `tenants.planLimits` (§17.9). Muốn thêm giá trị gói thứ 5 thì phải sửa spec + migration mới (không tự thêm ở console). Phase 1 **không** có thu tiền — đổi gói là thao tác tay của Super Admin sau thỏa thuận ngoài hệ thống (§17.11); thu tiền + tự đăng ký gói là Phase 2, không làm ở đây.

**Nhóm 4 — Quản lý tài khoản toàn hệ thống (Accounts & IAM, API #16/#34/#35/#36):** danh sách mọi tài khoản (Super Admin + user các tenant) với tìm kiếm theo tên/email, lọc theo tenant/vai trò/trạng thái; xem chi tiết 1 user bất kỳ (thông tin, trạng thái lời mời, lần đăng nhập cuối, phiên đang mở, nhật ký hoạt động); gửi lại email mời đặt mật khẩu; gửi link đặt lại mật khẩu; khóa/mở tài khoản; mở khóa tạm (sau 5 lần sai); thu hồi toàn bộ phiên của 1 user; xem danh sách tài khoản bị khóa tạm / chưa kích hoạt (kèm nút xử lý). Tạo/khóa tài khoản Super Admin khác (API #34). Không đặt mật khẩu thay user, không xem mật khẩu của ai.

**Nhóm 5 — Cấu hình hệ thống (System Configuration, API #33):** toàn quyền 4 nhóm (§10.6): SaaS, Email hệ thống + mẫu email hệ thống *(kèm hộp thư vận hành cho kiểm tra sức khoẻ hằng ngày C.11, hạn mức gửi `EVENT`/ngày theo gói C.4, và danh sách tên thương hiệu/ngân hàng/cơ quan chặn giả mạo C.9 — thêm 2026-11-19)*, Bảo mật tài khoản, Mặc định vận hành + chế độ bảo trì + công tắc tổng đẩy dữ liệu (`dataPushEnabled`, §25.8). Thêm: quản lý thư viện mẫu thiệp hệ thống (§19.2 — thêm/sửa/ẩn mẫu, đặt mẫu mặc định); branding mặc định của hệ thống (§19.3); công tắc tính năng theo tenant (feature flags — bật/tắt 1 tính năng cho 1 tenant cụ thể, ví dụ tắt custom domain cho tenant dùng thử; bảng `feature_flags` + API #44). Mọi thay đổi ghi audit `system.config.change`. Trang "Cài đặt nhanh" (§28.3) gom các cấu hình hay đổi nhất vào 1 trang.

**Nhóm 6 — Giám sát & vận hành (Monitoring & Ops):** hàng đợi `jobs` (lọc theo loại/trạng thái/tenant, xem lỗi, chạy lại việc FAILED, xóa việc quá hạn); **nhật ký gửi email *(cập nhật 2026-11-19 theo D.6 & §B dòng 14)*:** trang này đọc **cả hai bảng** `email_logs` (email sự kiện) và `system_email_logs` (email hệ thống — bảng Phase 2 §9.1 khi bật SaaS/billing), hiển thị cột **`Loại`** (`SYSTEM_CRITICAL` / `SYSTEM_NOTICE` / `EVENT`), đường gửi (`route`: `SYSTEM` / `TENANT` / `DOMAIN` / `FALLBACK`), `fallbackReason` và trạng thái (`QUEUED` / `SENT` / `FAILED` / `BOUNCED` / `UNKNOWN`, lọc theo tenant — test E-25); **công tắc tạm dừng gửi thư theo từng tenant *(thêm 2026-11-19 theo C.9)*:** Super Admin bật/tắt tạm dừng gửi email `EVENT` của 1 tenant vi phạm (qua `feature_flags` API #44 hoặc cấu hình tenant, có audit) mà **không khoá cả tài khoản** của tenant đó; trạng thái đẩy dữ liệu webhook (`integration_deliveries`); sức khỏe cron (lần chạy cuối, lần tới, lỗi gần nhất); dung lượng dùng (database, storage, email) so với hạn mức gói Supabase/Vercel; log lỗi ứng dụng 7 ngày gần nhất (không chứa secret/PII). Trang này chỉ xem + chạy lại việc + bật/tắt công tắc tạm dừng gửi thư, không sửa dữ liệu nghiệp vụ. Số liệu đọc từ các bảng đã có (`jobs`, `email_logs`, `system_email_logs`, `integration_deliveries`) — dùng `GET /api/super/overview` (API #40) cho 6 số lớn và các endpoint đọc hiện có cho chi tiết. Bảng trạng thái hệ thống (§28.7, API #53 — gồm kết quả gửi thư kiểm tra sức khoẻ email hệ thống hằng ngày C.11) là trang tổng hợp của nhóm này; nhật ký sự cố ghi tay (§28.6 bước 6) cũng nằm ở nhóm này. *(Điều kiện cảnh báo chủ động ở §28.12 bổ sung "khiếu nại thư rác ≥ 1" theo C.8.)*

**Nhóm 7 — Bảo mật & tuân thủ (Security & Compliance):** nhật ký audit toàn hệ thống (lọc theo tenant / actor / action / khoảng ngày, xuất Excel, không xóa/sửa); lịch sử đăng nhập toàn hệ thống (bảng `login_history` + API #43: ai, lúc nào, IP, thiết bị, thành công/thất bại); cảnh báo đăng nhập bất thường (sai nhiều lần, IP lạ — tính từ `login_history`, ngưỡng: ≥ 5 lần sai / 1 tài khoản / 15 phút hoặc IP chưa từng dùng cho tài khoản đó); yêu cầu xuất/xóa dữ liệu của tenant (bảng `tenant_data_requests` + API #46, theo Luật Bảo vệ DLCN 91/2025 — Super Admin xác nhận và thực thi xóa dữ liệu 1 tenant khi tenant yêu cầu/chấm dứt, có ghi audit, có xác nhận 2 bước); xem trạng thái sao lưu + khôi phục trong console (Thùng rác §28.5, snapshot §28.10 — khôi phục toàn bộ database PITR vẫn làm ở Supabase Dashboard, không làm trong console ở Phase 1). Thêm: 2FA bắt buộc cho Super Admin (§28.4, API #50), nút lockdown + quy trình xử lý hack (§28.6, API #52), nhật ký bảo mật riêng (§28.9, API #55), hàng đợi yêu cầu xoá dữ liệu của người dự (§28.11, API #57).

**Nhóm 8 — Hỗ trợ & truyền thông (Support & Comms):** gửi thông báo cho tenant (bảng `tenant_announcements` + API #41: chọn tất cả tenant / 1 gói / 1 tenant, tiêu đề + nội dung, hiện thành banner trong Tenant Admin Portal khi tenant đăng nhập, có lịch sử đã gửi); ghi chú hỗ trợ per tenant (nội bộ, chỉ Super Admin thấy — dùng `tenants.notes`); xem yêu cầu hỗ trợ của tenant (bảng `support_tickets` + API #42. Phase 1: tenant gửi qua email ngoài hệ thống — console chỉ ghi lại nội dung + trạng thái xử lý, không có chat hỗ trợ trong hệ thống).

**Nhóm 9 — Truy cập hỗ trợ khẩn cấp, Break-glass (bảng `break_glass_sessions` + API #45):** khi tenant báo sự cố mà console không xử lý được (ví dụ cần gửi email với tư cách tenant, cần thao tác trong Tenant Portal thay tenant), Super Admin được phép mở phiên hỗ trợ khẩn cấp: bắt buộc nhập lý do bằng chữ (không có lý do thì không mở được); phiên tối đa 30 phút, tự hết hạn, chỉ xem + làm đúng việc đã nêu lý do; mọi hành động trong phiên gắn cờ `break_glass=true` trong audit; hệ thống tự gửi email cho Admin của tenant đó ("Super Admin đã truy cập hỗ trợ lúc HH:mm vì lý do: ..."). Hết phiên thì quyền truy cập thu hồi ngay. Xem/sửa/xóa sự kiện **không** cần break-glass nữa — đó đã là quyền trực tiếp của Super Admin (nhóm 10). Break-glass là ngoại lệ **duy nhất** được phép thao tác thay tenant; §17.8 ghi rõ ranh giới này.

**Nhóm 10 — Quản lý sự kiện của mọi tenant, toàn quyền (quyết định của chủ nền tảng 2026-11-16, API #47):** danh sách **mọi sự kiện của mọi tenant** trong 1 bảng (tìm kiếm theo tên sự kiện/slug/tenant, lọc theo trạng thái DRAFT/OPEN/CLOSED/CANCELLED/ARCHIVED/DELETED, sắp xếp theo ngày tạo/ngày diễn ra, phân trang 20/trang) — mỗi dòng hiện tenant, tên sự kiện, ngày giờ, trạng thái, số đăng ký/đã đến, nút Xem chi tiết. **Xem chi tiết 1 sự kiện:** đầy đủ như Tenant Admin thấy (cấu hình, trường đăng ký, mẫu thiệp, danh sách đăng ký kèm SĐT/Email, lịch sử email, lịch sử check-in, báo cáo theo Sàn, Dashboard của sự kiện) + thêm khối "Lịch sử can thiệp của Super Admin" (ai đã xem/sửa/xóa sự kiện này, lúc nào, làm gì). **Sửa sự kiện:** sửa được mọi trường (tên, ngày giờ, địa điểm, sức chứa, trường đăng ký, mẫu thiệp, nhắc lịch) kể cả khi sự kiện đã OPEN — thay đổi chỉ áp dụng cho đăng ký mới, đăng ký cũ giữ nguyên (§10.4); mỗi lần sửa ghi audit `event.update` kèm giá trị trước/sau + người sửa, và hệ thống tự gửi email báo cho Admin của tenant đó ("Sự kiện <tên> đã được Super Admin sửa: <tóm tắt thay đổi>"). **Đóng/hủy sự kiện:** đóng đăng ký (chuyển CLOSED, khách đã đăng ký giữ nguyên vé) hoặc hủy sự kiện (vé đã phát vô hiệu, đăng ký chuyển CANCELLED) — cả 2 đều bắt buộc nhập lý do + ghi audit + báo cho Admin của tenant đó. **Xóa sự kiện:** bắt buộc nhập lý do + gõ đúng tên sự kiện để xác nhận (chống bấm nhầm) + ghi audit `event.delete` + báo cho Admin của tenant đó; xóa là **xóa mềm** (trạng thái `DELETED`, ẩn khỏi Tenant Portal, vé vô hiệu, đăng ký chuyển CANCELLED) và Super Admin khôi phục được trong 30 ngày (nút Khôi phục trong danh sách sự kiện, lọc trạng thái DELETED). Sau 30 ngày, nút **Xóa cứng** mới hiện — xóa cứng là thao tác **thủ công** của Super Admin (xác nhận 2 bước, ghi audit `event.hard_delete`, trừ audit vẫn giữ); **Phase 1 không có job tự xoá** (§21) — hệ thống không tự xóa cứng bất kỳ dữ liệu nào. Không được xóa sự kiện đang OPEN mà chưa đóng/hủy trước — hệ thống chặn và yêu cầu đóng/hủy trước, rồi mới cho xóa. Thùng rác (§28.5, API #51) liệt kê sự kiện/đăng ký đã xoá mềm để khôi phục; hành động hàng loạt (§28.8, API #54) duyệt/từ chối nhiều đăng ký 1 lần.

### 10.9. Sơ đồ menu 2 bảng điều khiển — gọn nhẹ, đủ chức năng (§18.17)

**Tenant Admin Portal — 5 mục chính:**

| Mục chính | Menu con / nội dung bên trong |
|---|---|
| **Tổng quan** | 3 số lớn + cảnh báo + việc cần làm + 3 nút nhanh: Tạo sự kiện, Quét QR, Xuất Excel |
| **Sự kiện** | Danh sách sự kiện + nút Tạo mới. Bấm vào 1 sự kiện → 3 tab trong cùng 1 trang: **Tổng quan sự kiện** (3 số, báo cáo theo Sàn, trạng thái đẩy dữ liệu) / **Đăng ký** (danh sách, chờ duyệt, danh sách mời, xuất Excel, tải danh sách dự phòng) / **Cấu hình sự kiện** (trường đăng ký, mẫu thiệp, nhắc lịch, domain, nhúng form) — cộng 2 nút riêng ngoài tab: **"Mở trang lễ tân"** (mở trang quét) và **"Mở màn chào"** (mở màn hình LCD thật, §10.2) |
| **Người dùng** | Danh sách user, tạo user bằng lời mời, khóa/mở, mở khóa tạm, gán sự kiện, xem chi tiết 1 user |
| **Cài đặt** | Branding của tenant, Tích hợp Email (mức tenant), tên miền, Hướng dẫn nhanh |
| **Tài khoản** | Trang cá nhân, đổi mật khẩu, phiên đăng nhập, đăng xuất |

**Super Admin Console (`/super`) — 5 mục chính:**

| Mục chính | Menu con |
|---|---|
| **Tổng quan** | 6 số lớn + cảnh báo cần xử lý (§10.8 nhóm 1) |
| **Khách thuê** | Danh sách tenant, tạo tenant, quản lý gói, chi tiết tenant 4 khối (§10.6) |
| **Sự kiện** | Tất cả sự kiện mọi tenant, sự kiện đã xóa (khôi phục trong 30 ngày), xem/sửa/xóa sự kiện (§10.8 nhóm 10) |
| **Tài khoản** | Super Admin, tất cả người dùng (tìm theo tên/email, khóa/mở, gửi lại mời, thu hồi phiên) |
| **Hệ thống** | Cấu hình (4 nhóm API #33), mẫu thiệp & branding mặc định, giám sát (jobs, email, cron, dung lượng, log lỗi), bảo mật & audit, thông báo cho tenant |

**Quy tắc liên mạch cho menu (rà soát 16/11/2026):**
- Menu con luôn hiện đủ ở mọi trang — không biến mất khi sang trang khác. Mọi thẻ trong trang tổng (ví dụ 6 thẻ Cài đặt) đều phải có trong menu con.
- Không trùng nhãn ở 2 cấp: nhãn tab trong sự kiện không trùng tên mục sidebar (dùng "Tổng quan sự kiện", "Cấu hình sự kiện"). Chỉ giữ 1 "Cài đặt" trong sidebar (hệ thống); menu tài khoản góc phải chỉ giữ Hồ sơ / Đổi mật khẩu / Đăng xuất.
- Breadcrumb ghi đúng vị trí thật ("Bảng điều khiển sự kiện › Đăng ký › Danh sách khách"); mục đang xem không phải link và không ghi tên mục khác.
- Mỗi đích chỉ giữ 1 lối chính; nút nhanh trùng tab thì bỏ.
- Không có route chết trong menu: mọi mục menu phải mở được trang thật (route cũ `/admin/events/<id>/lcd` đã 404 — xóa khỏi menu).

**Bảng đối chiếu — chức năng cũ ở đâu, giờ ở đâu (không chức năng nào được mất):**

| Chức năng cũ (menu trước khi gọn) | Vị trí mới |
|---|---|
| Dashboard (Tenant) | Tổng quan |
| Sự kiện (danh sách) | Sự kiện |
| Wizard 5 bước | Sự kiện → nút Tạo sự kiện mới |
| Cấu hình trường | Sự kiện → [sự kiện] → tab Cài đặt → Trường đăng ký |
| Đăng ký (danh sách, chờ duyệt, danh sách mời, xuất Excel) | Sự kiện → [sự kiện] → tab Đăng ký |
| Phân quyền | Người dùng |
| Tích hợp Email (mức tenant) | Cài đặt → Tích hợp Email |
| Thiết lập (tenant) | Cài đặt |
| Hướng dẫn nhanh | Cài đặt + nút "?" ở header mọi trang |
| Danh sách tenant / chi tiết tenant (Super Admin) | Khách thuê |
| Cấu hình hệ thống (Super Admin) | Hệ thống → Cấu hình |
| Tài khoản Super Admin | Tài khoản → Super Admin |
| Audit toàn hệ thống | Hệ thống → Bảo mật & Audit |
| Giám sát jobs/email/cron (Super Admin) | Hệ thống → Giám sát |
| Thông báo cho tenant | Hệ thống → Thông báo |
| Quản lý sự kiện mọi tenant (Super Admin) | Sự kiện |

## 11. Phân quyền

4 vai trò trong tenant + 1 vai trò toàn hệ thống khi bật SaaS. Kiểm tra quyền ở **server** trên mọi API (ẩn nút ở client không được tính là bảo mật). Một user có 1 vai trò hệ thống; việc được gán vào sự kiện nào quản lý qua `event_assignments` — BTC/Lễ tân/Viewer chỉ tác động trên sự kiện được gán; Admin tác động mọi sự kiện **trong tenant của mình**. Super Admin **toàn quyền với sự kiện và đăng ký của mọi tenant** (§10.8 nhóm 10: xem chi tiết, sửa, đóng/hủy, xóa sự kiện; xem/sửa đăng ký) — quyết định của chủ nền tảng 2026-11-16, mọi lần xem/sửa/xóa đều ghi audit. Super Admin **không** làm việc lễ tân (quét QR, đăng ký tại quầy) và **không** gửi email với tư cách tenant (làm qua tài khoản Admin của tenant, hoặc break-glass §10.8 nhóm 9 khi console không xử lý được).

| Chức năng | Super Admin | Admin (tenant) | Quản lý sự kiện (BTC) | Lễ tân | Xem báo cáo |
|---|:---:|:---:|:---:|:---:|:---:|
| Tạo / khoá / đổi gói tenant (§17.8) | ✓ | — | — | — | — |
| Xem tổng quan tổng hợp của tenant (§10.6) | ✓ | — | — | — | — |
| Xem chi tiết / sửa / đóng / hủy / xóa sự kiện của mọi tenant (§10.8 nhóm 10, API #47) | ✓ | — | — | — | — |
| Tạo / nhân bản sự kiện (Wizard) | — | ✓ | ✓ | — | — |
| Mở / đóng đăng ký | ✓ (mọi tenant) | ✓ | ✓ (sự kiện được gán) | — | — |
| Sửa cấu hình trường / thiệp / LCD / nội dung landing / ghi đè brand của sự kiện (§19) | ✓ (mọi tenant) | ✓ | ✓ (được gán) | — | — |
| Cài đặt Brand của tenant (§19.3, API #23) | — | ✓ (tenant mình) | Xem | — | — |
| Cấu hình nhúng form: bật/tắt + danh sách trang được phép (§26, API #32) | — | ✓ (tenant mình) | Xem đoạn mã + trạng thái | — | — |
| Đổi mẫu thiệp sau khi sự kiện đã OPEN (luồng tạo lại + gửi lại, §19.2) | ✓ (mọi tenant) | ✓ | — | — | — |
| Thêm / xác minh / đặt primary / gỡ custom domain (§17.7) | — | ✓ | Xem trạng thái | — | — |
| Quét QR + tra cứu tay + check-in | — | ✓ | ✓ | ✓ (được gán) | — |
| Check-in hộ / cấp lại vé / huỷ đăng ký | ✓ (mọi tenant) | ✓ | ✓ (được gán) | — | — |
| Sửa tổng người dự kiến đã đến (`checkedInPartySize`) trong chi tiết đăng ký (§25.6) | ✓ (mọi tenant) | ✓ | ✓ (được gán) | — | — |
| Xem danh sách đăng ký (đầy đủ SĐT/Email) | ✓ (mọi tenant) | ✓ | ✓ (được gán) | Che một phần | ✓ (được gán) |
| Gửi lại email / gửi nhắc lịch hàng loạt | — | ✓ | ✓ (được gán) | — | — |
| Duyệt / từ chối đăng ký chờ duyệt (§25.4) | ✓ (mọi tenant) | ✓ | ✓ (được gán) | — | — |
| Nhập / sửa danh sách mời từ Excel (§25.4) | ✓ (mọi tenant) | ✓ | ✓ (được gán) | — | — |
| Cấu hình loại người tham dự / khung giờ / hạn mức (§25.2, §25.3, §25.5) | ✓ (mọi tenant) | ✓ | ✓ (được gán) | — | — |
| Đăng ký tại quầy cho khách đến thẳng (§25.6) | — | ✓ | ✓ | ✓ (được gán) | — |
| Cấu hình địa chỉ nhận dữ liệu đẩy ra + xem log đẩy (§25.8) | Chỉ hệ thống | ✓ (tenant mình) | Xem log | — | — |
| Tải danh sách dự phòng mất mạng (§25.10) | ✓ (mọi tenant) | ✓ | ✓ | ✓ (được gán) | — |
| Xuất Excel | ✓ (mọi tenant) | ✓ | ✓ | — | ✓ |
| Xem Dashboard | ✓ (mọi tenant) | ✓ | ✓ | Chỉ bộ đếm tại trang quét | ✓ |
| Tab Tích hợp Email (xem + sửa) | Chỉ `scope = SYSTEM` | ✓ (tenant mình) | — | — | — |
| Quản lý người dùng & phân quyền | Chỉ tài khoản Super Admin | ✓ (tenant mình) | — | — | — |
| Tạo user + gửi lại lời mời đặt mật khẩu + đặt lại mật khẩu cho user khác (§11.1) | ✓ (mọi tenant, qua chi tiết tenant) | ✓ (tenant mình) | — | — | — |
| Mở khoá tạm do sai mật khẩu cho user khác (§11.1, §12.3) | ✓ | ✓ (tenant mình) | — | — | — |
| Quên mật khẩu của chính mình / đổi mật khẩu khi đang đăng nhập / quản lý phiên của chính mình (§11.2, API #35/#36) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Sửa họ tên / SĐT / ảnh đại diện của chính mình (§11.1, API #36) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Thiết lập chung hệ thống | ✓ | — | — | — | — |

Luôn tồn tại ít nhất 1 Admin active **trong mỗi tenant** và ít nhất 1 Super Admin active: hệ thống chặn tự khoá / tự hạ quyền của Admin cuối cùng trong phạm vi đó.

### 11.1. Quản lý tài khoản nội bộ — tạo user, thiết lập thông tin, khoá/mở, gán sự kiện

Trang **Quản lý người dùng** (Admin của tenant quản lý user trong tenant mình — API #16; Super Admin quản lý user của 1 tenant ở chi tiết tenant §10.6 và quản lý Super Admin qua API #34; không ai quản lý được user của tenant khác).

- **Tạo user (API #16 POST):** Admin nhập họ tên, email, SĐT (tuỳ chọn), vai trò, danh sách sự kiện được gán (chỉ với `EVENT_MANAGER`/`RECEPTIONIST`/`VIEWER`). Hệ thống tạo tài khoản Supabase Auth + dòng `users` (`isActive = false`, `inviteState = PENDING`) rồi gửi email mời đặt mật khẩu (link 48 giờ, cùng cơ chế §17.8). **Admin không được tự đặt mật khẩu cho user mới** — mật khẩu chỉ do chính user đặt qua link mời; nếu email mời gửi lỗi thì `inviteState = FAILED`, tài khoản chưa xong, Admin phải gửi lại (API #16 `resend-invite`, link mới 48 giờ, link cũ vô hiệu ngay). Ghi audit `user.create` / `user.invite.resend`.
- **Thiết lập thông tin (trang cá nhân — API #36):** mọi user tự sửa được họ tên, SĐT, ảnh đại diện của chính mình; tự đổi mật khẩu (nhập mật khẩu hiện tại + mật khẩu mới 2 lần, §12.3). Không user nào tự sửa được email đăng nhập, vai trò hay tenant của mình — đổi email/vai trò chỉ Admin/Super Admin làm (đổi email = đổi luôn tài khoản Supabase Auth, phải xác minh email mới trước khi áp dụng; email cũ vẫn dùng được tới khi xác minh xong).
- **Khoá / mở / xoá:** Admin khoá user (`isActive = false`) → user đó không đăng nhập được, session hiện hữu bị thu hồi ngay (qua Supabase Auth Admin API, như tạm khoá tenant §17.8). Mở khoá khôi phục (phải đăng nhập lại). Không có xoá cứng user ở Phase 1 — chỉ khoá; user đã có hành động trong `audit_logs` thì không được xoá khỏi DB (giữ lại để đối chiếu lịch sử). Chặn tự khoá chính mình và chặn khoá/hạ quyền Admin cuối cùng của tenant (`422 LAST_TENANT_ADMIN`).
- **Mở khoá tạm do sai mật khẩu:** tài khoản bị `lockedUntilAt` (§12.3) thì Admin/Super Admin bấm **Mở khoá** (API #16) — đặt lại `failedLoginCount = 0`, `lockedUntilAt = NULL`, ghi audit `user.unlock`. Không cần chờ hết 15 phút.
- **Gán sự kiện:** BTC/Lễ tân/Viewer chỉ tác động trên sự kiện được gán (`event_assignments`). Admin gán/bỏ gán user vào sự kiện ở trang quản lý user hoặc ở chi tiết sự kiện; bỏ gán không xoá lịch sử check-in/audit mà user đó đã làm. Đổi vai trò của user đang được gán vào sự kiện thì `assignmentRole` mặc định đổi theo, trừ khi Admin đã đặt riêng.
- **Danh sách user hiển thị:** họ tên, email, SĐT, vai trò, trạng thái (`Đang hoạt động` / `Chưa đặt mật khẩu` / `Hết hạn lời mời` / `Gửi mời lỗi` / `Đã khoá` / `Khoá tạm đến …`), lần đăng nhập cuối, số sự kiện được gán, người tạo. Lọc theo vai trò + trạng thái, tìm kiếm theo tên/email/SĐT. **Bấm vào 1 user → trang chi tiết user:** thông tin cá nhân + sự kiện được gán + **nhật ký hoạt động của chính user đó** (lấy từ `audit_logs` lọc theo `actorUserId` — đăng nhập, tạo/sửa sự kiện, duyệt, check-in hộ, gửi email) + phiên đăng nhập đang hoạt động (xem §11.2). Đây là mối liên kết bắt buộc giữa Dashboard và User: mọi con số trên Dashboard (§10.4) đều phải bấm được tới đúng danh sách/người đã tạo ra nó (ví dụ số đăng ký đã duyệt → lọc ra người duyệt; số email lỗi → người gửi).

### 11.2. Quên mật khẩu / đặt lại mật khẩu / phiên đăng nhập

- **Quên mật khẩu (API #35 — public, không cần đăng nhập):** trang `/forgot-password` — user nhập email → hệ thống **luôn trả thông báo chung** “Nếu email này có tài khoản, link đặt lại mật khẩu đã được gửi” (không tiết lộ email có tồn tại hay không, tránh bị dò tài khoản). Nếu email có tài khoản đang `isActive = true`, gửi email đặt lại mật khẩu qua Supabase Auth (link 1 lần, hết hạn **1 giờ**, dùng cơ chế email hệ thống §8, không tính vào `email_logs` sự kiện). Link hết hạn / đã dùng → trang báo “Link đã hết hạn, hãy yêu cầu link mới” (không tự gửi lại). Đặt lại xong thì mọi session cũ của tài khoản đó bị thu hồi (phải đăng nhập lại ở mọi thiết bị). Rate limit: tối đa 5 yêu cầu / giờ / email + 20 yêu cầu / giờ / IP — vượt thì `429`, không gửi thêm email.
- **Admin đặt lại mật khẩu cho user (API #16 `reset-password`):** Admin/Super Admin bấm **Đặt lại mật khẩu** ở chi tiết user → hệ thống gửi email đặt lại mật khẩu cho user đó (link 1 giờ như trên) **và** đặt `mustChangePassword = true` — user đăng nhập bằng mật khẩu cũ vẫn được nhưng lần đăng nhập tới bắt buộc đổi mật khẩu trước khi vào Admin. Admin **không bao giờ thấy/đặt mật khẩu mới thay user**, không có ô nhập mật khẩu mới trong giao diện Admin. Ghi audit `user.password.reset` (ghi ai đặt lại, không ghi mật khẩu).
- **Đổi mật khẩu khi đang đăng nhập (API #36):** nhập mật khẩu hiện tại đúng + mật khẩu mới 2 lần khớp nhau + đạt chính sách §12.3 → đổi xong, thu hồi session ở thiết bị khác, giữ session hiện tại. Sai mật khẩu hiện tại 5 lần liên tiếp thì khoá tạm như §12.3.
- **Phiên đăng nhập (API #36 `GET /api/auth/sessions` + `DELETE`):** trang cá nhân hiện danh sách phiên đang hoạt động của chính mình (thiết bị/trình duyệt, IP, lần hoạt động cuối) + nút **Đăng xuất khỏi thiết bị này** cho từng phiên (trừ phiên hiện tại) và **Đăng xuất tất cả thiết bị**. Super Admin/Admin xem được số phiên đang hoạt động của 1 user ở chi tiết user nhưng **không** được đăng xuất hộ user đó — chỉ chính user hoặc thao tác khoá tài khoản mới thu hồi session.
- **Chính sách mật khẩu (§12.3):** tối thiểu 10 ký tự, gồm ít nhất 1 chữ hoa, 1 chữ thường, 1 số; không được trùng 3 mật khẩu gần nhất (Supabase Auth lưu lịch sử — app không tự lưu mật khẩu cũ); tài khoản `passwordChangedAt` quá 180 ngày thì hiện cảnh báo “Nên đổi mật khẩu” ở trang cá nhân (không bắt buộc đổi, không khoá tài khoản vì quá hạn).

## 12. Bảo mật & quyền riêng tư

### 12.1. XSS — bắt buộc (đây là lỗi thực tế đã gặp ở wireframe, không được lặp lại)

- Mọi dữ liệu do người dùng nhập — họ tên, tên Sàn tuỳ chỉnh, mã vé, ghi chú, tên sự kiện — khi hiển thị ở **bất kỳ đâu** (trang thiệp, kết quả quét của lễ tân, tra cứu tay, LCD, Admin, email HTML) đều phải qua escape HTML của framework. **Cấm** dùng `dangerouslySetInnerHTML` / `innerHTML` với dữ liệu người dùng.
- Test bắt buộc: đăng ký với họ tên `<script>alert(1)</script>` và `"><img src=x onerror=alert(1)>` → mọi màn hình chỉ hiện chuỗi đó dạng chữ, không thực thi, không vỡ bố cục.
- Email HTML: các biến điền vào mẫu cũng phải escape (trừ thân mẫu do Admin soạn, vốn là HTML có chủ đích của Admin).

### 12.2. Vé & truy cập công khai

- Trang thiệp công khai chỉ nhờ mã vé đủ ngẫu nhiên (§7.1) + không thể liệt kê (không có API liệt kê vé public, `ticketCode` không tuần tự). Rate limit trang thiệp: 60 request / phút / IP.
- Payload QR ký HMAC (§7.2); bí mật ký chỉ ở server.
- Không log chữ ký đầy đủ / secret / mật khẩu vào bất kỳ log nào.

### 12.3. Tài khoản nội bộ — mật khẩu, phiên, khoá tạm

- Mật khẩu do **Supabase Auth** quản lý: app không tự lưu hash mật khẩu, không có cột `passwordHash` trong bảng `users` (§9.1) ở bất kỳ migration nào — liên kết tài khoản Supabase Auth qua `authUserId`; migration đầu tiên tạo bảng theo khớp nối này. Chính sách mật khẩu đặt ở Supabase Auth **và** kiểm tra lại ở server: tối thiểu 10 ký tự, gồm ít nhất 1 chữ hoa, 1 chữ thường, 1 số; không trùng 3 mật khẩu gần nhất; `passwordChangedAt` quá 180 ngày thì cảnh báo ở trang cá nhân (§11.2), không khoá tài khoản.
- **Quên mật khẩu:** luồng duy nhất là §11.2 / API #35 (trang `/forgot-password` → email link 1 lần, hết hạn 1 giờ → đặt mật khẩu mới). Không có kênh đặt lại mật khẩu nào khác (không qua Zalo, không qua Admin nhập mật khẩu thay, không qua link không hết hạn). Email quên mật khẩu gửi bằng cơ chế email hệ thống (§8), không tính vào `email_logs` sự kiện, và **không** gửi khi tài khoản đang `isActive = false` hoặc `inviteState ≠ ACCEPTED` (tài khoản chưa đặt mật khẩu xong thì dùng gửi lại lời mời §11.1, không dùng quên mật khẩu).
- Session cookie: `httpOnly`, `Secure`, `SameSite=Lax`; hết hạn 12 giờ; đăng xuất xoá session ở server. Mọi lần đăng nhập thành công cập nhật `users.lastLoginAt`; mọi lần đăng nhập sai tăng `failedLoginCount`.
- Chống brute-force đăng nhập: khoá tạm 15 phút sau 5 lần sai liên tiếp / tài khoản (`lockedUntilAt` = giờ sai lần 5 + 15 phút, `failedLoginCount` giữ nguyên để Admin thấy). Trong thời gian khoá tạm, đăng nhập đúng mật khẩu cũng bị từ chối với thông báo chung “Tài khoản tạm khoá, thử lại sau 15 phút hoặc liên hệ Admin”. Hết 15 phút tự mở (đặt `lockedUntilAt = NULL`, `failedLoginCount = 0` ở lần đăng nhập đúng đầu tiên); Admin/Super Admin mở khoá sớm được (§11.1). Khoá tạm do sai mật khẩu **khác** khoá tài khoản (`isActive = false`): khoá tạm tự hết, khoá tài khoản chỉ Admin mở lại. **Bổ sung — giới hạn theo IP (bản cũ chỉ khóa theo tài khoản, kẻ tấn công có thể dò lần lượt nhiều tài khoản từ 1 IP):** tối đa **20 lần đăng nhập sai / 1 giờ / 1 IP** — vượt thì IP đó nhận `429` trong 1 giờ, không phân biệt tài khoản. Mọi lần đăng nhập (thành công + thất bại) ghi `login_history` (§9.1, §10.8 nhóm 7).
- **Bảng giới hạn gọi (rate limit) — dùng chung 1 chỗ, các mục khác không tự đặt số khác:**

| Luồng | Giới hạn | Vượt thì |
|---|---|---|
| Đăng ký công khai (API #2) | 5 lần submit / 10 phút / IP; 3 đăng ký / SĐT / sự kiện (§6.4) | `429` |
| Đăng nhập | 5 lần sai liên tiếp / tài khoản → khóa tạm 15 phút; 20 lần sai / 1 giờ / IP → `429` trong 1 giờ | Khóa tạm / `429` |
| Quên mật khẩu (API #35) | 5 yêu cầu / giờ / email + 20 yêu cầu / giờ / IP (§11.2) | `429`, không gửi thêm email |
| Gửi lại thiệp qua mã vé (API #5) | Sale tự bấm tối đa 5 lần / vé / ngày (§8.4); Admin không giới hạn *(mọi gửi thư sự kiện vẫn chịu trần tối đa 3 thư / ngày / địa chỉ nhận / sự kiện theo C.4)* | `429` |
| Gửi email kiểm tra (`POST /api/admin/settings/email/test` & `POST /api/admin/events/[id]/test-email`) *(thêm 2026-11-19 theo C.6)* | 5 lần / giờ / tenant (chỉ gửi tới email đăng nhập của chính Admin đang bấm — §10.5) | `429` |
| Chạy thử dry-run (API #39) | 10 lần / giờ / sự kiện | `429` |
- Đặt lại / đổi mật khẩu thành công thì thu hồi toàn bộ session cũ của tài khoản đó (trừ phiên đang đổi mật khẩu, §11.2). Tạm khoá tenant (§17.8) hoặc khoá tài khoản (§11.1) cũng thu hồi session ngay trong cùng thao tác — không chỉ chặn lần đăng nhập sau.
- Mọi API admin kiểm tra session + quyền + gán sự kiện ở server.
- **Xác thực 2 lớp (2FA):** Super Admin bắt buộc bật 2FA (TOTP), xem §28.4 (API #50); Tenant Admin 2FA tuỳ chọn.
- **Bảo mật kết nối Email riêng (SSRF / TLS / mã hoá — C.5, thêm 2026-11-19):**
  - Máy chủ SMTP: phân giải tên miền khi lưu và khi kết nối, từ chối mọi địa chỉ IP nội bộ (`127.x`, `10.x`, `172.16–31.x`, `192.168.x`, `169.254.x` gồm metadata đám mây, `::1`, `fc00::/7`, `fe80::/10` — test E-05). Kết nối thẳng tới địa chỉ IP đã kiểm (không phân giải lại lúc kết nối, chống đánh tráo DNS — test E-07).
  - Cổng SMTP chỉ chấp nhận `465`, `587`, `2525` (test E-06). Bắt buộc mã hoá TLS ngầm hoặc STARTTLS; từ chối gửi mật khẩu qua kết nối không mã hoá (test E-08). Thời gian chờ tối đa 10 giây, không đi theo chuyển hướng.
  - Nhà cung cấp API (Brevo, Resend, SendGrid, SES): endpoint cố định trong mã; SES chỉ chấp nhận vùng nằm trong danh sách cho phép.
  - Mật khẩu/API key mã hoá có xác thực bằng `APP_ENCRYPTION_KEY` (mỗi bản ghi một nonce ngẫu nhiên riêng, kèm mã phiên bản khoá), không trả về client, không ghi log.
- **Đổi cấu hình Email riêng bắt buộc xác nhận lại danh tính (C.7, thêm 2026-11-19):** mọi request lưu cấu hình email riêng (`PATCH /api/admin/settings/email`) phải yêu cầu nhập lại mật khẩu hiện tại (và mã 2FA TOTP nếu tài khoản có bật); lưu xong gửi `SYSTEM_NOTICE` tới mọi Admin của tenant và ghi audit `email.settings.change` (chỉ ghi trường đổi, không ghi giá trị — test E-10).
- **Bảo vệ điểm nhận sự kiện thư & chống giả mạo (C.8, C.9 — thêm 2026-11-19):** `POST /api/webhooks/email-events` kiểm bắt buộc `EMAIL_WEBHOOK_SECRET` hoặc chữ ký ESP trước khi đổi dữ liệu (test E-19); tên hiển thị `fromName` (2–60 ký tự) chặn `@`, `<`, `>`, URL và tên thương hiệu/ngân hàng/cơ quan (test E-20); HTML mẫu email làm sạch khi lưu (xoá `script`/`iframe`, gói chưa trả tiền chặn liên kết ngoài — test E-21).

### 12.4. Dữ liệu cá nhân

- Ảnh đại diện, họ tên, SĐT, Email là dữ liệu cá nhân: chỉ hiển thị cho người có quyền (§11) và chính chủ qua mã vé.
- LCD và thiệp không hiện SĐT/Email (§8.2, §10.2).
- Form đăng ký có 1 ô đồng ý duy nhất ở §25.9 (đồng ý với Chính sách quyền riêng tư): không tích sẵn, phải tick mới nộp được form. Lựa chọn được ghi vào `registration_consents` kèm phiên bản văn bản, thời gian và IP để kiểm chứng. Admin có chức năng xoá hẳn 1 đăng ký (hard delete kèm xoá ảnh + thiệp trên storage) khi có yêu cầu — hành động này ghi audit log và không thể hoàn tác; bản ghi đồng ý xử lý theo §21/§25.9.
- Backup database định kỳ (theo hạ tầng deploy); không đưa dữ liệu thật vào môi trường dev/test.

### 12.5. Upload & file

- Validate ảnh theo §6.3 ở server; lưu với tên file ngẫu nhiên (UUID), không dùng tên file gốc làm path; phục vụ qua CDN/storage với `Content-Type` đúng, không cho thực thi.

### 12.6. Cách ly tenant (SaaS — bắt buộc khi bật §17, xem thêm §17.3)

- Cách ly phải có **2 lớp**: lọc `tenantId` ở code **và** RLS ở DB (§9.2). Chỉ lọc ở code là chưa đạt — một query quên `where` không được phép lộ dữ liệu tenant khác.
- Tenant context chỉ được suy ra từ: (a) session của user nội bộ (`users.tenantId`), hoặc (b) Host header đã phân giải qua `event_domains` / subdomain (§17.5). Mọi `tenantId` / `eventId` do client tự gửi trong body/query đều bị bỏ qua hoặc đối chiếu với context — lệch là `404`, không phải `403` (không xác nhận tài nguyên của tenant khác có tồn tại).
- Test bắt buộc (nằm trong §15): dùng tài khoản + domain của tenant A gọi mọi API đọc/sửa tài nguyên của tenant B theo ID đoán được → tất cả trả 404/rỗng; trang thiệp của tenant B mở từ domain tenant A → 404.
- File trên object storage cũng phân theo tiền tố `tenants/<tenantId>/...`; URL ảnh/thiệp ký hoặc qua route có kiểm tra tenant — không dùng URL storage công khai đoán được để xem chéo tenant.
- Super Admin **toàn quyền với sự kiện và đăng ký của mọi tenant** (§10.8 nhóm 10, quyết định của chủ nền tảng 2026-11-16): xem chi tiết từng sự kiện và từng đăng ký (kèm SĐT/Email) qua API #47 và API #11 (khi gọi với quyền Super Admin), sửa/đóng/hủy/xóa sự kiện, duyệt/từ chối đăng ký, xuất Excel. API #22 vẫn chỉ trả chỉ số tổng hợp của 1 tenant (không trả dữ liệu khách) — dữ liệu khách chi tiết đi qua API #47/#11. **Mọi** lần Super Admin xem/sửa/xóa dữ liệu của tenant đều ghi `audit_logs` kèm actor + tenant + hành động; việc này phải được ghi rõ trong hợp đồng/thỏa thuận với tenant và trong văn bản đồng ý trên form (§25.9) theo Luật Bảo vệ DLCN 91/2025 (xem §17.8). Các user khác (Admin/BTC/Lễ tân/Viewer) vẫn bị cách ly tuyệt đối theo tenant của mình — tài khoản tenant A gọi tài nguyên tenant B theo ID đoán được → 404/rỗng.

### 12.7. Nhúng form vào trang của khách — chặn trang giả mạo

- Chỉ route bản nhúng `/e/[eventSlug]/embed` (§26) mới được xuất hiện trong khung của trang khác. Mọi route công khai còn lại (landing, trang thiệp, Admin, lễ tân, LCD) phải gửi kèm chỉ thị không cho trang khác đặt trong khung — một trang giả mạo không được bọc bất kỳ bề mặt nào khác của hệ thống trong khung của nó.
- Route bản nhúng chỉ cho đúng các địa chỉ gốc trong `events.embedConfig.allowedOrigins` đặt trong khung, khai bằng chỉ thị bảo vệ khung ở §26.3. Lý do là lừa đảo thực tế: người ngoài dựng một trang giả có form của hệ thống nằm trong, khiến sale tưởng đang đăng ký trên trang chính thức. Danh sách này vì vậy là cấu hình bảo mật, chỉ Admin sửa (API #32, §11), không phải tuỳ chọn trình bày.
- Sự kiện báo về trang của khách (§26.6) chỉ gửi tới đúng địa chỉ gốc của trang đang chứa khung và địa chỉ đó phải nằm trong danh sách được phép; dữ liệu gửi đi chỉ gồm mã sự kiện và loại kết quả. Gửi tới mọi địa chỉ, hoặc kèm dữ liệu cá nhân vào sự kiện đó, đều là lỗi bảo mật.
- Việc cho phép nhúng không nới bất kỳ kiểm tra nào khác: form trong khung vẫn chịu validate, chống spam, chống trùng, sức chứa và đồng ý ở server như §6/§25. Hệ thống không mở quyền gọi API đăng ký từ mã chạy trên trang của khách — trang của khách không chạm vào API, nó chỉ chứa khung.

## 13. Biến môi trường & cấu hình

| Biến | Bắt buộc | Mô tả |
|---|---|---|
| `DATABASE_URL` | Có | Chuỗi kết nối **Supabase Pooler (transaction mode)** của đúng project Supabase của môi trường đó (`...pooler.supabase.com:6543/postgres`) — dùng cho Drizzle ở server. Không dùng chuỗi kết nối trực tiếp (direct connection) cho app chạy trên Vercel |
| `APP_BASE_URL` | Có | Domain công khai, ví dụ `https://checkin.example.vn` — dùng dựng link thiệp + payload QR |
| `TICKET_SIGNING_SECRET` | Có | ≥ 32 ký tự ngẫu nhiên; đổi secret = mọi QR đã phát thành INVALID (chỉ đổi khi chưa mở sự kiện nào) |
| `APP_ENCRYPTION_KEY` | Có | 32 bytes (base64) để mã hoá credential Email lưu trong DB |
| `SUPABASE_URL` | Có | URL project Supabase (`https://<project-ref>.supabase.co`) |
| `SUPABASE_ANON_KEY` (publishable key) | Có | Khoá công khai cho Supabase JS client — vẫn phải đi qua RLS/kiểm tra ở server, không chứa quyền ghi tuỳ ý |
| `SUPABASE_SERVICE_ROLE_KEY` | Có | **Chỉ ở server** (route handler/worker), không bao giờ đưa ra client, không ghi vào log, không dùng cho trang LCD ở trình duyệt. Mọi dùng khoá này ở runtime phải qua kiểm tra tenant ở code + ghi audit khi vượt ranh giới tenant  |
| `SUPABASE_JWT_SECRET` | Khi cần tự kiểm tra JWT | Chỉ dùng ở server khi app tự xác thực JWT của Supabase Auth ngoài Supabase JS client |
| `INNGEST_EVENT_KEY` / `INNGEST_SIGNING_KEY` | Khi hàng đợi chọn Inngest | Chỉ bắt buộc khi bước 0 (§14) chốt Inngest; nếu chốt bảng `jobs` + Vercel Cron thì thay bằng `CRON_SECRET` để bảo vệ route worker do Cron gọi |
| `ADMIN_INIT_EMAIL` / `ADMIN_INIT_PASSWORD` | Lần đầu | Chỉ dùng cho seed tạo Admin đầu tiên; xoá/đổi sau khi tạo xong |
| `SESSION_SECRET` | Có | Ký cookie phụ của app (ví dụ cookie phiên LCD/Admin bổ sung); **đăng nhập chính dùng Supabase Auth, không dùng NextAuth** |
| `EMAIL_FALLBACK_*` | Không | SMTP dự phòng qua env khi chưa cấu hình Tích hợp Email trong DB (`scope = SYSTEM`); cấu hình trong DB được ưu tiên. *(Cập nhật 2026-11-19 theo C.11 — tuyệt đối không bao giờ mặc định `localhost`: nếu trong DB chưa cấu hình và biến env thiếu hoặc trỏ `localhost` thì báo lỗi rõ ràng, bật chuông cảnh báo Super Admin, hiện đỏ ở Trạng thái hệ thống §28.7, và form dùng thử báo `"Chưa gửi được email xác thực, thử lại sau"`, test E-22)* |
| `EMAIL_WEBHOOK_SECRET` *(thêm 2026-11-19)* | Khi bật nhận sự kiện trả về thư | Bí mật chung hoặc khoá kiểm chữ ký của nhà cung cấp cho điểm nhận `POST /api/webhooks/email-events` (§8.4 C.8, test E-19); server-only, không để ở client hay log |
| `SAAS_ENABLED` | Không | `true`/`false` (mặc định `false`). `false` = single-tenant: middleware phân giải mọi Host về tenant mặc định, ẩn toàn bộ UI/API domain + Super Admin. Vẫn giữ cột `tenant_id` và tenant mặc định (§17.3) |
| `SAAS_ROOT_DOMAIN` | Khi `SAAS_ENABLED=true` | Root cho subdomain sự kiện, ví dụ `checkin.picity.vn` → sự kiện là `<eventSlug>.checkin.picity.vn`. Wildcard DNS `*.checkin.picity.vn` + chứng chỉ wildcard phải cấu hình ở hạ tầng trước khi bật Nấc 1 (§17.4) |
| `SAAS_ADMIN_HOSTS` | Khi `SAAS_ENABLED=true` | Danh sách Host (phân tách bằng dấu phẩy) phục vụ Admin / Super Admin / LCD — ví dụ domain chính của tenant/hệ thống. Public form trên các Host này vẫn đi qua đường dẫn `/e/[eventSlug]` như cũ (§17.5) |
| `DOMAIN_PROVIDER` | Khi bật Nấc 2 | **`VERCEL`** (app deploy trên Vercel). Giá trị khác không được dùng cho dự án này nếu chưa lên bản spec mới |
| `VERCEL_API_TOKEN` / `VERCEL_PROJECT_ID` / `VERCEL_TEAM_ID` | Khi `DOMAIN_PROVIDER=VERCEL` | Token chỉ cấp quyền quản lý domain của đúng project này; lưu ở secret manager, không đưa vào DB |

| `DOMAIN_CNAME_TARGET` | Khi bật Nấc 2 | Hostname đích để chủ domain trỏ CNAME về, ví dụ `cname.checkin.picity.vn` — hiển thị trong hướng dẫn DNS (API #18) |
| `DOMAIN_TXT_PREFIX` | Không | Tiền tố tên bản ghi TXT xác minh, mặc định `_picity-verify` → bản ghi `_picity-verify.<hostname>` (§17.5) |

File `.env.example` phải có đủ các biến trên kèm comment, không có giá trị thật. Mọi giá trị thật chỉ ở hệ thống quản lý secret của môi trường deploy.

Biến của Supabase ở trên là bắt buộc. Tên bucket Storage không để trong biến môi trường: chốt cứng trong code là `avatars` và `invitations` (§5).

**§19 không thêm biến môi trường bắt buộc nào.** Mẫu thiệp, branding và landing đều là dữ liệu trong DB (`invitation_templates`, `tenants.brandConfig`, `events.landingConfig`/`brandOverride`), không phải cấu hình deploy. Bản đồ trên landing dùng link nhúng do Admin dán vào `landingConfig.mapEmbedUrl` — không cần khoá dịch vụ bản đồ ở Phase 1 (§16 câu 15).

**§26 cũng không thêm biến môi trường nào.** Công tắc nhúng và danh sách trang được phép là dữ liệu của sự kiện (`events.embedConfig`); tệp đoạn mã 1 dòng phục vụ tại `/embed.js` trên chính domain hiệu lực của sự kiện, không cần khoá hay tài khoản dịch vụ nhúng bên ngoài.

**§27 cũng không thêm biến môi trường bắt buộc nào vào ứng dụng.** Skill là file trong repo (`.agents/skills/`), và Playwright MCP là công cụ kiểm tra chạy ở máy phát triển — cả hai không phải dịch vụ chạy cùng ứng dụng, không có khoá hay tài khoản nào của chúng được đưa vào cấu hình deploy.

## 14. Thứ tự triển khai đề xuất (cho Claude Code)

Làm và kiểm tra theo thứ tự; không nhảy sang LCD/Admin khi lõi vé chưa xong. **§18 là yêu cầu cắt ngang, không phải bước 11:** ngôn ngữ giao diện, mặc định tự động, ẩn kỹ thuật, nút “Chạy thử 1 lượt”, trạng thái dễ hiểu và dự phòng phải được làm ngay trong từng bước dưới đây (Wizard ở bước 6, tab Domain ở bước 10, Tích hợp Email ở bước 6/10), không để tới cuối mới “làm lại UX”. Thứ tự và nội dung các bước không đổi vì §18.

0. **Gói chuẩn bị trước khi code (không code tính năng ở bước này):** (a) cấp ESP + fromEmail thật (§16 câu 2); (b) chốt hàng đợi: Inngest hay bảng `jobs` + Vercel Cron (mặc định: `jobs` + Cron, §5); (c) chốt sự kiện đầu tiên + danh sách Sàn thật (§14 bước 0); (d) tạo 2 project Supabase: Dev (cho Antigravity/MCP, §20) và Production, **cả hai ở region Singapore**, và môi trường Staging khi vào vận hành thật; (e) kiểm tra giới hạn domain của gói Vercel đang dùng so với số custom domain dự kiến (§5); (f) tạo file luật làm việc cho AI + danh sách task nhỏ + `.env.example` theo §13 và §14 bước 0; (g) cài bộ skill tối thiểu cho Antigravity theo §27.2 vào `.agents/skills/` trong repo, kiểm tra từng file `SKILL.md` tồn tại và commit vào Git, đồng thời ghi vào `DECISIONS-LOG.md` quyết định về `shadcn` và về skill tuỳ chọn thêm (mặc định: không dùng `shadcn`, không thêm skill tuỳ chọn). Thiếu (a) hoặc (c) thì dừng ở bước 0, không nhảy vào code.
1. **Khung dự án + DB trên Supabase**: Next.js + TS trên Vercel; tạo project Supabase (region Singapore); schema Drizzle khớp §9.1 (**gồm ngay `tenants`, `event_domains` và cột `tenantId` ở mọi bảng + RLS §9.2 — làm ngay bước này kể cả khi chỉ ship single-tenant trước**, §17.3); migration bằng Supabase CLI, commit vào repo; tạo 2 bucket Storage `avatars` / `invitations`; seed Super Admin + tenant mặc định + Admin đầu tiên; **Supabase Auth** cho đăng nhập + nối bảng `users` (§9.1) qua `authUserId` ; phân quyền §11 (khung) kiểm tra ở server.
2. **Lõi vé**: sinh mã + HMAC + QR + render thiệp PNG (§7, §8.2) kèm unit test cho ký/kiểm tra và chống quét trùng (transaction).
3. **Form đăng ký public** (§6, §25) + API #1–#3 + xử lý trùng + sức chứa 4 lớp + chọn loại người tham dự / khung giờ + người đi cùng dự kiến + ghi đồng ý (§25.9). Chế độ duyệt + đối chiếu danh sách mời (API #27–#28) làm cùng bước này: đăng ký chờ duyệt chưa sinh vé. Bản nhúng cho trang của khách (§26) làm cùng bước này: route `/e/[eventSlug]/embed`, chỉ thị bảo vệ khung theo danh sách được phép, tệp `/embed.js`, co giãn chiều cao và sự kiện báo về không chứa dữ liệu cá nhân. Hướng thẩm mỹ của bước này theo skill `frontend-design` (§27) — hướng thẩm mỹ chính duy nhất — trong giới hạn branding đã phân giải (§19.3) và §18.
4. **Trang thiệp + gửi Email qua hàng đợi** (§8): dựng hàng đợi đã chốt ở bước 0 — API đăng ký chỉ tạo việc, worker mới render thiệp (lưu vào bucket `invitations`) và gửi email qua ESP/SMTP; `email_logs`, API #4–#5, màn hình thành công. Kiểm chứng gửi thật tới hộp thư thật, gồm cả trường hợp việc ở hàng đợi lỗi và thử lại. **Kiểm chứng riêng cho ESP đã chọn (Task T4): file PNG đính kèm mở/tải được và ảnh thiệp nhúng trong thân thư hiện được trong hộp thư thật — khả năng này khác nhau theo từng nhà cung cấp nên phải kiểm chứng trên ESP thật sẽ dùng, không suy từ tài liệu; kết quả ghi vào `DECISIONS-LOG.md`.**
4b. **Mẫu thiệp, branding & landing (§19):** seed thư viện mẫu thiệp + bảng `invitation_templates`; phân giải branding 3 tầng (§19.3) dùng chung cho render thiệp/form/email/LCD; render landing từ `landingConfig` với form nhúng (§19.4) trên route `/e/[eventSlug]` hiện có; email thiệp gắn attachment thật + ảnh inline (§19.1). Kiểm chứng: cùng 1 đăng ký, thiệp trên màn hình thành công, thiệp tải về và thiệp đính kèm email phải là cùng 1 file/nội dung.
5. **Lễ tân + LCD** (§10.1, §10.2, §25.2, §25.6, §25.10): API #6–#8, #29, #31, quét camera, tra tay, nhãn loại người tham dự ở lễ tân + LCD, panel SUCCESS hiện dòng "Đi cùng: n người" (không bắt nhập số người ở luồng quét), đăng ký tại quầy, xuất danh sách dự phòng mất mạng, **Supabase Realtime làm đường chính cho LCD** (theo khớp nối LCD token ở §5) + polling làm dự phòng, màn chào ảnh lớn ở giữa (chỉ khi đã tải ảnh lên — §25.9). Màn chờ và màn chào dùng branding đã phân giải (§19.3).
6. **Admin**: quản lý sự kiện + cấu hình trường (§10.4), Wizard 5 bước với nút “Chạy thử 1 lượt” ở phía người mua (§10.3, §18.8) — gồm chọn loại sự kiện áp preset ở bước 1 (§25.1), cấu hình loại người tham dự / khung giờ / hạn mức / cách đăng ký + nhập danh sách mời ở bước 2 (§25.2–§25.5), chọn mẫu thiệp + nhắc lịch tự động + địa chỉ nhận dữ liệu đẩy ra ở bước 3 (§19, §25.7, §25.8), soạn landing + ghi đè brand ở bước 1 (§19), cài đặt Brand của tenant (API #23) và bộ chọn mẫu (API #24), hàng chờ duyệt (API #28), cấu hình nhúng form + 2 đoạn mã sao chép (API #32, §26), Dashboard 3 số + xuất Excel 1 nút (§10.4, §18.10), Tích hợp Email 2 mức người mua / nâng cao (§10.5, §18), quản lý user. Job nhắc lịch theo mốc + job đẩy dữ liệu (API #30) chạy trên hàng đợi đã chốt ở bước 0. Hướng thẩm mỹ của Admin theo skill `frontend-design` (§27) như bước 3; skill `shadcn` chỉ được dùng ở bước này nếu bước 0 đã khoá Tailwind + shadcn/ui.
7. **Cứng hoá**: rate limit, XSS test (§12.1), audit log, xử lý lỗi toàn cục, trang 404/đóng đăng ký.
8. **Chạy checklist §15 (phần Phase 1, gồm nhóm kiểm tra tải với số đỉnh đã ghi trong §15 và nhóm skill ở §27)** trên project Supabase Staging cấu hình như Production + bản xem trước của Vercel với dữ liệu test, rồi mới cấu hình Production (project Supabase Production riêng, DNS email SPF/DKIM/DMARC, secret production riêng, bật backup tự động của Supabase). Trong bước này, rà soát các file giao diện đã có bằng skill `web-design-guidelines` (§27 — chỉ rà soát về khả năng tiếp cận và trải nghiệm, không sinh giao diện) và kiểm tra lại các luồng chính bằng trình duyệt thật qua Playwright MCP (§27). **Tới đây là đủ để ship single-tenant.** Hai bước dưới đây chỉ làm khi có quyết định bật SaaS.
9. **SaaS Nấc 1 — multi-tenant + subdomain (§17.4, §17.8):** bật `SAAS_ENABLED`, tenant resolution middleware (§17.5), Super Admin console (§10.6, API #21–#22), kiểm tra hạn mức gói (§17.9), wildcard DNS + SSL cho `SAAS_ROOT_DOMAIN`, test cách ly tenant (§12.6). Chạy mục SaaS Nấc 1 trong §15.
10. **SaaS Nấc 2 — custom domain (§17.5–§17.7):** tích hợp **Vercel Domains API (đã chốt)**, API #18–#20, tab Domain trong Admin theo ngôn ngữ người dùng + copy-paste gửi IT + tự kiểm tra 30 giây (§17.7, §18.6–§18.7), job kiểm tra DNS/SSL nền, email theo domain + fallback (§17.6). Chạy mục SaaS Nấc 2 và mục UX trong §15 với ít nhất 1 domain thật do đội vận hành sở hữu.

Ước lượng tương đối (1 dev, full-time): lõi (bước 1–5) khoảng 5–7 ngày; Admin đầy đủ (bước 6) khoảng 4–5 ngày; cứng hoá + test khoảng 2 ngày; SaaS Nấc 1 (bước 9) khoảng 3–4 ngày (phần lớn là test cách ly + middleware); SaaS Nấc 2 (bước 10) khoảng 4–6 ngày (phần lớn là tích hợp provider + xử lý trạng thái DNS/SSL + test domain thật). Đây là ước lượng tham khảo cho kế hoạch, không phải cam kết.

## 15. Tiêu chí nghiệm thu (Acceptance Checklist)

Chạy toàn bộ trên bản build ứng viên. Ghi PASS/FAIL từng mục; còn FAIL ở mục có dấu ★ là không nghiệm thu.

**Đăng ký & vé**

- [ ] ★ Form mở đúng trên điện thoại (Android Chrome + iOS Safari), submit thành công khi điền hợp lệ.
- [ ] ★ Email sai định dạng bị chặn tại trường + ở server (gọi API trực tiếp cũng bị 422).
- [ ] ★ SĐT nhập dạng `+84...` / có khoảng trắng được chuẩn hoá đúng; SĐT sai bị chặn.
- [ ] ★ Trùng SĐT cùng sự kiện: không tạo vé mới, hiện đúng màn hình §6.5, không lộ dữ liệu đầy đủ của người trước.
- [ ] ★ Trùng SĐT — cảnh báo ngay khi nhập (§6.5): nhập SĐT đã đăng ký rồi rời khỏi ô (on blur) thì cảnh báo hiện ngay dưới ô SĐT (tên che bớt + link "Xem thiệp của tôi"), nút submit bị khoá cho tới khi đổi SĐT khác — không cho điền xong cả form rồi mới báo trùng. Gọi API #2 `validateOnly` trực tiếp cũng trả `409 DUPLICATE_PHONE` mà không tạo đăng ký.
- [ ] ★ Tuỳ chọn cho phép/chặn trùng SĐT (§6.5): Admin bật "Cho phép 1 SĐT đăng ký nhiều lần" ở Wizard bước 2 thì SĐT đăng ký lại được (tối đa 3 lần/SĐT/sự kiện); tắt (mặc định) thì chặn trùng như trên. Đổi tuỳ chọn áp dụng cho đăng ký mới, đăng ký cũ giữ nguyên.
- [ ] ★ Cảnh báo khi nhập sai (§6.2): trường sai định dạng / thiếu bắt buộc / logic sai được cảnh báo ngay khi rời khỏi ô (on blur) bằng tiếng Việt, viền đỏ + icon; nút submit bị khoá thì hiện rõ lý do ngay dưới nút; lỗi server sau submit giữ nguyên dữ liệu đã nhập và cuộn tới trường liên quan.
- [ ] ★ Mục ảnh đại diện (§6.3): hiện sẵn trên form (không thu gọn), tiêu đề "Ảnh đại diện của bạn", khung kéo-thả to (cao ≥ 160px, full chiều rộng form) với hướng dẫn định dạng/dung lượng + câu giải thích lợi ích; sau khi tải xem trước lớn (≥ 120px) + nút "Đổi ảnh" / "Xoá ảnh".
- [ ] ★ Màn hình thành công sau đăng ký (§8.1): chỉ 3 thứ — thiệp xem trước, 2 nút chính, trạng thái email + link thiệp; không quảng cáo, không nút phụ; 2 nút cao ≥ 48px, dễ bấm trên điện thoại; một màn hình, không cuộn dài.
- [ ] Không upload ảnh vẫn đăng ký được, avatar initials hiện đúng trên thiệp + LCD.
- [ ] Ảnh > 5 MB / file không phải ảnh bị từ chối với thông báo rõ ràng.
- [ ] ★ Đủ sức chứa / qua hạn đăng ký: submit bị chặn ở server kể cả khi gọi API trực tiếp.
- [ ] ★ Mã vé sinh ra không chứa ký tự cấm (§7.1); 1.000 lần sinh liên tiếp không trùng.

**QR & check-in**

- [ ] ★ Quét QR hợp lệ lần đầu → SUCCESS, LCD hiện màn chào ≤ 2 giây, ảnh sale lớn ở chính giữa.
- [ ] ★ Quét lại cùng QR → ALREADY_CHECKED_IN kèm giờ lần đầu, không ghi check-in mới.
- [ ] ★ Hai thiết bị quét cùng QR đồng thời → đúng 1 SUCCESS.
- [ ] ★ Sửa 1 ký tự trong payload QR → INVALID.
- [ ] Vé sự kiện khác → WRONG_EVENT; vé hết hạn → EXPIRED; vé đã huỷ/thu hồi → INVALID.
- [ ] Tra cứu tay bằng SĐT/mã vé hoạt động; check-in tay ghi `checkinMethod = MANUAL`.

**Thiệp & Email**

- [ ] ★ Nút "Tải thiệp về" tải đúng file PNG 1080×1350, QR trên PNG quét được, tên có dấu hiển thị đúng.
- [ ] ★ Nút "Gửi qua Email" gửi email thật qua server (không mở app mail / không `mailto:`), hộp thư nhận được email + thiệp đính kèm trong 1 phút.
- [ ] ★ Email gửi lỗi (cấu hình ESP sai) → trạng thái FAILED trong `email_logs` + người dùng thấy cảnh báo và nút gửi lại.
- [ ] ★ Kiểm chứng theo ESP đã chọn (Task T4): với đúng ESP sẽ chạy Production, email thật tới hộp thư thật cho thấy **cả hai** — file PNG đính kèm mở/tải được và ảnh thiệp nhúng trong thân thư hiện ngay khi mở thư. Chỉ kiểm chứng trên ESP khác, hoặc chỉ đọc tài liệu nhà cung cấp, là chưa đạt.
- [ ] ★ Tích hợp Email có 3 ô riêng — Tên hiển thị, Địa chỉ gửi, Địa chỉ nhận trả lời — lưu và gửi đúng theo từng ô; khách chưa xác thực tên miền riêng thì email gửi ở Mức 1 từ địa chỉ mặc định của hệ thống, xác thực đủ SPF/DKIM/DMARC mới chuyển Mức 2. Nút “Dùng email riêng” mặc định TẮT (mail hệ thống, mục thiết lập riêng ẩn); giao diện người mua hiện đúng 1 thẻ trạng thái tiếng thường (C.11); ESP riêng chỉ thành `ACTIVE` sau khi gửi thử thành công tới chính email đăng nhập của Admin (C.6); lỗi chắc chắn lúc gửi thật thì dự phòng qua hệ thống (trừ khi tắt `fallbackToSystem`), đạt ngưỡng lỗi thì ngắt mạch `DEGRADED`, hết giờ chờ giữ nguyên/thử lại 1 lần cùng mã thư (C.3); địa chỉ gửi là Gmail/tên miền thư miễn phí thì hiện cảnh báo dễ vào thư rác.
- [ ] ★ Tên miền gửi mới: DMARC đạt kiểm tra, đợt đầu gửi thử cho nhóm nhỏ trước và các đợt sau gửi dần theo lô qua hàng đợi — không có đợt nào phát một lúc toàn bộ danh sách hàng nghìn thư từ tên miền mới.
- [ ] Gửi lại vượt 5 lần/ngày (tài khoản sale tự gửi) bị chặn; Admin gửi lại không bị chặn và đều vào log *(mọi email sự kiện vẫn tuân trần tối đa 3 thư/ngày/địa chỉ nhận/sự kiện ở C.4)*.
- [ ] Mẫu email nhắc lịch gửi hàng loạt hoạt động, Dashboard cập nhật số email đúng từ `email_logs`.
- [ ] ★ Chuẩn thẩm mỹ thiệp luxury (§19.2, §8.2): mọi mẫu thiệp đạt chuẩn thiệp thiết kế chuyên nghiệp (bố cục cân đối, khoảng trắng hợp lý, chữ lớn đọc được, tên khách nổi bật, QR lớn rõ, tối đa 3 màu chính); thư viện có thêm các mẫu premium (Vàng kim, Xanh rêu, Trắng tối giản, Gradient hoàng hôn, Hồng pastel).
- [ ] ★ Email thiệp mời chi tiết + trực quan (§8.4, §19.1): thân email có khối "Thông tin sự kiện" dạng bảng/khung rõ ràng (tên sự kiện, ngày giờ, địa điểm + link bản đồ, mã vé, hotline BTC) để khách đọc lướt là thấy; không giấu các trường số liệu trong đoạn văn dài.

**Đồng bộ, an toàn và gửi email (`E-01…E-25` — thêm 2026-11-19; ★ là ca an toàn bắt buộc: `E-01, E-05…E-10, E-22, E-24`)**

- [ ] ★ **E-01:** Tenant BẬT email riêng `ACTIVE` rồi gửi biên nhận, email xác thực, quên mật khẩu → cả ba đi qua mail hệ thống, `route = SYSTEM`, không chạm khoá của tenant.
- [ ] **E-02:** Thiệp mời với email riêng `ACTIVE` → `route = TENANT`, địa chỉ gửi đúng cấu hình tenant.
- [ ] **E-03:** Email riêng đang `UNVERIFIED` hoặc `OFF` → gửi qua hệ thống, không dùng thông tin riêng của tenant.
- [ ] **E-04:** Sửa mật khẩu SMTP (hoặc bất kỳ thông tin kết nối nào) sau khi `ACTIVE` → tự về `UNVERIFIED`, thư kế tiếp đi qua hệ thống.
- [ ] ★ **E-05:** Nhập máy chủ SMTP là `127.0.0.1`, `10.0.0.5`, `169.254.169.254`, `localhost`, hoặc tên miền trỏ về địa chỉ nội bộ → từ chối ngay cả khi lưu và khi gửi thử.
- [ ] ★ **E-06:** Nhập cổng ngoài danh sách cho phép (`22`, `25`, `3306`) → từ chối.
- [ ] ★ **E-07:** Tên miền có hai kết quả DNS (một ngoài, một nội bộ), đánh tráo DNS giữa lúc kiểm và lúc kết nối → không kết nối tới địa chỉ nội bộ.
- [ ] ★ **E-08:** Máy chủ SMTP không hỗ trợ mã hoá TLS/STARTTLS → từ chối gửi mật khẩu.
- [ ] ★ **E-09:** Gửi thử (`settings/email/test` hoặc Wizard bước 3 `test-email`) tới địa chỉ khác email đăng nhập của Admin → từ chối; lần gửi thử thứ 6 trong 1 giờ của tenant → từ chối (`429`).
- [ ] ★ **E-10:** Đổi cấu hình email riêng không nhập lại mật khẩu (hoặc thiếu mã 2FA nếu đã bật) → từ chối; nhập đúng thì lưu, mọi Admin nhận thông báo `SYSTEM_NOTICE`, audit `email.settings.change` được ghi (không ghi giá trị bí mật).
- [ ] **E-11:** ESP riêng báo từ chối xác thực khi gửi thật → thư chuyển qua hệ thống một lần, `route = FALLBACK`, Admin nhận một thông báo.
- [ ] **E-12:** ESP riêng hết giờ chờ → không chuyển ngay sang hệ thống; thử lại một lần cùng mã thư trên cùng đường; không có thư trùng.
- [ ] **E-13:** 3 lỗi chắc chắn liên tiếp → sang `DEGRADED`, các thư sau đi thẳng hệ thống không thử đường riêng; kiểm tra định kỳ 15 phút thành công thì tự về `ACTIVE`.
- [ ] **E-14:** `fallbackToSystem = false` rồi ESP lỗi → thư chờ ở hàng đợi, không gửi qua hệ thống.
- [ ] **E-15:** Tenant Miễn phí vượt hạn mức gửi ngày → thư `EVENT` xếp sang ngày sau (`runAfter`), không mất; thư `SYSTEM_CRITICAL` vẫn đi ngay.
- [ ] **E-16:** Sự kiện lớn đang gửi hàng loạt, lúc đó có đăng ký dùng thử mới → email xác thực (`SYSTEM_CRITICAL`) đi trước thư hàng loạt.
- [ ] **E-17:** Gửi thư `SYSTEM_CRITICAL` lần đầu lỗi khi cron chưa chạy → được thử lại ngay trong vòng 1 phút (3 lần thử lại nhanh), không chờ tới ngày hôm sau.
- [ ] **E-18:** Nhận sự kiện bounce cứng qua điểm nhận sự kiện, rồi gửi lại cho địa chỉ đó → bị bỏ qua từ `email_suppressions`, dòng đăng ký hiện `"Email này không nhận được thư"`.
- [ ] **E-19:** Sự kiện bounce giả không có bí mật / chữ ký hợp lệ → từ chối (`401`/`403`), không đổi dữ liệu.
- [ ] **E-20:** Tên hiển thị `Picity Ngân hàng <a@b.c>`, hoặc tên trùng thương hiệu hệ thống / ngân hàng / cơ quan → từ chối khi lưu.
- [ ] **E-21:** Mẫu email gói Miễn phí có liên kết ngoài, thẻ `script`, `iframe` → liên kết ngoài bị gỡ, thẻ nguy hiểm bị xoá ngay khi lưu.
- [ ] ★ **E-22:** Thiếu cấu hình mail hệ thống (hoặc trỏ `localhost`) → không rơi về `localhost`; chuông báo Super Admin; form dùng thử báo lỗi rõ ràng, không tạo dòng chờ vô nghĩa.
- [ ] **E-23:** Cùng một địa chỉ email đăng ký 4 lần trong ngày vào một sự kiện → tối đa chỉ gửi 3 thư / ngày / địa chỉ / sự kiện.
- [ ] ★ **E-24:** Tenant gói Cơ bản (khi bật SaaS) chọn "tự nhập máy chủ SMTP"; tenant Phase 1 có sẵn BẬT → Cơ bản bị khoá (`403 PLAN_FEATURE_LOCKED`), tenant có sẵn được giữ quyền qua `tenant_feature_grants` (`CUSTOM_EMAIL`).
- [ ] **E-25:** Hai bảng log `email_logs` và `system_email_logs` trong Nhóm 6 → hiển thị cả hai trong bảng nhật ký, đúng cột `"Loại"`.

**Admin & phân quyền**

- [ ] ★ Admin tạo sự kiện mới bằng Wizard trong ≤ 15 phút; phía người mua chỉ bấm 1 nút “Chạy thử 1 lượt”, nút "Mở đăng ký" khoá cho tới khi cả 4 kiểm tra nội bộ của lần chạy thử đó đạt (§10.3, §18.8).
- [ ] ★ “Chạy thử 1 lượt” với sự kiện có trường tuỳ chỉnh bắt buộc (§18.8): dry-run sinh đủ giá trị mẫu hợp lệ từ chính `formConfig` của sự kiện → cả 4 bước đạt, nút "Mở đăng ký" mở khoá; dry-run lỗi ở bước đăng ký thì báo rõ tên trường thiếu, 3 bước sau báo "chưa chạy" chứ không báo "chưa đạt".
- [ ] ★ Nhân bản sự kiện sao chép cấu hình nhưng không sao chép đăng ký.
- [ ] ★ BTC không thấy Tab Tích hợp Email; Lễ tân gọi API admin bị 403; Viewer sửa dữ liệu bị 403.
- [ ] ★ Admin cuối cùng không thể bị tự khoá / tự hạ quyền.
- [ ] Đổi cấu hình trường (tắt Mã sale, thêm trường tuỳ chỉnh) áp dụng cho form công khai ngay, không cần deploy lại.
- [ ] ★ Mục cấu hình trường ở Wizard bước 2 (§10.3, §10.4): chia 2 nhóm "Trường bắt buộc (khoá)" và "Trường tuỳ chọn"; mỗi trường hiện tên + 1 dòng giải thích (khách sẽ thấy gì) + công tắc Bật/Tắt + Bắt buộc + nút "Xem trên form khách"; trường "Ảnh đại diện khách mời" ghi rõ nó điều khiển mục ảnh ở form khách.
- [ ] Xuất Excel mở đúng, đủ cột §10.4, tiếng Việt không lỗi.
- [ ] ★ Báo cáo theo Sàn (§10.4): phần chi tiết Dashboard và sheet "Báo cáo theo Sàn" trong file Excel đều hiện mỗi Sàn một dòng với Đã đăng ký / Đã đến / Tỉ lệ đến (%); tỉ lệ khớp công thức Đã đến ÷ Đã đăng ký × 100 (làm tròn 1 chữ số thập phân), đăng ký chờ duyệt / bị từ chối / đã huỷ không tính vào Đã đăng ký, và Sàn chưa có đăng ký hợp lệ hiện `—` ở cột tỉ lệ chứ không hiện 0%.

**Bảo mật**

- [ ] ★ Test XSS §12.1: chuỗi script/onerror ở họ tên + tên Sàn không thực thi ở thiệp, lễ tân, LCD, Admin.
- [ ] ★ Không tìm thấy chuỗi "zalo", "mini app", "zns", "oa id" (không phân biệt hoa thường) trong toàn bộ giao diện, API response và tài liệu người dùng của bản build.
- [ ] Secret không xuất hiện trong repo, log, hay API response (kiểm tra API settings email chỉ trả `hasApiKey`).
- [ ] Rate limit đăng ký + đăng nhập hoạt động (gọi lặp bị 429 / khoá tạm).
- [ ] ★ Hai bảng điều khiển + IAM (§10.7): Super Admin Console đủ **10 nhóm chức năng theo §10.8** (đếm theo §10.8, không đếm 6 nhóm như bản cũ) — xem chi tiết từng sự kiện và từng đăng ký của mọi tenant; Tenant Admin Portal đủ 6 nhóm (sự kiện, đăng ký, user của tenant, lễ tân/LCD, cấu hình tenant, Hướng dẫn nhanh); Tenant Admin vào `/super` nhận 404; IAM đủ quên/đổi mật khẩu, trang cá nhân, phiên đăng nhập, chính sách mật khẩu §12.3; không ai đặt mật khẩu thay người khác; mọi can thiệp tài khoản đều ghi audit.
- [ ] ★ Super Admin toàn quyền (§10.8): đủ 10 nhóm (tổng quan vận hành, tenant, gói, tài khoản toàn hệ thống, cấu hình hệ thống, giám sát & vận hành, bảo mật & tuân thủ, hỗ trợ & truyền thông, break-glass, quản lý sự kiện mọi tenant); sửa được mọi trường của sự kiện kể cả đã OPEN (chỉ áp dụng cho đăng ký mới, ghi audit + báo Admin tenant); đóng/hủy sự kiện bắt buộc nhập lý do; xóa sự kiện bắt buộc nhập lý do + gõ đúng tên sự kiện, xóa mềm, khôi phục được trong 30 ngày, sau 30 ngày chỉ xóa cứng thủ công (không có job tự xóa, §21), không xóa sự kiện đang OPEN khi chưa đóng/hủy; 4 giới hạn cứng giữ nguyên (không xem/đặt mật khẩu ai, không xóa/sửa audit, không khóa Super Admin cuối, xóa sự kiện phải có lý do + xác nhận + báo tenant); break-glass bắt buộc nhập lý do, tối đa 30 phút, gắn cờ audit, tự gửi email báo tenant; mọi hành động Super Admin ghi audit; Super Admin không tắt được audit.

**SaaS Nấc 1 — multi-tenant + subdomain** *(chỉ áp dụng khi `SAAS_ENABLED=true`; khi chưa bật SaaS, đánh dấu N/A cả nhóm này trừ mục đầu tiên)*

- [ ] ★ Mọi bảng nghiệp vụ có `tenantId` (+ RLS bật) theo đúng quy tắc và ngoại lệ ở đầu §9.1 — kiểm tra trực tiếp trên schema production, kể cả khi đang chạy single-tenant.
- [ ] ★ Cách ly chéo tenant (§12.6): tài khoản/domain tenant A không đọc/sửa được bất kỳ tài nguyên nào của tenant B (đăng ký, vé, sự kiện, file) — mọi trường hợp trả 404/rỗng, kể cả khi đoán đúng ID.
- [ ] ★ Super Admin tạo tenant mới → tenant có Admin đầu tiên đăng nhập được, chỉ thấy dữ liệu của tenant mình; user tenant gọi API `/api/super/*` bị 403; Super Admin gọi API nghiệp vụ của tenant bị từ chối.
- [ ] ★ Thông tin đăng ký gói (§17.11): tạo tenant thiếu `contactPhone` hoặc `contactEmail` → `422 VALIDATION_ERROR`; `slug` trùng → `409 TENANT_SLUG_TAKEN`; `adminEmail` đã thuộc tenant khác → `409 ADMIN_EMAIL_TAKEN`; email mời đặt mật khẩu gửi thất bại thì `inviteStatus.sent = false` (không được báo tạo xong) và gửi lại được (link mới 48 giờ, link cũ vô hiệu); tài khoản chưa đặt mật khẩu không đăng nhập được.
- [ ] ★ Dashboard Super Admin (§10.6, API #21–#22, #40, #47): danh sách tenant hiện đúng người liên hệ + SĐT, ngày hết hạn gói + cảnh báo ≤ 30 ngày, số đăng ký tháng dương lịch hiện tại (`Asia/Ho_Chi_Minh`) và mức sử dụng so với hạn mức từng tenant; chi tiết tenant hiện đủ thông tin đăng ký gói + lịch sử đổi gói + danh sách user kèm trạng thái lời mời; Super Admin xem được dữ liệu đăng ký chi tiết của tenant qua API #47/#11 (quyết định "toàn quyền" §10.8 nhóm 10 — quy tắc cũ "không trả SĐT/Email/họ tên sale" **đã bỏ**), mọi lần xem/sửa/xóa ghi audit.
- [ ] ★ Quản lý user + quên mật khẩu (§11.1/§11.2, API #16/#35/#36, §12.3): tạo user mới → user nhận email mời đặt mật khẩu (48 giờ), Admin không tự đặt mật khẩu thay; quên mật khẩu → link 1 lần, hết hạn 1 giờ, email không tồn tại vẫn trả thông báo chung; đặt lại xong thu hồi mọi session cũ; sai mật khẩu 5 lần → khoá tạm 15 phút, Admin mở khoá sớm được; Admin đặt lại mật khẩu cho user thì user bắt buộc đổi ở lần đăng nhập tới (`mustChangePassword`); tự khoá mình / khoá Admin cuối cùng / khoá Super Admin cuối cùng đều bị chặn `422`; mọi thao tác ghi audit; không có cột `passwordHash` trong DB.
- [ ] Tạo sự kiện mới → subdomain `<eventSlug>.<SAAS_ROOT_DOMAIN>` mở được form ngay không cần cấu hình DNS thêm; 2 tenant tạo sự kiện trùng tên vẫn có slug/subdomain khác nhau.
- [ ] Tạm khoá tenant (SUSPENDED) → form + Admin của tenant đó khoá, dữ liệu giữ nguyên, Super Admin vẫn xem được tổng quan.
- [ ] Vượt hạn mức gói (§17.9) → tạo thêm sự kiện / custom domain bị chặn ở server với mã lỗi đúng, không chặn nhầm tenant khác.
- [ ] ★ Link sự kiện hiệu lực (§17.4, §17.6): khi `SAAS_ROOT_DOMAIN` là domain miễn phí của nhà cung cấp hosting (đuôi `*.vercel.app`) hoặc wildcard chưa cấu hình, mọi link sinh ra (Admin copy link, email thiệp, QR, đoạn mã nhúng) đều dùng dạng đường dẫn `<APP_BASE_URL>/e/[eventSlug]`, không sinh link subdomain; khi domain gốc thuộc sở hữu + wildcard đã cấu hình, link subdomain `<eventSlug>.<SAAS_ROOT_DOMAIN>` mở được và trở thành link hiệu lực.

**SaaS Nấc 2 — custom domain**

- [ ] ★ Thêm custom domain chưa trỏ DNS → trạng thái `PENDING_DNS`, domain chưa phục vụ traffic, link/QR của sự kiện vẫn dùng subdomain/primary cũ.
- [ ] ★ Trỏ đúng CNAME + TXT theo hướng dẫn API #18 → verify đạt, SSL được provider cấp, trạng thái chuyển `ACTIVE` mà không cần deploy lại; xoá/sai TXT sau khi ACTIVE không làm rơi domain ngay (chỉ cảnh báo khi kiểm tra định kỳ — §17.5).
- [ ] ★ Đặt custom domain làm primary → link đăng ký mới + QR vé mới dùng domain đó; vé đã phát trên domain cũ vẫn quét `SUCCESS` (cả ở lễ tân mở trên domain chính).
- [ ] ★ Host lạ / domain của sự kiện thuộc tenant khác → 404 `DOMAIN_NOT_FOUND`, không lộ tên sự kiện/tenant.
- [ ] Email thiệp gửi từ custom domain (Mức 2) khi SPF/DKIM/DMARC của domain đều đạt; khi chưa đạt → tự fallback Mức 1 (domain chính) và `email_logs.fromDomain` ghi đúng domain gửi thực tế.
- [ ] Gỡ custom domain đang là primary → hệ thống bắt chọn primary khác (hoặc quay về subdomain) trước, link cũ ngừng phục vụ sau khi gỡ ở provider, vé đã phát vẫn tra cứu/check-in được qua domain chính.
- [ ] Admin/LCD mở từ domain chính vẫn hoạt động bình thường với mọi sự kiện, kể cả sự kiện có custom domain.

**Landing page, mẫu thiệp & branding (§19)**

- [ ] ★ Landing mở được tại domain hiệu lực của sự kiện (§19.4.1) với đủ hero + đếm ngược (khi bật) + giới thiệu/agenda + địa điểm/bản đồ + form đăng ký nhúng + footer; đăng ký ngay trên landing thành công qua API #2 không cần chuyển trang; thẻ SEO/OG lấy đúng tiêu đề/mô tả/ảnh hero của landing đó.
- [ ] ★ Mẫu thiệp đã chọn ở Wizard bước 3 áp dụng giống nhau cho thiệp PNG, thiệp trên màn hình thành công và thiệp trong email — cùng bố cục, cùng màu, cùng vị trí QR; đổi mẫu ở sự kiện nháp thì thiệp tạo sau dùng mẫu mới.
- [ ] ★ Email thiệp mời trong hộp thư thật chứa đủ 3 phần: phần chữ có tên sự kiện/ngày giờ/địa điểm/mã vé, **file đính kèm thật `Thiep-moi-<ticketCode>.png` mở/tải/in được**, và ảnh thiệp xem trước inline hiện ngay trong thân email. Email chỉ có link, không có file, là FAIL.
- [ ] ★ Phân giải branding đúng thứ tự ghi đè sự kiện → brand tenant → mặc định hệ thống, và bộ đã phân giải đó hiện đồng bộ trên landing, form, thiệp, email và màn hình chào; sự kiện không ghi đè thì dùng brand tenant, tenant chưa đặt brand thì dùng mặc định navy `#0A2969`/cyan của hệ thống.
- [ ] ★ Mẫu thiệp bị khoá sau khi sự kiện OPEN: sửa `templateId` qua API #10 ở luồng thường bị `422 TEMPLATE_LOCKED`; luồng đổi mẫu bắt buộc hiện cảnh báo + xem trước, và chỉ sau khi tạo lại thiệp cho mọi đăng ký + gửi lại email thì thiệp cũ/mới mới không lẫn nhau (§19.2).
- [ ] Sửa nội dung landing bằng form (đổi agenda, địa điểm, ảnh hero) áp dụng lên landing công khai ngay không cần deploy lại; tắt section giới thiệu thì form đăng ký vẫn hiện và dùng được.

**Loại sự kiện, loại người tham dự, khung giờ, sức chứa, duyệt & danh sách mời (§25)**

- [ ] ★ Tạo 3 sự kiện bằng 3 preset §25.1: mỗi sự kiện nhận đúng bộ cấu hình mặc định của preset đó; sửa từng mục cấu hình sau khi chọn (đổi cách đăng ký, tắt/bật khung giờ, đổi mốc nhắc) áp dụng ngay không sửa code; không có hành vi nào của hệ thống thay đổi chỉ vì `presetKey` khi cấu hình đã giống nhau.
- [ ] ★ Mỗi đăng ký có đúng 1 loại người tham dự; nhãn + màu của loại hiện đúng ở panel lễ tân, danh sách tra tay và màn chào LCD; loại VIP / Nhân sự không xuất hiện cho người tự đăng ký ở form công khai nhưng Admin / danh sách mời gán được.
- [ ] ★ Bật khung giờ: đăng ký không chọn khung giờ thì không nộp được; khung giờ hết chỗ thì chọn khung đó bị chặn ở server kể cả gọi API trực tiếp; tắt khung giờ thì form và API không còn trường khung giờ.
- [ ] ★ Sức chứa đủ 4 lớp (§25.5): submit đồng thời vượt lần lượt sức chứa toàn sự kiện, sức chứa khung giờ (tính cả người đi cùng dự kiến), hạn mức Sàn, hạn mức loại — mỗi trường hợp chỉ số được phép thành công, phần vượt bị chặn đúng mã lỗi; đăng ký bị từ chối / huỷ giải phóng chỗ ngay.
- [ ] ★ Chế độ duyệt: nộp đăng ký ở sự kiện `APPROVAL` chỉ nhận trạng thái chờ duyệt, không có mã vé / QR / email thiệp; BTC duyệt mới sinh đủ vé + thiệp + email; BTC từ chối thì không phát vé, chỗ giữ được giải phóng, đăng ký lại bằng cùng SĐT được.
- [ ] ★ Danh sách mời: nhập Excel theo mẫu tạo đúng số dòng hợp lệ, báo rõ dòng trùng / sai SĐT kèm số dòng; sự kiện ở chế độ `INVITE_ONLY` thì SĐT không có trong danh sách bị chặn bằng thông báo chung (không lộ danh sách), SĐT có trong danh sách đăng ký được và dòng mời chuyển trạng thái đã khớp.
- [ ] Hạn mức của Sàn / loại đặt NULL thì không chặn theo lớp đó; đặt hạn mức thấp hơn số đã đăng ký thì đăng ký cũ giữ nguyên, chỉ chặn đăng ký mới ở lớp đó.

**Tại quầy, người đi cùng, nhắc lịch, đẩy dữ liệu, đồng ý, mất mạng (§25.6–§25.10)**

- [ ] ★ Đăng ký tại quầy: lễ tân tạo đăng ký cho khách đến thẳng sau khi đã qua hạn đăng ký công khai — tạo được vé và check-in ngay; cùng thao tác bằng form công khai vẫn bị chặn qua hạn; đăng ký tại quầy ở sự kiện phải duyệt / có danh sách mời không phải chờ duyệt.
- [ ] ★ Người đi cùng: số dự kiến tính vào sức chứa khung giờ và in trên thiệp/email; khi check-in hệ thống tự tính `checkedInPartySize = 1 + plannedGuestCount`, panel SUCCESS hiện dòng "Đi cùng: n người", lễ tân không nhập gì thêm; nhãn Dashboard là "Tổng người dự kiến đã đến" (tổng `checkedInPartySize` của đăng ký đã check-in); đăng ký chưa check-in thì `checkedInPartySize` là NULL.
- [ ] ★ Nhắc lịch tự động: sự kiện bật nhắc 24 giờ + 3 giờ gửi đúng 2 email nhắc cho mỗi đăng ký đã duyệt khi tới mốc (chạy thử bằng sự kiện có giờ bắt đầu gần), không gửi cho đăng ký chờ duyệt / đã huỷ / đã check-in, và chạy lại job không gửi trùng mốc.
- [ ] ★ Đẩy dữ liệu ra: đăng ký hợp lệ mới ở sự kiện mở phát bản đẩy `REGISTRATION_CREATED`, đăng ký được duyệt phát bản đẩy `REGISTRATION_APPROVED` (không phát cả hai cho cùng một đăng ký), check-in phát `CHECKED_IN` — bản đầu tiên tới địa chỉ nhận thử trong vòng 5 phút, chữ ký kiểm chứng được ở đầu nhận; địa chỉ nhận lỗi thì có thử lại + log lỗi, và Admin gửi thử / đẩy lại thủ công được. Đăng ký chờ duyệt chưa được đẩy là đăng ký chính thức.
- [ ] ★ Công tắc tổng đẩy dữ liệu ở Super Admin (§25.8): Super Admin tắt `dataPushEnabled` (API #33) thì toàn bộ việc đẩy dữ liệu dừng ngay trên toàn hệ thống (kể cả sự kiện đã bật cấu hình riêng), giao diện Admin hiện rõ "Tính năng đẩy dữ liệu đang tắt bởi Super Admin" và không cho bật lại ở cấp sự kiện; bật lại thì cấu hình riêng của từng sự kiện áp dụng như trước; mọi lần bật/tắt ghi audit `system.config.change`.
- [ ] ★ Đẩy vào Google Sheets (mặc định của sự kiện tham quan nhà mẫu): dán mẫu Apps Script hệ thống cung cấp vào Apps Script của một bảng tính thử, triển khai Web App và dán URL vào cấu hình — đăng ký mới / check-in append đúng 1 dòng vào sheet với đủ cột §25.8; đẩy lại cùng một bản (thử lại) không tạo dòng trùng nhờ `dedupeKey`; bản đẩy sai chữ ký bị mẫu từ chối và không ghi dòng.
- [ ] ★ Đồng ý dữ liệu cá nhân: 1 ô đồng ý duy nhất, không tích sẵn; không tick thì form không nộp được ở cả client và server; lựa chọn được ghi lại tra cứu được kèm phiên bản văn bản; trang Chính sách quyền riêng tư (/privacy) đủ các mục theo Luật 91/2025 (đơn vị kiểm soát, dữ liệu thu thập, từng mục đích, thời hạn giữ, quyền của người dự, cách rút lại, liên hệ BTC); chưa tải ảnh thì LCD hiện avatar initials thay ảnh thật, đã tải ảnh thì hiện ảnh.
- [ ] ★ Văn bản đồng ý đang dùng trên form là văn bản đã được pháp chế duyệt (có xác nhận trong hồ sơ bàn giao); đổi phiên bản văn bản không làm mất bản ghi đồng ý theo phiên bản cũ.
- [ ] ★ Bộ dự phòng mất mạng: trước sự kiện tải được danh sách in nhóm theo Sàn (tách khung giờ khi bật) có đủ mã vé + cột đánh dấu giấy và thời điểm chốt số liệu; quy trình đối soát giấy sau khi có mạng ghi được check-in bổ sung đúng người, ghi rõ nguồn đối soát.

**Nhúng form vào trang của khách (§26)**

- [ ] ★ Sự kiện chưa bật nhúng: mở trực tiếp địa chỉ bản nhúng trả lỗi, và đặt địa chỉ đó trong khung ở bất kỳ trang nào cũng không hiển thị được form. Bật nhúng mà danh sách trang được phép rỗng thì Admin không bật được (API #32 trả `422 EMBED_ORIGIN_REQUIRED`).
- [ ] ★ Đặt bản nhúng trong khung ở một trang có địa chỉ gốc nằm trong danh sách được phép → form hiện và đăng ký trọn luồng thành công (gồm chế độ duyệt / danh sách mời / khung giờ / ô đồng ý như trên landing). Đặt ở một trang ngoài danh sách — gồm cả tên miền con và bản có `www` chưa liệt kê riêng — form không hiển thị trong khung.
- [ ] ★ Cả hai cách dán đều chạy trên một trang thử của khách: đoạn mã khung hiện form ngay trong trang; đoạn mã 1 dòng tự tạo khung tại đúng vị trí đã dán, khung tự đổi chiều cao khi form dài ra (lỗi nhập liệu, thêm trường) và khi chuyển sang màn thành công, không có thanh cuộn riêng trong khung và không bị cắt mất nút gửi.
- [ ] ★ Giao diện bản nhúng chỉ có form + màn thành công: không có phần giới thiệu đầu trang, đếm ngược, agenda, địa điểm/bản đồ hay chân trang của landing; nền trong suốt hoà vào nền trang của khách; màu nút, màu chính và font khớp branding đã phân giải (§19.3) giống hệt form trên landing.
- [ ] ★ Trong khung trên iPhone Safari: bấm “Tải thiệp về” mở trang thiệp ở tab mới và tải được thiệp ở đó; nút “Gửi qua Email” vẫn gửi thật ngay trong khung theo §8.3.
- [ ] ★ Đăng ký thành công trong khung: trang của khách nhận đúng sự kiện báo về (§26.6) với chỉ mã sự kiện + loại kết quả — kiểm tra dữ liệu của sự kiện đó không chứa họ tên, SĐT, Email, mã vé, mã đăng ký hay bất kỳ trường form nào; sự kiện báo về chỉ tới đúng địa chỉ gốc của trang đang chứa khung. Màn hình trùng SĐT (§6.5) không phát sự kiện thành công này.
- [ ] ★ Landing, trang thiệp, Admin, lễ tân và LCD không đặt được trong khung của bất kỳ trang ngoài nào; tắt nhúng giữa lúc sự kiện đang mở thì bản nhúng ngừng phục vụ ngay, landing và đăng ký trên landing không bị ảnh hưởng.
- [ ] Trang của khách dùng sự kiện báo về để ghi nhận chuyển đổi thử (ví dụ một hàm đếm thử ở trang thử): ghi nhận được đúng 1 lần cho 1 đăng ký mới thành công, không ghi nhận khi form báo lỗi nhập liệu.

**Agent Skills cho Antigravity (§27)**

- [ ] ★ Bộ skill tối thiểu đã cài đúng chỗ: `.agents/skills/frontend-design/SKILL.md` và `.agents/skills/web-design-guidelines/SKILL.md` tồn tại trong repo và đã commit vào Git; không có skill của dự án nằm ở `~/.claude/skills` hay `~/.agents/skills` làm nguồn cài đặt, và không có lệnh chợ plugin của Claude trong repo, tài liệu bàn giao hay `DECISIONS-LOG.md`.
- [ ] ★ Không cài cả 4 skill chống giao diện na ná AI cùng lúc: ngoài `frontend-design`, tối đa 1 skill tuỳ chọn trong `impeccable` / `taste-skill` / `ui-ux-pro-max-skill` có mặt trong `.agents/skills/`, và skill đó có dòng quyết định kèm việc đã đọc README + ghi chú bảo mật trong `DECISIONS-LOG.md`. Skill `shadcn` chỉ có mặt khi `DECISIONS-LOG.md` ghi T0 đã khoá Tailwind + shadcn/ui.
- [ ] ★ Branding không bị skill đổi: màu chính, màu phụ, logo và font trên landing, form, bản nhúng, thiệp, email và Admin khớp branding đã phân giải (§19.3, mặc định navy `#0A2969`) — không khớp bảng màu, cặp font hay mẫu giao diện mặc định nào của skill; form, Wizard và màn lễ tân giữ đơn giản theo §18, không có phần trang trí do skill thêm vào làm giảm khả năng dùng.
- [ ] ★ Playwright MCP được khai đúng là MCP server (gói `@playwright/mcp`), không ghi là skill trong `AGENTS.md`, `DECISIONS-LOG.md` hay báo cáo task; đã dùng nó mở trình duyệt thật kiểm tra ít nhất luồng đăng ký, luồng quét/check-in và bản nhúng ở T5/T8, kết quả ghi trong báo cáo nghiệm thu.
- [ ] Đã chạy skill `web-design-guidelines` rà soát các file giao diện chính trước nghiệm thu T8; các phát hiện thuộc khả năng tiếp cận / trải nghiệm ở mức chặn đã sửa, phần còn lại có lý do ghi trong báo cáo.

**Kiểm tra tải — chạy trên Staging cấu hình như Production (Vercel cùng gói/region với Production, Supabase Singapore, dữ liệu seed ở mức dưới đây)**

- [ ] ★ Chuẩn bị: 1 sự kiện test ở chế độ `OPEN` chưa có đăng ký, và 1 sự kiện test thứ hai đã seed sẵn 3.500 đăng ký ở trạng thái `REGISTERED` (đủ vé hợp lệ) để quét. Ghi lại cấu hình chạy thử (gói Vercel, region, gói Supabase) vào báo cáo nghiệm thu của Task T8.
- [ ] ★ Đợt đăng ký cao điểm: **300 lượt submit đăng ký đồng thời trong cùng 1 phút** (SĐT khác nhau, qua API #2 như form thật) vào sự kiện test đầu tiên. Đạt khi: không có lỗi 5xx / timeout (tỉ lệ lỗi kỹ thuật < 1% trên tổng số lượt), thời gian phản hồi của submit (không tính render thiệp / gửi email — hai việc này ở hàng đợi) có p95 ≤ 3 giây, và kết quả cuối khớp sức chứa: số đăng ký thành công không vượt sức chứa đã đặt cho sự kiện test, không có 2 vé cho cùng một SĐT, phần bị từ chối đều là từ chối nghiệp vụ đúng mã lỗi.
- [ ] ★ Đợt quét giờ mở cửa: **200 lượt quét check-in / phút, duy trì liên tục 15 phút** (tổng 3.000 lượt quét vé khác nhau của sự kiện test thứ hai, qua API #6 như trang lễ tân thật). Đạt khi: mỗi lượt quét có p95 thời gian phản hồi ≤ 2 giây và màn chào LCD hiện trong ≤ 2 giây như yêu cầu §15 ở nhóm QR & check-in, không có lỗi 5xx / timeout (tỉ lệ lỗi kỹ thuật < 1%), đúng 3.000 vé chuyển `CHECKED_IN` — không vé nào check-in 2 lần, không lượt quét thành công nào bị mất.
- [ ] ★ Chạy xong hai đợt: Dashboard / báo cáo theo Sàn (§10.4) của hai sự kiện test khớp số đếm trực tiếp trong DB; hàng đợi render thiệp / gửi email / đẩy dữ liệu rút hết trong vòng 15 phút sau đợt đăng ký mà không mất việc nào. Nếu một ngưỡng không đạt vì giới hạn của gói Vercel / Supabase đang dùng, báo cáo phải ghi rõ giới hạn nào đã chạm (kèm số liệu quan sát được) — ghi là đạt mà không có số liệu của hai đợt này là FAIL.

**UX cho người mua SaaS (§18)** *(áp dụng cho mọi màn hình người mua, kể cả single-tenant; các mục ★ trong nhóm này có cùng mức chặn nghiệm thu như các nhóm trên)*

- [ ] ★ Wizard chỉ hiện 1 nút “Chạy thử 1 lượt” ở bước 5 (không hiện 4 test rời cho người mua); bấm 1 lần hệ thống tự chạy đủ 4 kiểm tra nội bộ §10.3, và khi custom domain hoặc xác thực domain email chưa xong, dự phòng về link/email mặc định kích hoạt đồng thời thông báo bằng ngôn ngữ người dùng hiện ra (§18.7, §18.11) — sự kiện không bị khoá vì domain/email riêng chưa xong. Các bước copy-paste cho custom domain (2 dòng) và xác thực domain email (3 dòng) không bao giờ hiện trường kỹ thuật (loại bản ghi, tên máy chủ đích, cổng, khoá kết nối, mã trạng thái nội bộ) như ô người mua phải nhập (§18.2, §18.6).
- [ ] Người mua mới (nhận email mời từ Super Admin) đặt mật khẩu và vào được ngay, thấy sự kiện mẫu chạy thử được trong ≤ 5 phút mà không bị hỏi domain, dịch vụ gửi email hay khoá kết nối (§18.4, §18.13). Phase 1 không có tự đăng ký tài khoản trên web (§17.11).
- [ ] Quét toàn bộ giao diện người mua: không xuất hiện từ cấm ở §18.2; trạng thái domain/email chỉ hiện theo bảng dịch §18.7.
- [ ] Lễ tân mở trang quét là quét được ngay sau đăng nhập; kết quả quét chỉ là 3 trạng thái màu + chữ lớn §18.9, không hiện mã kết quả nội bộ cho lễ tân.
- [ ] Dashboard hiện 3 số lớn + nút “Xuất Excel” 1 chạm ở màn hình đầu (§18.10); cấu hình rủi ro cao có xem trước + hoàn tác trong phiên (§18.12).
- [ ] ★ Hướng dẫn và thông báo khi tạo sự kiện (§18.15): Wizard luôn hiện thanh tiến trình "Bước x/5"; mỗi bước có đúng 1 dòng hướng dẫn bằng câu thường; mỗi trường có gợi ý + ví dụ, trường sai báo lỗi ngay dưới ô; bản nháp tự lưu kèm dòng "Đã lưu nháp lúc HH:mm" và banner tiếp tục bản nháp dở; bước 5 có màn "Kiểm tra lại tất cả" với nút Sửa về đúng bước; lỗi chạy thử báo đúng 1 câu hậu quả + việc cần làm + nút đi thẳng tới chỗ sửa; sau khi mở đăng ký chỉ hiện link + QR + 2 việc tiếp theo; 1 ngày trước sự kiện Dashboard hiện banner kiểm tra vận hành. Không có tour hướng dẫn che màn hình, không toast thừa.
- [ ] ★ Người không chuyên tự làm được, không cần ai hướng dẫn (§18.16): câu hướng dẫn, câu báo lỗi và câu thông báo thành công dùng đúng chữ trong bảng §18.16; mỗi bước có nút "Điền ví dụ sẵn" (có hỏi lại trước khi ghi đè dữ liệu đã nhập); Admin có trang "Hướng dẫn nhanh" đúng 6 việc, mỗi việc 1 dòng + nút mở thẳng màn hình; kiểm thử nghiệm thu: 1 người chưa từng dùng hệ thống tạo được sự kiện mẫu và mở đăng ký trong 15 phút, không hỏi ai, không mở tài liệu ngoài — hỏi/kẹt ở bước nào thì bước đó FAIL.
- [ ] ★ Luồng và thông báo lỗi chạy thử (§18.8): 4 bước chỉ có 4 trạng thái Đang chạy/Đạt/Chưa đạt/Chưa chạy, chỉ đúng bước lỗi mới "Chưa đạt"; panel lỗi đúng 3 phần theo thứ tự (1 câu chuyện gì xảy ra + 1 câu bạn cần làm gì + 1 nút tới đúng chỗ sửa, nhãn nút nêu rõ đích đến); lỗi của hệ thống thì hệ thống tự thử lại 1 lần, vẫn lỗi thì báo "lỗi của bản chạy thử" + nút "Chạy thử lại"; 8 tình huống trong bảng §18.8 dùng đúng chữ trong bảng; kiểm thử: gây ra từng lỗi trong bảng, người không chuyên đọc xong tự sửa được tới bước mở đăng ký mà không hỏi ai — không sửa được thì FAIL.
- [ ] ★ Menu gọn, tối giản (§18.17 + §10.9): mỗi bảng điều khiển tối đa 5 mục menu chính, tối đa 2 tầng, nhãn tối đa 3 từ; tìm kiếm toàn hệ thống (Ctrl+K) trả kết quả trong 1 giây; thanh bên thu gọn được (220px/64px), mobile thanh dưới 4 mục + "Thêm"; huy hiệu số chờ duyệt/cảnh báo trên mục menu; mọi chức năng trong bảng đối chiếu §10.9 đều tới được trong tối đa 2 lần bấm — chức năng nào không tìm được thì FAIL; kiểm thử 30 giây: người chưa từng dùng hệ thống tìm được 5 việc (tạo sự kiện mới, duyệt 1 đăng ký chờ duyệt, mở trang quét QR, đổi mật khẩu của mình, Super Admin tìm 1 sự kiện của tenant khác để xem), mỗi việc ≤ 30 giây, không hỏi ai — quá 30 giây thì FAIL.

**Super Admin vận hành nhanh, bảo mật và khôi phục dữ liệu (§28)**

- [ ] ★ Dashboard "Cần xử lý ngay" (§28.1, API #48): khối đầu Dashboard Super Admin liệt kê đủ các nguồn việc (ticket quá 24h, job FAILED, tenant sắp hết hạn/hết trial, yêu cầu xoá/khôi phục đang chờ, lockdown đang bật); mỗi dòng có tenant, mức độ, nút tới đúng chỗ xử lý; thứ tự KHẨN trước, tối đa 20 dòng; số việc chờ hiện huy hiệu trên menu.
- [ ] ★ Tìm nhanh (§28.2, API #49): Ctrl+K tìm được đăng ký theo mã vé/SĐT/email, sự kiện theo tên/slug, tenant theo tên/slug; tối đa 8 kết quả, ≤ 1 giây; Tenant Admin chỉ tìm trong tenant mình; danh sách gợi ý không hiện SĐT/Email đầy đủ.
- [ ] ★ Trang "Cài đặt nhanh" (§28.3): 1 trang gom đủ các cấu hình hay đổi nhất (trialDays, plan_prices, event_tier_prices, ngưỡng hoàn tiền, dataPushEnabled, bảo trì, lockdown); lưu 1 lần; mọi thay đổi ghi audit `system.config.change`.
- [ ] ★ 2FA bắt buộc cho Super Admin (§28.4, API #50): không có 2FA thì không vào được `/super`; bật bằng QR TOTP + 10 mã dự phòng (chỉ hiện 1 lần); đăng nhập hỏi mã 6 số, sai 5 lần khoá tạm 15 phút; tài khoản mới bắt bật ngay lần đầu, tài khoản cũ ân hạn 7 ngày; Tenant Admin 2FA tuỳ chọn; secret không bao giờ trả qua API sau khi tạo.
- [ ] ★ Thùng rác + khôi phục 1 click (§28.5, API #51): xoá đăng ký/sự kiện là xoá mềm, nằm trong Thùng rác 30 ngày; Super Admin thấy toàn hệ thống, Tenant Admin thấy tenant mình và tự khôi phục được; khôi phục 1 click, ghi audit + báo tenant; xoá cứng chỉ sau 30 ngày, thủ công, xác nhận 2 bước; không có job tự xoá.
- [ ] ★ Lockdown + quy trình xử lý hack (§28.6, API #52): bấm lockdown thì chặn đăng nhập (trừ Super Admin qua 2FA), thu hồi phiên, form/LCD hiện bảo trì, API công khai trả 503; bật/tắt ghi audit kèm lý do bắt buộc; quy trình 6 bước ghi trong console nhóm 7.
- [ ] ★ Bảng trạng thái hệ thống (§28.7, API #53): 1 trang hiện trạng thái Vercel/DB/Auth/Storage/Email/payOS + độ trễ + lần kiểm tra cuối; khối Database (dung lượng, kết nối, truy vấn chậm, bảng lớn), khối Job & email, uptime 30 ngày; có vấn đề là đỏ ngay + tạo mục trong "Cần xử lý ngay".
- [ ] ★ Bảng tenant + hành động hàng loạt (§28.8, API #54): bảng tenant lọc/sắp xếp, thao tác 1 click trên dòng (đổi gói, gia hạn trial, khoá/mở — khoá/mở vẫn bắt nhập lý do); chọn nhiều đăng ký duyệt/từ chối 1 lần (tối đa 100/lần, lỗi từng cái báo riêng); xuất Excel danh sách đang lọc 1 click.
- [ ] ★ Nhật ký bảo mật riêng (§28.9, API #55): 1 trang lọc từ `audit_logs` + `login_history`, đủ các loại sự kiện bảo mật; lọc theo người/IP/tenant/loại/khoảng ngày, xuất Excel; dòng cảnh báo tô màu + tạo mục trong "Cần xử lý ngay".
- [ ] ★ Snapshot theo tenant + khôi phục có xem trước (§28.10, API #56): job chụp snapshot mỗi 6 giờ/tenant, lưu mã hoá, giữ 30 ngày; khôi phục: chọn tenant → chọn snapshot → xem trước (số sẽ khôi phục, số tạo sau snapshot được giữ nguyên, xung đột) → xác nhận; chỉ ảnh hưởng tenant đó; ghi audit + báo tenant; tenant có nút "Yêu cầu khôi phục"; PITR toàn bộ vẫn ở Supabase Dashboard.
- [ ] ★ Hàng đợi yêu cầu xoá dữ liệu (§28.11, API #57): 1 trang liệt kê yêu cầu của người dự (xoá/sửa/xuất), đủ trạng thái + hạn xử lý (mặc định 30 ngày, cấu hình được); quá hạn tự tạo mục KHẨN; khác API #46 (xoá toàn bộ tenant).
- [ ] ★ Cảnh báo chủ động (§28.12, API #58): đủ 7 điều kiện cảnh báo (trial ≤ 3 ngày, hết hạn gói ≤ 30 ngày, sự kiện 24h tới 0 đăng ký, email lỗi > 10/24h hoặc bounce > 5% **hoặc khiếu nại thư rác ≥ 1** *(thêm 2026-11-19)*, vượt hạn mức, job FAILED ≥ 3 lần, đăng nhập sai ≥ 20/giờ); hiện chuông + "Cần xử lý ngay"; ngưỡng cấu hình được, mặc định bật tất cả.
- [ ] ★ Liên kết Tenant Admin (§28.14): mục "Dữ liệu của tôi" trong Tenant Portal (snapshot gần nhất, Thùng rác tenant, nút "Yêu cầu khôi phục", yêu cầu dữ liệu của khách, lịch sử khôi phục); Super Admin can thiệp thì tenant nhận email + thông báo; Tenant Admin chỉ thấy tenant mình.

## 16. Quyết định đã chốt (xem bảng khoá F.3)

Các mục này là quyết định đã chốt, không phải câu hỏi mở khi code: AI dùng đúng cột mặc định dưới đây và bảng khoá F.3, không hỏi lại và không dừng việc vì các mục này — trừ 2 đầu vào thật (ESP + fromEmail, sự kiện + danh sách Sàn) vốn là điều kiện dừng đã ghi ở F.2/F.8. Đổi quyết định sau này là đổi cấu hình/seed, không sửa code nếu đã làm đúng theo cấu hình.

| # | Câu hỏi | Mặc định tạm dùng trong spec này |
|---|---|---|
| 1 | Domain chính thức của hệ thống là gì? | Dùng `APP_BASE_URL` qua biến môi trường; mọi link/QR dựng từ biến này |
| 2 | ESP nào sẽ dùng (SMTP công ty / Resend / SendGrid / SES) và địa chỉ fromEmail? | Nền tảng gửi hỗ trợ cả SMTP + 3 ESP ở §10.5 và cấu hình ở Admin, không hard-code — nhưng **ESP cụ thể + địa chỉ fromEmail thật phải cấp ở bước 0 (§14)** vì không có 2 giá trị này thì không kiểm chứng được email thật và SPF/DKIM/DMARC. Chưa cấp = chưa qua được bước 0, không phải việc để sau khi code xong |
| 3 | Tên sự kiện đầu tiên, ngày giờ, địa điểm, danh sách Sàn chính thức? | Không hard-code; Admin nhập ở Wizard lần đầu |
| 4 | Có cần gửi Email nhắc lịch tự động hay chỉ Admin bấm gửi? | Theo `reminderConfig` chép từ preset (§25.7): nhà mẫu/lễ mở bán bật tự động theo mốc, sự kiện mở mặc định Admin bấm gửi |
| 5 | Thời lượng màn chào LCD chính thức? | Mặc định 10 giây, Admin đặt 5–30 giây |
| 6 | Giữ dữ liệu đăng ký bao lâu sau sự kiện? | Giữ tới khi Admin chủ động xoá/archived; chưa có chính sách tự xoá ở Phase 1 |
| 7 | Có cần trang tra cứu vé công khai bằng SĐT (ngoài link thiệp)? | Không ở Phase 1; sale dùng link thiệp trong Email hoặc nhờ lễ tân tra tay |
| 8 | Có bật SaaS ngay hay ship single-tenant trước? Root domain cho subdomain là gì? | Ship single-tenant trước nhưng DB đã sẵn sàng tenant (§17.3). Root domain mặc định `checkin.picity.vn` qua `SAAS_ROOT_DOMAIN` (§13) |
| 9 | Provider cấp SSL/custom domain: Vercel Domains API hay Cloudflare for SaaS? | **Vercel Domains API** (`DOMAIN_PROVIDER=VERCEL`, §5/§13) vì app deploy trên Vercel. API nội bộ (§9.3 #18–#20) giữ nguyên; khi chốt này thay đổi phải lên bản spec mới |
| 10 | Hạn mức từng gói SaaS (số sự kiện / đăng ký / custom domain) và có thu tiền tự động không? | Hạn mức mặc định ở §17.9, sửa được qua `tenants.planLimits`; thu tiền ngoài hệ thống (không billing trong Phase 1 — §2.2) |
| 11 | Custom domain là mặc định cho mọi sự kiện hay tính năng cao cấp theo gói? | Tính năng cao cấp: chỉ plan PREMIUM/CUSTOM (và INTERNAL cho tenant nội bộ) mới thêm được custom domain (§17.9); subdomain có cho mọi plan |
| 12 | Email của sự kiện trên custom domain gửi từ domain riêng hay domain chính? | Hai mức ở §10.5: Mức 1 (mặc định) gửi từ domain chính của hệ thống khi khách chưa xác thực tên miền riêng; Mức 2 gửi từ domain riêng chỉ khi SPF/DKIM/DMARC đều đạt, chưa đạt thì bắt buộc ở Mức 1 (§17.6). Tên hiển thị, địa chỉ gửi và địa chỉ nhận trả lời là ba ô riêng; tên miền mới gửi dần theo §10.5, không gửi ồ ạt |
| 13 | Việc nào hệ thống tự làm, việc nào người mua tự quyết? Có thay đổi ranh giới này không? | **Đã chốt ở §18.3, không để mở khi build:** hệ thống tự làm — subdomain, chứng chỉ bảo mật, mã vé, QR, thiệp, gửi/nhắc email, kiểm tra domain/email định kỳ, dự phòng khi domain/email riêng lỗi. Người mua chỉ quyết định nội dung — tên/ngày/địa điểm/logo, trường đăng ký, chữ trên mẫu thiệp/email, có dùng domain riêng hay không. Đổi ranh giới này phải lên bản spec mới, không tự nới ở giao diện |
| 14 | Thư viện mẫu thiệp seed sẵn gồm những mẫu nào, bao nhiêu mẫu? | 9 mẫu hệ thống ở §19.2: 4 mặc định (Navy sang trọng, Hiện đại Cyan, Tối giản, Lễ hội / Mở bán) + 5 premium (Vàng kim, Xanh rêu, Trắng tối giản, Gradient hoàng hôn, Hồng pastel) — chỉ khác bố cục/màu/font/vị trí. Thêm/bớt mẫu là thay đổi dữ liệu seed + `layout`, không sửa code render |
| 15 | Bản đồ trên landing dùng dịch vụ nào, có cần khoá/API key không? | Mặc định **không** dùng API key: Admin dán link nhúng bản đồ (ví dụ link nhúng chia sẻ của dịch vụ bản đồ) vào `landingConfig.mapEmbedUrl`; chưa dán thì landing chỉ hiện địa chỉ dạng chữ + nút mở bản đồ bằng link địa điểm do Admin nhập. Không hard-code nhà cung cấp bản đồ |
| 16 | Tenant có được tự tạo mẫu thiệp riêng / bộ nhận diện vượt ngoài màu-logo-font không? | **Không ở Phase 1 (đã chốt ở §19.2/§19.3):** tenant chỉ chọn mẫu hệ thống + đặt logo/màu/font ở 2 tầng. Mẫu riêng của tenant là phase sau, cần spec riêng về duyệt/kiểm tra mẫu trước khi mở |
| 17 | Sự kiện có mấy loại và có viết code riêng cho từng loại không? | **3 preset ở §25.1, một đường code duy nhất:** preset chỉ chép cấu hình mặc định lúc tạo sự kiện; Admin sửa từng mục sau đó. Thêm loại thứ tư sau này là thêm một bộ giá trị mặc định, không thêm nhánh code |
| 18 | Loại người tham dự gồm những loại nào, ai tự chọn được? | Mặc định 5 loại ở §25.2. Khách / Sale / Đối tác được tự chọn ở form; VIP / Nhân sự chỉ Admin, BTC, lễ tân tại quầy hoặc danh sách mời gán — tránh khách tự nhận VIP |
| 19 | Vé phát khi nào ở sự kiện có danh sách mời / phải duyệt? | Theo 1 trường `registrationMode` (§25.4): `OPEN` phát ngay; `APPROVAL` phát sau khi BTC duyệt; `INVITE_ONLY` phát sau khi SĐT khớp danh sách mời và BTC duyệt. Ai có link cũng đăng ký được và có vé ngay chỉ đúng với `OPEN` |
| 20 | Khung giờ có phải phiên con không? Sức chứa tính theo vé hay theo người? | Không phải phiên con (§25.3). Sức chứa toàn sự kiện + khung giờ tính theo người (gồm người đi cùng dự kiến); hạn mức Sàn + loại tính theo số đăng ký (§25.5) |
| 21 | Nhắc lịch tự động mặc định thế nào? | Theo preset: nhà mẫu bật 24 giờ + 3 giờ; lễ mở bán bật 24 giờ; sự kiện mở tắt (Admin bấm gửi). Admin sửa được từng sự kiện (§25.7) |
| 22 | Đẩy dữ liệu ra ngoài bằng cách nào, trong bao lâu? | Một địa chỉ nhận URL HTTPS cho mỗi sự kiện, thử lần đầu trong 5 phút (§25.8). Mặc định cho sự kiện tham quan nhà mẫu là đẩy vào Google Sheets: qua URL Web App của mẫu Apps Script do hệ thống cung cấp, Admin dán mẫu đó vào Apps Script của bảng tính đích rồi dán URL Web App vào cấu hình; hệ thống không giữ tài khoản Google/CRM và không dùng Google Sheets API / OAuth. Đích cụ thể của sự kiện đầu tiên là đầu vào vận hành, không hard-code |
| 23 | Văn bản đồng ý dữ liệu cá nhân và trang Chính sách quyền riêng tư lấy ở đâu, khung pháp lý nào? | Văn bản do pháp chế của chủ dữ liệu duyệt trước sự kiện đầu tiên (§25.9); trang Chính sách quyền riêng tư (/privacy) viết chi tiết theo Luật 91/2025. Khung áp dụng từ 01/01/2026 theo §25.9; spec này không phải tư vấn pháp lý và không tự soạn văn bản đồng ý cuối cùng |
| 24 | Mất mạng ở quầy xử lý tới mức nào ở Phase 1? | Tới mức §25.10: danh sách in sẵn theo Sàn + danh sách chỉ-đọc trên máy lễ tân + 4G dự phòng + đối soát giấy. Quét offline ghi check-in rồi đồng bộ, và quét nhiều điểm, là Phase 2 |
| 25 | Khách đã có trang web riêng, không dùng landing của hệ thống thì đăng ký bằng cách nào? | Nhúng form vào trang của khách (§26): mỗi sự kiện có công tắc cho phép nhúng **mặc định tắt** và danh sách các trang được phép nhúng (địa chỉ gốc, khớp chính xác, không ký tự thay thế). Có 2 cách dán — đoạn mã khung và đoạn mã 1 dòng tự co giãn chiều cao. Sự kiện báo về trang của khách khi đăng ký thành công chỉ chứa mã sự kiện + loại kết quả, không chứa dữ liệu cá nhân; khách tự dùng sự kiện đó để đo chuyển đổi ở phía trang của họ |
| 26 | AI Coding (Antigravity) dùng skill GitHub nào để tối ưu giao diện, cài ở đâu, và skill có được đổi thiết kế đã chốt không? | Theo §27 (đã kiểm chứng các repo tồn tại ngày 12/11/2026; số sao chỉ tham khảo): bộ tối thiểu là `frontend-design` (hướng thẩm mỹ chính duy nhất, T3/T6) + `web-design-guidelines` (chỉ rà soát, T8), cài vào `.agents/skills/` trong repo và commit vào Git; Playwright MCP là MCP server để kiểm tra bằng trình duyệt thật (T5/T8), không phải skill. Không cài cả 4 skill chống giao diện na ná AI; tối đa thêm 1 skill tuỳ chọn, ưu tiên `impeccable` nếu chọn thêm. `shadcn` chỉ khi T0 khoá Tailwind + shadcn/ui. Skill không bao giờ thắng spec: branding §19.3 và sự đơn giản §18 thắng mọi mặc định của skill |

---

## 17. Mở rộng SaaS — multi-tenant & custom domain cho từng sự kiện

> Mô hình SaaS multi-tenant. Mục này **không** thay đổi nghiệp vụ lõi Phase 1 (§6–§8, §10.1–§10.5): form, vé, QR, thiệp, email, lễ tân, LCD giữ nguyên. SaaS chỉ thêm 2 lớp ở hạ tầng: (1) mọi dữ liệu thuộc về một tenant, (2) một sự kiện có thể được phục vụ trên nhiều domain. Nếu mâu thuẫn giữa mục này và §1–§16 về tenant/domain, mục này thắng; về nghiệp vụ sự kiện, §1–§16 thắng.
>
> Quyết định kiến trúc đã chốt (không reopen khi triển khai): **1 codebase + 1 database chung, lọc bằng `tenant_id` + RLS.** Không tách DB theo tenant/sự kiện. **2 nấc theo thứ tự:** Nấc 1 subdomain tự động cho mọi sự kiện → Nấc 2 custom domain thật như tính năng cao cấp. **Admin và LCD luôn ở domain chính** — chỉ trang đăng ký công khai (`/e/...`) và trang thiệp (`/t/...`) chạy trên domain của sự kiện.

### 17.1. Khi nào bật SaaS

| Tình huống | Chế độ |
|---|---|
| Chỉ PI Group dùng, sự kiện của một công ty | Single-tenant (`SAAS_ENABLED=false`) — nhưng DB vẫn theo §17.3 |
| Nhiều đơn vị tổ chức sự kiện trên cùng hệ thống, dữ liệu phải tách bạch | Bật Nấc 1 |
| Sự kiện lớn cần thương hiệu riêng trên domain riêng | Bật thêm Nấc 2 cho tenant/sự kiện đó |

Bật/tắt bằng `SAAS_ENABLED` (§13). Tắt SaaS không được xoá dữ liệu tenant/domain đã tạo — chỉ ẩn UI/API và phân giải mọi Host về tenant mặc định.

### 17.2. Mô hình phân cấp

```text
Tenant (Tổ chức) ──1..n──► Event (Sự kiện) ──1..n──► Registration (+ Ticket)
     │                          │
     ├─ users (Admin/BTC/…)     ├─ agencies, event_assignments
     ├─ email_settings (TENANT) ├─ event_domains (0..n custom domain)
     └─ plan + planLimits       └─ email_settings (DOMAIN, qua eventDomainId)
Super Admin: đứng ngoài mọi tenant (users.tenantId IS NULL, role = SUPER_ADMIN)
```

- Tenant là ranh giới dữ liệu và phân quyền cao nhất trong nghiệp vụ. Không có khái niệm "sự kiện dùng chung giữa 2 tenant".
- Xoá tenant: không hỗ trợ xoá cứng. Chỉ `SUSPENDED` (§17.8) hoặc lưu trữ theo yêu cầu riêng có ghi audit.

### 17.3. Cách ly dữ liệu — `tenant_id` + RLS (làm ngay từ đầu)

Đây là việc **phải làm ở migration đầu tiên**, kể cả khi dự kiến chỉ chạy single-tenant một thời gian dài. Lý do: thêm `tenant_id` vào hệ thống đã có dữ liệu thật buộc phải backfill mọi bảng, viết lại mọi unique constraint và kiểm tra lại toàn bộ query — tốn hơn nhiều so với có sẵn từ đầu, và dễ sót một bảng.

Yêu cầu cụ thể:

1. Tạo bảng `tenants` (§9.1) + seed 1 tenant mặc định (tên/slug qua biến seed, ví dụ PI Group) và 1 Super Admin.
2. Mọi bảng nghiệp vụ có `tenantId NOT NULL` + index `tenantId` + FK về `tenants` — ngoại lệ NULL duy nhất theo quy tắc ở đầu §9.1 (`users` của Super Admin, `email_settings` scope SYSTEM, `audit_logs` tầng hệ thống).
3. Unique constraint nghiệp vụ phải xét trong phạm vi tenant ở nơi hợp lý: `(eventId, phone)` cho đăng ký vốn đã theo sự kiện nên không đổi; `agencies` unique theo `(tenantId, eventId, name)`; `email` của `users` giữ UNIQUE toàn hệ thống (một người = một tài khoản, tránh một email thuộc 2 tenant gây nhầm đăng nhập). Ngoại lệ duy nhất giữ UNIQUE toàn hệ thống ngoài `users.email`: `events.slug` và `event_domains.hostname` (vì chúng là định danh trên DNS — §9.1).
4. Bật RLS + policy theo §9.2 trên mọi bảng có `tenantId`. Kết nối DB của app dùng role **không** có `BYPASSRLS`; role bypass riêng chỉ dùng cho tiến trình Super Admin/seed/migration và mọi dùng bypass ở runtime đều qua API #21–#22 có audit.
5. Mọi repository/query helper nhận `tenantId` từ tenant context (tham số bắt buộc, không có giá trị mặc định lặng). Code review + test §12.6 là cổng chặn merge nếu có query public/admin thiếu tenant context.
6. Object storage: tiền tố path `tenants/<tenantId>/events/<eventId>/...` cho avatar, thiệp, ảnh bìa (§12.6).

### 17.4. Nấc 1 — Subdomain tự động cho từng sự kiện

- Mẫu: `https://<eventSlug>.<SAAS_ROOT_DOMAIN>` — mặc định `SAAS_ROOT_DOMAIN = checkin.picity.vn`, ví dụ sự kiện slug `skyzen-ra-mat` → `https://skyzen-ra-mat.checkin.picity.vn/e/skyzen-ra-mat` (trang đăng ký) — giữ nguyên cấu trúc path §2.1, chỉ thay Host. (Trang thiệp tương ứng: `/t/[ticketCode]` trên cùng Host.)
- Hạ tầng làm **một lần duy nhất** bởi đội vận hành, không phải việc của từng sự kiện: bản ghi wildcard `*.checkin.picity.vn` trỏ về hệ thống + chứng chỉ SSL wildcard cho `*.checkin.picity.vn`. Chưa cấu hình 2 thứ này thì Nấc 1 chưa được coi là xong (checklist §15).
- Tạo sự kiện xong là subdomain dùng được ngay: không tạo bản ghi DNS riêng, không chờ lan truyền, không có bước duyệt. Đây là lý do Nấc 1 là mặc định cho mọi sự kiện và mọi gói (§17.9).
- **Giới hạn — subdomain chỉ chạy trên domain gốc thuộc sở hữu:** subdomain chỉ khả thi khi `SAAS_ROOT_DOMAIN` là domain do đội vận hành sở hữu **và** đã cấu hình wildcard DNS + chứng chỉ wildcard. Trên domain miễn phí của nhà cung cấp hosting (ví dụ `*.vercel.app` — đội vận hành không sở hữu `vercel.app`, không tạo được wildcard cho nó), subdomain `<eventSlug>.<root>` **không mở được** (kết nối đóng ngay từ DNS, không có trang 404 — đã kiểm chứng live 2026-11-16 với `mau-picity-sky-park.checkin-one-beta.vercel.app`). Trong trường hợp này Nấc 1 coi như **chưa khả thi**, hệ thống bắt buộc dùng link đường dẫn ở §17.6 — không được sinh link subdomain chết ở bất kỳ đâu.
- Subdomain suy ra từ `events.slug` — không lưu vào `event_domains`. Đổi slug sau khi OPEN vốn đã bị cấm (§10.3) nên subdomain cũng ổn định theo.

### 17.5. Nấc 2 — Custom domain: vòng đời, xác minh, SSL, routing

**Vòng đời trạng thái** (`event_domains.status`, §9.1):

```text
PENDING_DNS ──CNAME đúng──► PENDING_VERIFY ──TXT đúng──► SSL_PENDING ──provider cấp xong──► ACTIVE
      │              │                 │                        │
      └──────────────┴─── sai/hết thời gian chờ ───────────────► FAILED (giữ lastError, cho verify lại)
ACTIVE ──Admin gỡ──► DISABLED        ACTIVE ──kiểm tra định kỳ thấy DNS hỏng kéo dài──► FAILED + cảnh báo Admin
```

- Chỉ `ACTIVE` mới được tenant resolution chấp nhận để phục vụ traffic. Các trạng thái còn lại: Host đó trả trang thông báo trung tính "Domain đang được cấu hình" (không lộ tên tenant/sự kiện) hoặc 404 — không redirect sang domain chính (tránh lộ quan hệ domain).
- Sau khi `ACTIVE`, việc kiểm tra định kỳ phát hiện mất TXT **không** hạ trạng thái ngay: TXT chỉ chứng minh sở hữu tại thời điểm thêm domain. Chỉ hạ xuống `FAILED` khi CNAME không còn trỏ đúng **và** provider báo domain không còn phục vụ, kéo dài qua 3 lần kiểm tra liên tiếp. Mọi lần đổi trạng thái đều ghi `lastCheckedAt`, `lastError` và audit log.

**Các bước thêm domain (Admin tenant thực hiện, API #18–#19):**

1. Admin nhập hostname (hệ thống chuẩn hoá: lowercase, bỏ scheme/path/dấu `/` cuối; từ chối hostname thuộc root domain của hệ thống hoặc đã tồn tại — `DOMAIN_TAKEN`).
2. Hệ thống tạo dòng `PENDING_DNS`, sinh `txtToken`, và hiển thị hướng dẫn DNS gồm đúng 2 bản ghi:
   - `CNAME`: `<hostname>` → `DOMAIN_CNAME_TARGET` (§13).
   - `TXT`: `<DOMAIN_TXT_PREFIX>.<hostname>` → giá trị `txtToken`.
3. Admin (hoặc chủ domain) tạo 2 bản ghi ở nhà quản lý DNS của domain. Hệ thống **không** tự sửa được DNS của domain khách — bước này nằm ngoài hệ thống và là nguyên nhân chính khiến domain không thể "có ngay": lan truyền DNS thường 15 phút tới 24 giờ. UI phải ghi rõ điều này cạnh nút kiểm tra, để không ai hứa domain chạy được sát giờ sự kiện khi chưa `ACTIVE`.
4. Admin bấm "Kiểm tra & xác minh" (API #19) — hệ thống tra DNS thật: CNAME đúng → `PENDING_VERIFY`; TXT đúng → đăng ký hostname với Vercel Domains API (provider Vercel Domains API) → `SSL_PENDING`.
5. Provider tự xin/ cấp chứng chỉ (Let's Encrypt qua provider) và tự gia hạn. Hệ thống poll trạng thái provider (tối đa mỗi 60 giây khi Admin đang ở trang Domain + job nền mỗi 15 phút) → chứng chỉ sẵn sàng → `ACTIVE`, xoá `txtToken`.
6. Job nền kiểm tra lại toàn bộ domain chưa `ACTIVE` mỗi 15 phút và domain `ACTIVE` mỗi 6 giờ, cập nhật trạng thái để Admin không phải bấm tay mới biết domain đã sẵn sàng; khi domain chuyển `ACTIVE`, gửi email thông báo cho Admin tenant.

**Tenant resolution (routing theo Host header)** — middleware (§5) chạy theo thứ tự, kết quả lưu vào request context, route handler chỉ đọc context:

1. Chuẩn hoá Host: lowercase, bỏ port, bỏ `www.` **chỉ** khi có bản ghi domain tương ứng không có `www.` (không tự đoán — `www.dangky.skyzen.vn` và `dangky.skyzen.vn` là 2 hostname khác nhau, muốn cả hai chạy thì thêm cả hai).
2. Host thuộc `SAAS_ADMIN_HOSTS` → context = domain chính; tenant suy ra từ session (user nội bộ) hoặc để trống với route public theo path.
3. Host khớp mẫu `*.<SAAS_ROOT_DOMAIN>` → tra `events.slug` = nhãn con → context = tenant của sự kiện + sự kiện đó.
4. Host khớp `event_domains.hostname` với `status = ACTIVE` → context = tenant + sự kiện của dòng domain đó.
5. Không khớp gì → `404 DOMAIN_NOT_FOUND` (API #20 mô tả cùng hành vi cho lớp API).

Cache phân giải Host → (tenant, event) tối đa 60 giây ở edge/memory để không query DB mỗi request; khi domain đổi trạng thái/primary/gỡ, phải xoá cache của hostname đó ngay trong cùng thao tác.

### 17.6. Domain hiệu lực — link đăng ký, QR, thiệp, email

Mỗi sự kiện có **một domain hiệu lực (effective domain)** tại từng thời điểm, tính theo thứ tự:

```text
1. event_domains: dòng isPrimary = true AND status = ACTIVE   (custom domain chính)
2. subdomain sự kiện: <eventSlug>.<SAAS_ROOT_DOMAIN>          (Nấc 1 — CHỈ khi wildcard đã cấu hình, §17.4)
3. domain chính của tenant / APP_BASE_URL                     (single-tenant & fallback)
```

- **Quy tắc bắt buộc ở bước 2:** bước 2 chỉ áp dụng khi `SAAS_ROOT_DOMAIN` là domain thuộc sở hữu đã cấu hình wildcard DNS + SSL (ghi nhận ở cấu hình hệ thống, API #33). Khi `SAAS_ROOT_DOMAIN` là domain miễn phí của nhà cung cấp hosting (đuôi `*.vercel.app` hoặc tương đương) hoặc wildcard chưa cấu hình, bước 2 bị **bỏ qua hoàn toàn** — domain hiệu lực rơi về bước 3, tức link đường dẫn `<APP_BASE_URL>/e/[eventSlug]`. Mọi nơi sinh link (Admin copy link, email thiệp, QR, trang thiệp `/t/[ticketCode]`, đoạn mã nhúng §26) đều phải dùng domain hiệu lực đã tính theo quy tắc này — **không sinh link subdomain khi bước 2 không khả thi**. Mở bằng subdomain không khả thi mà Host đó phân giải được sự kiện thì chuyển hướng 301 về link đường dẫn tương ứng; Host không phân giải được thì `404 DOMAIN_NOT_FOUND` như §17.5.
- Khi đội vận hành cấu hình xong domain gốc thuộc sở hữu + wildcard (ví dụ `checkin.picity.vn`), bước 2 tự có hiệu lực cho mọi sự kiện đã có — không cần tạo lại sự kiện, không cần phát lại vé (chữ ký QR không chứa domain, §17.6).

- **Link đăng ký** hiển thị ở Admin (Wizard bước 5, trang chi tiết sự kiện) và QR in ấn của link luôn dựng từ domain hiệu lực **hiện tại**. Khi primary thay đổi, link cũ (subdomain, domain chính) **vẫn mở được** — phân giải theo §17.5 không phụ thuộc primary; primary chỉ quyết định link nào được quảng bá.
- **Payload QR vé** (§7.2): dùng domain hiệu lực tại thời điểm tạo vé. Vì chữ ký không chứa domain, vé phát trên bất kỳ domain nào của sự kiện cũng quét hợp lệ ở mọi domain còn lại — bắt buộc test ở §15.
- **Trang thiệp** `/t/[ticketCode]`: mở được trên domain hiệu lực, subdomain và domain chính (miễn Host phân giải về đúng tenant của vé — lệch tenant → 404, §12.6). Nút "Tải thiệp về" / "Gửi qua Email" trên trang thiệp hoạt động giống nhau trên mọi domain.
- **Email**: `{{ticketUrl}}` dùng domain hiệu lực. Đường gửi và danh tính gửi phân giải qua một hàm duy nhất `resolveEmailRoute(kind, tenant, event)` (§8.4 C.1: DOMAIN — chỉ khi đã đạt đủ SPF/DKIM/DMARC và có credential hợp lệ được phép gửi domain đó từ `TENANT` đang `ACTIVE` hoặc `SYSTEM` nếu cấu hình hệ thống hỗ trợ → TENANT chỉ khi `customEmailServerEnabled = true` và `customEmailStatus = ACTIVE` → SYSTEM); SPF/DKIM/DMARC kiểm tra theo đúng from-domain sẽ gửi, chưa đạt đủ cả ba hoặc thiếu credential hợp lệ thì email ở Mức 1 (§10.5), fallback về domain chính và ghi `route` + `fromDomain`. Dự phòng và ngắt mạch tuân đúng §10.5 C.3 *(cập nhật 2026-11-19)*: chỉ chuyển sang hệ thống (`FALLBACK`) khi gặp lỗi chắc chắn (hết giờ chờ không chuyển ngay mà thử lại 1 lần cùng mã thư, vẫn không rõ thì ghi `UNKNOWN` và báo Admin); khi đạt ngưỡng lỗi sang `DEGRADED` thì đi thẳng hệ thống tới khi tự kiểm tra 15 phút hồi phục về `ACTIVE`; tôn trọng `fallbackToSystem` và trần dự phòng theo hạn mức ngày của gói (§8.4 C.4).
- **Bản nhúng form (§26)**: địa chỉ bản nhúng và tệp đoạn mã 1 dòng dựng từ domain hiệu lực giống link đăng ký. Danh sách trang được phép nhúng là cấu hình riêng của sự kiện (`embedConfig.allowedOrigins`) và **độc lập** với domain hiệu lực: một trang được phép nhúng không trở thành domain của sự kiện, và một custom domain của sự kiện không tự động được phép nhúng form của sự kiện khác. Đổi domain chính không đổi danh sách này.
- **Admin, trang lễ tân, LCD**: luôn chạy trên domain chính (`SAAS_ADMIN_HOSTS`) — **không** phục vụ trên subdomain/custom domain của sự kiện, dù Host đó phân giải được sự kiện. Lý do: một chỗ đăng nhập/LCD token duy nhất cho lễ tân vận hành nhiều sự kiện, và tránh nhân bản bề mặt tấn công đăng nhập lên mọi domain khách. Request tới `/admin`, `/checkin`, `/lcd` trên domain sự kiện → redirect về domain chính kèm sự kiện tương ứng, hoặc 404 nếu không xác định được — chọn redirect khi phân giải được sự kiện, 404 khi không.

### 17.7. Quản lý domain trong Admin (tab "Domain")

Vị trí: trang chi tiết sự kiện → tab **“Tên miền riêng”** (tên hiển thị cho người mua theo §18.2; “Domain” chỉ là tên mục trong spec này) (Admin tenant: toàn quyền; BTC: chỉ xem — §11). Không nằm trong Wizard (§10.3). Toàn bộ tab này tuân §18.6–§18.7: đây là nơi duy nhất người mua chạm tới việc kỹ thuật, và cũng chỉ ở dạng copy-paste.

Nội dung tab ở mức người mua (mặc định):

- Link đăng ký đang dùng hiện tại của sự kiện (domain hiệu lực §17.6) hiện đầu tiên, kèm nút sao chép / tải QR — kèm câu rõ ràng khi tên miền riêng chưa sẵn sàng: “Tên miền riêng chưa sẵn sàng — đang dùng link mặc định, bạn vẫn gửi link này cho sale được”.
- Danh sách tên miền riêng: tên miền, trạng thái đã dịch sang ngôn ngữ người dùng theo bảng §18.7 (không hiện mã trạng thái nội bộ, không hiện trạng thái chứng chỉ nguyên văn từ nhà cung cấp), lần kiểm tra cuối hiển thị dạng “Vừa kiểm tra lúc …”, nút: Đặt làm link chính / Gỡ. Chi tiết kỹ thuật (mã trạng thái §17.5, trạng thái chứng chỉ, lỗi gần nhất nguyên văn) chỉ hiện ở mục thu gọn “Chi tiết kỹ thuật” dành cho người phụ trách kỹ thuật.
- Thêm tên miền riêng: người mua chỉ nhập tên miền muốn dùng. Hệ thống trả về đúng 1 khối copy-paste (§18.6): “Copy 2 dòng này gửi cho IT / bên quản lý tên miền” — mỗi dòng có nút copy riêng. Hệ thống tự kiểm tra mỗi 30 giây, người mua không phải bấm “Kiểm tra lại” liên tục; cạnh khối này ghi rõ bằng ngôn ngữ thường: việc cập nhật tên miền thường mất 15 phút tới 24 giờ và nằm ngoài hệ thống.
- Cảnh báo tại chỗ: sự kiện đã OPEN + tên miền riêng chưa sẵn sàng → hiện rõ "Link đăng ký hiện tại vẫn là <domain hiệu lực> — chỉ gửi tên miền riêng cho sale sau khi trạng thái là Đã sẵn sàng".

Thao tác gỡ domain (API #18 DELETE): xác nhận 2 bước; nếu domain đang primary, bắt chọn domain hiệu lực thay thế trước (custom domain ACTIVE khác hoặc quay về subdomain). Gỡ = revoke ở provider trước, thành công mới chuyển `DISABLED` + xoá cache phân giải. Vé đã phát **không** bị ảnh hưởng (§17.6).

### 17.8. Super Admin & vòng đời tenant

- Tạo tenant (API #21): Super Admin nhập toàn bộ **thông tin đăng ký gói** ở §17.11 (tên, slug, gói, người liên hệ + SĐT + email liên hệ, địa chỉ, nguồn đăng ký, ngày bắt đầu/hết hạn gói nếu có) + email/tên Admin đầu tiên → hệ thống tạo tenant + user Admin (tenantId = tenant mới, `isActive = false` cho tới khi đặt mật khẩu xong) + gửi email mời đặt mật khẩu (link hết hạn 48 giờ, dùng cơ chế email §8 — loại email hệ thống riêng, không tính vào `email_logs` của sự kiện; gửi email mời thất bại thì tenant vẫn được tạo nhưng trạng thái lời mời là `FAILED` và Super Admin phải gửi lại — không được coi là tạo xong). Ghi audit `tenant.create`. Quy tắc trùng lặp: `slug` đã tồn tại → `409 TENANT_SLUG_TAKEN`; `adminEmail` đã là tài khoản ở tenant khác → `409 ADMIN_EMAIL_TAKEN` (một email chỉ thuộc 1 tài khoản, §17.3) — Super Admin phải dùng email khác, không được ghi đè tài khoản cũ.
- Lời mời đặt mật khẩu — trạng thái + gửi lại: mỗi tài khoản Admin đầu tiên có trạng thái lời mời `PENDING` (chưa đặt mật khẩu) / `ACCEPTED` (đã đặt xong, `isActive = true`) / `EXPIRED` (quá 48 giờ chưa đặt) / `FAILED` (gửi email lỗi). Tài khoản `PENDING`/`EXPIRED` không đăng nhập được. Hết hạn thì Super Admin bấm **Gửi lại email mời** (API #21 `POST /api/super/tenants/[id]/resend-invite`) — link mới hết hạn 48 giờ tính từ lúc gửi lại, link cũ vô hiệu ngay. Ghi audit `tenant.invite.resend`.
- Sửa thông tin tenant (API #21 PATCH): Super Admin sửa được tên, người liên hệ, SĐT, email liên hệ, địa chỉ, ghi chú, ngày hết hạn gói. **Không** sửa được `slug` sau khi tenant đã có sự kiện OPEN (§9.1); trước khi có sự kiện OPEN thì sửa được slug, nhưng slug mới phải duy nhất toàn hệ thống và subdomain của sự kiện chưa OPEN đổi theo. Mọi lần sửa ghi audit `tenant.update` kèm trường đổi + giá trị trước/sau.
- Tạm khoá (`status = SUSPENDED`): Super Admin bắt buộc nhập **lý do tạm khoá** (lưu vào `tenants.suspendedReason`, chỉ Super Admin thấy). Form đăng ký của mọi sự kiện thuộc tenant trả trang "Tạm dừng" (không lộ lý do), Admin/BTC/Lễ tân của tenant không đăng nhập được, session hiện hữu bị thu hồi **ngay trong cùng thao tác** (thu hồi qua Supabase Auth Admin API — không chỉ chặn lần đăng nhập sau; session cũ gọi API phải nhận `403 TENANT_SUSPENDED` ngay). Dữ liệu giữ nguyên, Super Admin vẫn xem được tổng quan. Mở lại khôi phục nguyên trạng (session cũ không tự sống lại — user phải đăng nhập lại). Ghi audit `tenant.suspend` / `tenant.activate` kèm lý do.
- Đổi gói: sửa `plan` / `planLimits` / `planExpiresAt` / `allowCustomDomains` / `maxCustomDomainsPerEvent` — hiệu lực ngay; nếu hạn mức mới thấp hơn mức đang dùng, không xoá dữ liệu thừa, chỉ chặn tạo thêm (§17.9). Đổi gói ghi lịch sử (xem ở chi tiết tenant, §10.6). Ghi audit `tenant.plan.change`.
- Giới hạn dữ liệu (sửa theo quyết định "Super Admin toàn quyền" 2026-11-16 — quy tắc cũ "Super Admin chỉ thấy số liệu tổng hợp" **đã bỏ**): Super Admin xem/sửa/xóa sự kiện và đăng ký của mọi tenant **trực tiếp từ console** (§10.8 nhóm 10, API #47), không cần tài khoản trong tenant đó, không cần break-glass cho việc này. Break-glass (§10.8 nhóm 9) là ngoại lệ **duy nhất** được phép thao tác thay tenant cho những việc console chưa có sẵn (ví dụ gửi email với tư cách tenant) — bắt buộc nhập lý do, tối đa 30 phút, gắn cờ audit, tự gửi email báo Admin tenant. Hệ thống **không** có chế độ đăng nhập thay (impersonation) tự do ngoài break-glass ở Phase 1.
- **Pháp lý khi Super Admin xem dữ liệu khách của tenant (Luật Bảo vệ DLCN 91/2025):** Super Admin xem SĐT/Email của người đăng ký thuộc tenant khác là xử lý dữ liệu cá nhân thay tenant đó. Bắt buộc phải có **2 lớp ghi nhận** trước khi mở tính năng này cho tenant: (1) hợp đồng/thỏa thuận với tenant (tenant trong PI Group: ghi vào hồ sơ đăng ký gói + `tenants.notes`; tenant là doanh nghiệp ngoài: điều khoản xử lý dữ liệu trong hợp đồng, nêu rõ chủ nền tảng được truy cập dữ liệu đăng ký để vận hành/hỗ trợ và mọi lần truy cập đều ghi audit); (2) văn bản đồng ý trên form đăng ký (§25.9) nêu rõ dữ liệu được xử lý bởi ban tổ chức sự kiện và bởi đơn vị vận hành nền tảng. Pháp chế duyệt 2 lớp này trước khi mở sự kiện đầu tiên (F.7); AI/dev không tự soạn văn bản pháp lý cuối cùng.

### 17.9. Gói & hạn mức (kiểm tra ở server, không thu tiền trong hệ thống)

Hạn mức mặc định theo `tenants.plan` — Super Admin ghi đè từng tenant bằng `planLimits`. Đây là giá trị mặc định tạm dùng (§16 câu 10), không phải bảng giá bán.

| Hạn mức | INTERNAL | STANDARD | PREMIUM | CUSTOM |
|---|:---:|:---:|:---:|:---:|
| Sự kiện đồng thời ở trạng thái OPEN | Không giới hạn | 5 | 20 | Theo `planLimits` |
| Đăng ký / sự kiện | Không giới hạn | 2.000 | 10.000 | Theo `planLimits` |
| Custom domain / sự kiện | 1 | 0 | 2 | Theo `planLimits` |
| Tài khoản nội bộ / tenant | Không giới hạn | 10 | 50 | Theo `planLimits` |

- Kiểm tra hạn mức tại thời điểm tạo tài nguyên ở **server** (tạo sự kiện → đếm sự kiện OPEN; thêm domain → đếm domain chưa DISABLED của sự kiện; tạo user → đếm user active). Vượt hạn mức trả `422` với mã lỗi: `PLAN_EVENT_LIMIT`, `PLAN_DOMAIN_LIMIT`, `PLAN_USER_LIMIT`; riêng đăng ký vượt hạn mức/sự kiện thì hành xử như hết sức chứa ở §6.6 (dùng `capacity` hiệu dụng nhỏ hơn giữa `events.capacity` và hạn mức gói).
- Subdomain không tính vào hạn mức custom domain.
- Hệ thống chỉ **chặn tạo thêm + hiển thị mức sử dụng** ở Admin tenant và Super Admin console. Không có thanh toán, hoá đơn, gia hạn tự động trong Phase 1 (§2.2).

### 17.10. Thứ tự làm & rủi ro vận hành cần nói rõ cho người dùng

Thứ tự bắt buộc: §14 bước 9 (Nấc 1) chạy ổn định và qua checklist cách ly tenant **trước** bước 10 (Nấc 2). Không mở custom domain cho tenant bên ngoài khi test chéo tenant (§12.6) chưa đạt.

Rủi ro phải hiển thị thành văn bản trong Admin (tab Domain) và tài liệu bàn giao, không chôn trong spec:

1. **DNS nằm ngoài tầm kiểm soát:** chủ domain trỏ sai/chậm là sự kiện không có domain riêng đúng hẹn. Khuyến nghị vận hành: thêm custom domain trước ngày sự kiện ít nhất 3 ngày làm việc; ngày sự kiện luôn giữ link subdomain làm phương án dự phòng trong mọi ấn phẩm.
2. **SSL phụ thuộc provider:** nếu provider lỗi cấp chứng chỉ, domain ở `SSL_PENDING`/`FAILED` và không phục vụ traffic — hệ thống không có phương án SSL dự phòng khác ngoài quay về subdomain/domain chính.
3. **Đổi primary không thu hồi được ấn phẩm đã in:** QR/link đã in theo domain cũ vẫn phải mở được (§17.6) — vì vậy không gỡ hẳn domain cũ của một sự kiện đã OPEN cho tới khi sự kiện kết thúc + archived.

### 17.11. Thông tin đăng ký gói của tenant (“user đăng ký gói”)

> **Định nghĩa — tránh nhầm lẫn:** “Đăng ký gói” ở đây là **hồ sơ gói của 1 tenant** (tenant dùng gói nào, ai là người liên hệ, gói từ ngày nào tới ngày nào), **không** phải form đăng ký tham dự sự kiện của sale/khách (§6) và **không** phải đăng ký tài khoản người dùng (`users`). Phase 1 **không** có form tự đăng ký gói cho khách (khách không tự tạo tenant trên web); mọi tenant đều do Super Admin tạo tay sau khi thoả thuận ngoài hệ thống (vì Phase 1 không có billing — §2.2). Tự đăng ký gói + dùng thử là Phase 2, không làm ở đây.

**Trường thông tin đăng ký gói — bắt buộc khi tạo tenant (API #21, lưu ở bảng `tenants` §9.1):**

| Nhóm | Trường | Bắt buộc | Ghi chú |
|---|---|---|---|
| Tổ chức | `name` (2–150 ký tự), `slug` (kebab-case, duy nhất toàn hệ thống) | Có | `slug` không đổi sau khi tenant đã có sự kiện OPEN (§9.1) |
| Người liên hệ | `contactName`, `contactPhone` (`0xxxxxxxxx`), `contactEmail` | Có | Người đăng ký gói / phụ trách vận hành. Khác với Admin đầu tiên (tài khoản đăng nhập) — hai vai trò có thể là 1 người nhưng lưu riêng 2 chỗ, không được gộp thành 1 trường |
| Tài khoản Admin đầu tiên | `adminName`, `adminEmail` (lưu ở bảng `users`, §9.1) | Có | `adminEmail` duy nhất toàn hệ thống — đã thuộc tenant khác thì `409 ADMIN_EMAIL_TAKEN` (§17.8) |
| Gói | `plan` (`INTERNAL`/`STANDARD`/`PREMIUM`/`CUSTOM`), `planLimits` (ghi đè 4 hạn mức §17.9), `planStartedAt`, `planExpiresAt` | Có (trừ ngày) | `planExpiresAt` NULL = không có ngày hết hạn. Hết hạn **không** tự khoá tenant — chỉ hiện cảnh báo ở console trước 30/7/1 ngày, Super Admin chủ động tạm khoá (§17.8) |
| Tổ chức (tuỳ chọn) | `address`, `notes` (nội bộ, chỉ Super Admin thấy) | Không | |
| Nguồn + theo dõi | `registrationSource = MANUAL` (Phase 1), `createdBy` (Super Admin tạo), `createdAt` | Hệ thống tự ghi | Tự đăng ký (`SELF`) và dùng thử (`TRIAL`) là giá trị để dành cho Phase 2 — Phase 1 không được ghi 2 giá trị này |
| Custom domain | `allowCustomDomains` (mặc định `true`), `maxCustomDomainsPerEvent` (NULL = theo gói) | Mặc định hệ thống | Super Admin đổi được theo từng tenant (§10.6, §17.8); tắt thì tenant đó không thêm được custom domain mới |

**Logic bắt buộc (không được làm sai):**

1. Tạo tenant và tạo Admin đầu tiên là **1 transaction**: tenant tạo xong mà gửi email mời thất bại thì trạng thái lời mời là `FAILED` (không được báo “tạo xong” khi email chưa gửi — đây là Chặn ★ #1 trong nghiệm thu 2026-11-15), Super Admin phải gửi lại (§17.8). Tài khoản Admin chưa đặt mật khẩu (`PENDING`/`EXPIRED`) thì `isActive = false`, không đăng nhập được.
2. **Không có “đăng ký gói” nào mà không có người liên hệ:** thiếu `contactPhone` hoặc `contactEmail` thì API #21 trả `422 VALIDATION_ERROR` — không được tạo tenant chỉ có tên + email Admin rồi bổ sung sau, vì khi đó Super Admin mất kênh liên hệ khi tenant gặp sự cố (domain hết hạn, bị khoá).
3. **Người liên hệ ≠ Admin đầu tiên về dữ liệu:** đổi Admin đầu tiên (đổi email đăng nhập) không đổi `contactEmail`, và ngược lại. Hai kênh liên hệ này phục vụ 2 việc khác nhau: `contactEmail` nhận thông báo vận hành (domain, hết hạn gói, tạm khoá), `adminEmail` chỉ để đăng nhập.
4. **Hết hạn gói không xoá/khoá dữ liệu:** quá `planExpiresAt` thì tenant vẫn `ACTIVE`, form vẫn chạy, chỉ hiện cảnh báo; chỉ Super Admin tạm khoá mới dừng được tenant (§17.8). Không được code tự động khoá tenant khi hết hạn ở Phase 1.
5. **Lịch sử gói không được mất:** mỗi lần đổi `plan`/`planLimits`/`planExpiresAt` đều ghi `audit_logs` (`tenant.plan.change`) và hiện ở chi tiết tenant (§10.6) — không ghi đè lặng lẽ.
6. **Super Admin xem được toàn bộ thông tin đăng ký gói** (đây là dữ liệu vận hành) **và toàn bộ dữ liệu sự kiện/đăng ký của tenant** (§10.8 nhóm 10, quyết định 2026-11-16) — ranh giới cũ "thông tin tenant thì xem được, thông tin khách của tenant thì không" **đã bỏ**. Mọi lần Super Admin xem/sửa/xóa dữ liệu khách đều ghi audit; việc xử lý dữ liệu khách thay tenant phải được ghi trong hợp đồng/thỏa thuận với tenant và trong văn bản đồng ý trên form (§25.9, §17.8) theo Luật Bảo vệ DLCN 91/2025.

---

## 18. Nguyên tắc UX cho người mua SaaS — hệ thống tự lo kỹ thuật, người mua chỉ quyết định nội dung

> Mục này là **nguồn sự thật cho mọi giao diện dành cho người mua** (Admin của tenant, Wizard, Dashboard, tab Tên miền riêng, Tích hợp Email ở mức người mua, trang lễ tân). Nếu mockup, wireframe hay thói quen đặt tên ở các mục trước mâu thuẫn với mục này về cách trình bày cho người mua, mục này thắng về trình bày; nghiệp vụ, bảo mật và API vẫn theo §6–§17.
>
> Người mua trong mục này là người tổ chức sự kiện không rành kỹ thuật (§1). Câu hỏi kiểm tra cho mọi màn hình người mua: “Người này có tự làm xong việc mà không cần gọi IT và không cần hiểu hệ thống hoạt động thế nào không?” — trả lời “không” là màn hình chưa đạt, dù tính năng chạy đúng.

### 18.1. Nguyên tắc gốc

Người mua không mua công nghệ. Họ mua 1 link đăng ký đẹp gửi được cho sale, 1 thiệp có QR, và tới ngày sự kiện quét là xong. Vì vậy:

- Người mua chỉ làm 3 việc: đặt tên và thông tin sự kiện, chọn trường đăng ký và nội dung thiệp/email, bấm mở đăng ký.
- Mọi việc còn lại — địa chỉ link, bảo mật kết nối, mã vé, QR, tạo thiệp, gửi và nhắc email, kiểm tra tên miền, dự phòng khi có lỗi — hệ thống tự làm và tự chịu trách nhiệm thông báo bằng ngôn ngữ người dùng.
- Kỹ thuật chỉ được lộ ra ở đúng 3 chỗ: dùng tên miền riêng cho sự kiện (§18.6), gửi email từ tên miền riêng (§10.5, §18.6), và nhúng form vào trang web có sẵn của khách (§26.7). Ngay cả ở 3 chỗ đó, người mua cũng không nhập thông số kỹ thuật — họ chỉ copy nội dung hệ thống soạn sẵn gửi cho IT, hoặc tự dán vào trang của mình.
- Không màn hình người mua nào được chặn cả sự kiện vì 1 phần kỹ thuật chưa xong. Phần chưa xong luôn có đường mặc định đang chạy thay thế (§18.11).

### 18.2. Quy tắc 1 — Giao diện người mua không dùng từ kỹ thuật

Trong mọi chữ hiển thị cho người mua (nhãn, nút, tiêu đề, thông báo, email hướng dẫn trong Admin), **cấm** dùng các từ sau và mọi từ đồng dạng: tên gọi nội bộ cho tổ chức/thuê bao, cơ chế khoá hàng dữ liệu, chữ ký số của vé, kênh sự kiện máy chủ đẩy, điểm cuối API, máy chủ gửi thư và cổng của nó, khoá kết nối dịch vụ, tên các loại bản ghi tên miền, thời gian lan truyền tên miền, chứng chỉ và tên viết tắt của nó.

Bảng dịch bắt buộc — cột trái chỉ dùng trong spec, code, log và màn hình kỹ thuật; cột phải là chữ duy nhất được hiện cho người mua:

| Trong hệ thống / spec | Hiện cho người mua |
|---|---|
| Sự kiện / Đăng ký / Thiệp mời / Lễ tân / Màn hình chào | Giữ nguyên — đây là từ của người mua |
| Custom domain | Tên miền riêng |
| Subdomain của sự kiện | Link mặc định của sự kiện |
| SSL / chứng chỉ | (không hiện — hệ thống tự lo; khi cần nhắc: “kết nối an toàn”) |
| SPF / DKIM / DMARC | Xác thực tên miền gửi email |
| SMTP / ESP / API key | (không hiện ở mức người mua) |
| Màn hình chào / LCD / LCD token *(cập nhật đồng bộ 2026-11-19)* | Màn chào sự kiện / Mã mở màn hình chào *(chỉ dùng `"LCD"` trong tài liệu kỹ thuật, tên biến, đường dẫn nội bộ `/lcd/[eventId]`; mọi chữ công khai và giao diện người mua dùng `"màn chào sự kiện"`)* |
| registrationMode = OPEN | Ai có link cũng đăng ký được, có vé ngay (chữ trên màn hình cấu hình cách đăng ký) |
| registrationMode = APPROVAL / chờ duyệt | Phải duyệt mới có vé (chữ trên màn hình cấu hình cách đăng ký) |
| registrationMode = INVITE_ONLY | Chỉ khách trong danh sách mời, phải duyệt mới có vé (chữ trên màn hình cấu hình cách đăng ký) |
| Địa chỉ nhận dữ liệu đẩy ra / chữ ký HMAC của bản đẩy | Nơi nhận dữ liệu đăng ký (ô “Dán địa chỉ nhận” + nút “Gửi thử”); chữ ký không hiện |
| Bản nhúng / khung nhúng / danh sách địa chỉ gốc được phép | Nhúng form vào trang web khác / Các trang được phép nhúng (Admin chỉ gõ tên miền, ví dụ `skyzen.vn`); cơ chế bảo vệ khung và kênh báo về trang của khách không hiện cho người mua — xem §26.7 |
| HMAC / chữ ký vé | (không hiện) |
| Tenant / RLS / Host header / endpoint / webhook | (không hiện ở bất kỳ đâu cho người mua) |

Tên sự kiện, tên tab và tên nút trong Admin người mua chỉ dùng nhóm từ: Sự kiện, Đăng ký, Thiệp mời, Lễ tân, Màn hình chào, Tên miền riêng, Email. Đặt tên khác phải được duyệt như thay đổi spec.

### 18.3. Quy tắc 2 — Mặc định hệ thống tự làm hết

Bảng này chốt ranh giới đã nêu ở §16 câu 13. Cột “Hệ thống tự làm” không được biến thành câu hỏi, biểu mẫu hay bước bắt buộc cho người mua ở bất kỳ thời điểm nào:

| Hệ thống tự làm (người mua không thấy, không chọn) | Người mua chỉ quyết định |
|---|---|
| Tạo link mặc định cho sự kiện ngay khi tạo sự kiện (§17.4) | Tên sự kiện, ngày giờ, địa điểm |
| Xin và gia hạn kết nối an toàn cho mọi link | Tải logo / ảnh bìa lên |
| Sinh mã vé, tạo QR, render thiệp, gắn QR vào thiệp (§7, §8) | Trường đăng ký nào bật / bắt buộc (§6.1) |
| Gửi email thiệp, gửi nhắc lịch theo lệnh Admin, ghi trạng thái gửi | Chữ trên mẫu thiệp và mẫu email (sửa trực tiếp trên bản xem trước) |
| Render thiệp theo mẫu đã chọn, đính kèm file thiệp + ảnh xem trước vào email (§19.1, §19.2) | Chọn mẫu thiệp cho sự kiện, logo/màu/font của brand và ghi đè riêng của sự kiện (§19.2, §19.3) |
| Dựng landing từ nội dung đã nhập, tự sinh thẻ chia sẻ và đếm ngược (§19.4) | Chữ, ảnh, agenda, địa điểm và liên hệ trên landing (soạn bằng form, không viết code) |
| Kiểm tra tên miền riêng và xác thực email định kỳ, tự thử lại | Có dùng tên miền riêng hay không, và tên miền nào |
| Dự phòng về link/email mặc định khi phần riêng chưa xong (§18.11) | Bấm mở đăng ký, bấm xuất Excel |

Hệ quả triển khai: luồng đăng ký tài khoản người mua, luồng tạo sự kiện và luồng mở đăng ký **không có bước nào** hỏi tên miền, dịch vụ gửi email, máy chủ, cổng hay khoá kết nối. Gặp các trường đó trong luồng người mua là lỗi nghiệm thu (§15 — UX).

### 18.4. Quy tắc 3 — Vào dùng được trong 5 phút, sự kiện mẫu có sẵn

- **Phase 1 không có tự đăng ký tài khoản:** tài khoản người mua (Admin đầu tiên của tenant) do **Super Admin tạo tay + gửi email mời đặt mật khẩu** (§17.8, §17.11 — 48 giờ) sau thỏa thuận ngoài hệ thống; không có form tự đăng ký tài khoản người mua trên web, không có trang `/signup`. Người mua nhận email mời → đặt mật khẩu → đăng nhập lần đầu là vào được ngay, không chờ duyệt thủ công, không cần IT tạo tài khoản giúp mới vào được hệ thống. **Tự đăng ký bằng email + dùng thử là Phase 2** (khi có trang bán SaaS + billing) — bản cũ ghi "Đăng ký tài khoản người mua chỉ bằng email" là sai ở Phase 1, đã sửa theo §17.11. Việc thu tiền nằm ngoài hệ thống (§2.2) và không được đưa vào luồng bắt đầu sử dụng.
- Ngay sau lần đăng nhập đầu tiên, hệ thống đã có sẵn 1 **sự kiện mẫu** đầy đủ: form đăng ký chạy được, thiệp xem được, QR quét thử được, màn hình chào mở được. Sự kiện mẫu ghi rõ là mẫu, không tính vào hạn mức gói (§17.9) và không lẫn vào số liệu thật.
- Người mua đổi tên, ngày, địa điểm và logo của bản sao sự kiện mẫu là có sự kiện thật đầu tiên. Mục tiêu đo được: từ lúc đăng ký tới lúc mở được form mẫu không quá 5 phút (§15 — UX).
- Không hiện màn hình trống buộc người mua “hãy cấu hình trước”. Mọi màn hình lần đầu đều có sẵn nội dung mặc định đang dùng được.

### 18.5. Quy tắc 4 — Hiện dần theo mức cần thiết

- Mặc định chỉ hiện việc người mua đang làm và lựa chọn ở mức nội dung. Mọi tuỳ chọn kỹ thuật nằm trong khu vực thu gọn ghi rõ “Chỉ dành cho người phụ trách kỹ thuật”, đóng mặc định.
- Thu gọn không phải là xoá: người phụ trách kỹ thuật của tenant vẫn mở ra được đầy đủ cấu hình ở §10.5 và chi tiết ở §17.7, với đúng quyền §11. Người mua thường không bị dẫn vào khu vực đó bởi bất kỳ luồng bắt buộc nào.
- Thêm trường đăng ký làm bằng nút “+ Thêm trường” và chọn loại trường bằng tên thường (Chữ / Lựa chọn / Số / Số điện thoại / Đoạn văn), không kéo-thả phức tạp và không hiện tên kiểu dữ liệu. Trường mặc định Họ tên / SĐT / Email / Sàn đã có sẵn và khoá theo §10.4.
- Sửa mẫu thiệp và mẫu email bằng cách sửa chữ trực tiếp trên bản xem trước đặt cạnh vùng sửa. Không sửa mã mẫu, không hiện danh sách biến như cú pháp lập trình cho người mua — biến hiển thị dạng nhãn thường, ví dụ “Tên khách”, “Tên sự kiện”, “Mã vé”.
- Chọn mẫu thiệp (§19.2) làm bằng lưới ảnh xem trước + nút chọn, không hiện tên khoá kỹ thuật của mẫu. Soạn landing page (§19.4) làm bằng form nhập chữ / tải ảnh / danh sách agenda thêm-xoá được, xem trước landing ngay bên cạnh — không sửa trang bằng mã, không hiện cấu trúc dữ liệu landing cho người mua.

### 18.6. Quy tắc 5 — Kỹ thuật chỉ xuất hiện dạng copy-paste gửi IT

Đúng 3 màn hình được phép chứa nội dung kỹ thuật, và ở cả 3 màn hình nội dung đó chỉ là khối copy sẵn, không phải biểu mẫu nhập liệu:

1. **Tên miền riêng** (tab Tên miền riêng, §17.7): sau khi người mua nhập tên miền muốn dùng, hệ thống hiện đúng 1 khối: tiêu đề “Muốn dùng tên miền riêng này thay cho link mặc định?”, bước 1 ghi “Copy 2 dòng này gửi cho IT / bên quản lý tên miền”, 2 dòng giá trị mỗi dòng có nút copy riêng, bước 2 ghi “Hệ thống sẽ tự kiểm tra mỗi 30 giây, khi nào xong sẽ báo Đã sẵn sàng”, bước 3 ghi “Nếu chưa xong, link mặc định vẫn chạy bình thường, sự kiện không bị chặn”. Người mua không gõ, không chọn và không sửa bất kỳ giá trị nào trong 2 dòng đó.
2. **Gửi email từ tên miền riêng** (Tích hợp Email, §10.5): cùng mẫu — “Copy 3 dòng này gửi cho IT / bên quản lý tên miền”, hệ thống tự kiểm tra và báo trạng thái, email vẫn gửi được từ địa chỉ mặc định trong lúc chờ.
3. **Nhúng form vào trang web khác** (mục nhúng trong trang chi tiết sự kiện, §26.7): hệ thống hiện 2 khối copy sẵn — đoạn mã nhúng khung và đoạn mã 1 dòng — kèm câu thường “Dán một trong hai đoạn mã này vào trang của bạn, form sẽ hiện ngay trên trang đó”. Người mua chỉ gõ tên miền của các trang được phép nhúng; địa chỉ khung, cách co giãn chiều cao và cách báo về trang của khách là việc hệ thống tự làm, không hiện thành trường phải nhập.

Ở 2 chỗ đầu: hệ thống tự kiểm tra lại mỗi 30 giây trong lúc người mua đang ở màn hình đó (việc kiểm tra nền dài hạn vẫn theo §17.5), không bắt người mua bấm kiểm tra lại liên tục; nút “Kiểm tra lại ngay” chỉ là tuỳ chọn phụ. Khi đạt, hệ thống tự hoàn tất phần còn lại (kích hoạt tên miền, chuyển link chính khi người mua đã chọn, đánh dấu email đã xác thực) và thông báo — người mua không làm thêm bước kỹ thuật nào sau khi IT báo đã copy xong. Ở chỗ thứ ba không có bước kiểm tra chờ nào: dán đoạn mã xong là form hiện trên trang của khách, với điều kiện sự kiện đã bật nhúng và trang đó đã nằm trong danh sách được phép (§26).

### 18.7. Quy tắc 6 — Trạng thái kỹ thuật phải dịch sang việc của người dùng

Người mua không bao giờ nhìn thấy mã trạng thái nội bộ. Mọi trạng thái ở §17.5 và trạng thái xác thực email ở §10.5 phải qua bảng dịch này trước khi hiển thị:

| Trạng thái nội bộ | Hiện cho người mua | Kèm theo |
|---|---|---|
| Chưa thêm / chưa bắt đầu | Chưa dùng tên miền riêng | Link mặc định đang được dùng |
| Đang chờ phía tên miền cập nhật | Đang chờ tên miền cập nhật | “Thường mất 15 phút tới 24 giờ, hệ thống đang tự kiểm tra” |
| Đã kiểm tra xong phần sở hữu, đang hoàn tất bảo mật | Sắp sẵn sàng | “Bạn chưa cần làm gì thêm” |
| Đang hoạt động | Đã sẵn sàng | Link / email đang dùng tên miền này |
| Có lỗi ở phía tên miền | Tên miền chưa trỏ về hệ thống | “Đang dùng link mặc định, bạn vẫn gửi link này cho sale được” + khối copy-paste để gửi lại IT |
| Tên miền gửi email chưa xác thực | Email đang gửi từ địa chỉ mặc định | “Vẫn gửi được bình thường, xác thực xong hệ thống sẽ tự chuyển” |
| Tên miền gửi email đã xác thực | Email đã sẵn sàng, hạn chế vào thư rác | (không cần hành động) |

Quy tắc chung cho mọi trạng thái: mỗi trạng thái chỉ trả lời 3 điều — đang thế nào, người mua có phải làm gì không, và việc chính (đăng ký / gửi email / sự kiện) có đang chạy bình thường không. Trạng thái không trả lời được 3 điều đó là chưa đạt.

### 18.8. Quy tắc 7 — “Chạy thử 1 lượt” thay cho test kỹ thuật

- Wizard bước 5 (§10.3) chỉ có 1 nút **“Chạy thử 1 lượt”** cho người mua. Không hiện danh sách test, không dùng chữ test/kiểm tra kỹ thuật trong nhãn nút, không bắt người mua tự đăng ký thử bằng tay, tự gửi email thử cho chính mình, hay tự mở trang lễ tân quét thử.
- Bấm nút: hệ thống tự làm trọn 1 lượt như 1 sale thật — đăng ký thử, tạo thiệp, gửi email thử tới email của chính người đang thao tác, quét thử mã đó, hiện thử màn hình chào — bằng dữ liệu thử tự dọn sau khi xong (§10.3).
- **Dữ liệu đăng ký thử phải sinh từ chính cấu hình form của sự kiện (quy tắc bắt buộc — vá lỗi Chặn ★ #3, nghiệm thu 2026-11-15):** dry-run không được dùng dữ liệu mẫu cố định. Trước khi đăng ký thử, hệ thống đọc `formConfig` + `customFields` của chính sự kiện đó và sinh giá trị mẫu hợp lệ cho **mọi trường bắt buộc**: text → chuỗi mẫu, number → số mẫu trong khoảng cho phép, select → lựa chọn đầu tiên, phone → SĐT đúng định dạng `0xxxxxxxxx`, email → email của Admin đang thao tác; chọn Sàn đầu tiên đang active, loại người tham dự đầu tiên được phép tự chọn, khung giờ đầu tiên khi bật khung giờ; tick ô đồng ý (§25.9). Nếu sự kiện ở chế độ `APPROVAL`/`INVITE_ONLY` thì dry-run đăng ký thử bằng tài khoản test có trong danh sách mời (tự tạo + tự xoá) hoặc mô phỏng đúng nhánh duyệt — không được để dry-run lỗi chỉ vì chế độ đăng ký của sự kiện. Dry-run lỗi ở bước đăng ký thì báo rõ **tên trường thiếu/không hợp lệ** (lấy từ `error.fields` của API #2) thay vì câu chung "Thông tin đăng ký chưa hợp lệ" — xem §18.11.
- Kết quả chỉ có 2 dạng: thành công thì hiện “Đã sẵn sàng mở đăng ký” và mở khoá nút “Mở đăng ký”; chưa thành công thì hiện 1 câu lỗi dễ hiểu theo §18.11, nói rõ phần nào chưa được, hệ thống đã tự sửa/thử lại những gì, và việc duy nhất còn lại (nếu có) thuộc về ai. Chi tiết từng kiểm tra nằm ở mục thu gọn kỹ thuật, không hiện mặc định.
- Chạy thử lại không giới hạn số lần và không để lại đăng ký thử trong số liệu thật.
- **Lỗi do chính dữ liệu thử sai thì không được đổ cho cấu hình của người dùng (vá lỗi gặp thực tế 2026-11-16):** nếu bước 1 lỗi vì dry-run tự chọn loại người không được phép tự chọn (`ATTENDEE_TYPE_NOT_SELECTABLE` — ví dụ VIP/Nhân sự) hoặc vì dry-run không sinh đủ trường bắt buộc, thông báo phải nói rõ lỗi nằm ở **bản chạy thử**, không phải ở sự kiện của người dùng, và **không được** hiện nút "Sửa trường đăng ký" hay câu "kiểm tra lại cấu hình trường đăng ký / thời hạn sự kiện" — vì sửa trường đăng ký không sửa được lỗi này, chỉ làm người dùng sửa sai chỗ. Câu lỗi đúng dạng: "Chạy thử dùng loại người 'VIP' không được tự chọn nên dừng ở bước 1 — đây là lỗi của bản chạy thử, sự kiện của bạn không sai gì."
- **Luồng và thông báo lỗi chạy thử — sửa cho hợp lý, ai đọc cũng hiểu và tự sửa được (bổ sung 2026-11-16):** lỗi chạy thử phải tuân 3 luật. **Luật 1 — trạng thái từng bước phải nói đúng sự thật:** mỗi bước trong 4 bước chỉ có 1 trong 4 trạng thái: "Đang chạy" (đang làm), "Đạt" (xong, tick xanh), "Chưa đạt" (bước này lỗi thật, dấu đỏ), "Chưa chạy" (chưa tới lượt, màu xám). Chỉ đúng bước lỗi mới được "Chưa đạt" — cấm hiện 4 dòng đỏ khi chỉ bước 1 lỗi. **Luật 2 — panel lỗi chỉ có 3 phần, theo đúng thứ tự:** (1) 1 câu nói chuyện gì đã xảy ra bằng câu thường, tối đa 2 câu; (2) 1 câu "Bạn cần làm gì" — hoặc nói rõ "Bạn không cần làm gì" nếu lỗi của hệ thống; (3) 1 nút duy nhất đi thẳng tới đúng chỗ sửa, nhãn nút phải nêu rõ đích đến (VD: "Xem trường 'Mã sale'", không được ghi chung chung "Sửa trường đăng ký"). Mã lỗi kỹ thuật (`ATTENDEE_TYPE_NOT_SELECTABLE`, `MISSING_CUSTOM_FIELD`…) chỉ nằm trong mục thu gọn "Chi tiết kỹ thuật", không hiện ở câu chính. **Luật 3 — lỗi của hệ thống thì hệ thống tự lo:** lỗi do dữ liệu thử sai hoặc lỗi server thì hệ thống tự thử lại 1 lần bằng dữ liệu đúng; vẫn lỗi thì báo "đây là lỗi của bản chạy thử" + nút "Chạy thử lại", không đẩy người dùng đi sửa cấu hình. Sửa xong ở màn hình đích thì quay lại đúng màn kiểm tra bước 5, bấm "Chạy thử lại" là chạy lại từ bước 1, không phải làm lại từ đầu.
- **Bảng thông báo lỗi chạy thử — dùng đúng chữ sau, không tự chế chữ khác:**

| # | Tình huống | Câu hiện ra (panel lỗi) | Nút / việc cần làm |
|---|---|---|---|
| 1 | Dry-run tự chọn loại người không được tự chọn (VIP/Nhân sự) | "Chạy thử dừng ở bước 1 vì bản chạy thử tự chọn loại người 'VIP' — loại này không cho khách tự đăng ký. Sự kiện của bạn không sai gì, bạn không cần sửa gì." | [Chạy thử lại bằng loại 'Khách'] — hệ thống tự chạy lại |
| 2 | Thiếu trường bắt buộc (tên trường lấy từ `error.fields`) | "Chạy thử dừng ở bước 1 vì thiếu trường bắt buộc 'Mã sale'." | [Xem trường 'Mã sale'] — mở đúng trường đó ở bước 2 |
| 3 | Chưa có Sàn nào đang hoạt động | "Chạy thử dừng ở bước 1 vì chưa có Sàn nào đang hoạt động. Khách đăng ký phải chọn Sàn nên cần ít nhất 1 Sàn." | [Chọn Sàn] — mở màn danh sách Sàn |
| 4 | Đã hết hạn đăng ký | "Sự kiện đã hết hạn đăng ký (hạn ngày …) nên không đăng ký thử được." | [Đổi hạn đăng ký] — mở bước 1 |
| 5 | Đã hết chỗ | "Sự kiện đã đủ số người (300/300) nên không đăng ký thử được." | [Tăng sức chứa] — mở bước 1 |
| 6 | Tạo vé xong nhưng gửi email thử lỗi (bước 2) | "Tạo vé xong nhưng chưa gửi được email thử. Kiểm tra lại email dùng để gửi thư." | [Mở Tích hợp Email] |
| 7 | Quét vé thử lỗi (bước 3) | "Vé đã tạo xong nhưng quét thử chưa được. Đây là lỗi hệ thống, bạn không cần sửa gì." | [Chạy thử lại] |
| 8 | Màn chào mở chậm hơn 2 giây (bước 4) | "Màn chào mở chậm hơn 2 giây (… giây). Đây là lỗi hệ thống, bạn không cần sửa gì." | [Chạy thử lại] |

### 18.9. Quy tắc 8 — Một màn hình một việc; lễ tân không phải học lại

- Mỗi màn hình người mua chỉ có 1 việc chính và 1 hành động chính nổi bật. Wizard giữ đúng 5 bước §10.3, mỗi bước 1 việc; không gộp cấu hình email, tên miền và lễ tân vào cùng 1 màn hình.
- Trang lễ tân (§10.1): mở lên là quét được ngay sau khi đăng nhập — không qua màn hình chọn cấu hình, không cài thêm ứng dụng. Lễ tân không cần được đào tạo lại mỗi sự kiện: luồng quét, tra tay và xác nhận giữ nguyên giữa các sự kiện.
- Kết quả quét chỉ hiện 1 trong 3 trạng thái bằng màu + chữ lớn, không hiện mã kết quả nội bộ (§7.4 vẫn là mã ở API/log): xanh — “Đã check-in”, vàng — “Đã check-in rồi” kèm giờ lần đầu, đỏ — “Mã không hợp lệ” (gồm cả hết hạn / vé sự kiện khác ở giao diện lễ tân; lý do chi tiết chỉ ở mục tra cứu của BTC/Admin). Màn hình chào (§10.2) tự chạy, không ai phải bấm chuyển.
- Mọi chữ trên trang lễ tân và màn hình chào dùng câu ngắn, chữ lớn, đọc được ở khoảng cách quầy; không hiện thông báo lỗi kỹ thuật ở 2 màn hình này (§18.11).

### 18.10. Quy tắc 9 — Sau sự kiện: 3 số và 1 nút xuất

- Dashboard (§10.4) mở ra hiện ngay 3 số lớn: Đã đăng ký / Đã đến / Chưa đến. Mọi biểu đồ, phễu và chỉ số email nằm bên dưới hoặc ở tab chi tiết, không đẩy 3 số này xuống.
- Nút **“Xuất Excel”** bấm 1 lần là tải file (§10.4). Không hỏi chọn cột, chọn sheet, chọn định dạng. Muốn tuỳ biến cột là việc của bản xuất nâng cao trong mục thu gọn, không phải luồng mặc định.
- Không yêu cầu người mua hiểu cách số liệu được tính: cạnh 3 số có 1 dòng ghi thời điểm cập nhật gần nhất bằng giờ thường, ví dụ “Cập nhật lúc 09:41”.

### 18.11. Quy tắc 10 — Lỗi nói bằng hậu quả và đường thoát, không nói bằng mã lỗi

- Thông báo lỗi cho người mua, sale và lễ tân không chứa mã lỗi, mã trạng thái, tên trường dữ liệu hay tên dịch vụ bên ngoài. Mẫu câu bắt buộc: chuyện gì vừa xảy ra (bằng việc của người dùng) + việc chính có bị ảnh hưởng không + hệ thống đã tự làm gì + việc duy nhất người đọc cần làm (nếu có).
- Ví dụ đạt: “Tên miền riêng chưa trỏ về, đang dùng link mặc định, bạn vẫn gửi link này cho sale được.” Ví dụ không đạt: mọi thông báo chứa mã trạng thái nội bộ, tên bản ghi, hoặc câu “đã xảy ra lỗi” đứng một mình.
- Dự phòng là một phần của thông báo lỗi, không phải tính năng riêng: tên miền riêng lỗi → tự dùng link mặc định; email từ tên miền riêng chưa sẵn sàng → tự gửi từ địa chỉ mặc định (§17.6); mất mạng ở quầy → hướng dẫn tra tay / ghi nhận bổ sung theo §4.3 bằng câu thường. Sự kiện không bị khoá, không huỷ và không mất đăng ký vì các lỗi này.
- Mã lỗi đầy đủ vẫn ghi ở log và audit (§9.3, §12) cho người vận hành kỹ thuật — chỉ không hiển thị cho người mua.

### 18.12. Quy tắc 11 — Cấu hình rủi ro cao: xem trước rồi mới áp dụng, có hoàn tác

Áp dụng cho: đổi mẫu thiệp / mẫu email đang dùng cho sự kiện đã mở đăng ký, đổi branding cấp tenant hoặc ghi đè brand của sự kiện (§19.3), đổi nội dung landing đang công khai (§19.4), đổi trường đăng ký, đặt tên miền riêng làm link chính, gỡ tên miền, và mọi thay đổi ở khu vực kỹ thuật §18.5.

- Trước khi áp dụng, hệ thống hiện bản xem trước đúng như sale / người nhận email sẽ thấy, kèm 1 dòng tóm tắt “Thay đổi này áp dụng cho đăng ký mới từ lúc này” hoặc hậu quả tương đương bằng câu thường.
- Người mua bấm “Áp dụng” mới có hiệu lực; đóng màn hình xem trước là huỷ, không lưu lặng.
- Sau khi áp dụng, hiện nút “Hoàn tác” trong cùng phiên làm việc, khôi phục đúng cấu hình trước đó. Hoàn tác không thu hồi được thiệp/email đã gửi đi thật — câu tóm tắt ở bước xem trước phải nói rõ điều này khi thay đổi liên quan tới thiệp/email.
- Quy tắc này chỉ thêm lớp trình bày và khôi phục cấu hình; nó không cho phép sửa slug, tiền tố mã vé hay vé đã phát — các cấm đó ở §10.3 và §7 giữ nguyên.

### 18.13. Quy tắc 12 — Không hỏi quá nhiều ở bước đầu

- Ba lỗi bị cấm ở luồng bắt đầu và luồng tạo sự kiện: (1) hỏi gói, tên miền, dịch vụ gửi email hoặc bất kỳ thông số kỹ thuật nào trước khi người mua thấy được sự kiện mẫu chạy thật; (2) dùng từ kỹ thuật trong giao diện người mua (trái §18.2); (3) bắt người mua tự thực hiện hoặc tự hiểu các bước kiểm tra kỹ thuật (trái §18.8).
- Thứ tự hỏi bắt buộc: nội dung sự kiện trước, trường và thiệp tiếp theo, mở đăng ký sau cùng. Tên miền riêng và email từ tên miền riêng luôn là việc làm sau khi sự kiện đã mở đăng ký được bằng đường mặc định (§10.3, §17.7).
- Người mua bỏ dở giữa chừng thì bản nháp tự lưu; quay lại là tiếp tục đúng bước đang dở, không phải làm lại từ đầu và không mất nội dung đã nhập.

### 18.14. Quy tắc 13 — UX không làm yếu bảo mật, thứ tự build và nghiệm thu

- §18 chỉ đổi **cách trình bày và ai phải làm việc**; nó không đổi, không nới và không bỏ bất kỳ yêu cầu nào ở §7 (vé, ký số, dùng 1 lần), §12 (bảo mật, XSS, cách ly tenant), §11 (phân quyền kiểm tra ở server) và §9 (API). Ẩn trường kỹ thuật khỏi người mua không có nghĩa là bỏ kiểm tra ở server; gộp test thành 1 nút không có nghĩa là chạy ít kiểm tra hơn (§10.3); dịch trạng thái không có nghĩa là đổi mã trạng thái nội bộ.
- §18 không thêm bước build mới và không đổi thứ tự §14: nó là yêu cầu cắt ngang áp dụng trong các bước đã có (§14). Không hoãn việc tuân §18 thành 1 giai đoạn sau khi ship.
- Mọi mục ★ ở §15 giữ nguyên mức chặn, và nhóm mục UX ở §15 có thêm mục ★ riêng cho nút “Chạy thử 1 lượt”, dự phòng + thông báo dễ hiểu, và việc không lộ trường kỹ thuật ở các khối copy-paste. FAIL ở các mục đó là không nghiệm thu, kể cả khi mọi tính năng kỹ thuật chạy đúng.
- Nếu tuân §18 làm 1 màn hình kỹ thuật (Super Admin, chi tiết kỹ thuật trong tab Tên miền riêng, log) khó dùng hơn cho người vận hành kỹ thuật, giữ nguyên màn hình kỹ thuật đó — §18 chỉ áp dụng cho bề mặt người mua, lễ tân, sale và màn hình chào.

### 18.15. Quy tắc 14 — Hướng dẫn và thông báo khi tạo sự kiện: đơn giản, tối giản, dễ dùng nhất

> Nguyên tắc: người tạo sự kiện không phải đoán — mỗi bước nói rõ làm gì, vì sao, xong chưa; mỗi lỗi nói rõ sửa ở đâu; không có màn hình nào im lặng khi người dùng đang làm dở. Tối giản nghĩa là **ít chữ, ít nút, ít lựa chọn** — không phải ít hướng dẫn.

- **Thanh tiến trình luôn hiện ở đầu Wizard:** "Bước x/5 — <tên bước>" + 5 chấm/vạch (bước đã xong tô màu, bước hiện tại nổi bật, bước chưa tới mờ). Bấm vào bước đã xong thì quay lại được; bấm vào bước chưa tới thì không nhảy (tránh bỏ sót bước bắt buộc).
- **Mỗi bước có đúng 1 dòng hướng dẫn ở đầu, bằng câu thường:** nói bước này làm gì và xong thì được gì. Ví dụ bước 1: "Điền tên, ngày giờ, địa điểm — sale sẽ thấy đúng những thông tin này trên trang đăng ký." Bước 2: "Chọn những thông tin sale phải điền — càng ít trường, sale đăng ký càng nhanh." Không dùng chữ kỹ thuật, không dùng đoạn hướng dẫn dài, không dùng tour hướng dẫn che màn hình (không có coach-mark, không có popup hướng dẫn từng nút — người dùng không phải tắt 5 popup mới làm việc được).
- **Mỗi trường có gợi ý ngay dưới ô nhập (placeholder + 1 dòng nhỏ):** ví dụ ô tên sự kiện gợi ý "VD: Lễ mở bán Picity Sky Park"; ô sức chứa gợi ý "Để trống nếu không giới hạn". Trường bắt buộc đánh dấu * đỏ + chữ "(bắt buộc)" — không bắt người dùng đoán trường nào bắt buộc. Trường nào sai thì ô đó viền đỏ + 1 dòng lỗi ngay dưới ô bằng câu thường ("Ngày kết thúc phải sau ngày bắt đầu"), không báo lỗi chung ở cuối trang, không bắt cuộn lên tìm.
- **Thông báo lưu nháp:** bản nháp tự lưu mỗi khi đổi trường (không có nút "Lưu nháp" riêng). Góc màn hình hiện dòng nhỏ "Đã lưu nháp lúc HH:mm" sau mỗi lần lưu; đang lưu thì hiện "Đang lưu…". Bỏ dở giữa chừng thì lần sau mở lại thấy banner "Bạn đang làm dở sự kiện <tên> — [Tiếp tục từ bước x] [Bỏ bản nháp]".
- **Thông báo khi qua bước:** qua được 1 bước thì hiện 1 dòng xác nhận nhỏ (toast) "Xong bước x — <kết quả>", tự ẩn sau 3 giây. Bước chưa đủ điều kiện qua thì nút "Tiếp tục" bị mờ + 1 dòng nói rõ còn thiếu gì ("Còn thiếu: ít nhất 1 Sàn đang hoạt động") — không cho qua rồi mới báo lỗi.
- **Danh sách "còn thiếu" phải tính đúng thật (rà soát 16/11/2026):** chỉ liệt kê trường thật sự trống/không hợp lệ lúc đó; dấu ✓ ở thanh tiến trình chỉ hiện khi bước đó đã hợp lệ thật. Không được vừa báo thiếu vừa hiện ✓, không được khóa nút "Điền ví dụ sẵn" ở bước đang làm. Mục bị tắt (ví dụ "Chia theo khung giờ" đang TẮT) thì ẩn nội dung bên dưới; mục chỉ áp dụng theo chế độ khác (danh sách mời khi đang "Mở tự do") thì không hiện. Nhãn phải khớp giá trị thật (ghi "Không giới hạn" thì giá trị phải là không giới hạn).
- **Màn "Kiểm tra lại tất cả" ở bước 5 (§10.3):** trước khi mở đăng ký, hệ thống hiện 1 bảng tóm tắt đúng 4 bước trước, mỗi bước 1 thẻ gọn: tiêu đề bước + 3–5 dòng thông tin quan trọng nhất + nút **Sửa** quay về đúng bước đó (không phải làm lại từ đầu). Thẻ nào còn thiếu/thiếu hợp lệ thì viền vàng + dòng "Cần xem lại". Người dùng bấm Sửa → sửa xong → quay lại đúng màn kiểm tra, không mất các bước khác.
- **Thông báo kết quả "Chạy thử 1 lượt" (§18.8, §18.11):** đạt thì hiện "Đã sẵn sàng mở đăng ký" + nút "Mở đăng ký" sáng lên; lỗi thì hiện đúng 1 câu bằng hậu quả + việc cần làm + nút đi thẳng tới chỗ sửa ("Trường 'Mã sale' đang bắt buộc nhưng chưa có lựa chọn — [Sửa trường đăng ký]"). 3 bước sau chưa chạy thì báo "chưa chạy", không báo "chưa đạt" (§10.3).
- **Thông báo sau khi mở đăng ký:** màn thành công chỉ có 3 thứ, theo thứ tự: (1) "Sự kiện đã mở đăng ký" + link đăng ký kèm nút **Sao chép link** và mã QR của link; (2) 2 việc nên làm tiếp, mỗi việc 1 nút: "Gửi link cho sale" (mở ô sao chép/gửi) và "Xem trang đăng ký như sale thấy" (mở landing ở tab mới); (3) 1 dòng nhắc "Nhớ tải danh sách dự phòng trước ngày sự kiện" kèm nút tải. Không hiện thêm bảng số liệu, không hiện thêm nút cấu hình ở màn này.
- **Thông báo khi sự kiện sắp diễn ra (nhắc vận hành, không spam):** 1 ngày trước giờ bắt đầu, Dashboard của sự kiện hiện banner "Ngày mai sự kiện diễn ra — kiểm tra: [ ] đã tải danh sách dự phòng [ ] đã gán đủ lễ tân [ ] link đăng ký đã gửi cho sale" (mỗi mục tick được khi xong, trạng thái lấy từ hệ thống, không bắt tick tay cho mục hệ thống đã biết). Không gửi email nhắc vận hành ở Phase 1 — chỉ banner trong Admin.
- **Không thông báo thừa:** không toast cho việc hệ thống tự làm xong trong nền (render thiệp, đồng bộ), không banner quảng cáo tính năng, không popup hỏi đánh giá. Thông báo chỉ xuất hiện khi người dùng cần biết để làm tiếp hoặc khi có lỗi cần sửa.

### 18.16. Quy tắc 15 — Người không chuyên tự làm được, không cần ai hướng dẫn

> Mục tiêu đo được: người chưa từng dùng hệ thống, không đọc tài liệu, không hỏi ai, vẫn tạo được sự kiện và mở đăng ký trong 15 phút. Hướng dẫn phải **cụ thể tới từng câu chữ** — không được viết chung chung kiểu "điền thông tin sự kiện" rồi để người dùng tự đoán.

- **Câu hướng dẫn từng bước — dùng đúng chữ sau, không tự chế chữ khác** (chữ trong bảng là chữ bắt buộc phải hiện trên màn hình):

| Bước | Dòng hướng dẫn hiện ở đầu bước | Cuối bước hiện dòng "Tiếp theo" |
|---|---|---|
| 1. Thông tin sự kiện | "Điền tên, ngày giờ, địa điểm của sự kiện. Sale sẽ thấy đúng những thông tin này trên trang đăng ký." | "Tiếp theo: chọn những thông tin sale phải điền." |
| 2. Trường đăng ký | "Chọn những thông tin sale phải điền. Càng ít trường, sale đăng ký càng nhanh. Chỉ nên bắt buộc: Họ tên, Số điện thoại." | "Tiếp theo: chọn mẫu thiệp sale sẽ nhận." |
| 3. Mẫu thiệp | "Chọn mẫu thiệp sale sẽ nhận. Bấm vào mẫu để xem trước thiệp thật với tên của bạn." | "Tiếp theo: chọn màn chào và lễ tân." |
| 4. Màn chào + lễ tân | "Chọn ảnh chào và những gì lễ tân thấy khi quét. Chưa chắc thì cứ để mặc định — vẫn chạy tốt." | "Tiếp theo: kiểm tra lại tất cả rồi mở đăng ký." |
| 5. Kiểm tra lại + Mở đăng ký | "Xem lại tất cả 1 lượt rồi bấm Mở đăng ký. Sai chỗ nào bấm Sửa ngay tại đó." | — |

- **Nút "Điền ví dụ sẵn" ở mỗi bước:** bấm 1 lần là bước đó tự điền đầy bằng dữ liệu sự kiện mẫu (bước 1: tên "Lễ mở bán Picity Sky Park", ngày 20/12/2026 08:00–11:00, địa điểm "Sales Gallery Picity Sky Park"; bước 2: chỉ bắt buộc Họ tên + Số điện thoại; bước 3: mẫu mặc định; bước 4: mặc định) — người dùng chỉ việc sửa lại thành của mình, không phải nghĩ từ số 0. Nút này không ghi đè dữ liệu người dùng đã nhập mà không hỏi: nếu bước đã có dữ liệu thì hiện "Bước này đã có dữ liệu — điền ví dụ sẽ thay hết, bạn có chắc không? [Điền ví dụ] [Giữ nguyên]".
- **Gợi ý từng trường — ví dụ bắt buộc (không được để ô trống không gợi ý):** ô tên sự kiện placeholder "VD: Lễ mở bán Picity Sky Park"; ô sức chứa gợi ý "VD: 300. Để trống nếu không giới hạn."; ô mã sale gợi ý "Sale nhập mã này khi đăng ký — dùng để biết khách của sale nào."; ô ngày giờ hiện lịch chọn ngày, không bắt gõ tay định dạng ngày. Trường nào khó hiểu thì có dấu "?" bên cạnh, bấm vào hiện đúng 1 câu giải thích, không mở trang tài liệu.
- **Câu báo lỗi — dùng đúng chữ sau (nói rõ thiếu gì + sửa ở đâu, không nói mã lỗi):** "Chưa điền tên sự kiện — điền tên rồi bấm Tiếp tục." / "Ngày kết thúc phải sau ngày bắt đầu." / "Chưa chọn Sàn nào — chọn ít nhất 1 Sàn đang hoạt động." / "Số điện thoại phải có 10 chữ số." / "Chưa chọn mẫu thiệp — bấm vào 1 mẫu để chọn." / "Chưa chọn khung giờ — chọn ít nhất 1 khung giờ, hoặc tắt chia khung giờ."
- **Câu thông báo thành công — dùng đúng chữ sau:** lưu nháp: "Đã lưu nháp lúc HH:mm"; xong 1 bước: "Xong bước 1 — đã có tên, ngày giờ, địa điểm."; mở đăng ký xong: "Sự kiện đã mở đăng ký — gửi link này cho sale nhé."; sao chép link: "Đã sao chép link đăng ký."
- **Trang "Hướng dẫn nhanh" trong Admin (1 trang, không phải tài liệu ngoài):** menu Admin có mục "Hướng dẫn nhanh" mở 1 trang duy nhất gồm 6 việc theo thứ tự, mỗi việc 1 dòng + nút mở thẳng màn hình đó: (1) Tạo sự kiện mới [Mở Wizard] (2) Xem sự kiện đã mở [Mở danh sách sự kiện] (3) Duyệt đăng ký chờ duyệt [Mở danh sách chờ duyệt] (4) Gửi link cho sale [Mở sự kiện → Sao chép link] (5) Ngày sự kiện: quét QR và xem màn chào [Mở trang lễ tân] (6) Sau sự kiện: xem 3 số và xuất Excel [Mở Dashboard]. Không có mục 7, không link ra tài liệu dài.
- **Nguyên tắc "không cần ai hướng dẫn" là tiêu chí nghiệm thu, không phải khẩu hiệu (§15 ★):** khi nghiệm thu, 1 người chưa từng dùng hệ thống (không phải dev, không đọc spec) làm đúng 1 việc: tạo sự kiện mẫu và mở đăng ký, trong 15 phút, không hỏi ai, không mở tài liệu ngoài. Người test hỏi câu nào, hoặc làm sai/kẹt ở bước nào, thì bước đó FAIL — sửa hướng dẫn trên màn hình, không được giải thích miệng rồi cho qua.

### 18.17. Quy tắc 16 — Menu gọn, tối giản: gọn nhẹ mà vẫn đủ chức năng, không loại bỏ chức năng nào

> Gọn nhẹ nghĩa là **ít mục menu, ít lần bấm, ít chữ trên màn hình** — không phải ít chức năng. Mọi chức năng trong spec đều phải tới được trong tối đa 2 lần bấm (menu chính → menu con/trang, hoặc tìm kiếm → thẳng trang). Chức năng nào sau khi gọn menu mà không tìm được trong bảng đối chiếu §10.9 thì coi như đã bị loại bỏ — FAIL nghiệm thu.

- **Tối đa 5 mục menu chính mỗi bảng điều khiển** (quy tắc 5±2). Mục nào vượt quá thì gom vào menu con hoặc vào trong trang chi tiết, không được thêm mục chính thứ 6. Nhãn menu tối đa 3 từ, không dùng từ kỹ thuật (§18.2). Menu tối đa 2 tầng (chính → con), không có tầng thứ 3.
- **Menu gom theo "việc cần làm", không theo "đối tượng kỹ thuật":** mọi thứ của 1 sự kiện (cấu hình, đăng ký, lễ tân, báo cáo) nằm trong 1 mục "Sự kiện" và 4 tab trong trang chi tiết sự kiện (Tổng quan / Đăng ký / Lễ tân & LCD / Cài đặt) — không tách thành nhiều mục ngang hàng.
- **Tìm kiếm toàn hệ thống (ô tìm kiếm + phím tắt Ctrl+K) ở đầu mọi trang:** gõ tên sự kiện, tên khách, mã vé, tên tenant, tên user → tới thẳng trang đó. Đây là cách gọn menu mà không mất chức năng nào; tìm kiếm phải trả kết quả trong 1 giây và hiện tối đa 8 kết quả, mỗi kết quả 1 dòng (tên + loại + đường dẫn). Tìm theo mã vé/SĐT/email xem §28.2 (API #49).
- **Thanh bên thu gọn được:** mặc định rộng 220px hiện đủ chữ; bấm 1 nút thu lại chỉ còn icon (64px); màn hình nhỏ tự thu gọn; mobile dùng thanh dưới 4 mục + nút "Thêm" mở toàn bộ menu dạng danh sách. Header mọi trang có: ô tìm kiếm, nút "?" mở trang "Hướng dẫn nhanh" (§18.16), chuông thông báo (cảnh báo vận hành), menu avatar (trang cá nhân, đổi mật khẩu, phiên đăng nhập, đăng xuất).
- **Chuông thông báo — bấm vào phải mở được (rà soát 16/11/2026):** bấm chuông mở bảng thả xuống liệt kê từng cảnh báo (dữ liệu cảnh báo theo §28.12, API #58 — cùng nguồn với mục "Cần xử lý ngay" §28.1): mỗi dòng có màu mức độ + câu ngắn + thời gian; bấm vào 1 cảnh báo thì đi thẳng tới đúng chỗ sửa (ví dụ "Jobs lỗi/quá hạn: 10" → Giám sát; "Gói sắp hết hạn" → chi tiết tenant; "Chưa đặt MK từ lời mời" → Tài khoản). Huy hiệu đỏ trên chuông = số cảnh báo chưa đọc; bấm vào 1 cảnh báo thì đánh dấu đã đọc cảnh báo đó; cuối bảng có 2 link: "Đánh dấu đã đọc tất cả" và "Xem tất cả cảnh báo" (mở mục cảnh báo ở Tổng quan). Không còn cảnh báo thì chuông không hiện huy hiệu, bảng ghi "Không có cảnh báo nào". Chuông không được bấm vào mà đứng yên tại chỗ.
- **Số đếm thay trang riêng:** số chờ duyệt, số cảnh báo hiện thành huy hiệu đỏ ngay trên mục menu (ví dụ "Sự kiện ③") — bấm vào là tới danh sách đã lọc sẵn, không cần thêm mục menu "Chờ duyệt" hay "Cảnh báo".
- **Hành động nhanh trên Dashboard:** màn hình Tổng quan có tối đa 3 nút nhanh (Tenant: Tạo sự kiện, Quét QR, Xuất Excel; Super Admin: Tạo tenant, Xem cảnh báo, Mở giám sát) — việc hay làm nhất luôn ở ngay màn hình đầu, không cần vào menu.
- **Giữ nguyên, không đụng tới:** trang lễ tân (quét → 3 trạng thái màu + chữ lớn, chỉ thêm 2 nút nhỏ cuối trang: "Nhập mã vé tay", "Danh sách dự phòng"); màn hình LCD (không menu); form đăng ký công khai (1 trang 1 việc).

> Khi wireframe mâu thuẫn với mục này thì mục này thắng. §19 gồm 3 hệ thống dùng chung một nguyên tắc: **nội dung do người mua quyết định, hình thức do hệ thống dựng từ cấu hình — không có sự kiện nào cần code riêng, mẫu riêng ngoài thư viện, hay file thiệp làm tay.**
>
> Ba phần của §19 liên kết chặt với nhau: branding đã phân giải (§19.3) là đầu vào của cả mẫu thiệp (§19.2) và landing (§19.4); mẫu thiệp quyết định file PNG mà email phải đính kèm (§19.1); landing là nơi sale nhìn thấy branding và đăng ký trước khi nhận thiệp đó.

### 19.1. Email thiệp mời — phần chữ tối giản + file đính kèm thật PNG (cập nhật 2026-11-19)

> **Quyết định chốt 2026-11-19 (GHI ĐÈ quy tắc ảnh inline & nút Xem thiệp cũ):** Theo chốt tối giản của dự án, email `INVITATION` (và test email Wizard bước 3) chỉ gồm **2 thành phần**: (1) bảng thông tin sự kiện chi tiết trong thân email + hướng dẫn check-in, và (2) **1 file thiệp PNG đính kèm thật** (`Thiep-moi-<ticketCode>.png`). **Không** nhúng ảnh xem trước inline (`cid:invitation-preview`) và **không** hiển thị nút/link `"Xem thiệp mời"` trong thân email `INVITATION`. (`DECISIONS-LOG.md` mục 7/18).

Đây là quy tắc chốt cho §8.3/§8.4, nhắc lại ở đây để không ai triển khai email chỉ-có-link:

Mỗi email loại `INVITATION` (và email test ở Wizard bước 3) **bắt buộc gồm đủ 3 thành phần**:

1. **Phần chữ trong thân email:** lời chào theo tên, tên sự kiện, ngày giờ, địa điểm, mã vé dạng chữ, hướng dẫn mang thiệp/đưa QR khi check-in (biến và mẫu mặc định ở §8.4).
2. **File thiệp PNG đính kèm thật:** attachment của email qua ESP/SMTP, là đúng file thiệp đã render của đăng ký đó (§8.2), tên file `Thiep-moi-<ticketCode>.png`. Sale mở email là tải về, lưu vào điện thoại hoặc in ra được ngay — kể cả khi mất mạng tại quầy vẫn mở file đã lưu để quét. Nút/link “Xem thiệp mời” chỉ là đường phụ, **không thay được** thành phần này.
3. **Ảnh thiệp xem trước inline:** cùng ảnh thiệp đó nhúng inline trong thân HTML (cơ chế inline attachment / CID của ESP, hoặc tương đương mà ESP hỗ trợ) để sale nhìn thấy thiệp ngay khi mở email mà chưa tải file. Ảnh inline không thay file đính kèm ở mục 2 — phải có cả hai.

**Khối "Thông tin sự kiện" trong thân email phải trình bày trực quan:** ngày giờ, địa điểm (+ link bản đồ), mã vé, hotline BTC hiện dạng bảng/khung rõ ràng (không phải đoạn chữ dài) để khách đọc lướt là thấy đủ thông tin cần thiết. Nội dung chi tiết hơn ở §8.4.

Yêu cầu kỹ thuật đi kèm:

- File đính kèm, ảnh inline, thiệp trên trang thiệp và thiệp tải về ở §8.3 phải là **cùng một bản render** (cùng mẫu, cùng branding, cùng QR) — không render 3 phiên bản khác nhau cho 3 nơi.
- Kích thước file đính kèm giữ theo §8.2; nếu ESP giới hạn dung lượng đính kèm, nén bản JPG nhẹ hơn chỉ được dùng cho **ảnh inline**, bản đính kèm vẫn là PNG.
- Cách đính kèm file và cách nhúng ảnh inline (cơ chế inline attachment / CID hoặc tương đương) **khác nhau theo từng ESP và chưa được kiểm chứng sẵn cho từng nhà cung cấp**: ở Task T4 phải kiểm chứng cả hai trên đúng ESP đã chọn bằng email thật tới hộp thư thật (§14 bước 4, §15). Không coi một ESP là hỗ trợ chỉ vì tài liệu của nhà cung cấp ghi vậy.
- Thiếu attachment khi gửi = gửi lỗi: ghi `email_logs.status = FAILED` với lỗi rõ ở log nội bộ, hiện cảnh báo + nút gửi lại cho người dùng theo §8.4 — không đếm là đã gửi thành công.
- Email `REMINDER` khi Admin bật đính kèm thiệp thì áp dụng cùng quy tắc tên file và cùng bản render; email `THANK_YOU` không đính kèm thiệp.

### 19.2. Thư viện mẫu thiệp mời — chọn mẫu, đa dạng hoá, khoá sau khi mở đăng ký

**Nguyên tắc:** đa dạng hoá nằm ở thư viện mẫu của hệ thống, không nằm ở việc mỗi sự kiện tự thiết kế một thiệp riêng.

- **Nguồn mẫu:** bảng `invitation_templates` (§9.1), seed sẵn bởi hệ thống. Danh sách mặc định tạm dùng (§16 câu 14) gồm 4 mẫu:
  - `navy-sang-trong` — Navy sang trọng: nền navy đậm, chữ trắng, khung trang trọng.
  - `hien-dai-cyan` — Hiện đại Cyan: nền sáng/trắng, điểm nhấn cyan, bố cục trẻ và sạch.
  - `toi-gian` — Tối giản: nền trắng, ít chi tiết, tập trung vào ảnh, tên và QR.
  - `le-hoi` — Lễ hội / Mở bán: nền dùng ảnh sự kiện/ảnh hero, nổi bật ngày giờ.
- **Chuẩn thẩm mỹ bắt buộc cho mọi mẫu (tiêu chí "thiệp luxury"):** mẫu thiệp phải đạt chuẩn thiệp thiết kế chuyên nghiệp — như thiệp thiết kế bằng Photoshop hay thiệp in giấy luxury của các sự kiện lớn: bố cục cân đối, khoảng trắng hợp lý, chữ lớn đọc được (tên khách là chữ lớn nhất trên thiệp sau tên sự kiện), tên khách + mã vé + QR nổi bật và không bị che, tối đa 3 màu chính, không dùng màu chói, không nhồi nhét chữ, không dùng font khó đọc. Mẫu nào không đạt chuẩn này thì không được seed vào thư viện.
- **Mở rộng thư viện mẫu premium:** ngoài 4 mẫu mặc định trên, thư viện phải có thêm các phong cách premium — `vang-kim` (Vàng kim: nền navy đậm + chữ vàng kim, cho lễ mở bán cao cấp), `xanh-reu` (Xanh rêu Emerald: trầm, sang trọng), `trang-toi-gian` (Trắng tối giản viền mảnh, hiện đại), `gradient-hoang-hon` (Gradient hoàng hôn, trẻ trung), `hong-pastel` (Hồng pastel, nhẹ nhàng). Mỗi phong cách 1 mẫu, đạt chuẩn thẩm mỹ ở trên. Việc vẽ mẫu mới là việc thiết kế (không phải code) — mẫu mới seed vào `invitation_templates` qua seed hệ thống, không đổi code render.
- **Các mẫu chỉ được khác nhau ở:** bố cục và vị trí các khối, bảng màu riêng của mẫu, font, kích thước thiệp nếu mẫu khai riêng, cách trình bày khung ảnh/QR. **Mọi mẫu dùng chung** nội dung bắt buộc, nội dung cấm, quy tắc QR và quy tắc không in SĐT/Email của §8.2; cùng nhận branding đã phân giải (§19.3) — màu/logo của brand ghi đè bảng màu mặc định của mẫu ở các vị trí mà `layout` cho phép, mẫu không được che logo brand bằng yếu tố trang trí.
- **Chọn mẫu:** sự kiện lưu lựa chọn ở `events.invitationConfig.templateId`. Nơi chọn: Wizard bước 3 (§10.3) qua API #24 + lưới xem trước; sự kiện chưa chọn thì hệ thống dùng mẫu mặc định là mẫu đầu tiên đang active theo `sortOrder`. Khi sự kiện chưa từng `OPEN` và chưa phát thiệp cho đăng ký đang hiệu lực nào, đổi mẫu tự do và chỉ ảnh hưởng thiệp tạo từ lúc đổi; một khi đã `OPEN` và có đăng ký thì quy tắc khoá ở gạch đầu dòng dưới đây áp dụng, kể cả khi sự kiện sau đó chuyển `CLOSED`.
- **Khoá mẫu sau khi mở đăng ký — bắt buộc:** từ khi sự kiện chuyển `OPEN` và đã có đăng ký, `templateId` bị khoá ở luồng sửa thường (API #10 trả `422 TEMPLATE_LOCKED`). Lý do: thiệp đã gửi đi là tài liệu sale giữ trong email/điện thoại; đổi mẫu lặng sẽ làm 2 nhóm sale cầm 2 thiệp khác nhau cho cùng một sự kiện và lễ tân/LCD khó đối chiếu.
- **Luồng đổi mẫu sau khi đã mở (khi thật sự cần):** chỉ Admin, và phải đi đủ 4 bước có xem trước theo §18.12: (1) chọn mẫu mới + xem trước cạnh mẫu cũ và dòng cảnh báo rõ số thiệp đã phát sẽ khác mẫu sau khi đổi; (2) bấm áp dụng — hệ thống tạo lại (re-render) thiệp cho **mọi** đăng ký chưa huỷ của sự kiện theo mẫu mới, cập nhật `invitationImageUrl`; (3) hệ thống yêu cầu xác nhận gửi lại email thiệp (loại `INVITATION`, ghi `email_logs` như gửi lại bình thường §8.4) cho các đăng ký đó — đổi mẫu mà không gửi lại thì chưa coi là đổi xong, vì file sale đang giữ vẫn là mẫu cũ; (4) có nút hoàn tác trong cùng phiên làm việc, khôi phục mẫu cũ và tạo lại thiệp theo mẫu cũ (việc đã gửi email ở bước 3 không thu hồi được — cảnh báo ở bước 1 phải nói rõ điều này). Mọi lần đổi mẫu ghi audit `invitation.template.change` kèm mẫu cũ/mới và số thiệp tạo lại.
- **Ngoài phạm vi Phase 1 (chốt, §16 câu 16):** tenant **không** tự tạo, tự tải lên hay tự sửa mẫu thiệp riêng; không có trình thiết kế thiệp kéo-thả. Tenant đa dạng hoá bằng cách chọn mẫu hệ thống + branding 2 tầng (§19.3). Mẫu riêng của tenant, nếu làm, là phase sau với quy trình duyệt mẫu riêng.

### 19.3. Branding 2 tầng — brand của tenant + ghi đè của sự kiện

**Hai tầng cấu hình, một kết quả phân giải:**

| Tầng | Nơi lưu | Ai đặt | Nội dung |
|---|---|---|---|
| 1. Brand (Tenant) | `tenants.brandConfig` (§9.1) — sửa qua API #23, màn Cài đặt Brand trong Admin | Admin của tenant, đặt 1 lần | `logoUrl`, `primaryColor`, `secondaryColor`, `fontKey` |
| 2. Sự kiện (Event) | `events.brandOverride` (§9.1) — sửa qua API #10 / Wizard bước 1 (mục thu gọn tuỳ chọn) | Admin / BTC được gán | Cùng hình dạng; chỉ ghi trường muốn khác tầng 1 |

**Thứ tự phân giải (resolved branding) — áp dụng ở server, giống nhau ở mọi nơi:**

```text
giá trị của trường trong events.brandOverride (nếu có)
  → giá trị của trường trong tenants.brandConfig (nếu có)
    → mặc định hệ thống: logo Picity mặc định của hệ thống,
      primaryColor navy #0A2969, secondaryColor cyan, font hệ thống / Be Vietnam Pro (§ đầu spec)
```

Phân giải theo **từng trường**, không phải cả bộ: sự kiện chỉ đổi màu chính thì logo/font vẫn kế thừa brand của tenant.

**Nơi áp dụng — đồng bộ, không ngoại lệ:** landing page (§19.4), form đăng ký (§6), render thiệp theo mẫu (§19.2), mẫu email (màu nút CTA, logo ở đầu email, ảnh inline giữ nguyên màu thiệp), trang thiệp, màn hình chào + màn chờ LCD (§10.2) và trang lễ tân (màu trạng thái §7.4 vẫn giữ xanh/vàng/đỏ theo nghĩa check-in — branding chỉ áp cho khung, logo, tiêu đề, không đổi màu ngữ nghĩa của kết quả quét).

**Quy tắc vận hành:**

- Đổi branding cấp tenant áp dụng ngay cho mọi sự kiện **chưa** có thiệp đã phát theo branding cũ theo cách sau: bề mặt web (landing, form, LCD, email soạn sau đó) dùng branding mới ngay; thiệp PNG đã render rồi **không** tự vẽ lại lặng — muốn đồng bộ thiệp đã phát thì dùng luồng tạo lại + gửi lại như đổi mẫu ở §19.2 (Admin chủ động bấm, có xem trước §18.12). Đổi ghi đè của 1 sự kiện cũng theo quy tắc này, phạm vi chỉ sự kiện đó.
- Logo tải lên validate như ảnh ở §6.3 (định dạng/dung lượng/magic bytes), lưu dưới tiền tố storage của tenant (§17.3), không dùng tên file gốc. Màu nhập dạng `#RRGGBB`, server validate; font chọn từ danh sách font hệ thống hỗ trợ (`fontKey`) — không cho tải font tuỳ ý ở Phase 1.
- Ở chế độ single-tenant, 2 tầng vẫn hoạt động với tenant mặc định duy nhất — không hard-code logo/màu Picity vào code để “bỏ qua” tầng tenant.

### 19.4. Landing page sự kiện — trang giới thiệu công khai có form nhúng

Mỗi sự kiện `OPEN` có đúng 1 landing page công khai. Landing là bề mặt đầu tiên sale nhìn thấy, đứng trước form trong cùng một trang — không phải bài viết rời mà sale phải tự tìm link đăng ký ở nơi khác. Khách không dùng landing này mà đã có trang web riêng thì dùng bản nhúng ở §26 — bản nhúng lấy đúng form của landing này đặt vào trang của khách, không phải một landing thứ hai và không có nội dung giới thiệu riêng.

#### 19.4.1. Địa chỉ landing — quy tắc thống nhất

| Chế độ | Địa chỉ landing | Ghi chú |
|---|---|---|
| Single-tenant / domain chính | `https://<APP_BASE_URL>/e/[eventSlug]` | Landing chính là route này; form là section neo `#dang-ky` trên cùng trang |
| Subdomain sự kiện (§17.4) | `https://<eventSlug>.<SAAS_ROOT_DOMAIN>/` **và** cùng nội dung tại `/e/[eventSlug]` trên host đó | Gốc `/` của subdomain phục vụ landing của sự kiện đã phân giải theo Host (§17.5); `/e/[eventSlug]` giữ nguyên để link/QR/API cũ không gãy |
| Custom domain `ACTIVE` (§17.5) | `https://<custom-domain>/` **và** `/e/[eventSlug]` trên host đó | Cùng quy tắc như subdomain |

- Domain hiệu lực (§17.6) quyết định địa chỉ nào được quảng bá và in QR link đăng ký; các địa chỉ còn lại của cùng sự kiện vẫn mở được landing đó (trừ khi domain bị gỡ theo §17.7). Admin và LCD **vẫn chỉ ở domain chính** (§17.6) — landing không kéo Admin/LCD sang domain sự kiện.
- Sự kiện chưa `OPEN`: landing ở chế độ xem trước chỉ cho người có quyền trong Admin; công khai thì hiện trang “Sắp mở đăng ký” không có form submit — chỉ hiện tên và ngày sự kiện, không lộ agenda, địa điểm chi tiết hay nội dung landing đã soạn. Sự kiện `CLOSED`: landing vẫn mở để sale xem thông tin/thiệp, form thay bằng thông báo đóng đăng ký theo §6.2.

#### 19.4.2. Cấu trúc section bắt buộc (theo thứ tự)

1. **Hero:** tên sự kiện (tiêu đề chính), phụ đề nếu có, ngày giờ, địa điểm, ảnh hero (ưu tiên `landingConfig.heroImageUrl`, thiếu thì ảnh bìa sự kiện, thiếu nữa thì nền màu theo branding), logo theo branding đã phân giải, nút chính “Đăng ký ngay” cuộn xuống section form (`#dang-ky`).
2. **Đếm ngược:** tới thời điểm bắt đầu sự kiện, hiện khi `landingConfig.countdownEnabled = true` (mặc định bật khi sự kiện còn ở tương lai); tính ở client từ `startsAt` do API #1 trả, không cần API riêng. Hết giờ thì tự thay bằng dòng “Sự kiện đang diễn ra / đã diễn ra” theo trạng thái.
3. **Giới thiệu & agenda:** đoạn giới thiệu của sự kiện + danh sách agenda theo mốc giờ (`landingConfig.agenda`) do Admin soạn; section này Admin tắt được, tắt thì landing rút gọn còn hero + thông tin thực tế + form.
4. **Địa điểm & bản đồ:** địa chỉ dạng chữ (`locationText`, mặc định lấy `events.location`), bản đồ nhúng khi Admin đã dán `mapEmbedUrl` (§16 câu 15 — link nhúng do Admin cung cấp, hệ thống không tự gọi dịch vụ bản đồ và không cần khoá dịch vụ), thông tin check-in thực tế (giờ mở quầy, liên hệ BTC nếu Admin nhập).
5. **Form đăng ký nhúng:** đúng form §6, nhúng nguyên trạng như một section của landing với mọi validate/chống trùng/sức chứa; submit qua API #2 như cũ. Màn hình thành công §8.1 hiện ngay sau section form (hoặc chuyển tới trang thiệp) — sale không rời landing sang một luồng khác để đăng ký.
6. **Footer:** logo/tên brand theo branding đã phân giải, liên hệ BTC (`footerContact`), dòng thông báo dữ liệu cá nhân rút gọn trỏ tới ghi chú ở cuối form (§12.4).

#### 19.4.3. Soạn landing không cần code + SEO/ảnh chia sẻ

- Admin soạn landing **hoàn toàn bằng form** ở Wizard bước 1 và sửa lại sau ở tab Landing của sự kiện (API #10, trường `landingConfig`): nhập chữ, tải ảnh hero, thêm/xoá/sắp xếp dòng agenda, dán link nhúng bản đồ, bật/tắt đếm ngược và section giới thiệu. Không sửa mã, không hiện cấu trúc dữ liệu cho người mua (§18.5). Thay đổi áp dụng ngay cho landing công khai khi lưu (kèm xem trước + hoàn tác trong phiên theo §18.12 khi sự kiện đã OPEN).
- Nội dung chữ trong `introHtml`/agenda là dữ liệu người dùng: phải làm sạch (sanitize) khi lưu và escape khi render theo §12.1 — cùng test XSS của §12.1 áp dụng cho landing.
- **SEO / ảnh chia sẻ tự sinh từ landing, không có màn hình cấu hình riêng:** thẻ tiêu đề = tên sự kiện + tên brand; mô tả = phụ đề hero, thiếu thì đoạn đầu giới thiệu, thiếu nữa thì “Tên sự kiện — ngày giờ — địa điểm”; ảnh chia sẻ = ảnh hero, thiếu thì ảnh bìa, thiếu nữa thì ảnh thiệp mẫu/ảnh mặc định theo branding. Khi gửi link landing qua các ứng dụng nhắn tin/mạng xã hội, bản xem trước phải hiện đúng các giá trị đó (kiểm chứng ở §15).
- Landing render SSR (theo §5) để bản xem trước khi chia sẻ link đúng ngay cả khi ứng dụng nhận link không chạy JavaScript; tốc độ tải landing trên mạng di động là tiêu chí vận hành — ảnh hero phải qua cùng pipeline nén/resize như ảnh bìa.

---



---

## 20. Hướng dẫn kết nối Supabase MCP cho Antigravity

> Mục đích: cho AI coding trong Antigravity **nhìn thấy và làm việc với database Supabase lúc code** (đọc schema, soạn và kiểm tra migration, seed dữ liệu mẫu, kiểm tra RLS) mà người phụ trách không cần rành database. Tài liệu chính thức của Supabase về MCP: https://supabase.com/docs/guides/ai-tools/mcp

### 20.1. Tách rõ 2 đường kết nối — không được nhập làm một

| Đường | Ai dùng | Dùng để làm gì | Cách kết nối |
|---|---|---|---|
| **A. Antigravity ↔ Supabase qua MCP** | AI coding, lúc phát triển | Đọc schema/bảng thật, soạn migration, kiểm tra dữ liệu Dev, xem log | MCP server chính thức của Supabase (§20.2), đăng nhập OAuth bằng tài khoản Supabase của người phụ trách |
| **B. App Next.js ↔ Supabase lúc chạy thật** | Hệ thống đã deploy trên Vercel | Đăng ký, check-in, LCD, email — mọi thao tác của người dùng thật | `DATABASE_URL` (Supabase Pooler, transaction mode) cho Drizzle + Supabase JS client (`SUPABASE_URL`, khoá publishable, và service role key **chỉ ở server**) — §13. **Đường B không đi qua MCP và không cần Antigravity mở** |

Sai lầm phải tránh: tưởng MCP là “đường app push dữ liệu lên” (không phải — đó là đường B), hoặc lấy thông tin kết nối của đường B (đặc biệt service role key) dán vào cấu hình MCP/chat cho AI (không bao giờ — §20.4).

### 20.2. Các bước kết nối (làm 1 lần)

1. **Tạo project Supabase Dev trước:** vào Supabase, tạo project mới, **region Singapore**, đặt tên phân biệt rõ với Production (ví dụ hậu tố `-dev`). Ghi lại **Project ref** của project Dev (chuỗi định danh của project, hiện trong cài đặt project / URL quản trị). Project Production tạo riêng, cùng region — **MCP không nối vào Production ở cấu hình mặc định** (§20.3).
2. **Mở cấu hình MCP trong Antigravity:** mở Antigravity → dấu `...` ở đầu panel Agent → **MCP Servers** → **Manage MCP Servers** → **View raw config**. File mở ra là `mcp_config.json`. (Antigravity cũng có MCP Store để cài Supabase bằng nút Install — nếu dùng Store thì vẫn phải kiểm tra lại file raw config khớp bước 3, vì bản cài sẵn có thể chưa giới hạn đúng project và chưa bật chỉ-đọc.)
3. **Thêm server Supabase — dùng khoá `serverUrl`, không dùng khoá `url`:** Antigravity dùng `serverUrl` cho MCP server dạng HTTP từ xa; các công cụ khác (Cursor/VS Code) thường dùng `url`. Ghi nhầm khoá là Antigravity không nối được và không báo lỗi rõ. Nội dung thêm vào `mcp_config.json` (thay `YOUR_PROJECT_REF` bằng Project ref của project **Dev**):

```json
{
  "mcpServers": {
    "supabase": {
      "serverUrl": "https://mcp.supabase.com/mcp?project_ref=YOUR_PROJECT_REF&read_only=true"
    }
  }
}
```

   Giải thích 2 tham số (theo tài liệu chính thức ở đầu mục này): `project_ref=...` giới hạn MCP chỉ làm việc với đúng project đó; `read_only=true` chạy mọi thao tác dữ liệu dưới vai trò chỉ đọc. Server chính thức là `https://mcp.supabase.com/mcp` — không dùng server MCP Supabase không chính thức.
4. **Lưu file, khởi động lại Antigravity, bấm Authenticate** bên cạnh server Supabase và đăng nhập tài khoản Supabase trên trình duyệt (OAuth). Đăng nhập bằng tài khoản người phụ trách — không tạo/tuỳ tiện dùng tài khoản lạ, và không dán khoá bí mật nào vào bước này.
5. **Kiểm tra đã nối thật:** trong Antigravity, ra lệnh thử: `@supabase liệt kê các bảng hiện có và cột tenantId của từng bảng`. AI phải trả được danh sách bảng khớp §9.1 (hoặc báo project đang trống nếu chưa chạy migration). Không trả được = chưa nối xong, dừng lại sửa kết nối, không để AI “đoán” schema rồi code tiếp.

### 20.3. AI được làm gì qua MCP — và không được làm gì

**Được làm (trên project Dev):**
- Đọc schema, liệt kê bảng/cột/index, đối chiếu với §9.1 và báo chỗ lệch trước khi code.
- Soạn file migration trong repo theo §9.1/§17.3, áp thử lên Dev, và tự kiểm tra lại sau khi áp (bảng đã đúng chưa, RLS đã bật chưa, 2 bucket Storage đã tạo chưa).
- Seed dữ liệu mẫu **chỉ trên Dev**: tenant mẫu, sự kiện mẫu, Sàn mẫu (§18.4) — dữ liệu mẫu ghi rõ là mẫu.
- Chạy các kiểm tra chỉ đọc: đếm dòng, kiểm tra unique, mô phỏng truy vấn chéo tenant để chứng minh cách ly (§12.6) trên dữ liệu Dev.

**Không được làm:**
- Không nối MCP vào project **Production** để ghi. Production chỉ nhận thay đổi qua file migration đã commit + được người phụ trách duyệt, áp bằng Supabase CLI ở bước phát hành (§14 bước 8). Khi thật cần kiểm tra Production qua MCP, dùng 1 cấu hình riêng với `read_only=true` và chỉ trong lúc kiểm tra đó.
- Không xoá bảng, xoá cột, xoá dữ liệu, tắt RLS, hay đổi quyền bằng lệnh trực tiếp qua MCP — kể cả trên Dev, các thay đổi này phải đi qua file migration để còn tái lập được.
- Không bật quyền ghi (`read_only` = tắt) thành thói quen: mặc định để chỉ đọc; chỉ khi cần áp migration lên **Dev** mới tạm đổi cấu hình có quyền ghi, xong việc đổi lại chỉ đọc.
- Không đưa dữ liệu thật (đăng ký/sale của sự kiện thật) vào project Dev để “test cho giống” (§12.4).

**Việc của người phụ trách (không cần biết SQL):** trước khi bất kỳ migration nào áp lên Production, đọc bản tóm tắt bằng tiếng thường mà AI phải trình: tạo thêm bảng/cột gì, có xoá hay đổi dữ liệu cũ không, có ảnh hưởng vé đã phát không. Chỉ 1 trong 3 câu trả lời là “có xoá/đổi dữ liệu cũ” thì dừng và hỏi lại — không duyệt.

### 20.4. An toàn cho kết nối MCP

- File `mcp_config.json` chỉ chứa Project ref (không phải bí mật) — nhưng **không** commit file này lên GitHub nếu trong đó có bất kỳ token nào khác; service role key và `DATABASE_URL` **không bao giờ** xuất hiện trong `mcp_config.json`, trong prompt cho AI, hay trong chat.
- Quyền của MCP đi theo tài khoản Supabase đã đăng nhập OAuth: tài khoản đó xem được project nào thì AI xem được project đó. Vì vậy `project_ref` ở bước 3 là bắt buộc — không để MCP mở toàn bộ tài khoản.
- Khi không code nữa, có thể thu hồi phiên đăng nhập MCP trong cài đặt tài khoản Supabase; việc thu hồi không ảnh hưởng app đang chạy (đường B độc lập).

### 20.5. Sau khi nối xong, thứ tự làm việc với AI

1. AI đọc spec này (FINAL) + file hướng dẫn ở gốc repo (F.5).
2. AI đối chiếu schema Dev qua MCP với §9.1 → báo lệch → soạn migration → áp lên Dev → kiểm tra lại qua MCP.
3. Code tính năng theo từng task ở §14, chạy trên Dev.
4. Người phụ trách nghiệm thu trên Staging (§14 bước 8).
5. Migration đã duyệt mới áp lên Production bằng Supabase CLI; app Production tự chạy qua đường B — từ đây Antigravity không còn tham gia vào vận hành.


---

## 21. Giữ và xoá dữ liệu cá nhân

Mục này là yêu cầu thi hành về chính sách dữ liệu, AI không tự đoán khác đi:

- Dữ liệu đăng ký (họ tên, SĐT, Email, ảnh đại diện) được giữ theo sự kiện. Phase 1 **không có job tự xoá** và không có hạn tự hết ở tầng dữ liệu, trừ hạn của vé (`ticketExpiresAt`, §7.3) vốn chỉ ảnh hưởng việc quét.
- Sự kiện kết thúc → Admin chuyển `ARCHIVED` (§4.2). Dữ liệu của sự kiện đã archived vẫn xem/xuất Excel được bởi đúng vai trò §11 của tenant đó; sale/lễ tân không truy cập thêm được ngoài trang thiệp còn hiệu lực theo vé.
- Xoá dữ liệu chỉ xảy ra khi Admin của tenant ra lệnh xoá rõ ràng cho một sự kiện hoặc một đăng ký, thao tác đó ghi `audit_logs` (ai xoá, xoá gì, lúc nào) và xoá kèm file avatar/thiệp của đối tượng đó trên Storage theo tiền tố tenant (§17.3). Không có nút xoá hàng loạt không qua xác nhận 2 bước.
- Bản ghi đồng ý (`registration_consents`, §25.9) là bằng chứng đồng ý: khi xoá một đăng ký theo yêu cầu, bản ghi đồng ý của đăng ký đó được giữ ở dạng tối thiểu (lựa chọn, phiên bản văn bản, thời gian — bỏ liên kết tới SĐT/Email/ảnh) cho tới khi pháp chế xác nhận được xoá hẳn; thời hạn cụ thể do pháp chế chốt, AI không tự đặt.
- Danh sách mời (`invite_list_entries`) là dữ liệu cá nhân do BTC nạp lên: cùng quy tắc giữ/xoá theo sự kiện như đăng ký; file Excel gốc người dùng tải lên để nhập không được giữ lại trong hệ thống sau khi nhập xong (chỉ giữ kết quả nhập + báo cáo lỗi).
- Thời gian giữ tối đa và việc ẩn danh hoá sau sự kiện là quyết định chính sách của chủ dữ liệu, cấu hình được ở tầng tenant khi có spec riêng — AI không tự đặt số tháng, không tự chạy việc xoá/ẩn danh ở Phase 1.
- Mọi lần xuất Excel, gửi lại email và truy cập dữ liệu đăng ký đều đi qua kiểm tra quyền + tenant ở server (§11, §12.6); dữ liệu cá nhân không xuất hiện trong URL, log ứng dụng hay payload QR (§7.2, §9.2).
- Khôi phục dữ liệu đã xoá/sửa: Thùng rác (§28.5), snapshot theo tenant (§28.10), yêu cầu xoá dữ liệu của người dự (§28.11).

## 22. Seed data — chạy được ngay, không chứa dữ liệu thật

Seed phải chạy sạch từ DB trống và chạy lại không tạo trùng. Seed chỉ gồm:

1. Vai trò hệ thống + tài khoản Super Admin đầu tiên và tenant mặc định, tạo từ biến môi trường seed (§13, §17.3) — mật khẩu không nằm trong code/repo.
2. 9 mẫu thiệp hệ thống (§19.2): 4 mặc định — `navy-sang-trong` (Navy sang trọng), `hien-dai-cyan` (Hiện đại Cyan), `toi-gian` (Tối giản), `le-hoi` (Lễ hội / Mở bán) — và 5 premium — `vang-kim` (Vàng kim), `xanh-reu` (Xanh rêu), `trang-toi-gian` (Trắng tối giản), `gradient-hoang-hon` (Gradient hoàng hôn), `hong-pastel` (Hồng pastel) — chỉ khác bố cục/màu/font/vị trí trong `layout`; mẫu mặc định khi sự kiện chưa chọn là `navy-sang-trong`.
3. Branding mặc định hệ thống: navy `#0A2969`, electric blue, cyan; font hệ thống / Be Vietnam Pro nếu tải được hợp lệ, fallback sans-serif.
4. Một sự kiện mẫu ghi rõ là mẫu (theo §18.4): form chạy được, thiệp xem được, QR quét thử được, LCD mở được; không tính vào hạn mức gói (§17.9), không lẫn vào số liệu thật ở Dashboard — Dashboard và mọi đếm nghiệp vụ phải loại sự kiện mẫu này ra; cách đánh dấu sự kiện mẫu trong dữ liệu do AI chọn ở Task T1 và ghi vào `DECISIONS-LOG.md`, không tự thêm cột ngoài §9.1 khi chưa có migration được duyệt theo §24.
5. Seed 3 bộ cấu hình preset của §25.1 dưới dạng dữ liệu cấu hình hệ thống (không phải code rẽ nhánh): `LE_MO_BAN`, `THAM_QUAN_NHA_MAU`, `SU_KIEN_MO` với đúng các giá trị mặc định trong bảng §25.1; và bộ loại người tham dự mặc định 5 loại của §25.2 dùng để chép vào sự kiện khi tạo. Văn bản đồng ý mẫu trong seed chỉ là bản giữ chỗ ghi rõ “chưa duyệt — không dùng mở sự kiện”, văn bản thật lấy theo §25.9.
6. Không seed sale, SĐT, Email hay đăng ký thật nào. Sự kiện thật và danh sách Sàn thật do Admin nhập ở Wizard hoặc nạp từ file cấu hình ngoài repo (F.8).
7. Cấu hình nhúng của sự kiện mẫu để ở trạng thái mặc định: tắt, danh sách trang được phép rỗng (`embedConfig = {"enabled": false, "allowedOrigins": []}`). Không seed sẵn tên miền thật nào vào danh sách được phép; việc kiểm chứng nhúng ở §15 dùng một trang thử do đội vận hành dựng trên Staging.

## 23. Test bắt buộc tối thiểu — ngoài checklist §15

§15 là cổng nghiệm thu. Khi code, AI còn phải để lại trong repo các test tự chạy được cho:

- Ký/kiểm tra vé: payload đúng → hợp lệ; sửa 1 ký tự → `INVALID`; vé hết hạn → `EXPIRED`; vé sự kiện khác → `WRONG_EVENT` (§7).
- Check-in nguyên tử: 2 request quét đồng thời cùng một vé → đúng 1 `SUCCESS`, 1 `ALREADY_CHECKED_IN` (§7.3).
- Sức chứa nguyên tử: submit đồng thời vượt `capacity` → số đăng ký thành công không vượt sức chứa (§6.6).
- Cách ly tenant: cùng một test gọi tài nguyên của tenant B bằng phiên/domain của tenant A → 404/rỗng ở mọi loại tài nguyên (§12.6).
- Hàng đợi: việc render/gửi lỗi → trạng thái lỗi thấy được, thử lại thành công, không tạo đăng ký/vé trùng (§5, §8.4).
- XSS: dữ liệu người nhập chứa thẻ/ký tự điều khiển không thực thi ở thiệp, trang lễ tân, LCD và Admin (§12.1).
- Preset không rẽ nhánh: 2 sự kiện khác preset nhưng cấu hình đã sửa cho giống hệt nhau phải cho kết quả đăng ký / duyệt / sức chứa giống hệt nhau (§25.1).
- Sức chứa đa lớp nguyên tử: submit đồng thời vượt từng lớp trong §25.5 → không lớp nào bị vượt; từ chối / huỷ giải phóng chỗ đã giữ.
- Duyệt & danh sách mời: đăng ký chờ duyệt không có vé và không nhận email thiệp; duyệt sinh vé đúng 1 lần khi bấm duyệt 2 lần liên tiếp; SĐT ngoài danh sách mời bị chặn, trong danh sách chỉ khớp được 1 dòng mời (§25.4).
- Tại quầy & người đi cùng: vai trò lễ tân đăng ký sau hạn thành công trong khi form công khai bị chặn; check-in ghi `checkedInPartySize = 1 + plannedGuestCount` (§25.6); lễ tân không nhập số người ở luồng quét.
- Nhắc lịch: cùng một đăng ký + cùng một mốc chạy job 2 lần → đúng 1 email nhắc (§25.7). Đẩy dữ liệu: đăng ký ở sự kiện mở phát đúng `REGISTRATION_CREATED`, đăng ký qua duyệt phát đúng `REGISTRATION_APPROVED`, không phát cả hai cho cùng một đăng ký; cùng một bản đẩy gửi 2 lần (gồm cả thử lại) mang cùng khoá chống trùng để đầu nhận khử trùng được; chữ ký sai bị đầu nhận từ chối (§25.8).
- Đồng ý: submit thiếu đồng ý bắt buộc bị 422 ở server; ô đồng ý không tích sẵn trong HTML form; bản ghi đồng ý giữ đúng phiên bản văn bản đã hiện cho người đó (§25.9).
- Báo cáo theo Sàn: với bộ dữ liệu trộn đủ trạng thái, `byAgency` ở API #14 khớp đếm tay từ DB — Đã đăng ký chỉ gồm `REGISTERED` + `CHECKED_IN`, Tỉ lệ đến = Đã đến ÷ Đã đăng ký × 100 làm tròn 1 chữ số thập phân, Sàn không có đăng ký hợp lệ cho tỉ lệ `null` (§10.4).
- Nhúng form: sự kiện tắt nhúng → route bản nhúng trả lỗi và tiêu đề bảo vệ khung chặn mọi trang; bật nhúng → tiêu đề chỉ liệt kê đúng các địa chỉ gốc trong `embedConfig.allowedOrigins`, chuẩn hoá tên miền Admin gõ (thêm giao thức, bỏ đường dẫn, loại trùng) và từ chối ký tự thay thế; dữ liệu sự kiện báo về trang của khách không chứa bất kỳ trường dữ liệu cá nhân nào và địa chỉ nhận của nó không bao giờ là ký tự thay thế tất cả (§26).
- **Đồng bộ & an toàn email (`E-01…E-25` — thêm 2026-11-19, trong đó ★ là ca an toàn `E-01, E-05…E-10, E-22, E-24`):** test đủ 25 ca mục F (§15) — phân loại và định tuyến `resolveEmailRoute` (`E-01…E-04`), chặn SSRF/cổng cấm/DNS rebinding/không TLS (`E-05…E-08`), giới hạn gửi thử tới chính Admin 5/giờ (`E-09`), re-auth mật khẩu + 2FA khi đổi cấu hình (`E-10`), dự phòng lỗi chắc chắn vs timeout không gửi trùng / ngắt mạch `DEGRADED` / tắt `fallbackToSystem` (`E-11…E-14`), hạn mức ngày & ưu tiên `SYSTEM_CRITICAL` (`E-15…E-17, E-23`), loại trừ `email_suppressions` & xác thực webhook (`E-18…E-19`), chống giả mạo tên hiển thị & làm sạch HTML (`E-20…E-21`), cấm rơi về `localhost` (`E-22`), khoá theo gói SaaS + `CUSTOM_EMAIL` grant (`E-24`), và đọc hợp nhất 2 bảng log có cột `Loại` trong Nhóm 6 (`E-25`).
- Kiểm tra tải không viết thành unit test trong repo — nó là bài chạy thật trên Staging ở §15 (300 submit đồng thời trong 1 phút; 200 lượt quét/phút trong 15 phút), kết quả và số liệu p95 ghi vào báo cáo nghiệm thu của Task T8.

Test nào chưa viết được thì ghi rõ vào báo cáo task (F.4), không im lặng bỏ qua.

## 24. Migration và đưa lên Production

1. Mọi thay đổi schema viết thành migration mới có số thứ tự tiếp theo; không sửa lại migration đã áp lên bất kỳ môi trường nào.
2. Áp migration lên Dev → chạy test §23 + mục §15 liên quan → mới áp lên Staging.
3. Nghiệm thu trên Staging (§14 bước 8) đạt → người phụ trách duyệt bản tóm tắt migration bằng tiếng thường (bảng/cột nào thêm, dữ liệu nào đổi) → mới áp lên Production bằng Supabase CLI.
4. Deploy app lên Vercel theo thứ tự tương thích ngược ở §5: code mới đọc được DB cũ trong cửa sổ deploy; không deploy code cần cột mới trước khi migration của cột đó đã áp.
5. Sau deploy Production: kiểm tra nhanh luồng lõi (mở landing, đăng ký thử bằng dữ liệu thử rồi xoá theo §21, quét thử, LCD, email thử) và xác nhận backup tự động của Supabase đang bật. Antigravity/MCP không tham gia bước này (§20.5).



---

## 25. Loại sự kiện, loại người tham dự, khung giờ, duyệt, tại quầy, nhắc lịch, đẩy dữ liệu, đồng ý và dự phòng mất mạng

> Mục này bổ sung các việc vận hành thật của lễ mở bán và tham quan nhà mẫu mà các mục trước chưa có. Nguyên tắc xuyên suốt: **một đường code duy nhất**. Sự khác nhau giữa lễ mở bán, tham quan nhà mẫu và sự kiện mở nằm ở **cấu hình của sự kiện**, không nằm ở code. Khi mục này mâu thuẫn với §2, §4, §6, §8–§12 về các việc trong mục này, mục này thắng.

### 25.1. Loại sự kiện — một trường, ba bộ cấu hình mặc định, không ba nhánh code

Mỗi sự kiện có một trường loại (`events.presetKey`) chọn lúc tạo ở Wizard bước 1. Chọn loại = hệ thống **chép** bộ giá trị mặc định dưới đây vào các trường cấu hình của chính sự kiện đó (`registrationMode`, `slotsEnabled`, `companionsEnabled`, `allowDuplicatePhone` (mặc định `false` — chặn trùng, §6.5), `reminderConfig`, `formConfig`). Từ lúc đó trở đi:

- Mọi logic (form, sức chứa, duyệt, nhắc, đẩy dữ liệu) **chỉ đọc các trường cấu hình của sự kiện**, không đọc `presetKey`. Hai sự kiện khác loại nhưng cấu hình giống nhau phải chạy giống hệt nhau (test ở §23).
- Admin sửa được **từng mục** sau khi chọn (Wizard bước 2–3 và tab Cấu hình), không cần đổi loại. Sửa cấu hình không đổi `presetKey` đã lưu.
- Chỉ ở trạng thái `DRAFT` và chưa có đăng ký nào, Admin mới áp lại một preset khác lên sự kiện (áp lại = ghi đè toàn bộ mục cấu hình của preset, có xem trước + xác nhận theo §18.12).
- Thêm loại sự kiện thứ tư sau này = thêm một bộ giá trị mặc định vào dữ liệu cấu hình hệ thống, không thêm nhánh code.

| Mục cấu hình | `LE_MO_BAN` — Lễ mở bán | `THAM_QUAN_NHA_MAU` — Tham quan nhà mẫu | `SU_KIEN_MO` — Sự kiện mở |
|---|---|---|---|
| Cách đăng ký (`registrationMode`) | `INVITE_ONLY` — chỉ khách trong danh sách mời, và vẫn phải duyệt mới có vé (ở preset này `INVITE_ONLY` gồm cả bước duyệt — §25.4) | `APPROVAL` — phải duyệt để giữ khung giờ | `OPEN` — đăng ký là có vé ngay |
| Danh sách mời (theo `registrationMode`) | Có — nằm trong `INVITE_ONLY` | Không | Không |
| Khung giờ (`slotsEnabled`) | Tắt (Admin bật khi cần chia đợt) | **Bật** — gần như bắt buộc với nhà mẫu | Tắt |
| Người đi cùng (`companionsEnabled`) | Tắt | Bật | Tắt |
| Nhắc lịch tự động (`reminderConfig`) | Bật, mốc 24 giờ | Bật, mốc 24 giờ + 3 giờ | Tắt (Admin bấm gửi) |
| Đẩy dữ liệu ra (§25.8) | Bật khi Admin đã dán địa chỉ nhận | Bật khi Admin đã dán địa chỉ nhận — mặc định đẩy vào Google Sheets qua Apps Script mẫu (§25.8) | Tắt |
| Trường form đáng chú ý | Mã sale bật | Số người đi cùng dự kiến bật (trường lõi §6.1) | Mặc định §6.1 |

Lý do không viết ba nhánh: lễ mở bán đổi sang chia khung giờ, hay buổi nhà mẫu đổi sang mở đăng ký tự do, đều là việc đổi cấu hình trong ngày — nếu code rẽ theo loại, mỗi lần đổi như vậy lại phải sửa code và kiểm tra lại cả ba nhánh.

### 25.2. Loại người tham dự — nhãn, màu, hạn mức, phân luồng

Mỗi sự kiện có bộ loại người tham dự riêng (bảng `attendee_types`, §25.11), chép từ bộ mặc định khi tạo sự kiện, Admin sửa/thêm/tắt được. Bộ mặc định:

| Mã (`code`) | Nhãn hiện | Màu mặc định | Hạn mức mặc định | Khách tự chọn ở form công khai |
|---|---|---|---|---|
| `SALE` | Sale | Xanh dương | Không đặt | Được |
| `KHACH` | Khách | Xám | Không đặt | Được (mặc định chọn sẵn loại này — đây là giá trị trường, không phải ô đồng ý) |
| `VIP` | VIP | Tím | Theo Admin đặt | **Không** — chỉ Admin/BTC/lễ tân/danh sách mời gán |
| `NHAN_SU` | Nhân sự | Xanh lá | Không đặt | **Không** — chỉ nội bộ gán |
| `DOI_TAC` | Đối tác | Cam | Không đặt | Được |

Quy tắc:

- Mỗi đăng ký thuộc đúng 1 loại (`registrations.attendeeTypeId`, bắt buộc). Đăng ký từ danh sách mời lấy loại do dòng mời chỉ định (khi dòng mời có ghi loại), khách không đổi được loại đó ở form.
- Mỗi loại có `receptionNote` (ghi chú phân luồng, ví dụ “Mời tới bàn riêng, báo BTC”) do Admin đặt. Lễ tân thấy ghi chú này ngay trên panel kết quả quét; LCD chỉ hiện nhãn + màu, không hiện ghi chú nội bộ.
- Màu hiện nhất quán ở: ô chọn loại trên form (chấm màu cạnh nhãn), chip trên panel lễ tân, chip trên màn chào LCD, chip trong danh sách Admin và màu nhóm khi xuất danh sách dự phòng.
- Hạn mức (`quota`) của loại tính theo số đăng ký — xem §25.5. Hết hạn mức của một loại chỉ chặn đăng ký mới vào loại đó, kèm thông báo rõ “Loại … đã đủ số lượng”, không chặn các loại khác.
- Tắt một loại (`isActive = false`) chỉ ngăn đăng ký mới chọn loại đó; đăng ký đã có giữ nguyên loại và vẫn check-in bình thường.

### 25.3. Khung giờ nhẹ — chia giờ đến và sức chứa, không phải phiên con

- Bật `slotsEnabled` thì sự kiện có danh sách khung giờ (`event_time_slots`, §25.11): mỗi khung có nhãn (ví dụ “09:00 – 10:30”), giờ bắt đầu/kết thúc trong ngày sự kiện, sức chứa riêng, thứ tự. Khung giờ **không** có agenda, diễn giả, phòng hay nội dung riêng — đó là điểm khác phiên con đã loại ở §2.2.
- Mỗi đăng ký thuộc đúng 1 khung giờ (`registrations.timeSlotId` bắt buộc khi bật). Form hiện khung giờ dạng danh sách chọn 1, kèm trạng thái còn chỗ / đã đầy; khung đã đầy không chọn được và server kiểm tra lại khi submit (§25.5).
- Vé, thiệp, email nhắc và danh sách dự phòng đều ghi khung giờ của đăng ký để khách đến đúng giờ và lễ tân đối chiếu.
- Check-in vẫn dùng chung 1 luồng quét (§10.1) cho mọi khung giờ; tới sớm/trễ khung vẫn check-in được (khung giờ là cam kết sức chứa, không phải điều kiện vé) — lễ tân thấy cảnh báo mềm “Khác khung giờ đã đăng ký” trên panel, không chặn.
- Tắt khung giờ giữa chừng: chỉ tắt khi sự kiện chưa `OPEN`; đã `OPEN` thì phải đóng đăng ký mới tắt được, và đăng ký cũ giữ nguyên `timeSlotId` đã ghi.

### 25.4. Danh sách mời và duyệt đăng ký — vé chỉ phát khi đăng ký hợp lệ

Đây là chốt an toàn cho lễ mở bán: **ai có link cũng đăng ký được và có vé ngay chỉ đúng khi sự kiện đặt `registrationMode = OPEN`.** Cách đăng ký là **một trường duy nhất** `events.registrationMode` với đúng 3 giá trị — không có cờ danh sách mời riêng, không kết hợp hai cờ:

| `registrationMode` | Ai đăng ký được | Vé phát khi nào |
|---|---|---|
| `OPEN` | Ai có link cũng đăng ký được; không cần danh sách mời | Ngay khi nộp form hợp lệ → `REGISTERED` |
| `APPROVAL` | Ai có link cũng đăng ký được; không cần danh sách mời | Sau khi BTC duyệt — trước đó ở `PENDING_APPROVAL`, chưa có vé / QR / thiệp / email thiệp |
| `INVITE_ONLY` | Chỉ SĐT có trong danh sách mời của sự kiện mới đăng ký được | Sau khi SĐT khớp danh sách mời **và** BTC duyệt — khớp danh sách rồi vẫn ở `PENDING_APPROVAL` cho tới khi duyệt |

**Danh sách mời (áp dụng khi `registrationMode = INVITE_ONLY`):**

- BTC nhập danh sách bằng file Excel theo file mẫu hệ thống (API #27): cột Họ tên (tuỳ chọn), **SĐT (bắt buộc)**, Email (tuỳ chọn), Sàn (tuỳ chọn, khớp theo tên Sàn của sự kiện), Loại người tham dự (tuỳ chọn, khớp theo mã §25.2), Khung giờ (tuỳ chọn, khớp theo nhãn khung).
- Nhập xong hệ thống báo: tổng số dòng, số dòng nhập được, số dòng trùng (trùng SĐT trong file hoặc đã có trong danh sách của sự kiện — bỏ qua, không tạo trùng), số dòng lỗi kèm số dòng và lý do (sai định dạng SĐT, Sàn/loại/khung không tồn tại). File gốc không lưu lại (§21).
- Khi đăng ký công khai ở chế độ `INVITE_ONLY`: server chuẩn hoá SĐT (§6.1) rồi đối chiếu danh sách mời của sự kiện. Không khớp → chặn bằng thông báo chung “Thông tin chưa có trong danh sách khách mời của sự kiện, vui lòng liên hệ BTC” — không nói SĐT nào có/không có trong danh sách cho người ngoài. Khớp → đăng ký ghi `inviteEntryId`, dòng mời chuyển trạng thái đã khớp; một dòng mời chỉ khớp 1 đăng ký đang hiệu lực.
- Khách có trong danh sách mời vẫn phải điền form (để có ảnh, email nhận thiệp và đồng ý §25.9) — danh sách mời không tự sinh đăng ký.

**Duyệt đăng ký (`registrationMode = APPROVAL`, hoặc `INVITE_ONLY` sau khi SĐT đã khớp danh sách mời):**

- Nộp form thành công → đăng ký ở trạng thái `PENDING_APPROVAL`: **chưa có mã vé, chưa có QR, chưa render thiệp, chưa gửi email thiệp, chưa đẩy dữ liệu ra ngoài như đăng ký chính thức.** Màn hình sau khi nộp nói rõ bằng câu thường: đã nhận đăng ký, BTC sẽ xác nhận, thiệp sẽ gửi qua email sau khi được duyệt. Đăng ký chờ duyệt giữ chỗ tạm ở các lớp sức chứa (§25.5).
- BTC duyệt (API #28) → đăng ký chuyển `REGISTERED` và hệ thống làm trọn cùng một luồng như đăng ký mở: sinh mã vé + QR, render thiệp, gửi email thiệp, đẩy dữ liệu (§25.8). Bấm duyệt 2 lần không sinh 2 vé (test §23).
- BTC từ chối (kèm lý do tuỳ chọn) → `REJECTED`: không phát vé, giải phóng chỗ đã giữ ngay, ghi audit; người bị từ chối nhận email thông báo ngắn (mẫu riêng, không đính thiệp) nếu sự kiện bật thông báo từ chối — mặc định bật theo preset lễ mở bán / nhà mẫu. Đăng ký lại bằng cùng SĐT sau khi bị từ chối được phép (§9.1).
- Quá giờ bắt đầu sự kiện mà đăng ký vẫn chờ duyệt thì tự chuyển `EXPIRED` khi job nhắc/quét chạy — không tự duyệt lặng.

### 25.5. Sức chứa bốn lớp — kiểm tra nguyên tử ở server

Một lần submit (công khai, tại quầy không dùng quyền vượt, hoặc duyệt một đăng ký) phải qua đủ các lớp đang bật, trong **cùng một transaction** với việc tạo/giữ đăng ký — theo đúng nguyên tắc nguyên tử của §6.6 và §7.3:

| Lớp | Nguồn giới hạn | Đơn vị tính | Ai được tính vào |
|---|---|---|---|
| 1. Toàn sự kiện | `events.capacity` (NULL = không giới hạn) | Số **người** = tổng (1 + `plannedGuestCount`) | Đăng ký ở `PENDING_APPROVAL`, `REGISTERED`, `CHECKED_IN` |
| 2. Khung giờ (khi bật) | `event_time_slots.capacity` (NULL = chỉ theo lớp 1) | Số **người** như lớp 1, trong khung đó | Như lớp 1, theo `timeSlotId` |
| 3. Sàn | `agencies.quota` (NULL = không đặt) | Số **đăng ký** của Sàn đó | Như lớp 1, theo `agencyId` |
| 4. Loại người tham dự | `attendee_types.quota` (NULL = không đặt) | Số **đăng ký** của loại đó | Như lớp 1, theo `attendeeTypeId` |

- Lớp nào đầy thì chặn ở lớp đó với mã lỗi và thông báo riêng (API #2): đầy toàn sự kiện, đầy khung giờ (gợi ý khung khác còn chỗ khi có), Sàn đã đủ hạn mức, loại đã đủ hạn mức. Không gộp thành một câu “hết chỗ” chung.
- Đăng ký chuyển sang `CANCELLED` / `REJECTED` / `EXPIRED` giải phóng cả phần giữ ở mọi lớp ngay trong transaction đổi trạng thái.
- Hạn mức gói SaaS (§17.9) vẫn áp dụng phía trên 4 lớp này như trước (dùng `capacity` hiệu dụng nhỏ hơn khi tính lớp 1).
- Quyền vượt duy nhất: lễ tân đăng ký tại quầy (§25.6) và Admin check-in hộ — phải tick xác nhận vượt + ghi lý do, ghi audit. Form công khai không có đường vượt.
- Danh sách Sàn quản lý qua API #37 (tạo/sửa/tắt Sàn theo sự kiện; Sàn tắt thì form công khai không hiện Sàn đó nữa, đăng ký cũ giữ nguyên Sàn).

### 25.6. Đăng ký tại quầy và người đi cùng

**Đăng ký tại quầy (khách đến thẳng):**

- Lễ tân (và BTC/Admin) mở chế độ “Đăng ký tại quầy” ở trang lễ tân (§10.1): hiện **chính form đăng ký của sự kiện** (cùng trường, cùng loại người tham dự, cùng khung giờ, cùng ô đồng ý §25.9 do khách tick ngay trên máy lễ tân) trên thiết bị của quầy — không có form rút gọn riêng, tránh hai nguồn dữ liệu lệch nhau.
- Khác form công khai ở đúng các điểm sau (API #29, kiểm tra vai trò ở server): **bỏ kiểm tra hạn đăng ký** và bỏ trạng thái `OPEN` (sự kiện `CLOSED` trong ngày diễn ra vẫn đăng ký tại quầy được); **không áp dụng chế độ duyệt và danh sách mời** (lễ tân đối chiếu trực tiếp tại quầy — đăng ký tại quầy vào thẳng `REGISTERED`); sức chứa vẫn kiểm tra, vượt thì chỉ đi đường vượt có xác nhận ở §25.5.
- Tạo xong: sinh vé + thiệp ngay như đăng ký thường, và lễ tân bấm check-in luôn trong cùng phiên (`checkInNow`) — khách không phải xếp hàng lại. Đăng ký ghi `registrationSource = WALK_IN`.
- Khách đến thẳng không có email: lễ tân vẫn tạo được đăng ký tại quầy với email để trống **chỉ trong luồng tại quầy** (vé in/đưa trực tiếp tại quầy; trường email của form công khai giữ nguyên bắt buộc §6.1) — điểm nới này chỉ áp cho API #29 có phiên lễ tân, không áp cho API #2.

**Người đi cùng:**

- Khi `companionsEnabled`: form khai `plannedGuestCount` (0–10) — số dự kiến, tính vào sức chứa lớp 1 và lớp 2 (§25.5), in trên thiệp/email dạng “Số người đi cùng dự kiến: n” khi n > 0.
- Khi check-in: hệ thống tự tính `checkedInPartySize = 1 + plannedGuestCount` và ghi cùng transaction check-in — lễ tân không nhập số người thực vào, không có cột `actualGuestCount` (§9.1). Chưa check-in thì `checkedInPartySize` là NULL. Dashboard phân biệt rõ “tổng vé đã check-in” (số đăng ký `CHECKED_IN`) và **“Tổng người dự kiến đã đến”** (tổng `checkedInPartySize` của đăng ký đã check-in) — nhãn phải nói đúng: đây là số theo đăng ký, không phải số đếm tại cửa.
- Khi tắt `companionsEnabled`: form không có trường người đi cùng, `plannedGuestCount` luôn 0, panel SUCCESS không hiện dòng "Đi cùng".
- **Sửa số người sau check-in (chỉ khi cần số chính xác):** BTC/Admin sửa `checkedInPartySize` trong chi tiết đăng ký (§10.4) — chỉ với đăng ký đã `CHECKED_IN`, phải nhập lý do, ghi audit `registration.party_size.change` kèm giá trị cũ/mới + người sửa + lý do. Không đưa việc sửa này vào luồng quét, không cho lễ tân sửa tại quầy.

### 25.7. Nhắc lịch tự động theo mốc

- Cấu hình ở `events.reminderConfig`: `{ autoEnabled, offsetsHours }` — mặc định chép từ preset (§25.1). Mốc tính ngược từ `events.startsAt` (ví dụ 24 = trước 1 ngày, 3 = trước 3 giờ).
- Job trên hàng đợi (§5) quét định kỳ (mỗi 15 phút) các sự kiện sắp bắt đầu: với mỗi mốc đã tới hạn, tạo việc gửi email `REMINDER` cho mọi đăng ký đang `REGISTERED` (đã có vé) của sự kiện — không gửi cho đăng ký chờ duyệt, đã huỷ, đã từ chối, đã check-in. Khoá chống trùng là (đăng ký, mốc) qua `jobs.dedupeKey` + `email_logs.reminderOffsetHours` (§9.1): chạy lại job không gửi trùng mốc (test §23).
- Nội dung email nhắc dùng mẫu `REMINDER` ở §8.4, cộng dòng khung giờ của đăng ký (khi có) và tổng số người dự kiến (khi bật người đi cùng) để khách xác nhận lại.
- Cách Admin bấm gửi hàng loạt (API #17) vẫn giữ nguyên và độc lập với mốc tự động; gửi tay không đánh dấu đã gửi mốc tự động và ngược lại, nhưng cả hai đều ghi `email_logs` để Dashboard đếm đúng.
- Sự kiện đổi giờ bắt đầu sau khi đã gửi một mốc: mốc đã gửi không gửi lại; mốc chưa gửi tính theo giờ mới. Đổi giờ có xem trước + cảnh báo theo §18.12.

### 25.8. Đẩy dữ liệu đăng ký ra nơi khác — một địa chỉ nhận, trong vòng vài phút

Khách đăng ký tham quan nhà mẫu phải tới tay sale phụ trách trong vài phút — xuất Excel cuối ngày không đạt việc này. Phase 1 làm đúng một cơ chế nhỏ:

- Mỗi sự kiện có tối đa 1 cấu hình đẩy ra (`event_integrations`, §25.11): bật/tắt, **1 địa chỉ nhận dạng URL HTTPS** do Admin dán vào (đầu nhận của bảng tính hoặc của hệ thống bán hàng — hệ thống không giữ tài khoản Google/CRM của tenant, không đồng bộ 2 chiều, §2.2), và các sự kiện dữ liệu muốn nhận — khai bằng đúng `eventKind` ở §25.11: đăng ký mới ở sự kiện mở (`REGISTRATION_CREATED`), duyệt đăng ký (`REGISTRATION_APPROVED`), check-in (`CHECKED_IN`).
- Thời điểm đẩy và `eventKind` tương ứng: đăng ký trở thành `REGISTERED` ngay khi tạo ở sự kiện `OPEN` (kể cả đăng ký tại quầy tạo thẳng `REGISTERED`) → `REGISTRATION_CREATED`; đăng ký trở thành `REGISTERED` nhờ BTC duyệt (chế độ `APPROVAL` / `INVITE_ONLY`) → `REGISTRATION_APPROVED` (một đăng ký chỉ phát một trong hai loại này, không phát cả hai); check-in thành công → `CHECKED_IN`. Đăng ký đang `PENDING_APPROVAL` chưa phát bản đẩy nào. Việc đẩy đi qua hàng đợi: **lần thử đầu tiên trong vòng 5 phút** kể từ sự kiện dữ liệu; lỗi thì thử lại tự động 3 lần với khoảng chờ tăng dần, sau đó dừng ở trạng thái lỗi cho Admin đẩy lại tay (API #30).
- Nội dung bản đẩy (JSON): mã đăng ký, mã vé, họ tên, SĐT, email, Sàn, loại người tham dự, khung giờ, số người đi cùng dự kiến, tổng người dự kiến đã đến (`checkedInPartySize`, chỉ khi đã check-in), trạng thái, các mốc thời gian (đăng ký, duyệt, check-in), và một khoá chống trùng của bản đẩy để đầu nhận khử trùng khi hệ thống thử lại. Bản đẩy được ký bằng chữ ký HMAC dùng khoá ký riêng của cấu hình (đặt ở Admin, lưu mã hoá như credential email §9.1, không trả lại qua API) — đầu nhận kiểm chứng được nguồn.
- Mọi lần đẩy ghi `integration_deliveries` (thời điểm, loại sự kiện dữ liệu, trạng thái, số lần thử, lỗi gần nhất); Dashboard hiện trạng thái đẩy gần nhất và số bản đang lỗi. Gửi thử ở Admin dùng bản ghi đánh dấu thử (`eventKind = TEST`), không tính là dữ liệu thật.
- **Mặc định cho sự kiện tham quan nhà mẫu — đẩy vào Google Sheets qua Apps Script mẫu:** hệ thống cung cấp sẵn một mẫu Google Apps Script (file mẫu + hướng dẫn từng bước trong Admin, §10.3 bước 3). Admin/IT của tenant mở bảng tính Google Sheets đích, mở Apps Script của chính bảng tính đó, dán nguyên mẫu, triển khai dạng Web App, rồi dán URL Web App về cấu hình đẩy dữ liệu của sự kiện làm `destinationUrl`. Từ đó mỗi bản đẩy là một lần gọi tới URL đó và mẫu Apps Script ghi **thêm đúng 1 dòng** vào sheet đích với các cột: thời gian đẩy, loại sự kiện dữ liệu, mã đăng ký, mã vé, họ tên, SĐT, email, Sàn, loại người tham dự, khung giờ, số người đi cùng dự kiến, tổng người dự kiến đã đến (chỉ khi đã check-in), trạng thái, các mốc thời gian (đăng ký, duyệt, check-in). Mẫu Apps Script phải: kiểm chứng chữ ký HMAC của bản đẩy bằng chính khoá ký của cấu hình (khoá này Admin đặt giống nhau ở cấu hình hệ thống và trong mẫu); khử trùng bằng `dedupeKey` của bản đẩy (ghi `dedupeKey` vào một cột của sheet và bỏ qua nếu đã có — thử lại không tạo dòng trùng); trả HTTP 200 chỉ sau khi đã ghi dòng. Hệ thống **không** giữ tài khoản Google của tenant, **không** dùng Google Sheets API / OAuth / service account — đường vào bảng tính duy nhất ở Phase 1 là URL Web App này. Mẫu Apps Script là tài sản hệ thống cung cấp kèm repo (thư mục `integration-templates/`), không phải code của tenant.
- Dữ liệu cá nhân chỉ rời hệ thống khi Admin của tenant chủ động bật và dán địa chỉ nhận; tắt cấu hình là dừng đẩy ngay (bản đang chờ trong hàng đợi bị huỷ). Việc bật cấu hình này ghi audit.
- **Công tắc tổng ở Super Admin (bật/tắt toàn hệ thống):** Super Admin có 1 công tắc tổng cho tính năng đẩy dữ liệu, đặt ở Cấu hình hệ thống (§10.6 nhóm 5, API #33 — trường `dataPushEnabled`, mặc định `true`). Khi Super Admin tắt công tắc này, **toàn bộ** việc đẩy dữ liệu dừng ngay trên toàn hệ thống (kể cả sự kiện đã bật cấu hình riêng — cấu hình riêng của sự kiện bị vô hiệu hoá tạm thời, giao diện Admin hiện rõ "Tính năng đẩy dữ liệu đang tắt bởi Super Admin" và không cho bật lại ở cấp sự kiện; bản đang chờ trong hàng đợi bị huỷ). Khi Super Admin bật lại, cấu hình riêng của từng sự kiện áp dụng như trước (không cần cấu hình lại). Mọi lần bật/tắt công tắc tổng ghi audit `system.config.change`.

### 25.9. Đồng ý xử lý dữ liệu cá nhân trên form — 1 ô đồng ý + trang Chính sách quyền riêng tư chi tiết

> **Khung pháp lý áp dụng (ghi để pháp chế đối chiếu, không phải tư vấn pháp lý):** Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân đã hết hiệu lực từ 01/01/2026; từ 01/01/2026 áp dụng **Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15** và **Nghị định 356/2025/NĐ-CP** hướng dẫn thi hành. Quyết định của chủ nền tảng ngày 2026-11-18: form dùng **1 ô đồng ý duy nhất** (đồng ý với Chính sách quyền riêng tư) thay cho 3 ô riêng từng mục đích như bản trước — đổi lại, **trang Chính sách quyền riêng tư phải viết chi tiết đầy đủ theo luật** để khách đọc và hiểu rõ trước khi tick. Lưu ý rủi ro pháp lý (ghi để pháp chế đối chiếu): gộp đồng ý tiếp thị và hiện ảnh LCD vào cùng 1 ô bắt buộc nghĩa là khách không thể từ chối riêng 2 việc này mà vẫn đăng ký được; đồng ý tiếp thị theo luật phải tự nguyện và tách riêng. Chủ nền tảng chấp nhận rủi ro này và bù bằng quyền từ chối / rút lại tiếp thị bất cứ lúc nào (xem dưới) + pháp chế duyệt toàn văn trang chính sách trước sự kiện đầu tiên (F.7). Văn bản đồng ý cuối cùng và trang Chính sách **phải được pháp chế của chủ dữ liệu duyệt trước khi mở sự kiện đầu tiên** — đây là điều kiện vận hành (F.7), AI/dev không tự soạn văn bản pháp lý cuối cùng và spec này không thay tư vấn pháp lý.

Thiết kế bắt buộc trên form (công khai và tại quầy):

- **1 ô đồng ý duy nhất**, mặc định **không được tích**: "Tôi đã đọc và đồng ý với [Chính sách quyền riêng tư](/privacy)" — cụm "Chính sách quyền riêng tư" là link mở trang chính sách (xem dưới) ở tab mới. Không tick ô này thì không nộp được form (client + server đều chặn, `422 CONSENT_REQUIRED`).
- **Trang Chính sách quyền riêng tư** (route công khai `/privacy`, mở được khi chưa đăng nhập; link này cũng đặt ở chân trang landing và chân form đăng ký): viết chi tiết, dễ hiểu, đủ các mục theo Luật 91/2025 — (1) đơn vị kiểm soát dữ liệu là ai (ban tổ chức sự kiện + đơn vị vận hành nền tảng, kèm thông tin liên hệ); (2) thu thập dữ liệu gì (họ tên, SĐT, email, ảnh đại diện, Sàn, loại người tham dự, khung giờ, số người đi cùng); (3) dùng để làm gì — liệt kê đủ từng mục đích: tổ chức sự kiện này (tạo vé, gửi thiệp và nhắc lịch qua email, check-in), hiện họ tên + ảnh trên màn hình chào (LCD) tại quầy khi check-in, gửi thông tin sự kiện / ưu đãi / quảng cáo về dự án; (4) cơ sở pháp lý; (5) dữ liệu được xử lý bởi ban tổ chức sự kiện **và bởi đơn vị vận hành nền tảng** (Super Admin của chủ nền tảng có thể truy cập dữ liệu đăng ký để vận hành/hỗ trợ, mọi lần truy cập đều ghi nhật ký — §17.8); (6) giữ dữ liệu bao lâu + cách xoá; (7) quyền của người dự (xem, sửa, xoá, rút lại đồng ý, khiếu nại) và cách thực hiện (liên hệ BTC — đường liên hệ ghi rõ trên trang); (8) chia sẻ dữ liệu với ai (nếu có); (9) biện pháp bảo mật. Pháp chế duyệt toàn văn trang này trước sự kiện đầu tiên (F.7); đổi văn bản = tăng `textVersion`, đăng ký cũ giữ nguyên bản ghi theo phiên bản đã hiện cho họ. Nội dung trang trong code là bản nháp chi tiết theo các mục trên, ghi rõ "chờ pháp chế duyệt" trong seed/cấu hình (không hiện chữ nháp ra cho khách).
- **Từ chối tiếp thị bất cứ lúc nào:** dù đã tick ô đồng ý chung, người dự có quyền từ chối nhận tiếp thị bất cứ lúc nào — mỗi email tiếp thị phải có link huỷ đăng ký, và liên hệ BTC để dừng. Admin ghi nhận từ chối vào `registration_consents` (dòng mới, không sửa dòng cũ) và hệ thống loại người đó khỏi mọi lần gửi quảng bá sau đó.
- **Ảnh trên màn chào LCD:** hiện ảnh thật **chỉ khi người dự đã tải ảnh đại diện lên**; chưa tải ảnh thì màn chào dùng avatar initials thay ảnh thật (§10.2). Họ tên vẫn hiện trên màn chào (trang chính sách nêu rõ điều này). Người dự liên hệ BTC để yêu cầu không hiện ảnh — Admin ghi nhận và các lần hiện LCD sau đó dùng initials.
- Văn bản đồng ý lấy từ `events.consentConfig` (phiên bản văn bản `textVersion` do pháp chế cấp); đổi văn bản = tăng `textVersion`, đăng ký cũ giữ nguyên bản ghi theo phiên bản đã hiện cho họ.
- Mỗi lần tick ghi 1 dòng `registration_consents` (§25.11): đăng ký, khoá mục đích `PRIVACY_POLICY`, đồng ý hay không, `textVersion`, toàn văn/hàm băm của văn bản đã hiện, thời gian, IP + user-agent, nguồn (form công khai / tại quầy). Đây là bằng chứng đồng ý — Admin xem được trong chi tiết đăng ký, xuất được kèm dữ liệu đăng ký khi có yêu cầu kiểm tra.
- Rút lại đồng ý: người dự liên hệ BTC (đường liên hệ ghi ngay dưới ô đồng ý và trên trang chính sách); Admin ghi nhận rút lại vào cùng bảng (dòng mới, không sửa dòng cũ) và hệ thống dừng ngay việc tương ứng — rút tiếp thị thì loại khỏi mọi lần gửi quảng bá sau đó; rút hiện ảnh LCD thì các lần hiện LCD sau đó dùng initials; rút toàn bộ đồng ý xử lý dữ liệu thì xử lý như yêu cầu xoá dữ liệu ở §12.4/§21.
- Dòng chữ dưới form trước đây (§12.4 bản cũ) không thay thế ô này; form thiếu ô đồng ý là FAIL nghiệm thu (§15).

### 25.10. Dự phòng mất mạng tại quầy — Phase 1 làm tới danh sách in, Phase 2 mới quét offline

Hội trường đông người dễ sập wifi. Phase 1 chốt mức dự phòng sau — làm đủ mức này là đạt, không hứa quét offline:

**Trước sự kiện (chuẩn bị, Admin/lễ tân làm trong Admin):**

- Nút “Tải danh sách dự phòng” (API #31) xuất bản in được, **nhóm theo Sàn** (tách tiếp theo khung giờ khi sự kiện bật khung giờ; đánh dấu loại VIP ở cột loại), gồm: STT, họ tên, SĐT (đầy đủ — đây là tài liệu nội bộ tại quầy, giữ như tài liệu chứa dữ liệu cá nhân §12.4), mã vé, loại người tham dự, trạng thái, số người đi cùng dự kiến, và **cột trống để lễ tân đánh dấu giấy** (đã vào). Đầu danh sách ghi rõ thời điểm chốt số liệu và câu “Đăng ký sau thời điểm này chỉ có trên hệ thống”.
- Cùng nút đó có bản **danh sách chỉ-đọc tải về máy lễ tân** (cùng nội dung, dạng file mở ngoại tuyến được): lễ tân tải sẵn trước giờ mở quầy để khi mất mạng vẫn tra được tên/mã vé trên máy mình. Bản này chỉ để **đối chiếu**, không ghi check-in, không đồng bộ — file chứa dữ liệu cá nhân nên máy lễ tân phải có khoá màn hình và xoá file sau sự kiện (hướng dẫn ghi ngay trên trang tải).
- Trang sự kiện hiện danh sách chuẩn bị ngày sự kiện bằng câu thường: in danh sách theo Sàn, tải danh sách về máy lễ tân, chuẩn bị **một đường 4G dự phòng không dùng chung wifi hội trường** (việc vận hành của BTC — hệ thống chỉ nhắc và ghi trạng thái đã chuẩn bị khi Admin tick xác nhận).

**Trong sự kiện khi mất mạng:**

- Còn 4G: lễ tân chuyển thiết bị sang 4G và quét tiếp bình thường — không cần chế độ riêng trong hệ thống.
- Mất hẳn mạng: lễ tân đối chiếu khách trên danh sách in, đánh dấu giấy (giờ vào), khách vào bình thường — không giữ khách ở quầy vì hệ thống. Sau khi có mạng, BTC đối chiếu giấy và cập nhật check-in trên hệ thống; nếu số người thực tế khác số dự kiến thì BTC sửa `checkedInPartySize` trong chi tiết đăng ký, có ghi audit (§25.6).
- Có mạng lại: lễ tân/Admin đối soát theo danh sách giấy bằng check-in tay / check-in hộ (§10.1, API #12), ghi rõ trong chi tiết là đối soát sau mất mạng; số liệu Dashboard chỉ tính sau khi đối soát xong — trang sự kiện hiện cảnh báo “còn bản ghi giấy chưa đối soát” cho tới khi Admin xác nhận đã đối soát xong.

**Hoãn Phase 2 (không làm ở Phase 1, §2.2):** quét QR và ghi check-in ngay trên thiết bị khi không có mạng rồi tự đồng bộ khi có mạng (rủi ro trùng/xung đột cao), và quét phối hợp nhiều điểm vào cùng lúc. Nâng cấp này cần spec riêng về hàng đợi trên thiết bị và xử lý xung đột.

### 25.11. Dữ liệu và API bổ sung của mục này

Tên bảng/cột dùng đúng như dưới đây; cùng quy tắc `tenantId` + RLS ở đầu §9.1 và §9.2. Các endpoint đã khai ở §9.3 (số 25–31); mục này chỉ khai dữ liệu.

**`attendee_types`**: `id`, `tenantId FK`, `eventId FK`, `code text` (ổn định trong sự kiện, unique (eventId, code)), `name`, `colorHex` (`#RRGGBB`), `quota int NULL`, `publicSelectable bool`, `receptionNote text NULL`, `sortOrder int`, `isActive bool`.

**`event_time_slots`**: `id`, `tenantId FK`, `eventId FK`, `label`, `startsAt`, `endsAt` (endsAt > startsAt, trong ngày sự kiện), `capacity int NULL`, `sortOrder int`, `isActive bool`.

**`invite_imports`**: `id`, `tenantId FK`, `eventId FK`, `importedBy FK → users`, `totalRows int`, `importedCount int`, `duplicateCount int`, `errorCount int`, `errors jsonb` (số dòng + lý do), `createdAt`. File gốc không lưu (§21).

**`invite_list_entries`**: `id`, `tenantId FK`, `eventId FK`, `importId FK → invite_imports`, `fullName NULL`, `phone` (đã chuẩn hoá §6.1), `email NULL`, `agencyId FK NULL`, `attendeeTypeId FK NULL`, `timeSlotId FK NULL`, `status` enum `INVITED,CLAIMED`, `registrationId FK NULL`, `createdAt`. Partial unique: `(eventId, phone)` với `status = 'INVITED'` chưa khớp — một SĐT chỉ có 1 dòng mời đang chờ trong sự kiện.

**`event_integrations`**: `id`, `tenantId FK`, `eventId FK UNIQUE`, `enabled bool`, `destinationUrl text`, `signingSecretEncrypted text NULL`, `events jsonb` (danh sách `eventKind` muốn nhận — dùng đúng enum của `integration_deliveries.eventKind` dưới đây), `updatedBy`, `updatedAt`. Khoá ký mã hoá bằng `APP_ENCRYPTION_KEY` (§13), API chỉ trả `hasSigningSecret: true/false`.

**`integration_deliveries`**: `id`, `tenantId FK`, `eventId FK`, `integrationId FK`, `registrationId FK NULL` (NULL với bản gửi thử), `eventKind` enum `REGISTRATION_CREATED,REGISTRATION_APPROVED,CHECKED_IN,TEST` (`REGISTRATION_CREATED` = đăng ký thành `REGISTERED` ngay khi tạo ở sự kiện `OPEN` / tại quầy; `REGISTRATION_APPROVED` = thành `REGISTERED` nhờ duyệt; một đăng ký chỉ phát một trong hai), `dedupeKey text UNIQUE`, `status` enum `QUEUED,SENT,FAILED`, `attempts int`, `lastError text NULL`, `createdAt`, `sentAt NULL`.

**`registration_consents`**: `id`, `tenantId FK`, `registrationId FK`, `purposeKey` enum `PRIVACY_POLICY` (mục đích duy nhất, §25.9), `granted bool`, `textVersion text`, `textHash text`, `source` enum `PUBLIC,WALK_IN,ADMIN_RECORD`, `ip NULL`, `userAgent NULL`, `createdAt`. Rút lại đồng ý = thêm dòng mới cùng `purposeKey` với `granted = false`; không sửa/xoá dòng cũ. Index (registrationId, purposeKey, createdAt).

**Cột bổ sung đã khai trong §9.1:** `events.presetKey/registrationMode/slotsEnabled/companionsEnabled/reminderConfig/consentConfig/embedConfig`, `registrations.attendeeTypeId/timeSlotId/plannedGuestCount/checkedInPartySize/registrationSource/inviteEntryId/approvedBy/approvedAt/rejectionReason` (không có `actualGuestCount`), `agencies.quota`, `email_logs.reminderOffsetHours`, `events.notifyOnRejection`, bảng `jobs`.

---

## 26. Nhúng form vào trang web có sẵn của khách — khung, đoạn mã 1 dòng, danh sách trang được phép

> Tình huống của mục này: khách không muốn dùng landing page của hệ thống vì họ đã có sẵn một trang web / trang giới thiệu riêng, và chỉ muốn đặt form đăng ký của sự kiện vào trang đó. Mục này cho phép việc đó mà không tạo ra một luồng đăng ký thứ hai: bản nhúng là **đúng form §6**, đặt trong một khung trên trang của khách, submit qua **đúng API #2**, chịu **đúng mọi kiểm tra** ở §6, §25.4, §25.5 và §25.9. Khi mục này mâu thuẫn với các mục trước về việc nhúng, mục này thắng; về nghiệp vụ đăng ký, các mục trước thắng.

### 26.1. Cấu hình theo từng sự kiện — công tắc tắt mặc định và danh sách trang được phép

Mỗi sự kiện có một cấu hình nhúng riêng, lưu ở `events.embedConfig` (§9.1), sửa qua API #32 (§10.4):

| Mục | Giá trị | Quy tắc |
|---|---|---|
| Cho phép nhúng (`enabled`) | `true` / `false`, **mặc định `false`** | Tắt thì địa chỉ bản nhúng trả về lỗi và không trang nào đặt được form trong khung (§26.3). Mỗi sự kiện bật/tắt độc lập — bật cho sự kiện này không mở nhúng cho sự kiện khác |
| Các trang được phép nhúng (`allowedOrigins`) | Danh sách tối đa 10 địa chỉ gốc | Bắt buộc có ít nhất 1 mục hợp lệ mới bật được. Mỗi mục là một **địa chỉ gốc**: giao thức + tên miền (+ cổng nếu có), ví dụ `https://skyzen.vn`. Không có đường dẫn, không có ký tự thay thế |

Quy tắc chuẩn hoá và khớp danh sách — làm ở server khi lưu (API #32) và dùng đúng kết quả đã chuẩn hoá khi bảo vệ khung:

- Admin chỉ cần gõ tên miền (ví dụ `skyzen.vn`): hệ thống tự thêm `https://`, viết thường tên miền, bỏ dấu `/` cuối và mọi đường dẫn nếu Admin dán cả địa chỉ trang, và loại các mục trùng nhau.
- Khớp là **khớp chính xác từng địa chỉ gốc**: `https://skyzen.vn` không bao gồm `https://www.skyzen.vn` và không bao gồm bất kỳ tên miền con nào — muốn những địa chỉ đó nhúng được thì liệt kê từng địa chỉ một dòng riêng.
- Mục chứa ký tự thay thế (`*`), mục không phải tên miền hợp lệ, hoặc mục dùng giao thức không an toàn bị từ chối khi lưu (`422 EMBED_ORIGIN_INVALID`, §9.3 #32). Ngoại lệ duy nhất cho giao thức không an toàn là địa chỉ máy phát triển nội bộ (`localhost`) ở môi trường Dev/Staging, không áp dụng ở Production.
- Thay đổi công tắc hoặc danh sách có hiệu lực ngay khi lưu: thêm một trang là trang đó nhúng được ngay; gỡ một trang hoặc tắt công tắc là trang đó ngừng hiển thị form trong khung ở lần tải tiếp theo, không cần deploy lại.

### 26.2. Hai cách dán — đoạn mã khung và đoạn mã 1 dòng

Hệ thống cấp sẵn cả hai cách cho mỗi sự kiện (API #32 dựng sẵn, Admin chỉ sao chép — §10.4). Địa chỉ trong cả hai cách dựng từ **domain hiệu lực của sự kiện** (§17.6) tại thời điểm Admin lấy đoạn mã; khách không tự sửa địa chỉ này.

**Cách 1 — Nhúng khung (dán một đoạn mã, form hiện ngay trong trang):**

```html
<iframe src="https://<domain hiệu lực>/e/<eventSlug>/embed"
        title="Form đăng ký <tên sự kiện>"
        style="width:100%;border:0;display:block"
        loading="lazy"></iframe>
```

Cách này không tự đổi chiều cao: khung lấy chiều cao do trang bản nhúng báo về nếu trang của khách có đoạn lắng nghe ở §26.6; nơi không gắn đoạn lắng nghe đó, Admin hướng dẫn khách đặt thêm thuộc tính chiều cao cố định đủ cho form trên trang của họ. Vì hạn chế này, cách 2 là cách được khuyến nghị mặc định trong giao diện Admin.

**Cách 2 — Đoạn mã 1 dòng (tự tạo khung và tự co giãn chiều cao):**

```html
<script async src="https://<domain hiệu lực>/embed.js" data-event="<eventSlug>"></script>
```

Dán 1 dòng này vào đúng vị trí muốn form xuất hiện trên trang của khách. Tệp `/embed.js` phục vụ từ chính domain hiệu lực của sự kiện, không qua dịch vụ bên ngoài, và làm đúng các việc sau:

1. Tự suy ra nguồn của chính nó từ địa chỉ tệp đang chạy (không tin địa chỉ do trang của khách truyền vào), rồi tạo một khung tại vị trí của dòng mã, trỏ tới `https://<chính nguồn đó>/e/<eventSlug>/embed`, bề rộng 100%, không viền, không thanh cuộn riêng.
2. Lắng nghe sự kiện báo về từ khung (§26.6): chỉ nhận sự kiện có nguồn gửi đúng bằng nguồn của khung và đúng cửa sổ khung đã tạo; sự kiện đổi chiều cao thì đặt lại chiều cao khung theo đúng số nhận được (cộng lề an toàn nhỏ), sự kiện đăng ký thành công thì chuyển tiếp nguyên vẹn cho trang của khách theo §26.6.
3. Chiều cao khởi tạo trước khi nhận được số đo đầu tiên: 720px. Nếu trang của khách đặt dòng mã này nhiều lần cho cùng một sự kiện, mỗi lần tạo một khung riêng độc lập.
4. Tệp này không thu thập dữ liệu, không đọc nội dung trang của khách, không tự gắn thêm bất kỳ mã theo dõi nào của hệ thống vào trang của khách.

### 26.3. Chỉ các trang trong danh sách mới nhúng được — cơ chế chặn ở server

Đây là chốt an toàn của mục này (§12.7). Nếu bất kỳ trang nào cũng nhúng được form, người ngoài sẽ dựng một trang giả có form của hệ thống nằm trong, khiến sale tưởng đang đăng ký trên trang chính thức và nộp thông tin cho trang giả đó. Cơ chế chặn:

- Phản hồi của route `/e/[eventSlug]/embed` luôn kèm chỉ thị bảo vệ khung (tiêu đề `Content-Security-Policy` với chỉ thị `frame-ancestors`) do server dựng từ cấu hình của chính sự kiện đó:
  - Nhúng đang **tắt** (hoặc danh sách rỗng/không hợp lệ): `frame-ancestors 'none'`, kèm chỉ thị cấm đặt trong khung tương đương — đồng thời route trả **lỗi 403** với một trang thông báo trung tính “Form đăng ký này chưa được mở nhúng”, không render form, kể cả khi mở trực tiếp bằng địa chỉ.
  - Nhúng đang **bật**: `frame-ancestors` liệt kê đúng từng địa chỉ gốc trong `allowedOrigins` đã chuẩn hoá, không thêm, không bớt, không ký tự thay thế. Chỉ thị cấm đặt trong khung dạng cũ (không liệt kê được nhiều địa chỉ) **không** được gửi kèm ở trường hợp này, vì nó sẽ chặn cả các trang hợp lệ.
- Mọi route công khai còn lại — landing `/e/[eventSlug]`, trang thiệp `/t/[ticketCode]` — và mọi route nội bộ (Admin, lễ tân, LCD) luôn gửi `frame-ancestors 'none'`: bản nhúng là bề mặt duy nhất được phép nằm trong khung của trang khác.
- Việc chặn dựa vào địa chỉ gốc của **trang đang chứa khung** do trình duyệt tự đối chiếu với chỉ thị trên — server không tin bất kỳ giá trị địa chỉ trang chứa nào do mã phía khách gửi lên, và không có tham số truy vấn nào tắt được cơ chế này.
- Lưu ý giới hạn phải nói rõ trong tài liệu bàn giao: cơ chế này chặn việc **đặt form trong khung** ở trang ngoài danh sách. Nó không chứng thực nội dung của chính các trang đã được phép — một trang trong danh sách bị xâm nhập là việc của chủ trang đó; vì vậy danh sách chỉ nên gồm các trang do chính khách / tenant kiểm soát.

### 26.4. Giao diện bản nhúng — gọn, nền trong suốt, dùng branding đã phân giải

Route `/e/[eventSlug]/embed` render cùng component form §6 ở chế độ gọn:

- **Chỉ có:** một dòng tiêu đề nhỏ (tên sự kiện + ngày giờ, một dòng), form đăng ký đầy đủ (§6.1), và màn hình thành công (§26.5). **Không có:** phần giới thiệu đầu trang (hero), đếm ngược, giới thiệu/agenda, địa điểm/bản đồ, chân trang của landing (§19.4.2) — khách đã có nội dung giới thiệu trên trang của họ, bản nhúng không lặp lại.
- **Nền trong suốt:** trang bản nhúng không đặt màu nền cho thân trang (cho phép hiện xuyên qua nền của trang chứa), form nằm trên nền trong suốt đó; các ô nhập vẫn có viền và nền đủ tương phản để đọc và gõ được trên cả nền sáng và nền tối của trang chứa.
- **Màu và font:** dùng đúng branding đã phân giải (§19.3) — màu chính cho nút gửi và trạng thái chọn, màu phụ, font — giống hệt form trên landing của cùng sự kiện. Không có bộ màu riêng cho bản nhúng.
- **Kích thước:** một cột như §6.2, bề rộng tối đa bằng bề rộng khung khách cấp, khoảng cách gọn hơn landing nhưng ô nhập vẫn cao ≥ 48px và nút gửi vẫn cố định cuối form trong khung.
- Trạng thái đóng đăng ký / chưa mở / đã đủ chỗ hiện bằng đúng thông báo của §6.2 ở dạng gọn trong khung, không chuyển người dùng sang landing.
- Nội dung trong bản nhúng vẫn qua làm sạch và escape như landing (§12.1, §19.4.3); bản nhúng không có thẻ chia sẻ riêng — trang của khách tự chịu phần giới thiệu và chia sẻ của trang đó.

### 26.5. Màn hình thành công trong khung

Sau khi submit thành công, màn hình thành công (§8.1) hiện **ngay trong khung**, thay phần form — trang của khách không tải lại, người đăng ký không rời trang:

- Thiệp xem trước co vừa bề rộng khung; trạng thái chờ duyệt ở sự kiện phải duyệt hiện bằng đúng câu thường của §25.4 trong khung.
- Nút **“Tải thiệp về”** mở trang thiệp `/t/[ticketCode]` ở **tab mới** (thuộc tính mở tab mới + chống lộ nguồn tham chiếu), tại đó nút tải về hoạt động theo §8.3. Không tải file trực tiếp bên trong khung: trên iPhone việc tải trong khung dễ bị trình duyệt chặn lặng, sale tưởng thiệp không tải được.
- Nút **“Gửi qua Email”** giữ nguyên trong khung theo §8.3 (gọi server gửi thật, không rời khung). Mọi liên kết khác trong bản nhúng mà đích là trang ngoài khung (trang thiệp, liên hệ BTC) đều mở tab mới hoặc điều hướng toàn trang theo đúng cú nhấp của người dùng — mã trong khung không tự điều hướng trang của khách.
- Màn hình trùng SĐT (§6.5) cũng hiện trong khung theo cùng quy tắc: nút xem thiệp mở tab mới.

### 26.6. Co giãn chiều cao và báo về trang của khách — chỉ mã sự kiện, không dữ liệu cá nhân

Khung và trang của khách liên lạc bằng cơ chế sự kiện giữa các cửa sổ của trình duyệt (`postMessage`). Có đúng 3 loại sự kiện, gửi từ trang bản nhúng tới trang đang chứa khung:

| Loại sự kiện (`type`) | Khi nào gửi | Dữ liệu đi kèm — đúng các trường này, không thêm |
|---|---|---|
| `picity:embed:height` | Khi tải xong, khi nội dung đổi chiều cao (hiện lỗi nhập liệu, mở thêm trường, đổi khung giờ), và khi chuyển sang màn thành công | `{ type, eventSlug, height }` — `height` là chiều cao nội dung theo điểm ảnh |
| `picity:registration:submitted` | Đúng 1 lần, ngay khi một đăng ký **mới** được server chấp nhận (API #2 trả thành công) | `{ type, eventSlug, outcome }` — `outcome` là `REGISTERED` khi có vé ngay hoặc `PENDING_APPROVAL` khi chờ duyệt |
| `picity:embed:ready` | Khi form đã render xong trong khung | `{ type, eventSlug }` |

Quy tắc bảo mật bắt buộc cho kênh này (§12.7):

- **Chỉ gửi mã sự kiện:** `eventSlug` là dữ kiện định danh duy nhất về sự kiện được phép đi qua kênh này. **Tuyệt đối không gửi** họ tên, SĐT, Email, mã vé, mã đăng ký, Sàn, loại người tham dự, số người đi cùng, nội dung trường tuỳ biến hay trạng thái check-in — dù trang chứa là trang đã được phép. Lý do: trang của khách gắn đủ loại mã đo lường của bên thứ ba; dữ liệu cá nhân đi qua kênh này sẽ lọt vào mọi mã đang lắng nghe trên trang đó.
- **Chỉ gửi tới đúng địa chỉ của trang đang chứa khung:** địa chỉ nhận của mỗi lần gửi là địa chỉ gốc của trang chứa, lấy từ nguồn tham chiếu của trang bản nhúng, và địa chỉ đó phải nằm trong `allowedOrigins` của sự kiện — không nằm trong danh sách thì không gửi sự kiện nào cả (form vẫn hoạt động, chỉ thiếu co giãn tự động và báo chuyển đổi). Không bao giờ dùng ký tự thay thế tất cả làm địa chỉ nhận.
- Sự kiện màn hình trùng SĐT (§6.5), lỗi nhập liệu và lỗi hệ thống **không** phát `picity:registration:submitted` — khách không bị đếm trùng một chuyển đổi không có đăng ký mới.
- Phía trang của khách (và tệp `/embed.js` khi chuyển tiếp) phải tự kiểm tra nguồn gửi của sự kiện bằng đúng nguồn của khung trước khi dùng; hệ thống cung cấp đoạn lắng nghe mẫu dưới đây trong tài liệu bàn giao cho khách và trong mục xem trước ở Admin.

Đoạn lắng nghe mẫu cho trang của khách — khách dùng sự kiện này để bắn điểm đo chuyển đổi của chính họ (ví dụ Facebook Pixel hoặc Google Analytics); không có sự kiện này, trang của khách không biết đăng ký đã xong vì việc đăng ký xảy ra bên trong khung khác nguồn:

```js
window.addEventListener('message', (e) => {
  if (e.origin !== 'https://<domain hiệu lực>') return; // chỉ nhận từ khung của hệ thống
  const d = e.data || {};
  if (d.type === 'picity:embed:height') {
    // Chỉ cần khi dán bằng đoạn mã khung (cách 1); đoạn mã 1 dòng đã tự làm việc này
    const f = document.querySelector('iframe[src*="/e/' + d.eventSlug + '/embed"]');
    if (f) f.style.height = d.height + 'px';
  }
  if (d.type === 'picity:registration:submitted') {
    // Gắn điểm đo của khách tại đây, ví dụ:
    // fbq('track', 'CompleteRegistration');
    // gtag('event', 'sign_up', { event_category: d.eventSlug });
  }
});
```

Khách tự quyết định gắn điểm đo nào; hệ thống không gắn Pixel/Analytics của khách, không nhận mã đo của khách vào cấu hình, và không đo thay khách ở phía trang của khách.

### 26.7. Trình bày cho người mua và bàn giao cho khách

- Mục cấu hình ở Admin (§10.4) chỉ dùng câu thường theo §18.2: công tắc “Cho phép nhúng vào trang web khác”, ô “Các trang được phép nhúng” (mỗi trang một dòng, chỉ cần gõ tên miền), và 2 khối sao chép ghi “Đoạn mã nhúng khung — dán vào trang của bạn, form hiện ngay” và “Đoạn mã 1 dòng — tự co giãn chiều cao”. Tên cơ chế bên dưới (khung lồng, chỉ thị bảo vệ khung, kênh sự kiện giữa các cửa sổ) không hiện cho người mua; chúng chỉ nằm ở spec này, code và log.
- Đây là chỗ kỹ thuật dạng sao chép thứ ba theo §18.6: người mua không sửa giá trị trong đoạn mã, không nhập địa chỉ khung bằng tay. Đoạn mã luôn do API #32 dựng từ domain hiệu lực hiện tại — domain chính đổi thì Admin lấy lại đoạn mã mới; đoạn mã cũ trỏ vào domain cũ vẫn mở được bản nhúng chừng nào domain đó còn phân giải về đúng sự kiện (§17.6).
- Tài liệu bàn giao cho khách gồm: 2 đoạn mã của sự kiện, đoạn lắng nghe mẫu ở §26.6, và 3 lưu ý bằng câu thường — chỉ các trang đã khai trong danh sách mới hiện form; muốn hiện thêm ở trang khác thì báo Admin thêm trang đó trước; và nút tải thiệp mở tab mới là chủ đích để tránh bị chặn trên iPhone.
- Tắt nhúng hoặc gỡ một trang khỏi danh sách là thao tác Admin làm chủ động khi sự kiện kết thúc hoặc khi trang của khách đổi chủ sở hữu; hệ thống không tự tắt theo lịch.

---

## 27. Agent Skills cho Antigravity — bộ tối thiểu, cách cài đúng chỗ, và ràng buộc skill không thắng spec

> Mục này trả lời việc người phụ trách dùng Antigravity và muốn dùng các skill trên GitHub để giao diện bớt giống mẫu mặc định của AI. Các repo kể ở mục này đã được kiểm chứng tồn tại ngày 12/11/2026. Số sao của repo thay đổi mỗi ngày nên spec này **không** ghi số sao làm dữ kiện khoá — số sao, nếu có nhắc ở nơi khác, chỉ là tham khảo. Khi mục này mâu thuẫn với các mục trước về nghiệp vụ, branding hay luồng, các mục trước thắng; mục này chỉ quyết định việc dùng skill.

### 27.1. Antigravity đọc skill và `AGENTS.md` như thế nào

- `AGENTS.md` ở gốc repo được nạp ở mọi lượt làm việc. Vì vậy luật về skill nằm ngay trong `AGENTS.md` ở F.5, không chỉ nằm ở mục này.
- Skill dùng định dạng Agent Skills: mỗi skill là một thư mục chứa file `SKILL.md`, đặt ở `.agents/skills/<tên>/SKILL.md` trong không gian làm việc (workspace) của repo. Skill chỉ được nạp khi việc đang làm khớp với mô tả của skill, không nạp ở mọi lượt như `AGENTS.md`.
- Skill của dự án phải nằm trong repo và commit vào Git, để mọi máy và mọi thành viên mở repo đều có đúng cùng một bộ skill. Không cài skill của dự án vào thư mục cá nhân ngoài repo.
- **Không** dùng cách cài qua chợ plugin của Claude trong spec này: đó là cách cài của Claude Code, không phải của Antigravity. **Không** cài skill của dự án vào thư mục skill cá nhân của Claude hay vào thư mục `.agents/skills` ở thư mục nhà — Antigravity không đọc skill của dự án ở hai chỗ đó, nó chỉ đọc `.agents/skills/` trong repo.

### 27.2. Bộ tối thiểu cho Phase 1 — chỉ ba thành phần này là bắt buộc

Bốn skill chống giao diện na ná AI được nhắc tới nhiều nhất (`frontend-design`, `ui-ux-pro-max`, `taste-skill`, `impeccable`) chồng nhau về việc: cùng chọn hướng thẩm mỹ, cùng liệt kê kiểu mặc định cần tránh. Cài cả bốn cùng lúc làm AI nhận nhiều hướng dẫn trái nhau và không còn một hướng thẩm mỹ duy nhất để đối chiếu. Vì vậy Phase 1 chốt bộ tối thiểu sau, mỗi thành phần một việc riêng, không chồng nhau:

| Thành phần | Repo nguồn | Bản chất đúng | Dùng ở task nào, để làm gì |
|---|---|---|---|
| `frontend-design` | `anthropics/skills`, đường dẫn trong repo nguồn `skills/frontend-design`, giấy phép Apache-2.0 | Skill hướng thẩm mỹ: chọn một hướng thẩm mỹ riêng cho sản phẩm trước khi viết mã, rồi tự kiểm tra kết quả với danh sách các kiểu mặc định của AI để thay đi | **Hướng thẩm mỹ chính duy nhất** của dự án. Dùng ở T3 (form, landing, bản nhúng) và T6 (Admin) |
| `web-design-guidelines` | `vercel-labs/agent-skills`, skill `web-design-guidelines` | Skill **chỉ rà soát**: nó không sinh giao diện. Mỗi lần chạy, nó tự lấy bộ quy tắc mới nhất từ repo `vercel-labs/web-interface-guidelines` (file `command.md`) rồi rà soát file giao diện về khả năng tiếp cận và trải nghiệm, báo theo từng file/dòng. Repo skill không có file giấy phép riêng; bộ quy tắc được lấy về là MIT | Dùng ở T8, sau khi giao diện đã có, để rà soát trước nghiệm thu. Không dùng nó để thiết kế hay sinh giao diện |
| Playwright MCP | `microsoft/playwright-mcp`, gói `@playwright/mcp`, giấy phép Apache-2.0 | **MCP server, không phải skill.** Nó cho AI mở trình duyệt thật để xem và thử giao diện. Chính tài liệu của Playwright cũng ghi coding agent có thể hợp với bộ CLI + Skills của Playwright hơn trong một số trường hợp — ở dự án này nó chỉ là công cụ kiểm tra, không thay test ở §23 | Dùng ở T5 và T8 để kiểm tra bằng trình duyệt thật: mở form, nộp đăng ký thử, quét/check-in thử, mở bản nhúng trong một trang thử |

### 27.3. Cách cài an toàn vào repo

Làm ở Task T0, một lần, theo đúng thứ tự này cho từng skill trong bộ tối thiểu:

1. Cài bằng công cụ skills với phạm vi là chính repo này, ví dụ:
   - `npx skills add anthropics/skills --skill frontend-design` (chọn phạm vi project khi công cụ hỏi)
   - `npx skills add vercel-labs/agent-skills --skill web-design-guidelines` (chọn phạm vi project khi công cụ hỏi)
   
   Hoặc sao chép tay thư mục skill từ repo nguồn vào `.agents/skills/<tên>/` trong repo.
2. Sau khi cài, kiểm tra file `.agents/skills/<tên>/SKILL.md` **thật sự tồn tại** trong repo. Cài xong mà không có file này ở đúng chỗ là chưa cài — không ghi T0 là xong.
3. Đọc nhanh file `SKILL.md` vừa cài trước khi dùng lần đầu: nếu trong đó có hướng dẫn trái với F.2 hoặc §27.5, phần trái đó không được làm theo.
4. Commit thư mục `.agents/skills/` vào Git cùng repo. Cập nhật skill sau này là một lần thay đổi có commit riêng, không cập nhật lặng giữa chừng một task.
5. Playwright MCP không cài theo cách trên: nó được khai trong cấu hình MCP của công cụ phát triển với lệnh chạy `npx @playwright/mcp@latest`, chỉ chạy ở máy phát triển / môi trường kiểm tra, không đưa vào ứng dụng, không đưa khoá hay tài khoản nào của nó vào repo.

### 27.4. Skill tuỳ chọn — mặc định không thêm, tối đa thêm một

Các repo dưới đây tồn tại thật nhưng **không** thuộc bộ bắt buộc. Mặc định của Phase 1 là **không thêm skill nào trong bảng này**, vì form, Admin và LCD cần đơn giản theo §18, không cần thiết kế kiểu giải thưởng.

| Repo | Ghi đúng bản chất đã kiểm chứng | Điều kiện nếu muốn dùng |
|---|---|---|
| `pbakaus/impeccable` | Skill lập kế hoạch, kiểm tra và chỉnh giao diện, kèm bộ dò lỗi chạy bằng quy tắc cố định (1 skill + 24 lệnh + 62 quy tắc dò), giấy phép Apache-2.0. Ghi rõ hỗ trợ Google Antigravity; cách cài của chính nó là `npx impeccable install` rồi chạy lệnh khởi tạo của nó trong dự án. Số sao đã cao hơn con số người phụ trách đưa ban đầu — không ghi con số cũ vào spec | **Ưu tiên duy nhất nếu chọn thêm 1 skill.** Chỉ dùng vai trò kiểm tra/chỉnh sau khi đã có giao diện, không dùng nó làm hướng thẩm mỹ thứ hai song song với `frontend-design` |
| `Leonxlnx/taste-skill` | Skill chống giao diện na ná AI. Bản mặc định hiện nay là bản v2 đang ở trạng thái thử nghiệm (experimental); các núm chỉnh mức biến thể / chuyển động / độ dày thông tin là của bản v1, bản v2 không còn giữ nguyên cơ chế đó, và phạm vi mạnh nhất của bản v1 là trang giới thiệu / portfolio. Cần Node 22+ và Chrome khi chạy các bước kiểm tra của nó. Số sao đã cao hơn con số đưa ban đầu — không ghi con số cũ vào spec | Không ưu tiên cho Phase 1. Chỉ cân nhắc cho landing nếu người phụ trách chấp nhận dùng bản thử nghiệm, và phải ghi rõ phiên bản đã cài vào `DECISIONS-LOG.md` |
| `nextlevelbuilder/ui-ux-pro-max-skill` | Skill tạo hệ thống thiết kế (kiểu giao diện, bảng màu, cặp phông chữ, lỗi cần tránh), giấy phép MIT, dạng freemium và khá nặng (khoảng 3,5 MB). Đã có cảnh báo kiểm tra bảo mật được nêu trong pull request #417 của chính repo (vấn đề duyệt đường dẫn và ngôn ngữ ép kích hoạt) | **Không cài mặc định.** Chỉ cân nhắc sau khi người phụ trách đã tự đọc README và phần bảo mật của repo, và quyết định đó được ghi vào `DECISIONS-LOG.md`. Không đưa vào danh sách bắt buộc trong bất kỳ trường hợp nào ở Phase 1 |
| `shadcn-ui/ui` — skill tên `shadcn` | Repo của shadcn/ui; skill của nó tên là `shadcn` (không phải `shadcn-ui`), ở đường dẫn `skills/shadcn/SKILL.md` trong repo, cài bằng `npx skills add shadcn-ui/ui --skill shadcn`. Skill này chỉ có ý nghĩa khi dự án thật sự dùng Tailwind + shadcn/ui | Spec này **không** khoá Tailwind hay shadcn/ui ở §5, nên **không bắt buộc và mặc định không dùng**. Chỉ dùng nếu Task T0 khoá rõ Tailwind + shadcn/ui trong `DECISIONS-LOG.md` — khi đó nó là skill dựng giao diện từ bộ thành phần shadcn/ui ở T6, vẫn chịu ràng buộc §27.5 |

Quy tắc chọn thêm: tối đa **1** skill trong ba skill thẩm mỹ tuỳ chọn (`impeccable`, `taste-skill`, `ui-ux-pro-max-skill`), và quyết định chọn hay không chọn phải có một dòng trong `DECISIONS-LOG.md` ở T0. Không có dòng đó thì coi như không thêm.

### 27.5. Ràng buộc thắng skill — spec này luôn thắng

- Branding đã phân giải ở §19.3 thắng mọi bảng màu, cặp font và mẫu giao diện mặc định của bất kỳ skill nào: màu chính navy `#0A2969`, màu phụ, logo và font đã phân giải không bị skill đổi, kể cả khi skill đề xuất một bộ nhận diện “đẹp hơn”.
- Nguyên tắc đơn giản ở §18 thắng yêu cầu thẩm mỹ của skill: skill không được thêm phần giới thiệu, phần trang trí, hiệu ứng chuyển động hay khối nội dung làm form đăng ký, Wizard hay màn lễ tân khó dùng hơn. Giao diện sự kiện này được chấm bằng việc sale đăng ký xong và lễ tân quét được, không chấm bằng độ lạ của thiết kế.
- Luồng và nghiệp vụ ở §6, §25 và §26 không đổi vì skill: skill chỉ chạm vào trình bày của bề mặt đã có, không thêm bước, không bỏ bước, không đổi kiểm tra ở server.
- Khi một skill và spec này mâu thuẫn, AI làm theo spec này và ghi một dòng vào `DECISIONS-LOG.md` nêu rõ đã bỏ qua hướng dẫn nào của skill — không dừng việc để hỏi lại, và không làm theo skill rồi mới báo.

### 27.6. Skill không làm thay các việc đã chốt ở nơi khác

- Skill không thay checklist §15 và test §23: rà soát bằng `web-design-guidelines` hay kiểm tra bằng Playwright MCP là bằng chứng bổ sung cho T5/T8, không phải nghiệm thu thay thế.
- Skill không thay kết nối Supabase MCP ở §20 và không được dùng để sửa database Production.
- Không skill nào trong mục này được cấp secret, khoá ESP hay quyền ghi Production. Skill chỉ đọc file giao diện trong repo và, với Playwright MCP, mở trình duyệt ở môi trường Dev/Staging.

## 28. Super Admin vận hành nhanh, bảo mật và khôi phục dữ liệu (U6 + U7)

> Quyết định của chủ nền tảng ngày 2026-11-18: bổ sung 12 hạng mục để Super Admin quản lý nhanh hơn, hệ thống an toàn hơn và khôi phục được dữ liệu khi bị hack. Chia 2 gói: **U6 làm ngay** (6 hạng mục, §28.1–§28.6), **U7 làm tiếp** (6 hạng mục, §28.7–§28.12). Các hạng mục này **không thêm mục menu chính mới** — giữ tối đa 5 mục menu, tối đa 2 tầng (§18.17, §10.9); chúng nằm trong 10 nhóm §10.8 đã có, chỉ thêm nội dung/chức năng vào từng nhóm. Không đổi luồng nghiệp vụ, không đổi quyền §11, không đổi cách ly tenant (§17.3). Mọi hành động trong mục này đều ghi audit. **Lưu ý đánh số API:** các API mới của mục này là #48–#58; Phase 2 (spec riêng) đánh số B2-01 là #48 — B2-0 phải đếm lại số API trong repo trước khi code (theo đúng nhiệm vụ B2-0 đã ghi), B2-01 sẽ dịch lên sau #58.

### 28.1. Dashboard "Cần xử lý ngay" (U6-1, nhóm 1, API #48)

- Khối đầu tiên trên Dashboard Super Admin (`/super`, nhóm 1), liệt kê mọi việc đang chờ Super Admin xử lý — mỗi dòng ghi rõ tenant (nếu có), mô tả ngắn, mức độ (KHẨN/CẦN LÀM), thời gian tạo, và 1 nút tới đúng chỗ xử lý. Bấm vào 1 dòng là tới đúng trang/dòng đó, không cần tìm lại.
- Các nguồn việc (tính trực tiếp từ các bảng đã có, không cần bảng riêng): ticket hỗ trợ mở chưa trả lời quá 24 giờ (API #42); job FAILED chưa chạy lại (nhóm 6); tenant sắp hết hạn gói ≤ 30 ngày; tenant sắp hết trial ≤ 3 ngày; yêu cầu xoá dữ liệu đang chờ (§28.11); yêu cầu khôi phục đang chờ (§28.10); hoàn tiền chờ duyệt + thanh toán chưa khớp (Phase 2, khi có billing — hiện 0 mục cho tới khi Phase 2 bật); snapshot tự động lỗi (§28.10); lockdown đang bật (§28.6).
- Thứ tự: KHẨN trước (lockdown đang bật, job FAILED, yêu cầu xoá dữ liệu quá hạn), rồi tới CẦN LÀM theo thời gian tạo (cũ nhất trước). Tối đa 20 dòng, có link "Xem tất cả" tới từng hàng đợi tương ứng. Số lượng việc chờ hiện thành huy hiệu trên mục menu (§18.17).
- API #48 `GET /api/super/action-items` (Super Admin only): trả danh sách việc chờ + tổng số theo từng loại. Không trả dữ liệu cá nhân của khách trong danh sách này — chỉ mã/tên tenant, loại việc, mô tả ngắn.

### 28.2. Tìm nhanh bằng mã vé / SĐT / email (U6-2, Ctrl+K mở rộng, API #49)

- Ô tìm kiếm toàn hệ thống (Ctrl+K, §18.17) mở rộng thêm: tìm được **đăng ký** theo mã vé (khớp chính xác), SĐT (chuẩn hoá, khớp chính xác hoặc bắt đầu bằng), email (khớp chính xác hoặc chứa), và tìm **sự kiện** theo tên/slug, **tenant** theo tên/slug. Kết quả nhóm theo loại (Đăng ký / Sự kiện / Tenant), tối đa 8 kết quả, trả trong 1 giây (§18.17).
- Bấm vào 1 kết quả đăng ký → tới thẳng chi tiết đăng ký đó (nhóm 10 / API #11). Bấm vào sự kiện → tới chi tiết sự kiện. Bấm vào tenant → tới tổng quan tenant (API #22).
- Phạm vi: Super Admin tìm được mọi tenant; Tenant Admin chỉ tìm được trong tenant của mình (tìm kiếm ở Tenant Portal tự giới hạn theo `tenant_id`, gọi tài nguyên tenant khác → 404/rỗng, §17.3). Kết quả tìm kiếm không hiện SĐT/Email đầy đủ trong danh sách gợi ý — chỉ hiện tên + mã vé + tên sự kiện/tenant; SĐT/Email đầy đủ chỉ hiện khi đã mở chi tiết đăng ký (theo quyền §11).
- API #49 `GET /api/super/search?q=` (Super Admin) và `GET /api/admin/search?q=` (Tenant Admin, giới hạn tenant). Tham số `q` tối thiểu 3 ký tự. Rate limit: 30 lần/phút/tài khoản → `429`.

### 28.3. Trang "Cài đặt nhanh" (U6-3, nhóm 5, dùng API hiện có)

- 1 trang duy nhất trong nhóm 5 ("Cài đặt nhanh"), gom các cấu hình Super Admin hay đổi nhất vào 1 chỗ — mỗi dòng 1 cấu hình + giá trị hiện tại + nút sửa nhanh + link tới trang cấu hình đầy đủ của nó. Không tạo cấu hình mới, chỉ gom các cấu hình đã có.
- Các dòng: số ngày dùng thử (`platform_settings.trialDays`, mặc định 14, sửa được ngay cả trước khi Phase 2 bật); giá gói (`plan_prices`); giá gói lẻ theo sự kiện (`event_tier_prices` — giá, số khách tối đa, tên hiển thị, bật/tắt từng mức); ngưỡng hoàn tiền cần duyệt kép (mặc định 500.000đ, Phase 2); công tắc tổng đẩy dữ liệu (`dataPushEnabled`, §25.8); chế độ bảo trì (bật/tắt + thông báo); trạng thái lockdown (§28.6, chỉ xem + nút tắt).
- Lưu 1 lần cho tất cả thay đổi trên trang (1 nút Lưu). Mọi thay đổi ghi audit `system.config.change` (§10.8 nhóm 5). Đổi giá không ảnh hưởng đơn đã tạo (snapshot, §7.2 Phase 2).

### 28.4. 2FA bắt buộc cho Super Admin (U6-4, §11/§12.3, API #50)

- Super Admin **bắt buộc** bật xác thực 2 lớp (TOTP — app Authenticator như Google Authenticator/Microsoft Authenticator). Không có 2FA thì không vào được console `/super`. Đây là lớp bảo vệ quan trọng nhất vì Super Admin xem được dữ liệu của mọi tenant.
- Luồng bật: Super Admin vào Tài khoản → Bật 2FA → hệ thống hiện mã QR (TOTP secret) + mã dự phòng (10 mã dùng 1 lần, đã băm) → nhập mã 6 số từ app để xác minh → bật thành công. Secret TOTP lưu mã hoá ở server, không bao giờ hiện lại sau khi bật; mã dự phòng chỉ hiện 1 lần lúc bật.
- Luồng đăng nhập: nhập email + mật khẩu đúng → nếu tài khoản đã bật 2FA thì hỏi mã 6 số (hoặc 1 mã dự phòng) → đúng mới vào được. Sai mã 5 lần liên tiếp thì khoá tạm 15 phút (như §12.3). Mã dự phòng dùng 1 lần, dùng xong thì mất; hết mã dự phòng thì Super Admin khác cấp lại (API #50, ghi audit).
- Tài khoản Super Admin mới: bắt buộc bật 2FA ngay lần đăng nhập đầu tiên (chưa bật thì chỉ thấy màn hình bật 2FA, không vào được console). Tài khoản Super Admin đã có trước U6: được ân hạn 7 ngày kể từ khi U6 deploy — quá hạn chưa bật thì lần đăng nhập sau bị chặn cho tới khi bật xong.
- Tenant Admin: 2FA là **tuỳ chọn** (tự bật trong Tài khoản của mình, cùng luồng trên). Super Admin không bắt buộc Tenant Admin bật 2FA ở U6.
- Tắt 2FA: Super Admin tự tắt được trong Tài khoản của mình (cần nhập mã 2FA hiện tại + mật khẩu để xác nhận); tắt xong thì lần đăng nhập sau bị chặn và bắt bật lại (vì 2FA là bắt buộc với Super Admin) — thực tế nút "tắt" chỉ dùng khi đổi điện thoại, sau đó phải bật lại ngay. Super Admin khác có thể đặt lại 2FA cho 1 Super Admin bị mất điện thoại (API #50, ghi audit, bắt buộc nhập lý do).
- API #50 (nhóm `POST /api/auth/totp/setup`, `POST /api/auth/totp/verify`, `POST /api/auth/totp/disable`, `POST /api/auth/totp/reset-for-user` — Super Admin only cho reset). TOTP secret không bao giờ trả qua API sau khi tạo; mã dự phòng chỉ trả 1 lần lúc bật.

### 28.5. Thùng rác + khôi phục 1 click (U6-5, §21, nhóm 10 mở rộng, API #51)

- Xoá đăng ký / xoá sự kiện là **xoá mềm**: hệ thống chỉ đánh dấu đã xoá, không xoá thật. Đăng ký xoá mềm: thêm `registrations.deletedAt` + `registrations.deletedBy` (NULL = chưa xoá). Sự kiện xoá mềm: giữ nguyên trạng thái `DELETED` đã có ở nhóm 10 (khôi phục được trong 30 ngày).
- **Thùng rác:** 1 trang liệt kê mọi thứ đã xoá mềm trong 30 ngày qua. Super Admin thấy Thùng rác toàn hệ thống (mọi tenant, lọc theo tenant/loại/thời gian); Tenant Admin thấy Thùng rác của tenant mình và tự khôi phục được. Mỗi dòng: tên, loại (đăng ký/sự kiện), tenant, người xoá, lúc xoá, còn bao nhiêu ngày trước khi xoá cứng, nút Khôi phục + nút Xoá cứng.
- **Khôi phục 1 click:** bấm Khôi phục → đăng ký/sự kiện trở lại trạng thái trước khi xoá (đăng ký: `deletedAt = NULL`, trạng thái giữ nguyên như lúc xoá; sự kiện: `DELETED` → trạng thái trước đó, vé khôi phục hiệu lực như lúc xoá). Ghi audit `registration.restore` / `event.restore` + báo cho Admin của tenant đó khi Super Admin khôi phục. Khôi phục không cần xác nhận 2 bước (vì không mất dữ liệu), nhưng có ghi audit.
- **Xoá cứng:** sau 30 ngày kể từ lúc xoá mềm, nút Xoá cứng mới hiện — thao tác **thủ công** của Super Admin (xác nhận 2 bước: nhập lý do + gõ tên sự kiện/mã đăng ký, ghi audit `*.hard_delete`, xoá kèm avatar/thiệp trên Storage). **Phase 1 không có job tự xoá** (§21) — hệ thống không tự xoá cứng bất kỳ dữ liệu nào, kể cả quá 30 ngày. Xoá cứng đăng ký: bản ghi đồng ý giữ ở dạng tối thiểu theo §21/§25.9.
- Không được xoá mềm sự kiện đang OPEN mà chưa đóng/hủy trước (giữ quy tắc nhóm 10). Đăng ký đã xoá mềm không tính vào sức chứa, không nhận email nhắc, không hiện trên LCD.
- API #51: `GET /api/super/trash`, `POST /api/super/trash/[id]/restore`, `POST /api/super/trash/[id]/hard-delete` (Super Admin); `GET /api/admin/trash`, `POST /api/admin/trash/[id]/restore` (Tenant Admin, chỉ tenant mình).

### 28.6. Nút lockdown + quy trình xử lý hack 6 bước (U6-6, nhóm 7, API #52)

- **Nút lockdown** (nhóm 7, chỉ Super Admin): 1 nút "Khoá khẩn cấp toàn hệ thống". Bật lockdown thì ngay lập tức: (a) mọi đăng nhập bị chặn, trừ Super Admin (vẫn phải qua 2FA, §28.4); (b) thu hồi toàn bộ phiên đang mở, trừ phiên của Super Admin vừa bấm nút; (c) form đăng ký công khai + bản nhúng hiện trang bảo trì; (d) trang lễ tân/LCD hiện thông báo bảo trì, không quét được; (e) API công khai trả `503` (trừ API đăng nhập Super Admin). Tắt lockdown thì hệ thống trở lại bình thường. Bật/tắt đều ghi audit `system.lockdown.on/off` kèm lý do bắt buộc + người làm. Chỉ Super Admin bật/tắt được; Tenant Admin không thấy nút này, chỉ thấy thông báo bảo trì khi lockdown đang bật.
- **Quy trình xử lý hack 6 bước** (ghi trong console nhóm 7, mục "Xử lý sự cố", để Super Admin làm theo khi có sự cố — không phải code tự chạy):
  1. **Phát hiện:** hệ thống tự báo (§28.9, §28.12) hoặc tenant báo; Super Admin mở nhật ký bảo mật để xác nhận.
  2. **Khoá ngay:** bấm lockdown (§28.6), khoá tài khoản bị xâm nhập, chặn IP của attacker (ghi IP vào danh sách chặn).
  3. **Xem thiệt hại:** mở nhật ký audit + nhật ký bảo mật, xem attacker đã xem/sửa/xoá dữ liệu nào, của tenant nào, lúc nào; hệ thống tự tổng hợp danh sách người bị ảnh hưởng.
  4. **Khôi phục dữ liệu:** xoá ít → Thùng rác (§28.5); xoá/sửa nhiều → snapshot (§28.10); cả database bị phá → PITR ở Supabase Dashboard (cần Supabase Pro, blocker B4). Sau khôi phục, chạy kiểm tra tính toàn vẹn (đếm lại, kiểm tra mã vé).
  5. **Báo cáo theo luật:** nếu dữ liệu cá nhân bị rò rỉ, báo cáo cơ quan bảo vệ dữ liệu và thông báo cho người bị ảnh hưởng theo Luật 91/2025; hệ thống tự tạo danh sách người bị ảnh hưởng (từ nhật ký) + mẫu thông báo, Super Admin duyệt và gửi.
  6. **Vá lỗi + đổi khoá:** đổi tất cả khoá bí mật (ký vé, Supabase, payOS, nhà cung cấp email hệ thống), vá lỗ hổng đã bị khai thác, rà soát quyền truy cập, ghi toàn bộ sự cố vào nhật ký sự cố (1 trang trong nhóm 6, ghi tay: khi nào, ảnh hưởng gì, nguyên nhân, cách sửa).
- API #52: `POST /api/super/lockdown` (bật/tắt, body `{ enabled, reason }`), `GET /api/super/lockdown` (trạng thái). Trạng thái lockdown lưu trong cấu hình hệ thống (API #33), đọc được ở mọi request để chặn đúng.

### 28.7. Bảng trạng thái hệ thống (U7-1, nhóm 6, API #53)

- 1 trang trong nhóm 6 ("Trạng thái hệ thống"), hiện trạng thái từng bộ phận — mỗi dòng: tên bộ phận, trạng thái (ĐANG CHẠY / CHẬM / SẬP), độ trễ (ms), lần kiểm tra cuối. Có vấn đề là đỏ ngay + tạo 1 mục trong "Cần xử lý ngay" (§28.1).
- Các bộ phận: website (Vercel), database (Supabase Postgres), đăng nhập (Supabase Auth), lưu trữ ảnh (Supabase Storage), gửi email (nhà cung cấp hệ thống đã cấu hình — **tuyệt đối không mặc định `localhost`**, §13), thanh toán (payOS — Phase 2; Phase 1 hiện "Chưa cấu hình"). Kiểm tra bằng 1 endpoint sức khoẻ nội bộ gọi nhẹ tới từng dịch vụ (không chứa secret, không ghi PII vào log). **Kiểm tra sức khoẻ email hệ thống hằng ngày *(thêm 2026-11-19 theo C.11)*:** mỗi ngày hệ thống tự gửi một thư thử tới hộp thư vận hành qua đường `SYSTEM` và ghi kết quả + lần kiểm tra cuối lên trang Trạng thái hệ thống này; nếu mail hệ thống chưa cấu hình (hoặc trỏ `localhost` / gửi thất bại), bộ phận email chuyển đỏ ngay, bật chuông báo Super Admin và tạo mục trong "Cần xử lý ngay" (§28.1, test E-22).
- Thêm 3 khối dưới bảng trạng thái: (a) **Database:** dung lượng đã dùng / tổng, số kết nối, 5 câu truy vấn chậm nhất, 5 bảng lớn nhất; (b) **Job & email:** số job đang chờ/lỗi, job lỗi gần nhất (kèm nút chạy lại), email 24h qua (đã gửi/thành công/thất bại/bounce — đọc hợp nhất từ `email_logs` và `system_email_logs` theo §10.8 nhóm 6), dung lượng nhà cung cấp email hệ thống còn lại; (c) **Uptime 30 ngày:** % thời gian chạy ổn + danh sách các lần sập (khi nào, bao lâu, nguyên nhân nếu đã ghi).
- API #53 `GET /api/super/health` (Super Admin only). Trang này chỉ xem, không sửa dữ liệu nghiệp vụ.

### 28.8. Bảng tenant + hành động hàng loạt (U7-2, nhóm 2 + nhóm 10, API #54)

- **Bảng tenant nhanh (nhóm 2):** bảng tenant có lọc (theo gói, trạng thái ACTIVE/SUSPENDED, sắp hết hạn ≤ 30 ngày, sắp hết trial ≤ 3 ngày) + sắp xếp (theo tên, ngày tạo, ngày hết hạn, số đăng ký) + tìm kiếm. Mỗi dòng có thao tác nhanh 1 click ngay trên dòng: đổi gói, gia hạn trial (+7/+14/+30 ngày), khoá/mở tenant — mỗi thao tác vẫn bắt buộc nhập lý do khi là khoá/mở (giữ quy tắc nhóm 2) và đều ghi audit. Không cần mở chi tiết từng tenant để làm các việc này.
- **Hành động hàng loạt (nhóm 10 + trang đăng ký):** chọn nhiều đăng ký (checkbox) → duyệt 1 lần / từ chối 1 lần (từ chối bắt buộc nhập 1 lý do chung) → hệ thống xử lý từng cái trong 1 transaction, cái nào lỗi thì báo riêng, không dừng cả loạt. Chọn nhiều tenant → gửi thông báo 1 lần (dùng API #41). Xuất Excel danh sách đang lọc 1 click (dùng endpoint xuất hiện có).
- API #54: `POST /api/super/registrations/bulk-approve`, `POST /api/super/registrations/bulk-reject` (body `{ registrationIds, reason? }`, tối đa 100/lần, trả kết quả từng cái `{ id, ok, error? }`); các thao tác tenant 1 click dùng API hiện có (#21/#22).

### 28.9. Nhật ký bảo mật riêng (U7-3, nhóm 7, API #55)

- 1 trang trong nhóm 7 ("Nhật ký bảo mật"), chỉ liệt kê các sự kiện bảo mật — lọc nhanh theo người / IP / tenant / loại sự kiện / khoảng ngày, xuất Excel. Đây là **góc nhìn lọc** trên 2 bảng đã có (`audit_logs` + `login_history`), không tạo bảng mới.
- Các loại sự kiện: đăng nhập sai (≥ 3 lần / 1 tài khoản / 15 phút thì 1 dòng cảnh báo), đăng nhập từ IP/thiết bị mới, đổi mật khẩu, đặt lại 2FA, break-glass mở/đóng, Super Admin xem/sửa/xoá dữ liệu tenant khác, thu hồi phiên, bật/tắt lockdown, khoá/mở tài khoản, đổi gói tenant.
- Mỗi dòng: thời gian, actor, hành động, tenant (nếu có), IP, thiết bị, kết quả (thành công/thất bại). Dòng cảnh báo (đăng nhập sai nhiều, IP lạ, break-glass) tô màu + tạo 1 mục trong "Cần xử lý ngay" (§28.1) nếu chưa xử lý.
- API #55 `GET /api/super/security-events` (Super Admin only, phân trang 20/trang).

### 28.10. Snapshot theo tenant + khôi phục có xem trước (U7-4, §21, API #56)

- **Snapshot tự động:** job chạy mỗi 6 giờ, chụp 1 bản sao dữ liệu của từng tenant có thay đổi (sự kiện, đăng ký, đồng ý, vé — không gồm avatar/thiệp gốc, chỉ gồm đường dẫn file) và lưu mã hoá vào 1 bucket riêng trên Supabase Storage. Mỗi snapshot: `tenantId`, thời gian chụp, số đăng ký, số sự kiện, dung lượng, đường dẫn file. Giữ snapshot 30 ngày (xoá bản cũ nhất khi quá hạn — đây là xoá file snapshot, không phải xoá dữ liệu nghiệp vụ, và job xoá snapshot ghi log). Super Admin có nút "Chụp ngay" để chụp thủ công trước 1 thao tác lớn.
- **Khôi phục có xem trước:** Super Admin chọn tenant → chọn snapshot (thời điểm) → hệ thống so sánh snapshot với dữ liệu hiện tại và hiện bản xem trước: sẽ khôi phục bao nhiêu đăng ký/sự kiện, bao nhiêu bản ghi tạo sau snapshot sẽ được **giữ nguyên** (không ghi đè), có xung đột nào không (bản ghi vừa bị sửa sau snapshot) → Super Admin bấm Xác nhận mới khôi phục. Khôi phục chỉ ảnh hưởng tenant đó, các tenant khác không bị gì. Ghi audit `tenant.restore` + gửi email + thông báo trong app cho Admin của tenant đó ("Dữ liệu của bạn đã được khôi phục về lúc HH:mm ngày DD/MM, gồm N đăng ký, M sự kiện").
- **Tenant yêu cầu khôi phục:** Tenant Admin có nút "Yêu cầu khôi phục" trong mục "Dữ liệu của tôi" (§28.14) — chọn khoảng thời gian muốn khôi phục về + nhập lý do → yêu cầu hiện trong trang khôi phục của Super Admin → Super Admin duyệt (chọn snapshot + khôi phục) hoặc từ chối (nhập lý do, tenant nhận thông báo).
- **Khôi phục toàn bộ database (PITR):** vẫn làm ở Supabase Dashboard (cần Supabase Pro, blocker B4) — không làm trong console ở Phase 1/U7. Trang khôi phục trong console hiện rõ trạng thái PITR (bật/tắt, lần sao lưu gần nhất) và link/hướng dẫn tới Supabase Dashboard khi cần khôi phục toàn bộ.
- API #56: `GET /api/super/snapshots?tenantId=`, `POST /api/super/snapshots/[id]/preview-restore`, `POST /api/super/snapshots/[id]/restore`, `POST /api/admin/snapshots/request-restore` (Tenant Admin), `GET /api/super/restore-requests`, `POST /api/super/restore-requests/[id]/resolve`.

### 28.11. Hàng đợi yêu cầu xoá dữ liệu (U7-5, nhóm 7, §21, API #57)

- 1 trang trong nhóm 7 ("Yêu cầu về dữ liệu"), liệt kê các yêu cầu của **người dự** (khách đăng ký) về dữ liệu cá nhân của họ: xoá dữ liệu, sửa dữ liệu, xuất dữ liệu của tôi. Mỗi yêu cầu: người yêu cầu (tên + SĐT/email che bớt), tenant/sự kiện, loại yêu cầu, nội dung, ngày yêu cầu, hạn xử lý, trạng thái (CHỜ XỬ LÝ / ĐANG XỬ LÝ / ĐÃ XONG / TỪ CHỐI + lý do), người xử lý.
- Hạn xử lý do pháp chế quy định, mặc định 30 ngày kể từ ngày yêu cầu (Super Admin cấu hình được ở nhóm 5); quá hạn chưa xong thì tự tạo 1 mục KHẨN trong "Cần xử lý ngay" (§28.1). Đây là yêu cầu của **người dự** — khác với API #46 (tenant yêu cầu xoá toàn bộ dữ liệu của tenant khi chấm dứt).
- Nguồn yêu cầu: khách liên hệ BTC (email/điện thoại) → Tenant Admin hoặc Super Admin tạo yêu cầu trong console; hoặc khách gửi qua form liên hệ (nếu có). Xử lý xong: Super Admin/Tenant Admin cập nhật trạng thái + ghi chú + ghi audit. Xoá dữ liệu người dự thì làm theo §21 (xoá kèm avatar/thiệp, giữ bản ghi đồng ý tối thiểu theo §25.9).
- API #57: `GET /api/super/data-subject-requests`, `POST /api/super/data-subject-requests`, `PATCH /api/super/data-subject-requests/[id]` (Super Admin); Tenant Admin xem/tạo yêu cầu của tenant mình qua `GET/POST /api/admin/data-subject-requests`.

### 28.12. Cảnh báo chủ động (U7-6, nhóm 1 + chuông §18.17, API #58)

- Hệ thống tự tạo cảnh báo khi gặp các điều kiện sau (tính từ các bảng đã có, job kiểm tra mỗi 15 phút): tenant sắp hết trial ≤ 3 ngày; tenant sắp hết hạn gói ≤ 30 ngày; sự kiện sắp diễn ra trong 24 giờ mà có 0 đăng ký đã duyệt; email gửi lỗi > 10 lần trong 24 giờ hoặc tỉ lệ bounce > 5% **hoặc khiếu nại thư rác ≥ 1 (`COMPLAINT` từ `email_suppressions`, thêm 2026-11-19 theo C.8 & D.6)**; tenant chạm/vượt hạn mức gói (§17.9); job FAILED ≥ 3 lần liên tiếp cùng loại; đăng nhập sai tăng đột biến (≥ 20 lần sai / 1 giờ toàn hệ thống).
- Mỗi cảnh báo: hiện lên chuông (§18.17, huy hiệu = số chưa đọc) + 1 dòng trong Dashboard "Cần xử lý ngay" (§28.1) + (tuỳ chọn) email cho Super Admin. Bấm vào cảnh báo là tới đúng chỗ xử lý. Super Admin bấm "Đã xử lý" hoặc "Đánh dấu đã đọc" để xoá khỏi danh sách; cảnh báo đã xử lý vẫn lưu lịch sử.
- Ngưỡng (3 ngày, 24 giờ, 10 lần, 5%, 3 lần) cấu hình được ở nhóm 5 (API #58); tắt/bật từng loại cảnh báo được. Mặc định bật tất cả.
- API #58: `GET /api/super/alerts`, `POST /api/super/alerts/[id]/acknowledge`, `GET/PATCH /api/super/alert-rules`.

### 28.13. Bảng và API bổ sung của mục này

- **Cột mới:** `registrations.deletedAt timestamptz NULL`, `registrations.deletedBy uuid NULL` (FK users, người xoá mềm). `users.totpEnabled bool default false`, `users.totpSecret text NULL` (mã hoá ở server, không bao giờ trả qua API). Sự kiện giữ trạng thái `DELETED` đã có (nhóm 10), không thêm cột.
- **Bảng mới:** `totp_backup_codes` (`id`, `userId FK`, `codeHash text`, `usedAt timestamptz NULL`, `createdAt`); `data_snapshots` (`id`, `tenantId FK`, `createdAt`, `type` enum `AUTO,MANUAL`, `storagePath text`, `sizeBytes int`, `registrationCount int`, `eventCount int`); `restore_requests` (`id`, `tenantId FK`, `requestedBy FK`, `scope` enum `TENANT,EVENT`, `eventId FK NULL`, `snapshotId FK NULL`, `reason text`, `status` enum `PENDING,APPROVED,REJECTED,DONE`, `handledBy FK NULL`, `handledAt timestamptz NULL`, `createdAt`); `data_subject_requests` (`id`, `tenantId FK`, `registrationId FK NULL`, `requesterName text`, `requesterContact text` (SĐT/email, che bớt khi hiển thị), `type` enum `DELETE,CORRECT,EXPORT`, `detail text`, `status` enum `PENDING,IN_PROGRESS,DONE,REJECTED`, `dueAt timestamptz`, `handledBy FK NULL`, `handledAt timestamptz NULL`, `note text`, `createdAt`). Nhật ký bảo mật (§28.9) không tạo bảng mới — lọc từ `audit_logs` + `login_history`.
- **API mới #48–#58** (Super Admin only, trừ khi ghi rõ Tenant Admin): #48 action-items, #49 search, #50 TOTP, #51 trash, #52 lockdown, #53 health, #54 bulk, #55 security-events, #56 snapshots/restore, #57 data-subject-requests, #58 alerts/alert-rules. Chi tiết từng endpoint ở các mục §28.1–§28.12. **Phase 2 B2-0 phải đếm lại số API trong repo trước khi code** (B2-01 không còn là #48).
- **Migration:** U6 tạo migration mới (số tiếp theo sau migration mới nhất trong repo — U1 dùng 0014, U5 dùng 0015, nên U6 có thể là 0016, kiểm tra lại trong repo): thêm `registrations.deletedAt/deletedBy`, `users.totpEnabled/totpSecret`, bảng `totp_backup_codes`. U7 tạo migration tiếp theo: bảng `data_snapshots`, `restore_requests`, `data_subject_requests`. Chạy migration sạch từ DB trống trên Dev và Staging (§15).

### 28.14. Liên kết với Tenant Admin Portal (tenant thấy gì)

- **Mục "Dữ liệu của tôi" (mới, trong Tenant Portal, menu "Cài đặt"):** Tenant Admin xem: lần sao lưu (snapshot) gần nhất của tenant mình + trạng thái; Thùng rác của tenant mình (tự khôi phục đăng ký/sự kiện đã xoá mềm trong 30 ngày); nút "Yêu cầu khôi phục" (§28.10); danh sách yêu cầu về dữ liệu của khách (§28.11, chỉ tenant mình); lịch sử khôi phục đã áp dụng cho tenant mình (khi nào, khôi phục về lúc nào, gồm bao nhiêu đăng ký/sự kiện, do Super Admin nào làm).
- **Thông báo khi Super Admin can thiệp:** mọi lần Super Admin khôi phục dữ liệu / sửa / xoá sự kiện / khoá tenant đều gửi email + thông báo trong app cho Admin của tenant đó (giữ quy tắc nhóm 10). Khi lockdown đang bật, Tenant Portal hiện banner bảo trì, không đăng nhập được (trừ Super Admin).
- **Cách ly tuyệt đối:** Tenant Admin chỉ thấy dữ liệu, Thùng rác, snapshot, yêu cầu của tenant mình — gọi tài nguyên tenant khác → 404/rỗng (§17.3). Super Admin thấy toàn bộ nhưng mọi lần xem/sửa/xoá đều ghi audit (§10.8).

---

*Hết spec Phase 1 FINAL. Tài liệu này là nguồn sự thật duy nhất để triển khai. Mọi thay đổi phạm vi (đặc biệt: đưa bất kỳ kênh ngoài phạm vi nào ở §2.2 trở lại, tách database riêng theo tenant, cho tenant tự tạo mẫu thiệp riêng ở Phase 1, gửi email thiệp chỉ bằng link mà không đính kèm file, bắt người mua tự cấu hình kỹ thuật mà §18 yêu cầu hệ thống tự làm, viết nhánh code riêng theo loại sự kiện thay cho cấu hình ở §25.1, phát vé trước khi duyệt ở sự kiện phải duyệt, tích sẵn ô đồng ý dữ liệu cá nhân, mở nhúng form cho trang ngoài danh sách được phép hoặc gửi dữ liệu cá nhân qua sự kiện báo về trang nhúng ở §26, làm quét offline ghi check-in ở Phase 1, hoặc để một skill ở §27 đổi branding đã phân giải, đổi luồng, hay trở thành bắt buộc ngoài bộ tối thiểu đã chốt ở §27) phải được ghi thành bản spec mới, không sửa lặng vào bản này.*

---

## Nhật ký sửa 2026-11-19 (đồng bộ email Phase 1 + Phase 2 — bản v3)

> Mọi sửa đổi dưới đây áp theo `cap-nhat-dong-bo-email-phase1-phase2.md` (§B, §C, §D, §F, §G). Không đổi số thứ tự mục, số API `#1–#58`, tên bảng hay tên cột đã có; mọi số đề xuất giữ nguyên nhãn `ĐỀ XUẤT — CHƯA CHỐT`.

| Mục | Dòng cũ (file gốc) → nội dung v3 | Lý do ngắn |
|---|---|---|
| Đầu tài liệu | L7 (`- Bản: FINAL — 12/11/2026`) → thêm dòng phiên bản `- Cập nhật đồng bộ email: v3 — 2026-11-19` | Đánh dấu bản cập nhật đồng bộ email v3 mà không đổi số mục |
| **§8.4** | L611 (`Các loại email hệ thống:`) → chèn bảng 3 loại thư C.1 (`SYSTEM_CRITICAL`, `SYSTEM_NOTICE`, `EVENT`), 2 danh tính tách biệt `he-thong@…`/`thiep@…`, hàm duy nhất `resolveEmailRoute` | Phân loại và tách danh tính gửi để thư sự kiện hàng loạt không kéo theo email xác thực/biên nhận |
| **§8.4** | L625–630 (ưu tiên gửi SaaS & `Webhook bounce (nếu ESP hỗ trợ)`) → ràng buộc `TENANT` chỉ chạy khi `ACTIVE`, bổ sung hạn mức ngày & ưu tiên C.4 (*ĐỀ XUẤT — CHƯA CHỐT*: Miễn phí/Thử 100, Lẻ 300, Cơ bản 1.500, Nâng cao 6.000; 3 thư/ngày/email/sự kiện), bổ sung C.8 (`email_suppressions`, `POST /api/webhooks/email-events`, dòng chân cố định trên thư `EVENT`) | Chặn lạm dụng thư rác, xếp ưu tiên `SYSTEM_CRITICAL`, xử lý bounce/khiếu nại/dừng nhận thư |
| **§9.1** | L792 `email_logs` → thêm `route`, `fallbackReason`, status `UNKNOWN`; L794 `email_settings` → thêm 5 cột C.2 (`customEmailStatus`, `customEmailVerifiedAt`, `customEmailFailStreak`, `customEmailLastErrorAt`, `fallbackToSystem` [*ĐỀ XUẤT — CHƯA CHỐT*]); L796 `jobs` → thêm `priority` & ghi chú `runAfter`; thêm bảng mới `email_suppressions` (C.8) | Theo dõi trạng thái thực của email riêng, đường gửi dự phòng, thứ tự ưu tiên hàng đợi và danh sách loại trừ |
| **§9.1.1** | L838 (`29 bảng chia thành 5 nhóm`), L844 (nhóm `Gửi & tích hợp`), ERD2 L974–981/L1016–1058, bảng tra quan hệ L1150, L1171 (`đủ 29 bảng`) → cập nhật thành `30 bảng`, bổ sung `email_suppressions` và các cột mới ở §9.1 vào ERD2 & bảng tra | Giữ ERD, số đếm bảng và danh sách nhóm bảng khớp §9.1 |
| **§9.3** | L1201 API `#15` (`test: { toEmail }`), L1244 API `#58` (`7 điều kiện`), API `#5`, `#11`, `#33`, sau L1245 → bỏ hẳn nhận `toEmail` từ client ở `#15` theo C.6 + re-auth PATCH theo C.7; áp kiểm tra `email_suppressions` và trần 3 thư/ngày/địa chỉ/sự kiện vào `#5`; thêm `emailSuppressed` vào `#11`; mở rộng `#33` & §10.6 nhóm 2 cho 2 danh tính gửi, hộp thư sức khoẻ C.11, hạn mức ngày C.4 và danh sách tên ngân hàng/cơ quan C.9; thêm `khiếu nại thư rác ≥ 1` vào `#58`; liệt kê `POST /api/webhooks/email-events`, S2 `test-email` và công tắc tạm dừng gửi theo tenant | Đồng bộ toàn bộ API contract (không đánh lại `#1–#58` để giữ chuẩn B2-0) |
| **§10.3, §10.4** | L1297 (bước 3 `"Gửi thử cho tôi"`) & L1334 (`Quản lý đăng ký`) → áp quy tắc C.6 cho nút gửi thử; hiện `"Email này không nhận được thư"` khi email có trong `email_suppressions` (C.8) | Khoá đường lạm dụng nút test-email ở wizard và giúp nhân viên gọi điện khi email bị chặn |
| **§10.5** | L1376–1389 (`Mức người mua` & `Mức nâng cao`, `"Dự phòng tự động"`, `"Gửi email kiểm tra tới địa chỉ Admin nhập"`) → thêm thẻ trạng thái tiếng thường + chọn nhà cung cấp có sẵn + nút `"Kiểm tra và bật"` (C.11); ghi nhận quyền theo gói SaaS (*ĐỀ XUẤT — CHƯA CHỐT*, C.10 / Phase 2 §2.3 & §3.5); thay đoạn dự phòng cũ bằng C.3 (lỗi chắc chắn vs timeout `UNKNOWN`, ngắt mạch `DEGRADED`, trần dự phòng, `fallbackToSystem`); thay nút gửi thử bằng C.6; thêm C.5 (SSRF/DNS rebinding/cổng/TLS/mã hoá), C.7 (re-auth mật khẩu+2FA & báo mọi Admin), C.9 (quy tắc `fromName`, làm sạch HTML) | Bịt 8 lỗ hổng an toàn SMTP/ESP, chống gửi trùng/vòng lặp lỗi và thống nhất UX người mua không chứa từ cấm |
| **§10.6, §10.8** | L1427 (`Nhóm 5`) & L1429 (`Nhóm 6: nhật ký gửi email hệ thống`) → Nhóm 6 đọc cả `email_logs` và `system_email_logs` với cột `Loại` (E-25), thêm công tắc tạm dừng gửi thư theo tenant (C.9); Nhóm 5 & §10.6 nhóm 2 thêm hộp thư sức khoẻ C.11, 2 danh tính C.1, hạn mức ngày C.4 và danh sách tên ngân hàng/cơ quan C.9 | Tránh bỏ sót email hệ thống ở Nhóm 6 và tách tạm dừng gửi email khỏi khoá toàn bộ tài khoản |
| **§12.3** | L1574–1579 → thêm rate limit 5 lần/giờ/tenant cho gửi thử (C.6), thêm kiểm tra an toàn SSRF/DNS rebinding/TLS/mã hoá (C.5), re-auth mật khẩu+2FA khi đổi email riêng (C.7), bảo vệ webhook `EMAIL_WEBHOOK_SECRET` & chống giả mạo tên/HTML (C.8, C.9) | Đưa toàn bộ yêu cầu bảo mật email vào mục §12 làm chuẩn rà soát |
| **§13** | L1621 (`EMAIL_FALLBACK_*`) & sau L1629 → cấm tuyệt đối mặc định `localhost`, báo lỗi rõ + chuông Super Admin + thông báo lỗi form dùng thử (C.11, E-22); thêm biến `EMAIL_WEBHOOK_SECRET` | Ngăn gửi thử/đăng ký thử rơi âm thầm về `localhost` khi thiếu cấu hình hệ thống |
| **§15, §23** | L1695, sau L1701, L1828 & L2473–2474 → cập nhật mục Tích hợp Email & cảnh báo §28.12, bổ sung đầy đủ 25 ca `E-01…E-25` vào checklist nghiệm thu §15 và bộ test tự động §23 (đánh dấu `★` các ca an toàn `E-01, E-05…E-10, E-22, E-24`) | Đặt cổng nghiệm thu và test tự động bắt buộc cho cả Gói E1 và Gói E2 |
| **§17.6, §18.2** | L1968 (`Email`) & §18.2 bảng dịch → làm rõ điều kiện credential cho đường `DOMAIN` trong `resolveEmailRoute` (phải có credential hợp lệ của `TENANT` đang `ACTIVE` hoặc `SYSTEM` nếu hỗ trợ); thống nhất nhãn `"màn chào sự kiện"` ở bề mặt công khai/người mua với quy tắc BT-09 Phase 2 | Loại bỏ mâu thuẫn `DOMAIN` vs `TENANT` và đồng bộ quy tắc từ cấm với Phase 2 |
| **§28.6–§28.12** | L2914, L2920–2921 & L2954 → tổng quát hoá nhà cung cấp email hệ thống, bổ sung kiểm tra sức khoẻ email hệ thống hằng ngày (cấm `localhost`, đỏ + chuông nếu lỗi, C.11) và thêm điều kiện cảnh báo `"khiếu nại thư rác ≥ 1"` (C.8) | Phát hiện sớm lỗi mail hệ thống và sự cố bị đánh dấu thư rác |