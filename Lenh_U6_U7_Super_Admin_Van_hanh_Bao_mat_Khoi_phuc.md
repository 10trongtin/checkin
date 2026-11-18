# Lệnh Antigravity — U6 + U7: Super Admin vận hành nhanh, bảo mật và khôi phục dữ liệu

**Spec chính:** `spec-phase-1-website-check-in.md` (2.972 dòng) trong gốc repo. Đọc kỹ §28 (mới, §28.1–§28.14) trước khi code. §28 là nguồn sự thật duy nhất cho 2 gói này.

**Cách gửi:** copy spec (2.972 dòng) vào gốc repo, gửi từng gói một. Gửi U6 trước, nhận F.4 rồi mới gửi U7. Không gửi 2 gói cùng lúc.

**Quy tắc chung (áp dụng cho cả U6 và U7):**
- 1 gói = 1 commit + typecheck + tests + build + F.4. FAIL thì dừng, không sang gói sau.
- Không sửa spec. Lệch spec thì ghi vào `DECISIONS-LOG.md` và báo.
- Không thêm mục menu chính mới — giữ tối đa 5 mục menu, tối đa 2 tầng (§18.17, §10.9). Các tính năng mới nằm trong 10 nhóm §10.8 đã có.
- Không đổi luồng nghiệp vụ, không đổi quyền §11, không đổi cách ly tenant (§17.3, RLS + `tenant_id`).
- Không đụng `email_provider_type`, INVITE_ONLY, `registrationMode`.
- Không hard-code giá/tên/email/SĐT. Không commit `.env` hay secret. TOTP secret mã hoá ở server, không bao giờ trả qua API sau khi tạo.
- Mọi hành động Super Admin trong 2 gói này đều ghi audit.
- Migration: chạy sạch từ DB trống trên Dev và Staging (§15). Số migration = số tiếp theo sau migration mới nhất trong repo (U1 dùng 0014, U5 dùng 0015 — kiểm tra lại trong repo, U6 có thể là 0016, U7 là 0017).
- **Lưu ý đánh số API:** API mới của §28 là #48–#58. Phase 2 (spec riêng) đánh số B2-01 là #48 — KHÔNG đổi số Phase 2 ở đây; B2-0 sẽ đếm lại khi bắt đầu Phase 2.

---

## GÓI U6 — Vận hành nhanh + bảo mật nền tảng (6 hạng mục, §28.1–§28.6)

### U6-1. Dashboard "Cần xử lý ngay" (§28.1, API #48, nhóm 1)
- Khối đầu tiên trên Dashboard Super Admin (`/super`), liệt kê việc chờ từ các nguồn đã có (ticket quá 24h, job FAILED, tenant sắp hết hạn/hết trial, yêu cầu xoá/khôi phục đang chờ, lockdown đang bật; hoàn tiền + thanh toán chưa khớp hiện 0 mục cho tới khi Phase 2 bật).
- Mỗi dòng: tenant, mô tả ngắn, mức độ KHẨN/CẦN LÀM, thời gian tạo, nút tới đúng chỗ xử lý. Thứ tự KHẨN trước, tối đa 20 dòng. Số việc chờ hiện huy hiệu trên menu.
- API #48 `GET /api/super/action-items` (Super Admin only). Không trả dữ liệu cá nhân của khách trong danh sách này.

### U6-2. Tìm nhanh bằng mã vé / SĐT / email (§28.2, API #49, Ctrl+K mở rộng)
- Mở rộng Ctrl+K (§18.17): tìm đăng ký theo mã vé (khớp chính xác), SĐT (chuẩn hoá), email; tìm sự kiện theo tên/slug, tenant theo tên/slug. Nhóm kết quả theo loại, tối đa 8, ≤ 1 giây.
- Bấm kết quả → tới thẳng chi tiết đăng ký/sự kiện/tenant. Super Admin tìm mọi tenant; Tenant Admin chỉ tìm trong tenant mình. Gợi ý không hiện SĐT/Email đầy đủ.
- API #49 `GET /api/super/search?q=` + `GET /api/admin/search?q=`. `q` tối thiểu 3 ký tự. Rate limit 30 lần/phút/tài khoản → `429`.

