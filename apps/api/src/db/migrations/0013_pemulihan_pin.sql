-- Pemulihan PIN pemilik. Hanya HASH kode (argon2id) yang disimpan, satu kode aktif per pemilik (membuat baru menimpa yang lama).
-- Percobaan salah dihitung per tenant di basis data (tahan restart, memakai jam server): 5 salah mengunci 15 menit.
CREATE TABLE owner_recovery_codes (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE recovery_lockouts (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  failed_count int NOT NULL DEFAULT 0,
  locked_until timestamptz
);
ALTER TABLE owner_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE owner_recovery_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON owner_recovery_codes USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON owner_recovery_codes TO laci_app;
ALTER TABLE recovery_lockouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE recovery_lockouts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON recovery_lockouts USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON recovery_lockouts TO laci_app;
