-- Irisan 21: otentikasi sisi server untuk tindakan pemilik.
-- `pin_secret`: hash argon2id yang tidak pernah dikirim ke perangkat (khusus verifikasi server). `pin_hash` PBKDF2 tetap ada hanya
-- untuk login offline kasir; pengguna lama (pin_secret kosong) ditingkatkan otomatis saat PIN-nya pertama kali diverifikasi server.
ALTER TABLE users ADD COLUMN pin_secret text;

-- Bukti PIN: token acak berumur pendek hasil verifikasi PIN, terikat satu perangkat. Hanya hash token yang disimpan.
CREATE TABLE auth_tokens (
  token_hash text PRIMARY KEY,
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  device_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX auth_tokens_user ON auth_tokens (user_id);
ALTER TABLE auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_tokens FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON auth_tokens USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON auth_tokens TO laci_app;
