-- Migration 0004: Harden SECURITY DEFINER / trigger function search_path
-- Fixes Supabase Security Advisor warnings (function_search_path_mutable)

ALTER FUNCTION public.set_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.current_tenant_id() SET search_path = public, pg_temp;
