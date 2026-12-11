-- Fondasi: ekstensi dan fungsi bantu yang dipakai semua tabel berikutnya.
-- Tabel domain dibuat pada irisan 1.
CREATE OR REPLACE FUNCTION app_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;
