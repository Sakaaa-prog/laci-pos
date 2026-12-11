-- Fondasi: peran aplikasi, fungsi bantu tenant, dan hak bawaan.
-- API terhubung sebagai pemilik skema dan memakai `SET LOCAL ROLE laci_app` (lihat withTenant),
-- sehingga RLS berlaku untuk semua akses data tenant.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'laci_app') THEN
    CREATE ROLE laci_app NOLOGIN;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;

GRANT USAGE ON SCHEMA public TO laci_app;
GRANT EXECUTE ON FUNCTION app_tenant_id() TO laci_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO laci_app;
