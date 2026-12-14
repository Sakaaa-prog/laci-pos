-- QRIS statis dikonfirmasi manual oleh kasir ("Dana QRIS telah diterima"): catat siapa yang mengonfirmasi.
-- Hanya terisi untuk pembayaran QRIS; baris lama dan metode lain tetap kosong.
ALTER TABLE payments ADD COLUMN confirmed_by uuid;
ALTER TABLE payments ADD COLUMN confirmed_by_name text;
