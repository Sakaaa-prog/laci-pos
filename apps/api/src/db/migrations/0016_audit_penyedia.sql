-- Audit penyedia: peristiwa yang dijalankan penjual lewat CLI (ekspor data, hapus data pelanggan). Tidak terikat tenant dan tidak memakai RLS,
-- supaya catatan tetap ada setelah data tenant dihapus. Tidak boleh dibaca atau ditulis peran aplikasi; hanya-tambah (ubah/hapus ditolak pemicu).
CREATE TABLE provider_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at timestamptz NOT NULL DEFAULT now(),
  tenant_id uuid,
  tenant_name text,
  action text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}'
);
REVOKE ALL ON provider_audit FROM laci_app;
CREATE TRIGGER provider_audit_append_only BEFORE UPDATE OR DELETE ON provider_audit FOR EACH ROW EXECUTE FUNCTION audit_append_only();
CREATE TRIGGER provider_audit_no_truncate BEFORE TRUNCATE ON provider_audit FOR EACH STATEMENT EXECUTE FUNCTION audit_append_only();
