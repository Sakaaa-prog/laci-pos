-- Shift, penjualan (hanya-tambah), audit, dan pencatatan mutasi sinkron.

CREATE TABLE shifts (
  id uuid PRIMARY KEY,                       -- dibuat di klien
  tenant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  register_id uuid NOT NULL,
  cashier_id uuid NOT NULL,
  cashier_name text NOT NULL,
  label text,                                 -- "Pagi" / "Siang" (kata pertama jadwal) untuk bilah atas
  opened_at timestamptz NOT NULL,
  closed_at timestamptz,
  opening_cash bigint NOT NULL CHECK (opening_cash >= 0),
  expected_cash bigint,
  counted_cash bigint,
  variance bigint,
  conflict boolean NOT NULL DEFAULT false,    -- bentrok "satu shift aktif per laci": tetap diterima, ditandai untuk pemilik
  device_id uuid,
  received_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, register_id) REFERENCES registers (tenant_id, id),
  FOREIGN KEY (tenant_id, cashier_id) REFERENCES users (tenant_id, id),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX shifts_one_open_per_register ON shifts (register_id) WHERE closed_at IS NULL AND NOT conflict;

CREATE TABLE cash_movements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  shift_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  amount bigint NOT NULL CHECK (amount > 0),
  note text NOT NULL,
  at timestamptz NOT NULL,
  FOREIGN KEY (tenant_id, shift_id) REFERENCES shifts (tenant_id, id)
);

CREATE TABLE transactions (
  id uuid PRIMARY KEY,                       -- dibuat di klien
  tenant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  register_id uuid NOT NULL,
  shift_id uuid NOT NULL,
  cashier_id uuid NOT NULL,
  cashier_name text NOT NULL,
  device_id uuid NOT NULL,
  receipt_no int NOT NULL,
  discount_percent int NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  subtotal bigint NOT NULL,
  discount bigint NOT NULL DEFAULT 0,
  total bigint NOT NULL,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'void')),
  voided_at timestamptz,
  business_date date NOT NULL,
  client_created_at timestamptz NOT NULL,
  server_received_at timestamptz NOT NULL DEFAULT now(),
  flags text[] NOT NULL DEFAULT '{}',        -- mis. total_mismatch, receipt_no_duplicate
  FOREIGN KEY (tenant_id, shift_id) REFERENCES shifts (tenant_id, id),
  UNIQUE (tenant_id, id)
);
CREATE INDEX transactions_outlet_date ON transactions (outlet_id, business_date);
CREATE INDEX transactions_register_receipt ON transactions (register_id, receipt_no);

-- Transaksi tidak boleh diubah setelah selesai; satu-satunya perubahan sah adalah status/voided_at lewat void yang disetujui.
CREATE FUNCTION transactions_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'status' - 'voided_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'voided_at') THEN
    RAISE EXCEPTION 'Transaksi tidak dapat diubah; gunakan void yang disetujui pemilik.';
  END IF;
  IF OLD.status = 'void' AND NEW.status <> 'void' THEN
    RAISE EXCEPTION 'Transaksi void tidak dapat dikembalikan.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transactions_immutable BEFORE UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION transactions_immutable();
CREATE FUNCTION forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Data ini hanya-tambah dan tidak boleh dihapus.'; END $$;
CREATE TRIGGER transactions_no_delete BEFORE DELETE ON transactions FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE transaction_items (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  product_id uuid,
  name text NOT NULL,
  detail text NOT NULL DEFAULT '',
  unit_price bigint NOT NULL,
  cost bigint NOT NULL DEFAULT 0,            -- harga modal saat itu (laba kotor)
  qty int NOT NULL CHECK (qty > 0),
  line_total bigint NOT NULL,
  FOREIGN KEY (tenant_id, transaction_id) REFERENCES transactions (tenant_id, id)
);
CREATE INDEX transaction_items_tx ON transaction_items (transaction_id);

CREATE TABLE transaction_item_modifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  item_id uuid NOT NULL REFERENCES transaction_items (id),
  group_name text NOT NULL,
  option_name text NOT NULL,
  price_delta bigint NOT NULL DEFAULT 0
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('tunai', 'qris', 'debit', 'transfer')),
  amount bigint NOT NULL,
  tendered bigint,
  reference text,
  provider_ref text,
  FOREIGN KEY (tenant_id, transaction_id) REFERENCES transactions (tenant_id, id)
);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  actor_id uuid,
  actor_name text NOT NULL,
  action text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL,
  device_id uuid,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_tenant_at ON audit_log (tenant_id, at);
CREATE FUNCTION audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Log audit hanya-tambah dan tidak dapat diubah.'; END $$;
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_append_only();

CREATE TABLE applied_mutations (
  mutation_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  device_id uuid NOT NULL,
  device_seq bigint NOT NULL,
  type text NOT NULL,
  result text NOT NULL CHECK (result IN ('applied', 'rejected')),
  reason text,
  received_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['shifts','cash_movements','transactions','transaction_items','transaction_item_modifiers','payments','audit_log','applied_mutations']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO laci_app;
