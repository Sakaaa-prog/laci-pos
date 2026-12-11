-- Tenant, akses, katalog, dan jurnal perubahan master data. Semua tabel bertenant memakai RLS.

CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'usaha', 'tumbuh')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE outlets (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  code text NOT NULL,
  address text,
  timezone text NOT NULL DEFAULT 'Asia/Jakarta',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (id),
  UNIQUE (tenant_id, code)
);

CREATE TABLE registers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  name text NOT NULL,
  code text NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (id),
  UNIQUE (tenant_id, outlet_id, code),
  FOREIGN KEY (tenant_id, outlet_id) REFERENCES outlets (tenant_id, id)
);

-- Satu perangkat laci terikat ke satu laci. HP pemilik (kind = 'owner') tidak terikat laci dan tidak dihitung batas paket.
CREATE TABLE devices (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('register', 'owner')),
  register_id uuid,
  name text NOT NULL,
  token_hash text UNIQUE,
  activated_at timestamptz,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (id),
  FOREIGN KEY (tenant_id, outlet_id) REFERENCES outlets (tenant_id, id),
  FOREIGN KEY (tenant_id, register_id) REFERENCES registers (tenant_id, id),
  CHECK ((kind = 'register') = (register_id IS NOT NULL))
);
-- Satu laci hanya punya satu perangkat aktif (belum dicabut).
CREATE UNIQUE INDEX devices_one_per_register ON devices (register_id) WHERE revoked_at IS NULL AND register_id IS NOT NULL;

CREATE TABLE device_activations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  device_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  FOREIGN KEY (tenant_id, device_id) REFERENCES devices (tenant_id, id)
);

CREATE TABLE users (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  -- 'manager' dicadangkan di enum; tanpa UI dan tanpa logika izin sampai ada desain.
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'cashier')),
  pin_salt text NOT NULL,
  pin_hash text NOT NULL,
  pin_failed_count int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (id)
);

CREATE TABLE user_outlets (
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  PRIMARY KEY (user_id, outlet_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
  FOREIGN KEY (tenant_id, outlet_id) REFERENCES outlets (tenant_id, id)
);

-- Jendela masuk dimulai 30 menit sebelum start_minute (aturan di packages/shared). Pemilik tanpa jadwal.
CREATE TABLE work_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL UNIQUE,
  label text NOT NULL,
  start_minute int NOT NULL CHECK (start_minute BETWEEN 0 AND 1440),
  end_minute int NOT NULL CHECK (end_minute BETWEEN 0 AND 1440),
  FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);

CREATE TABLE categories (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  sort int NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (id)
);

CREATE TABLE products (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  category_id uuid NOT NULL,
  name text NOT NULL,
  price bigint NOT NULL CHECK (price >= 0),
  cost bigint NOT NULL DEFAULT 0 CHECK (cost >= 0),
  barcode text,
  sku text,
  active boolean NOT NULL DEFAULT true,
  sort int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (id),
  FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id)
);

CREATE TABLE modifier_groups (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  selection text NOT NULL CHECK (selection IN ('single', 'multi')),
  required boolean NOT NULL DEFAULT false,
  sort int NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (id)
);

CREATE TABLE modifier_options (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  group_id uuid NOT NULL,
  name text NOT NULL,
  price_delta bigint NOT NULL DEFAULT 0,
  is_default boolean NOT NULL DEFAULT false,
  sort int NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (id),
  FOREIGN KEY (tenant_id, group_id) REFERENCES modifier_groups (tenant_id, id)
);

CREATE TABLE product_modifier_groups (
  tenant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  group_id uuid NOT NULL,
  PRIMARY KEY (product_id, group_id),
  FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id),
  FOREIGN KEY (tenant_id, group_id) REFERENCES modifier_groups (tenant_id, id)
);

-- Jurnal perubahan per tenant. seq dialokasikan dari tenant_counters dalam transaksi yang sama dengan perubahan.
CREATE TABLE tenant_counters (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  seq bigint NOT NULL DEFAULT 0
);

CREATE TABLE change_log (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  seq bigint NOT NULL,
  entity text NOT NULL,
  entity_id uuid NOT NULL,
  op text NOT NULL CHECK (op IN ('upsert', 'delete')),
  PRIMARY KEY (tenant_id, seq)
);

-- RLS: setiap tabel bertenant hanya terlihat untuk app.tenant_id yang terpasang.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['outlets','registers','devices','device_activations','users','user_outlets','work_schedules',
                           'categories','products','modifier_groups','modifier_options','product_modifier_groups',
                           'tenant_counters','change_log']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
  END LOOP;
END $$;

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenants USING (id = app_tenant_id()) WITH CHECK (id = app_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO laci_app;
