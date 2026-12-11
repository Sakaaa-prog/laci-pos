#!/usr/bin/env bash
# Cadangan logis PostgreSQL Laci. Pakai: DATABASE_URL=postgres://... infra/backup.sh [folder-tujuan]
# Hasil: <folder>/laci-<UTC>.dump (format kustom pg_dump) dan berkas .sha256. Simpan salinannya di luar server basis data.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL belum diatur}"
dir="${1:-./backups}"
mkdir -p "$dir"
file="$dir/laci-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" --file="$file"
(cd "$dir" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256")
echo "Cadangan tersimpan: $file"
