-- Pengaturan gerai per tenant: identitas struk, lebar kertas, rekening transfer, dan kunci gambar QRIS statis.
-- Satu baris per tenant; tanpa baris berarti bawaan (nama gerai dari tenants.name, sisanya kosong).
-- Hanya nama bank dan nomor rekening yang tampil ke kasir; di audit nomor rekening hanya dimasker.
CREATE TABLE tenant_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  shop_name text NOT NULL,
  address text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  footer text NOT NULL DEFAULT '',
  paper_width int NOT NULL DEFAULT 58 CHECK (paper_width IN (58, 80)),
  bank text NOT NULL DEFAULT '',
  account_no text NOT NULL DEFAULT '' CHECK (account_no = '' OR account_no ~ '^[0-9]{5,20}$'),
  account_name text NOT NULL DEFAULT '',
  qris_key text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tenant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_settings USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
GRANT SELECT, INSERT, UPDATE ON tenant_settings TO laci_app;
