-- Indeks untuk kueri yang berjalan pada setiap tutup shift, laporan, dan tarik data, terukur pada uji beban 5.000 transaksi (docs/PERFORMA.md).
-- Hanya menambah indeks; tidak mengubah data atau migrasi sebelumnya.
CREATE INDEX IF NOT EXISTS transactions_shift ON transactions (shift_id);
CREATE INDEX IF NOT EXISTS payments_transaction ON payments (transaction_id);
CREATE INDEX IF NOT EXISTS transaction_item_modifiers_item ON transaction_item_modifiers (item_id);
CREATE INDEX IF NOT EXISTS cash_movements_shift ON cash_movements (shift_id);
CREATE INDEX IF NOT EXISTS audit_log_device ON audit_log (device_id);
