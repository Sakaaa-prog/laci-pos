-- Pemilik membuka kunci PIN (sementara lewat CLI): perangkat membatalkan kunci lokal yang lebih lama dari waktu ini.
ALTER TABLE users ADD COLUMN pin_unlocked_at timestamptz;
