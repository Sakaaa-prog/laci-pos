-- Permintaan void: kasir mengajukan, pemilik/manajer memutuskan. Transaksi tidak pernah dihapus.

CREATE TABLE void_requests (
  id uuid PRIMARY KEY,                        -- dibuat di klien
  tenant_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  requested_by uuid NOT NULL,
  requested_by_name text NOT NULL,
  requested_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_by_name text,
  decided_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, transaction_id) REFERENCES transactions (tenant_id, id),
  UNIQUE (tenant_id, id)
);
-- Satu permintaan aktif (menunggu atau disetujui) per transaksi; yang ditolak boleh diajukan lagi.
CREATE UNIQUE INDEX void_requests_one_active ON void_requests (transaction_id) WHERE status IN ('pending', 'approved');

-- Permintaan tidak dihapus; hanya kolom keputusan yang boleh berubah, dan hanya dari 'pending'.
CREATE FUNCTION void_requests_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Permintaan void tidak boleh dihapus.'; END IF;
  IF OLD.status <> 'pending' THEN RAISE EXCEPTION 'Keputusan void tidak dapat diubah.'; END IF;
  IF (to_jsonb(NEW) - 'status' - 'decided_by' - 'decided_by_name' - 'decided_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'decided_by' - 'decided_by_name' - 'decided_at') THEN
    RAISE EXCEPTION 'Permintaan void tidak dapat diubah selain keputusannya.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER void_requests_guard BEFORE UPDATE OR DELETE ON void_requests FOR EACH ROW EXECUTE FUNCTION void_requests_guard();

ALTER TABLE void_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE void_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON void_requests USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON void_requests TO laci_app;