### U6-3. Trang "Cài đặt nhanh" (§28.3, nhóm 5, dùng API hiện có)
- 1 trang trong nhóm 5, gom các cấu hình hay đổi nhất: trialDays, plan_prices, event_tier_prices, ngưỡng hoàn tiền, dataPushEnabled, bảo trì, lockdown (chỉ xem + nút tắt).
- Mỗi dòng: giá trị hiện tại + sửa nhanh + link tới trang cấu hình đầy đủ. Lưu 1 lần cho tất cả thay đổi. Mọi thay đổi ghi audit `system.config.change`. Không tạo cấu hình mới.

### U6-4. 2FA bắt buộc cho Super Admin (§28.4, API #50, §11/§12.3)
- TOTP (app Authenticator). Không có 2FA thì không vào được `/super`.
- Luồng bật: Tài khoản → Bật 2FA → mã QR + 10 mã dự phòng (đã băm, chỉ hiện 1 lần) → nhập mã 6 số để xác minh. Secret lưu mã hoá, không hiện lại sau khi bật.
- Luồng đăng nhập: mật khẩu đúng → hỏi mã 6 số (hoặc mã dự phòng) → đúng mới vào. Sai mã 5 lần → khoá tạm 15 phút.
- Tài khoản Super Admin mới: bắt bật 2FA ngay lần đăng nhập đầu tiên. Tài khoản đã có: ân hạn 7 ngày kể từ khi U6 deploy, quá hạn chưa bật thì chặn đăng nhập cho tới khi bật xong.
- Tenant Admin 2FA tuỳ chọn (cùng luồng). Super Admin khác đặt lại 2FA cho Super Admin mất điện thoại (cần lý do, ghi audit).
- Migration U6: thêm `users.totpEnabled bool default false`, `users.totpSecret text NULL`, bảng `totp_backup_codes` (`id`, `userId FK`, `codeHash`, `usedAt`, `createdAt`).
- API #50: `POST /api/auth/totp/setup`, `POST /api/auth/totp/verify`, `POST /api/auth/totp/disable`, `POST /api/auth/totp/reset-for-user` (Super Admin only cho reset).

### U6-5. Thùng rác + khôi phục 1 click (§28.5, API #51, §21, nhóm 10 mở rộng)
- Xoá đăng ký/sự kiện là xoá mềm. Đăng ký: thêm `registrations.deletedAt` + `registrations.deletedBy`. Sự kiện: giữ trạng thái `DELETED` đã có (nhóm 10).
- Trang Thùng rác: liệt kê đã xoá mềm trong 30 ngày. Super Admin thấy toàn hệ thống; Tenant Admin thấy tenant mình và tự khôi phục được. Mỗi dòng: tên, loại, tenant, người xoá, lúc xoá, còn bao nhiêu ngày, nút Khôi phục + Xoá cứng.
- Khôi phục 1 click: đăng ký `deletedAt = NULL`; sự kiện `DELETED` → trạng thái trước đó, vé khôi phục hiệu lực. Ghi audit + báo Admin tenant khi Super Admin khôi phục. Không cần xác nhận 2 bước.
- Xoá cứng: chỉ sau 30 ngày, thủ công, xác nhận 2 bước (lý do + gõ tên/mã), ghi audit, xoá kèm avatar/thiệp. **Không có job tự xoá.** Đăng ký xoá mềm không tính sức chứa, không nhận email nhắc, không hiện LCD. Không xoá mềm sự kiện OPEN chưa đóng/hủy.
- API #51: `GET /api/super/trash`, `POST /api/super/trash/[id]/restore`, `POST /api/super/trash/[id]/hard-delete`, `GET /api/admin/trash`, `POST /api/admin/trash/[id]/restore`.

