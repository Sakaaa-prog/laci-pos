-- Laci dijual sekali jadi: tidak ada paket, batas, atau tagihan. Kolom paket dibuang; status tenant (active/suspended) dipertahankan
-- untuk menonaktifkan pelanggan lewat CLI penyedia.
ALTER TABLE tenants DROP COLUMN plan;
