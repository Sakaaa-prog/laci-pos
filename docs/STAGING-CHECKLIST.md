# Daftar periksa staging: dari VPS kosong sampai aplikasi hidup

Untuk Ubuntu 22.04/24.04 di VPS dengan IP publik. Ganti `laci.contoh.id` dengan domain Anda. Perintah bisa disalin; jalankan berurutan dan centang. **Belum pernah dijalankan di server sungguhan** (mesin pengembangan tidak punya Docker): catat setiap penyimpangan di kolom temuan dan perbarui dokumen ini.

Tidak ada langkah di sini yang dijalankan otomatis oleh Claude; semuanya dikerjakan manusia di server.

## 0. Prasyarat

- [ ] VPS: minimal 2 vCPU, 2 GB RAM, 25 GB disk, Ubuntu LTS, akses SSH dengan kunci (bukan sandi).
- [ ] Domain terdaftar; Anda bisa mengatur DNS-nya.
- [ ] Kode di GitHub (`origin`) dan Anda dapat `git clone` dari server (kunci deploy baca-saja disarankan).
- [ ] Tempat cadangan di luar server (bucket S3/R2 atau server lain). Catatan temuan: ______

## 1. Server dasar dan firewall

```bash
ssh root@IP_VPS
adduser --disabled-password --gecos "" deploy && usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/ && chown -R deploy:deploy /home/deploy/.ssh
echo 'deploy ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/deploy
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl restart ssh
ufw default deny incoming && ufw default allow outgoing
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp
ufw --force enable
apt-get update && apt-get -y upgrade && apt-get -y install unattended-upgrades git curl ca-certificates postgresql-client
dpkg-reconfigure -f noninteractive unattended-upgrades
```

Buka sesi SSH **baru** sebagai `deploy` sebelum menutup sesi root untuk memastikan akses tidak terkunci.

- [ ] Login `deploy` berhasil; login root dan sandi ditolak. Temuan: ______

## 2. Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker deploy && newgrp docker
docker --version && docker compose version
```

- [ ] `docker run --rm hello-world` berhasil. Temuan: ______

## 3. Domain dan DNS

- [ ] Buat catatan **A** `laci.contoh.id` → IP VPS (dan **AAAA** bila ada IPv6).
- [ ] Tunggu propagasi: `dig +short laci.contoh.id` mengembalikan IP VPS.

## 4. Kode dan konfigurasi

```bash
cd ~ && git clone git@github.com:USER/REPO.git laci && cd laci
cp .env.example .env && chmod 600 .env
# sandi basis data dan token ops acak:
sed -i "s#ganti-dengan-sandi-kuat#$(openssl rand -hex 24)#g" .env
sed -i "s#^OPS_TOKEN=.*#OPS_TOKEN=$(openssl rand -hex 32)#" .env
sed -i "s#laci.contoh.id#laci.contoh.id#g" .env   # ganti dengan domain Anda
nano .env   # periksa SITE_ADDRESS, APP_URL, CORS_ORIGIN, VAPID_SUBJECT (mailto: kontak Anda)
```

- [ ] `.env` berizin 600, tidak ada di `git status`, `SITE_ADDRESS` dan `APP_URL` benar, `DATABASE_URL` memakai sandi yang sama dengan `POSTGRES_PASSWORD`.
- [ ] Kunci push (opsional), setelah build pertama: `docker compose -f infra/docker-compose.prod.yml run --rm api pnpm vapid`, tempel tiga nilai ke `.env`.

Validasi konfigurasi sebelum jalan:

```bash
docker compose -f infra/docker-compose.prod.yml --env-file .env config -q && echo "compose OK"
docker run --rm -v "$PWD/infra/Caddyfile:/etc/caddy/Caddyfile:ro" -e SITE_ADDRESS=laci.contoh.id -e API_UPSTREAM=api:8787 caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile
```

- [ ] Kedua perintah berhasil. Temuan: ______

## 5. Build, migrasi, dan jalan

```bash
docker compose -f infra/docker-compose.prod.yml --env-file .env up -d --build
docker compose -f infra/docker-compose.prod.yml ps
docker compose -f infra/docker-compose.prod.yml logs migrate | tail -20
```

- [ ] `db` sehat, `migrate` selesai (exit 0; migrasi 0000 sampai terbaru), `api` dan `web` berjalan.
- [ ] Dari server: `curl -s http://127.0.0.1:8787/health/ready` tidak bisa (port API tidak dipublikasikan, itu benar); cek lewat wadah: `docker compose -f infra/docker-compose.prod.yml exec api node -e "fetch('http://127.0.0.1:8787/health/ready').then(r=>r.text()).then(console.log)"` menjawab `ready`.

