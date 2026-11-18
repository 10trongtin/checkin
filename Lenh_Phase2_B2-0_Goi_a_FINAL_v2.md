# Lệnh Antigravity — Phase 2 Batch 2: B2-0 + Gói a (theo spec FINAL v2)

**Bối cảnh:** Xây Phase 2 Batch 2 (Bán SaaS) theo spec FINAL v2. Phase 1 đã được user tuyên bố xong ngày 2026-11-18 (§0.1) — bắt đầu xây ngay, không chờ 0 ★.

**Spec chính (2 file, copy vào gốc repo trước khi gửi lệnh):**
- `spec-phase-2-batch2-ban-saas-FINAL-2026-11-18-v2.md` (**1.405 dòng**) — spec Phase 2 FINAL dùng để xây. File này thay thế FINAL v1 (1.305 dòng), HOÀN CHỈNH (1.295 dòng) và FINAL cũ (541 dòng).
- `spec-phase-1-website-check-in.md` (**2.972 dòng, API #1–#58, 29 bảng**) — spec Phase 1 v3. KHÔNG dùng file upload cũ 2.736 dòng (đó là bản cũ hơn, thiếu 24 dòng sửa ngày 16/11 + thiếu §28).
- Thư mục `evidence/qc/` (BT log, báo cáo kiểm tra).

**Quy tắc chung:** 1 gói = 1 commit + typecheck + tests + build + F.4. FAIL thì dừng, không sang gói sau. Không sửa spec để hợp code sai — lệch thì ghi vào `DECISIONS-LOG.md` và báo. Không hard-code giá/giới hạn/thông tin người bán (đều nằm trong cấu hình Super Admin). Không đổi tên bảng/cột/endpoint của Phase 1. Không push GitHub (user tự push bằng tay).

---

## B2-0 — Đọc & chốt số (không code tính năng). B2-0 xong mới được code gói a.

Đọc repo, ghi vào `DECISIONS-LOG.md`:
- Số API `#` thật, số migration cuối, trạng thái file Phase 1 trong repo. **Đếm lại số nhóm API + số đường dẫn + danh sách bảng thực tế** (đặc biệt `platform_settings`). Phase 1 spec ghi #1–#58 (47 gốc + 11 từ §28) nhưng S2 đã thêm `POST /api/admin/events/[id]/test-email` nên số thực tế ≥ 58. B2-01 = N+1 (≥ #59). Không ghi cứng "#59".
- Xác nhận `maskPhone()` (hành vi thực tế: che 4 sao, chỉ RECEPTIONIST + cổng công khai/LCD che).
- Xác nhận hành vi nhúng BẬT (BT-01/02: `frame-ancestors`, form embed).
- Xác nhận cấu trúc menu Super Admin (nhóm 11 "Bán hàng" vừa 5 mục chính, tối đa 2 cấp).
- Xác nhận nơi lưu: ngưỡng hoàn tiền + thông tin người bán + số ngày dùng thử (`trialDays`, §7.2) + số khách/sự kiện của từng bậc (§2.2) + nội dung dòng branding (§5.6).
- Xác nhận bảng `event_tier_prices` cho mức gói lẻ duy nhất (§2.6: `tier` = `SINGLE`).
- Xác minh payOS có hỗ trợ tạo link mới cho phần còn thiếu của cùng đơn không (§6.3).
- Đối chiếu tài liệu payOS hiện hành (giới hạn mô tả ≤9 ký tự, thời gian hết hạn link, cách ký webhook, mức chuyển tối thiểu để test P2-05, danh sách trạng thái) và ghi lại.
- Xác nhận gói Vercel hỗ trợ cron 15 phút hay phải dùng cron-job.org.
- Chốt nhà cung cấp CAPTCHA (§16).
- Chốt bật/tắt GA4 (§16 quyết định 9) và xác nhận có gọi lại API payOS để đối chiếu trước khi kích hoạt không (§6.4 bước 6).
- Xác nhận `CUSTOM` khi `planLimits` NULL thì hệ thống làm gì (dùng hạn mức PREMIUM làm giá trị an toàn tạm thời).
- Xác nhận build 64/64 vs 75/75 trang tĩnh chỉ là cách đếm (không khẳng định thiếu trang).

---

## Gói a — Nền billing

Phạm vi (§15): `BILLING_ENABLED` (mặc định `false`) + `now()` giả (toàn bộ code billing gọi qua `now()`, cấm `Date.now()`/`new Date()` trực tiếp trong module billing) + `plan-catalog` (`getEffectiveLimits`, `getBillingStatus`, `planDisplayName`) + `plan_prices` + migration backfill `MANUAL`.

**Lưu ý theo thiết kế v2 (khác v1 — đọc kỹ):**
- `getBillingStatus` theo vòng đời mới (§3.1): chưa từng trả tiền — còn hạn là `TRIAL`, hết hạn là `FREE`; đã từng trả tiền — còn hạn là `ACTIVE`, trong 7 ngày sau hết hạn là `GRACE` (giữ nguyên quyền lợi gói đã trả), sau đó là `FREE`. **Bỏ trạng thái `LOCKED`** (chỉ còn tạm dừng tay của Super Admin khi vi phạm). Phân biệt TRIAL/ACTIVE bằng cờ "đã từng trả tiền" (có dòng `subscriptions`), không chỉ dùng `plan` + `planExpiresAt`.
- `getEffectiveLimits`: thứ tự ưu tiên `tenants.planLimits` → hằng số Dùng thử (1 sự kiện OPEN / 30 đăng ký / 1 tên miền / 3 tài khoản) → hằng số Miễn phí (1 sự kiện OPEN / 30 đăng ký / 0 tên miền / 3 tài khoản) → mặc định của `plan`. Số khách/sự kiện từng bậc nằm trong cấu hình Super Admin (§7.2), không viết cứng trong mã (hằng số trong code chỉ là giá trị seed).
- `plan_prices`: seed giá theo thiết kế v2 (§2.1) — Cơ bản 49.000đ/tháng (490.000đ/năm = 10 tháng), Nâng cao 99.000đ/tháng (990.000đ/năm), gói lẻ 29.000đ (mức duy nhất `SINGLE`). Giá là ĐỀ XUẤT — ghi rõ trong seed là giá khởi tạo, Super Admin đổi được ở nhóm 11. Không hard-code giá vào code (đọc từ `plan_prices`/`event_tier_prices`).
- Migration backfill `MANUAL`: mọi tenant Phase 1 hiện có → `MANUAL` (giữ nguyên hành vi Phase 1, không tự chuyển trạng thái). Migration idempotent (chạy lại nhiều lần vẫn cho kết quả như nhau). Không sửa migration cũ.
- `BILLING_ENABLED = false` → hành vi y hệt Phase 1 (không có trang giá/đăng ký thử, mọi tenant coi như `MANUAL`, cron billing không làm gì). Webhook payOS luôn bật dù cờ tắt (không được làm rơi tiền đã vào).

**Test:** P2-17 + quét tĩnh (không code nào đọc trực tiếp bảng mặc định). Chạy lại toàn bộ test Phase 1.

---

## Mẫu báo cáo F.4 (báo sau khi làm xong B2-0, rồi sau mỗi gói)

1. **Commit:** mã commit + link (nếu có).
2. **Typecheck:** PASS/FAIL (lệnh + kết quả).
3. **Tests:** số test PASS/TỔNG (lệnh + kết quả).
4. **Build:** PASS/FAIL (số trang build được, nếu có).
5. **Đã làm:** liệt kê từng mục B2-0 / gói a + file đã đổi.
6. **DECISIONS-LOG.md:** các số thực tế đã xác nhận ở B2-0 (số API, số migration, số bảng, payOS, Vercel, CAPTCHA, GA4).
7. **Lệch spec:** có/không — nếu có, ghi vào `DECISIONS-LOG.md` + nêu rõ ở đây.
8. **Còn mở:** việc gì chưa xong hoặc cần user quyết.
