-- Irisan 17: laba kotor dan harga modal dihapus dari produk dan desain.
ALTER TABLE products DROP COLUMN cost;
ALTER TABLE transaction_items DROP COLUMN cost;
