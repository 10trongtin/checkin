-- ============================================================================
-- Migration 0003: App runtime role without BYPASSRLS + least-privilege grants
-- (§9.2 "Khớp nối Supabase", §12.6, §17.3 mục 4)
--
-- Lý do: role `postgres` mà DATABASE_URL (Supabase Pooler) dùng có BYPASSRLS,
-- nên RLS sẽ bị vượt nếu app truy vấn thẳng bằng role đó. App phải chạy mọi
-- truy vấn nghiệp vụ trong transaction có:
--     SET LOCAL ROLE checkin_app;
--     SELECT set_config('app.current_tenant_id', '<tenantId từ context server>', true);
-- Role `checkin_app` KHÔNG có BYPASSRLS, nên RLS là lớp phòng thủ thứ hai thật sự.
-- Role `postgres` (bypass) chỉ dành cho migration / seed / tiến trình Super Admin có audit.
-- Role này NOLOGIN: không có mật khẩu nào trong repo.
-- ============================================================================

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
    CREATE ROLE checkin_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

-- Cho phép role kết nối của app (postgres qua Pooler) chuyển sang checkin_app bằng SET LOCAL ROLE.
GRANT checkin_app TO postgres;

GRANT USAGE ON SCHEMA public TO checkin_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO checkin_app;
GRANT EXECUTE ON FUNCTION public.current_tenant_id() TO checkin_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO checkin_app;

-- Bảng nhật ký chỉ ghi (§9.1 audit_logs): app không được sửa/xoá dòng audit.
REVOKE UPDATE, DELETE ON public.audit_logs FROM checkin_app;

-- Bằng chứng đồng ý (§25.9): rút lại = thêm dòng mới, không sửa/xoá dòng cũ.
REVOKE UPDATE, DELETE ON public.registration_consents FROM checkin_app;

-- ----------------------------------------------------------------------------
-- anon: không có quyền trực tiếp trên bảng nghiệp vụ.
-- Mọi bề mặt công khai (form, trang thiệp, LCD) đi qua route server của app (§5, §12.7),
-- không gọi bảng bằng khoá publishable từ trình duyệt.
-- ----------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;

-- authenticated (JWT Supabase Auth): giữ quyền bảng, RLS lọc theo app_metadata.tenantId.
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated;
REVOKE UPDATE, DELETE ON public.registration_consents FROM authenticated;
