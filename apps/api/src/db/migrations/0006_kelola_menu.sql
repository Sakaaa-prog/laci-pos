-- Irisan 20: kelola menu oleh pemilik. Foto disimpan di penyimpanan objek; hanya kuncinya yang ada di basis data.
ALTER TABLE products ADD COLUMN photo_key text;
-- Nama menu unik per tenant tanpa membedakan huruf besar/kecil (pesan desain: "Nama menu sudah dipakai.").
CREATE UNIQUE INDEX products_tenant_lower_name ON products (tenant_id, lower(name));