## 6. HTTPS

```bash
curl -sI https://laci.contoh.id | head -20
curl -s https://laci.contoh.id/health
curl -s -o /dev/null -w "%{http_code}\n" https://laci.contoh.id/ops/metrics   # harus 200 dari SPA index, BUKAN metrik
```

- [ ] Sertifikat valid (Let's Encrypt), HTTP dialihkan ke HTTPS.
- [ ] Header ada: `strict-transport-security`, `content-security-policy`, `x-content-type-options: nosniff`, `x-frame-options: DENY`.
- [ ] `/health` menjawab `{"status":"ok","db":true}`. `/ops/metrics` dan `/__dev/...` **tidak** mencapai API.
- [ ] Penilaian opsional: https://www.ssllabs.com/ssltest/ (target A). Temuan: ______

## 7. Pelanggan pertama

```bash
docker compose -f infra/docker-compose.prod.yml run --rm api pnpm admin tenant:create --name "Kedai Uji" --owner-name "Pemilik Uji"
docker compose -f infra/docker-compose.prod.yml run --rm api pnpm admin tenant:list
```

- [ ] Keluaran memuat PIN awal, kode pemulihan (catat sekali, jangan di chat), dan tautan aktivasi `https://laci.contoh.id/aktivasi?t=...`.
- [ ] Buat tautan tablet kasir dengan perintah `device:link` yang dicetak `tenant:create`.
- [ ] Buka tautan HP pemilik di HP (Chrome), masuk dengan PIN, pasang ke layar utama.
- [ ] Buka tautan tablet di tablet, buka shift, lakukan satu penjualan, lalu putuskan internet tablet, lakukan satu penjualan, nyalakan lagi: kedua transaksi tampil di HP pemilik.
- [ ] Ikuti `docs/UJI-MALAM.md` (daftar centang) pada staging.

## 8. Cadangan terjadwal

```bash
sudo mkdir -p /var/backups/laci && sudo chown deploy:deploy /var/backups/laci
# dump dari wadah db (tanpa pg_dump di host), simpan 14 hari:
cat > ~/laci/infra/backup-cron.sh <<'EOS'
#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$HOME/laci"
set -a; . ./.env; set +a
f="/var/backups/laci/laci-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose -f infra/docker-compose.prod.yml exec -T db pg_dump -Fc --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB" > "$f"
(cd /var/backups/laci && sha256sum "$(basename "$f")" > "$(basename "$f").sha256")
find /var/backups/laci -maxdepth 1 -type f -name 'laci-*' -mtime +14 -delete
# SALIN KE LUAR SERVER di sini, mis.: rclone copy /var/backups/laci remote:laci-cadangan
EOS
chmod 700 ~/laci/infra/backup-cron.sh
( crontab -l 2>/dev/null; echo '15 2 * * * /home/deploy/laci/infra/backup-cron.sh >> /var/log/laci-backup.log 2>&1' ) | crontab -
sudo touch /var/log/laci-backup.log && sudo chown deploy /var/log/laci-backup.log
~/laci/infra/backup-cron.sh && ls -la /var/backups/laci
```

`infra/backup-cron.sh` adalah berkas lokal di server (bukan bagian repo; jangan di-commit). Pencadangan volume foto bila `STORAGE_DRIVER=local`:

```bash
docker run --rm -v laci_laci-objects:/data -v /var/backups/laci:/out alpine tar czf /out/objects-$(date -u +%Y%m%d).tgz -C /data .
```

- [ ] Cadangan pertama terbuat, `.sha256` ada, ukuran masuk akal.
- [ ] Salinan di luar server terkonfigurasi dan teruji (berkas muncul di tujuan).

## 9. Uji pemulihan (wajib sebelum pelanggan nyata)

```bash
cd ~/laci
set -a; . ./.env; set +a
DUMP=$(ls -t /var/backups/laci/laci-*.dump | head -1)
# lewat wadah db sementara: pulihkan ke basis data uji lalu bandingkan jumlah baris
docker compose -f infra/docker-compose.prod.yml exec -T db psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE laci_restore_test"
docker compose -f infra/docker-compose.prod.yml exec -T db pg_restore --no-owner -U "$POSTGRES_USER" -d laci_restore_test < "$DUMP"
for t in tenants users shifts transactions payments audit_log; do
  a=$(docker compose -f infra/docker-compose.prod.yml exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM $t")
  b=$(docker compose -f infra/docker-compose.prod.yml exec -T db psql -U "$POSTGRES_USER" -d laci_restore_test -Atc "SELECT count(*) FROM $t")
  echo "$t sumber=$a pulihan=$b"
done
docker compose -f infra/docker-compose.prod.yml exec -T db psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE laci_restore_test"
```

(Alternatif: `infra/restore-check.sh` dari mesin yang punya `psql`/`pg_restore` dan akses ke basis data.)

- [ ] Jumlah baris sama untuk semua tabel (transaksi uji dari langkah 7 termasuk). Catat tanggal uji: ______
- [ ] Ulangi uji pemulihan setiap bulan dan setelah migrasi besar.

## 10. Pemantauan sederhana

```bash
# 1) Pemantauan dari luar (gratis): daftarkan https://laci.contoh.id/health/ready di UptimeRobot/Better Stack, interval 5 menit, notifikasi ke WhatsApp/email Anda.
# 2) Metrik dari dalam server (lihat docs/RUNBOOK.md bagian 4):
set -a; . ~/laci/.env; set +a
docker compose -f ~/laci/infra/docker-compose.prod.yml exec -T api node -e "fetch('http://127.0.0.1:8787/ops/metrics',{headers:{Authorization:'Bearer '+process.env.OPS_TOKEN}}).then(r=>r.text()).then(console.log)"
# 3) Disk dan memori harian ke log:
( crontab -l; echo '0 8 * * * df -h / | tail -1 >> /var/log/laci-disk.log' ) | crontab -
# 4) Log aplikasi:
docker compose -f ~/laci/infra/docker-compose.prod.yml logs --since 1h api | grep -E '"evt":"(sync.push.error|http.error)"' | tail
```

- [ ] Pemantau luar aktif dan pernah diuji (matikan `api` sebentar, notifikasi datang): `docker compose -f infra/docker-compose.prod.yml stop api` lalu `start api`.
- [ ] Putaran log wadah dibatasi: tambahkan ke `/etc/docker/daemon.json` `{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"5"}}`, lalu `sudo systemctl restart docker` dan `docker compose ... up -d`.

## 11. Pembaruan dan rollback (latihan sekali)

```bash
cd ~/laci && ~/laci/infra/backup-cron.sh && git pull && docker compose -f infra/docker-compose.prod.yml --env-file .env up -d --build
git log --oneline -3
```

- [ ] Pembaruan berjalan, `/health` tetap hijau, perangkat kasir tetap bisa menjual selama pembaruan (offline-first).
- [ ] Rollback kode: `git checkout <commit-lama> && docker compose ... up -d --build` (lihat DEPLOY.md bagian 6).

## 12. Penutup staging

- [ ] Semua temuan di atas dipindahkan ke `docs/DAFTAR-MENUNGGU.md` atau diperbaiki.
- [ ] Hapus pelanggan uji: ekspor lalu hapus (`tenant:export`, `tenant:delete-data`, lihat RUNBOOK).
- [ ] Tanggal staging lulus: ______ oleh: ______
