-- Perkuat log audit hanya-tambah di tingkat basis data (selain pemicu UPDATE/DELETE yang sudah ada):
-- 1) peran aplikasi tidak lagi punya hak UPDATE dan DELETE pada audit_log (ditolak sebelum pemicu berjalan);
-- 2) TRUNCATE juga ditolak oleh pemicu (pemicu baris tidak menangkap TRUNCATE).
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM laci_app;
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_append_only();
