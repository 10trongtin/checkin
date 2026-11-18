-- Phase 2 Batch 2 — Gói a: Migration backfill MANUAL cho toàn bộ tenant Phase 1 hiện có (§15, §3.4)
-- Idempotent: chạy lại nhiều lần vẫn cho kết quả giống nhau, giữ nguyên hành vi Phase 1 (MANUAL).

UPDATE public.tenants
SET "registrationSource" = 'MANUAL'
WHERE "registrationSource" IS NULL
   OR btrim("registrationSource") = ''
   OR "registrationSource" NOT IN ('MANUAL', 'TRIAL', 'SELF');
