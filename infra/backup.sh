#!/usr/bin/env bash
# Cadangan logis PostgreSQL Laci. Pakai: DATABASE_URL=postgres://... infra/backup.sh [folder-tujuan]
# Hasil: <folder>/laci-<UTC>.dump (format kustom pg_dump) dan berkas .sha256. Simpan salinannya di luar server basis data.
# KEEP_DAYS (opsional): hapus cadangan di folder yang sama yang lebih tua dari sekian hari setelah cadangan baru berhasil dibuat.
set -euo pipefail
umask 077 # cadangan berisi data usaha pelanggan: hanya pemilik berkas yang boleh membaca
: "${DATABASE_URL:?DATABASE_URL belum diatur}"
dir="${1:-./backups}"
mkdir -p "$dir"
file="$dir/laci-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" --file="$file"
(cd "$dir" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256")
echo "Cadangan tersimpan: $file"
if [ -n "${KEEP_DAYS:-}" ]; then
  case "$KEEP_DAYS" in *[!0-9]* | "") echo "KEEP_DAYS harus angka" >&2; exit 2 ;; esac
  find "$dir" -maxdepth 1 -type f \( -name 'laci-*.dump' -o -name 'laci-*.dump.sha256' \) -mtime "+$KEEP_DAYS" -print -delete
fi
