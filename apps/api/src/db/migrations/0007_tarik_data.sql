-- Irisan 15: tarik data lintas perangkat. Setiap fakta yang bisa ditarik punya waktu server `updated_at`
-- (jam server, bukan jam perangkat) sebagai kursor; berubah otomatis saat baris diperbarui (void, tutup shift, keputusan void).
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := clock_timestamp(); RETURN NEW; END $$;

ALTER TABLE transactions ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();
ALTER TABLE shifts ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();
ALTER TABLE cash_movements ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();
ALTER TABLE void_requests ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();

-- Penjaga hanya-tambah tetap berlaku, dengan `updated_at` sebagai satu-satunya kolom tambahan yang boleh berubah.
CREATE OR REPLACE FUNCTION transactions_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'status' - 'voided_at' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'voided_at' - 'updated_at') THEN
    RAISE EXCEPTION 'Transaksi tidak dapat diubah; gunakan void yang disetujui pemilik.';
  END IF;
  IF OLD.status = 'void' AND NEW.status <> 'void' THEN
    RAISE EXCEPTION 'Transaksi void tidak dapat dikembalikan.';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION void_requests_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Permintaan void tidak boleh dihapus.'; END IF;
  IF OLD.status <> 'pending' THEN RAISE EXCEPTION 'Keputusan void tidak dapat diubah.'; END IF;
  IF (to_jsonb(NEW) - 'status' - 'decided_by' - 'decided_by_name' - 'decided_at' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'decided_by' - 'decided_by_name' - 'decided_at' - 'updated_at') THEN
    RAISE EXCEPTION 'Permintaan void tidak dapat diubah selain keputusannya.';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER transactions_touch BEFORE UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER shifts_touch BEFORE UPDATE ON shifts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER void_requests_touch BEFORE UPDATE ON void_requests FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE INDEX transactions_outlet_updated ON transactions (outlet_id, updated_at);
CREATE INDEX shifts_outlet_updated ON shifts (outlet_id, updated_at);
CREATE INDEX cash_movements_updated ON cash_movements (tenant_id, updated_at);
CREATE INDEX void_requests_updated ON void_requests (tenant_id, updated_at);
CREATE INDEX audit_log_received ON audit_log (tenant_id, received_at);
