#!/usr/bin/env bash
# Uji pemulihan: pulihkan cadangan ke basis data sementara lalu bandingkan jumlah baris tabel inti dengan sumber.
# Pakai: SOURCE_URL=postgres://.../laci ADMIN_URL=postgres://.../postgres infra/restore-check.sh <berkas.dump>
# ADMIN_URL harus boleh CREATE/DROP DATABASE. SOURCE_URL dan ADMIN_URL memakai peran yang melewati RLS (superuser/BYPASSRLS),
# kalau tidak, hitungan semua tabel per-tenant tampak 0. Keluar dengan kode 1 bila ada selisih.
set -euo pipefail
: "${SOURCE_URL:?SOURCE_URL belum diatur}" "${ADMIN_URL:?ADMIN_URL belum diatur}"
dump="${1:?berkas cadangan diperlukan}"
(cd "$(dirname "$dump")" && sha256sum -c "$(basename "$dump").sha256")
scratch="laci_restore_check_$$"
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE $scratch"
trap 'psql "$ADMIN_URL" -c "DROP DATABASE IF EXISTS $scratch" >/dev/null' EXIT
target="${ADMIN_URL%/*}/$scratch"
pg_restore --no-owner --dbname="$target" "$dump"
fail=0
for t in tenants outlets users shifts cash_movements transactions transaction_items payments void_requests audit_log applied_mutations; do
  a=$(psql "$SOURCE_URL" -Atc "SELECT count(*) FROM $t")
  b=$(psql "$target" -Atc "SELECT count(*) FROM $t")
  if [ "$a" != "$b" ]; then echo "SELISIH $t: sumber=$a pulihan=$b"; fail=1; else echo "ok $t=$a"; fi
done
exit $fail