### U6-6. Nút lockdown + quy trình xử lý hack 6 bước (§28.6, API #52, nhóm 7)
- Nút "Khoá khẩn cấp toàn hệ thống" (nhóm 7, chỉ Super Admin). Bật thì: chặn đăng nhập (trừ Super Admin qua 2FA), thu hồi toàn bộ phiên (trừ phiên người bấm nút), form/bản nhúng hiện bảo trì, lễ tân/LCD hiện bảo trì không quét được, API công khai trả `503` (trừ API đăng nhập Super Admin). Tắt thì trở lại bình thường. Bật/tắt ghi audit `system.lockdown.on/off` kèm lý do bắt buộc.
- Quy trình 6 bước ghi trong console nhóm 7, mục "Xử lý sự cố" (phát hiện → khoá ngay → xem thiệt hại → khôi phục dữ liệu → báo cáo theo luật → vá lỗi + đổi khoá) — là hướng dẫn cho Super Admin làm theo, không phải code tự chạy. Thêm 1 trang "Nhật ký sự cố" trong nhóm 6 (ghi tay: khi nào, ảnh hưởng gì, nguyên nhân, cách sửa).
- API #52: `POST /api/super/lockdown` (`{ enabled, reason }`), `GET /api/super/lockdown`. Trạng thái lockdown lưu trong cấu hình hệ thống (API #33).

---

## GÓI U7 — Giám sát, quản lý hàng loạt và khôi phục theo tenant (6 hạng mục, §28.7–§28.12)

### U7-1. Bảng trạng thái hệ thống (§28.7, API #53, nhóm 6)
- 1 trang trong nhóm 6: trạng thái từng bộ phận (Vercel, DB, Auth, Storage, Email Brevo, payOS — Phase 1 hiện "Chưa cấu hình") + độ trễ + lần kiểm tra cuối. Có vấn đề là đỏ ngay + tạo mục trong "Cần xử lý ngay" (§28.1).
- 3 khối dưới: (a) Database — dung lượng, kết nối, 5 truy vấn chậm nhất, 5 bảng lớn nhất; (b) Job & email — job chờ/lỗi, job lỗi gần nhất (kèm nút chạy lại), email 24h (gửi/thành công/thất bại/bounce), dung lượng Brevo còn lại; (c) Uptime 30 ngày — % chạy ổn + danh sách lần sập.
- Endpoint sức khoẻ nội bộ gọi nhẹ từng dịch vụ (không secret, không PII trong log). Trang chỉ xem.
- API #53 `GET /api/super/health` (Super Admin only).

