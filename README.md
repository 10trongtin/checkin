# Hệ thống quản lý đăng ký và check-in sự kiện

Nền tảng web quản lý đăng ký và check-in sự kiện của hệ thống. Ban tổ chức tạo sự kiện, nhận đăng ký trực tuyến và phát hành vé QR; lễ tân xác thực vé tại sự kiện, trong khi quản trị viên theo dõi hoạt động từ trang quản trị.

## Tổng quan

Các luồng chính của hệ thống:

- **Khách tham dự:** xem trang sự kiện, đăng ký theo cấu hình của sự kiện và nhận vé/thiệp điện tử qua email.
- **Ban tổ chức:** tạo và cấu hình sự kiện, quản lý đăng ký và danh sách mời, duyệt khách khi cần, theo dõi số liệu và xuất dữ liệu.
- **Lễ tân:** quét hoặc tra cứu vé để check-in; màn hình sự kiện hiển thị trạng thái chào khách.
- **Quản trị hệ thống:** quản lý tenant, người dùng, quyền truy cập, cấu hình và nhật ký hoạt động.

Sự kiện có thể cấu hình chế độ đăng ký, loại khách, khung giờ, hạn mức, người đi cùng, nhắc lịch và tích hợp dữ liệu. Nền tảng có các bề mặt quản trị đa tenant và hỗ trợ tên miền sự kiện; tính năng nhúng biểu mẫu được giới hạn theo cấu hình cho phép của từng sự kiện.

## Công nghệ

- Next.js App Router, React và TypeScript
- Supabase Postgres, Supabase Auth, Storage và Realtime
- Drizzle ORM; các migration được lưu trong `supabase/migrations/`
- Hàng đợi tác vụ trong cơ sở dữ liệu và Vercel Cron
- Vercel để triển khai ứng dụng

## Các đường dẫn ứng dụng

- `/login` — đăng nhập
- `/admin` — khu vực quản trị sự kiện
- `/e/[eventSlug]` — trang công khai của sự kiện
- `/checkin/[eventId]` — giao diện check-in
- `/lcd/[eventId]` — màn hình sự kiện
- `/super` — khu vực Super Admin

Quyền truy cập và khả năng sử dụng từng đường dẫn phụ thuộc phiên đăng nhập, vai trò, tenant và cấu hình sự kiện.

## Bắt đầu chạy local

### Yêu cầu

- Node.js và npm
- Project Supabase dùng cho môi trường phát triển, với schema đã được áp dụng

### Cài đặt

```powershell
npm ci
Copy-Item .env.example .env
```

Điền các biến môi trường cần thiết cho môi trường local vào `.env` theo hướng dẫn trong `.env.example`, sau đó chạy:

```powershell
npm run dev
```

Ứng dụng mặc định chạy tại `http://localhost:3000`.

Không đưa giá trị bí mật vào Git. `SUPABASE_SERVICE_ROLE_KEY`, thông tin cơ sở dữ liệu và các khóa ký/mã hóa chỉ được dùng phía server; không đưa chúng vào mã client hoặc log.

## Lệnh thường dùng

```powershell
npm run dev        # Chạy máy chủ phát triển
npm run build      # Tạo bản build production
npm run start      # Chạy bản build production
npm run typecheck  # Kiểm tra TypeScript
npm test           # Chạy toàn bộ unit test bằng Vitest
```

## Cấu trúc repository

- `app/` — trang App Router và API routes
- `components/` — giao diện và thành phần dùng chung
- `lib/` — nghiệp vụ, xác thực, tích hợp và xử lý tác vụ
- `db/` — schema Drizzle
- `supabase/migrations/` — migration cơ sở dữ liệu có thứ tự
- `tests/` — kiểm thử
- `integration-templates/` — mẫu tích hợp dữ liệu
- `docs/` — tài liệu và dữ liệu kiểm thử

Mọi thay đổi schema phải được thể hiện bằng migration mới trong `supabase/migrations/`. Không sửa trực tiếp cơ sở dữ liệu Production.

## Tài liệu nguồn

- [SPEC Phase 1 — Website Check-in](./spec-phase-1-website-check-in.md): nguồn yêu cầu chính cho nghiệp vụ Phase 1 *(đã cập nhật đồng bộ email 2026-11-19)*.
- [SPEC Phase 2 — Bán SaaS (v3)](./spec-phase-2-batch2-ban-saas-FINAL-2026-11-18-v3.md): phạm vi và điều kiện cho Phase 2 *(đã cập nhật đồng bộ email v3 2026-11-19)*; tài liệu này không đồng nghĩa mọi chức năng Phase 2 đã được nghiệm thu.
- [DECISIONS-LOG.md](./DECISIONS-LOG.md): các quyết định triển khai đã chốt.
- [AGENTS.md](./AGENTS.md): ràng buộc kỹ thuật và bảo mật của repository.

Theo trạng thái được ghi trong SPEC Phase 2 ngày 17/11/2026, vòng nghiệm thu Phase 1 lần 2 chưa được thực hiện và còn các mục chặn nghiệm thu. Vì vậy, không xem README này hoặc việc chạy được ứng dụng local là xác nhận hệ thống sẵn sàng Production; hãy kiểm tra trạng thái mới nhất trong đặc tả và báo cáo nghiệm thu.
