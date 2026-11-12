# Báo cáo Rà soát Giao diện T8 (`web-design-guidelines`)

- **Ngày thực hiện:** 12/11/2026
- **Nguồn quy tắc:** `https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md` (theo skill `.agents/skills/web-design-guidelines/SKILL.md`, §27)
- **Phạm vi:** Rà soát khả năng tiếp cận (a11y), biểu mẫu, focus, chuyển động và trải nghiệm trên các file giao diện hiện có trong `app/` và `components/`. Không thay đổi bảng màu branding (#0A2969 / #00D2D3), không thay đổi nhãn nút tiếng Việt theo spec, không thêm trang trí.

## Danh sách file đã rà soát

- `app/layout.tsx`, `app/page.tsx`, `app/error.tsx`, `app/not-found.tsx`
- `app/admin/layout.tsx`, `app/admin/events/page.tsx`, `app/admin/events/new/page.tsx`, `app/admin/events/[id]/wizard/page.tsx`, `app/admin/events/[id]/dashboard/page.tsx`, `app/admin/events/[id]/approvals/page.tsx`, `app/admin/users/page.tsx`, `app/admin/audit-logs/page.tsx`, `app/admin/settings/email/page.tsx`
- `app/checkin/[eventId]/page.tsx`, `app/lcd/[eventId]/page.tsx`
- `app/e/[eventSlug]/page.tsx`, `app/e/[eventSlug]/embed/page.tsx`, `app/t/[ticketCode]/page.tsx`, `app/t/[ticketCode]/ticket-client-view.tsx`
- `components/registration-form.tsx`, `components/admin/event-wizard.tsx`

## Chi tiết phát hiện & xử lý

| File | Vị trí | Phát hiện | Mức | Trạng thái |
|---|---|---|---|---|
| `app/error.tsx` | `:43` | Dùng `transition-all` | Chặn | **Đã sửa** -> `transition-opacity` |
| `app/not-found.tsx` | `:32` | Dùng `transition-all` | Chặn | **Đã sửa** -> `transition-opacity` |
| `app/admin/events/page.tsx` | `:201` | Ô tìm kiếm thiếu `aria-label` | Chặn | **Đã sửa** (thêm `aria-label`, đổi `...` -> `…`) |
| `app/admin/events/page.tsx` | `:250` | Dùng `transition-all` | Chặn | **Đã sửa** -> `transition-colors` |
| `app/admin/events/page.tsx` | `:340, 353, 366` | `<label>` modal nhân bản thiếu `htmlFor`/`id` | Chặn | **Đã sửa** |
| `app/admin/audit-logs/page.tsx` | `:109, 124` | `<label>` bộ lọc thiếu `htmlFor`/`id` | Chặn | **Đã sửa** |
| `app/admin/users/page.tsx` | `:226, 478` | Dùng `transition-all` | Chặn | **Đã sửa** -> `transition-opacity` |
| `app/admin/users/page.tsx` | `:370, 384, 402` | `<label>` modal thành viên thiếu `htmlFor`/`id` | Chặn | **Đã sửa** |
| `app/admin/settings/email/page.tsx` | `:159, 165, 443` | Banner lỗi/thành công/kết quả gửi thử thiếu `aria-live="polite"` | Chặn | **Đã sửa** |
| `app/admin/settings/email/page.tsx` | `:426` | Ô email gửi thử thiếu `aria-label` | Chặn | **Đã sửa** (thêm `aria-label`, đổi `...` -> `…`) |
| `app/checkin/[eventId]/page.tsx` | `:561` | Ô nhập/quét mã vé thiếu `aria-label` | Chặn | **Đã sửa** (thêm `aria-label`, đổi `...` -> `…`) |
| `app/checkin/[eventId]/page.tsx` | `:597` | Panel kết quả thiếu `role="status"`/`aria-live="polite"` và dùng `transition: all` | Chặn | **Đã sửa** (`aria-live="polite"`, `transition: opacity, transform`) |
| `app/checkin/[eventId]/page.tsx` | `:838, 846` | Nút `-`/`+` số người đi cùng thiếu `aria-label` | Chặn | **Đã sửa** |
| `app/checkin/[eventId]/page.tsx` | `:992` | Checkbox "Check-in ngay lúc tạo" chưa bọc `<label>` | Chặn | **Đã sửa** -> bọc `<label>` |
| `app/lcd/[eventId]/page.tsx` | `:358` | `<img>` ảnh khách chào mừng thiếu `width`/`height` | Chặn | **Đã sửa** (`width={204} height={204}`) |
| `app/e/[eventSlug]/page.tsx` | `:98, 139` | `<img>` logo thiếu `width`/`height`; nút CTA dùng `transition-all` | Chặn | **Đã sửa** |
| `app/t/[ticketCode]/ticket-client-view.tsx` | `:91, 150, 158, 164` | `<img>` thiệp thiếu `width`/`height`; `transition-all`; `emailStatus` thiếu `aria-live="polite"` | Chặn | **Đã sửa** (`1080×1350`, `transition-colors`, `aria-live="polite"`, `…`) |
| `components/registration-form.tsx` | `:367, 659` | `<img>` thiệp & ảnh xem trước thiếu `width`/`height` | Chặn | **Đã sửa** |
| `components/registration-form.tsx` | `:379, 388, 450, 759` | Dùng `transition-all` | Chặn | **Đã sửa** -> `transition-opacity`/`transition-colors` |
| `components/registration-form.tsx` | `:394, 471` | Thông báo lỗi/trạng thái gửi email thiếu `aria-live="polite"` | Chặn | **Đã sửa** |
| `components/registration-form.tsx` | `:491–565` | Input họ tên, SĐT, email, sàn thiếu `htmlFor`/`id`, `name`, `autoComplete`, `inputMode`, `spellCheck={false}`, `aria-invalid` | Chặn | **Đã sửa** |
| `components/registration-form.tsx` | `:700, 710` | Nút `-`/`+` người đi cùng dự kiến thiếu `aria-label` | Chặn | **Đã sửa** |
| `components/admin/event-wizard.tsx` | `:462, 612, 747` | Thẻ chọn preset, chế độ đăng ký, mẫu thiệp dùng `<div onClick>` không hỗ trợ bàn phím | Chặn | **Đã sửa** -> chuyển sang `<button type="button">` |
| `components/admin/event-wizard.tsx` | `:960, 968, 997` | Dùng `transition-all`; kết quả chạy thử thiếu `aria-live="polite"` | Chặn | **Đã sửa** |
| Toàn bộ Admin & Bảng | — | Quy tắc copy tiếng Anh (Title Case, `&`) không áp dụng cho giao diện tiếng Việt; một số cột số và `...` tĩnh ở màn phụ | Không chặn | **Không sửa phần copy tiếng Anh** (theo §18 spec tiếng Việt); đã chuẩn hoá `…` ở các trạng thái đang tải chính |

## Kiểm tra sau khi sửa

- `npm run typecheck` (`tsc --noEmit`): **PASS** (0 lỗi).
- Ghi chú: Chưa chạy kiểm tra trình duyệt thật (Playwright MCP) và các test tích hợp/tải do chưa có `.env` / `DATABASE_URL` / Staging trong workspace hiện tại.