### U7-2. Bảng tenant + hành động hàng loạt (§28.8, API #54, nhóm 2 + nhóm 10)
- Bảng tenant nhanh (nhóm 2): lọc (gói, trạng thái, sắp hết hạn ≤ 30 ngày, sắp hết trial ≤ 3 ngày) + sắp xếp + tìm kiếm. Thao tác 1 click trên dòng: đổi gói, gia hạn trial (+7/+14/+30 ngày), khoá/mở — khoá/mở vẫn bắt nhập lý do, đều ghi audit.
- Hành động hàng loạt: chọn nhiều đăng ký → duyệt 1 lần / từ chối 1 lần (từ chối bắt buộc 1 lý do chung), xử lý từng cái trong 1 transaction, lỗi từng cái báo riêng, không dừng cả loạt. Chọn nhiều tenant → gửi thông báo 1 lần (API #41). Xuất Excel danh sách đang lọc 1 click.
- API #54: `POST /api/super/registrations/bulk-approve`, `POST /api/super/registrations/bulk-reject` (`{ registrationIds (tối đa 100), reason? }`, trả `{ id, ok, error? }` từng cái).

### U7-3. Nhật ký bảo mật riêng (§28.9, API #55, nhóm 7)
- 1 trang trong nhóm 7, **góc nhìn lọc** trên 2 bảng đã có (`audit_logs` + `login_history`) — không tạo bảng mới.
- Đủ các loại sự kiện: đăng nhập sai (≥ 3 lần / 1 tài khoản / 15 phút → 1 dòng cảnh báo), đăng nhập từ IP/thiết bị mới, đổi mật khẩu, đặt lại 2FA, break-glass, Super Admin xem/sửa/xoá dữ liệu tenant khác, thu hồi phiên, bật/tắt lockdown, khoá/mở tài khoản, đổi gói tenant.
- Lọc theo người/IP/tenant/loại/khoảng ngày, xuất Excel. Dòng cảnh báo tô màu + tạo mục trong "Cần xử lý ngay" nếu chưa xử lý.
- API #55 `GET /api/super/security-events` (Super Admin only, 20/trang).

### U7-4. Snapshot theo tenant + khôi phục có xem trước (§28.10, API #56, §21)
- Job chụp snapshot mỗi 6 giờ cho từng tenant có thay đổi (sự kiện, đăng ký, đồng ý, vé — không gồm avatar/thiệp gốc, chỉ đường dẫn file), lưu mã hoá vào 1 bucket riêng trên Supabase Storage. Giữ snapshot 30 ngày (xoá bản cũ nhất khi quá hạn — xoá file snapshot, không phải xoá dữ liệu nghiệp vụ, job ghi log). Nút "Chụp ngay" để chụp thủ công.
- Khôi phục: chọn tenant → chọn snapshot → hệ thống so sánh với dữ liệu hiện tại, hiện bản xem trước (sẽ khôi phục bao nhiêu đăng ký/sự kiện, bao nhiêu bản ghi tạo sau snapshot được giữ nguyên, xung đột nào) → Super Admin bấm Xác nhận mới khôi phục. Chỉ ảnh hưởng tenant đó. Ghi audit `tenant.restore` + email + thông báo trong app cho Admin tenant.
- Tenant yêu cầu khôi phục: nút "Yêu cầu khôi phục" trong mục "Dữ liệu của tôi" (§28.14) → yêu cầu hiện trong trang khôi phục của Super Admin → duyệt (chọn snapshot + khôi phục) hoặc từ chối (nhập lý do, tenant nhận thông báo).
- PITR toàn bộ database vẫn làm ở Supabase Dashboard (cần Supabase Pro, blocker B4). Trang khôi phục hiện rõ trạng thái PITR + link/hướng dẫn tới Supabase Dashboard.
- Migration U7: bảng `data_snapshots` (`id`, `tenantId FK`, `createdAt`, `type` enum `AUTO,MANUAL`, `storagePath`, `sizeBytes`, `registrationCount`, `eventCount`); bảng `restore_requests` (`id`, `tenantId FK`, `requestedBy FK`, `scope` enum `TENANT,EVENT`, `eventId FK NULL`, `snapshotId FK NULL`, `reason`, `status` enum `PENDING,APPROVED,REJECTED,DONE`, `handledBy FK NULL`, `handledAt`, `createdAt`).
- API #56: `GET /api/super/snapshots?tenantId=`, `POST /api/super/snapshots/[id]/preview-restore`, `POST /api/super/snapshots/[id]/restore`, `POST /api/admin/snapshots/request-restore`, `GET /api/super/restore-requests`, `POST /api/super/restore-requests/[id]/resolve`.

### U7-5. Hàng đợi yêu cầu xoá dữ liệu (§28.11, API #57, nhóm 7, §21)
- 1 trang trong nhóm 7 ("Yêu cầu về dữ liệu"): yêu cầu của **người dự** (xoá/sửa/xuất dữ liệu của họ). Mỗi yêu cầu: người yêu cầu (tên + SĐT/email che bớt), tenant/sự kiện, loại, nội dung, ngày yêu cầu, hạn xử lý, trạng thái (CHỜ XỬ LÝ / ĐANG XỬ LÝ / ĐÃ XONG / TỪ CHỐI + lý do), người xử lý.
- Hạn xử lý mặc định 30 ngày (Super Admin cấu hình được ở nhóm 5); quá hạn chưa xong thì tự tạo 1 mục KHẨN trong "Cần xử lý ngay" (§28.1). Đây là yêu cầu của **người dự** — khác API #46 (tenant yêu cầu xoá toàn bộ dữ liệu tenant).
- Xoá dữ liệu người dự làm theo §21 (xoá kèm avatar/thiệp, giữ bản ghi đồng ý tối thiểu theo §25.9). Xử lý xong cập nhật trạng thái + ghi chú + ghi audit.
- Migration U7: bảng `data_subject_requests` (`id`, `tenantId FK`, `registrationId FK NULL`, `requesterName`, `requesterContact`, `type` enum `DELETE,CORRECT,EXPORT`, `detail`, `status` enum `PENDING,IN_PROGRESS,DONE,REJECTED`, `dueAt`, `handledBy FK NULL`, `handledAt`, `note`, `createdAt`).
- API #57: `GET /api/super/data-subject-requests`, `POST /api/super/data-subject-requests`, `PATCH /api/super/data-subject-requests/[id]`, `GET/POST /api/admin/data-subject-requests` (Tenant Admin chỉ tenant mình).

### U7-6. Cảnh báo chủ động (§28.12, API #58, nhóm 1 + chuông §18.17)
- Job kiểm tra mỗi 15 phút, tự tạo cảnh báo khi gặp 7 điều kiện: trial ≤ 3 ngày; hết hạn gói ≤ 30 ngày; sự kiện 24h tới 0 đăng ký đã duyệt; email lỗi > 10 lần/24h hoặc bounce > 5%; tenant chạm/vượt hạn mức (§17.9); job FAILED ≥ 3 lần liên tiếp cùng loại; đăng nhập sai ≥ 20 lần/1 giờ toàn hệ thống.
- Mỗi cảnh báo: hiện chuông (§18.17, huy hiệu = số chưa đọc, dữ liệu theo API #58) + 1 dòng trong "Cần xử lý ngay" (§28.1) + (tuỳ chọn) email cho Super Admin. Bấm vào cảnh báo tới đúng chỗ xử lý. Super Admin bấm "Đã xử lý" / "Đánh dấu đã đọc" để xoá khỏi danh sách; cảnh báo đã xử lý vẫn lưu lịch sử.
- Ngưỡng cấu hình được ở nhóm 5 (API #58); tắt/bật từng loại được. Mặc định bật tất cả.
- API #58: `GET /api/super/alerts`, `POST /api/super/alerts/[id]/acknowledge`, `GET/PATCH /api/super/alert-rules`.

### Liên kết Tenant Admin — mục "Dữ liệu của tôi" (§28.14, làm trong U7)
- Thêm mục "Dữ liệu của tôi" trong Tenant Portal (menu "Cài đặt"): snapshot gần nhất của tenant + trạng thái; Thùng rác của tenant (tự khôi phục trong 30 ngày); nút "Yêu cầu khôi phục"; danh sách yêu cầu về dữ liệu của khách (chỉ tenant mình); lịch sử khôi phục đã áp dụng cho tenant mình.
- Mọi lần Super Admin khôi phục/sửa/xoá/khoá đều gửi email + thông báo trong app cho Admin tenant. Khi lockdown bật, Tenant Portal hiện banner bảo trì, không đăng nhập được (trừ Super Admin).
- Cách ly tuyệt đối: Tenant Admin chỉ thấy tenant mình (gọi tenant khác → 404/rỗng).

---

## Mẫu báo cáo F.4 (báo sau mỗi gói)

1. **Commit:** mã commit + link (nếu có).
2. **Typecheck:** PASS/FAIL (lệnh + kết quả).
3. **Tests:** số test PASS/TỔNG (lệnh + kết quả).
4. **Build:** PASS/FAIL (số trang build được, nếu có).
5. **Đã làm:** liệt kê từng hạng mục trong gói + file/migration/API đã đổi.
6. **Kiểm tra tay:** đã tự kiểm tra những gì trên Dev/Staging (màn hình nào, luồng nào).
7. **Lệch spec:** có/không — nếu có, ghi vào `DECISIONS-LOG.md` + nêu rõ ở đây.
8. **Còn mở:** việc gì trong gói chưa xong hoặc cần user quyết.
