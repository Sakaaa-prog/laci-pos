-- Irisan 23: langganan Web Push untuk HP pemilik/manajer (notifikasi void baru).
-- Hanya perangkat pemilik dengan bukti PIN yang dapat mendaftar (dicek di API). Satu langganan per (perangkat, pengguna);
-- alamat push unik per tenant. Baris dihapus saat keluar, saat layanan push menjawab 404/410, atau diganti saat mendaftar ulang.
CREATE TABLE push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  device_id uuid NOT NULL,
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, endpoint),
  UNIQUE (tenant_id, device_id, user_id)
);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON push_subscriptions USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO laci_app;
