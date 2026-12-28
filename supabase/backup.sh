#!/usr/bin/env bash
# Saves the data as an encrypted file, or opens such a file again.
#
#   PGPASSWORD=... BACKUP_KEY=... ./supabase/backup.sh save FILE
#   BACKUP_KEY=... ./supabase/backup.sh open FILE > data.sql
#
# Only the data is saved. The tables and functions are in supabase/migrations.
set -euo pipefail

cipher=(openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -pass env:BACKUP_KEY)
host=${PGHOST:-aws-1-ap-south-1.pooler.supabase.com}
user=${PGUSER:-postgres.ctplbjbvrfypnextlcrc}

if [[ -z ${BACKUP_KEY:-} || ${#BACKUP_KEY} -lt 32 ]]; then
  echo "BACKUP_KEY is missing or shorter than 32 characters." >&2
  exit 1
fi

open_file() {
  "${cipher[@]}" -d -in "$1" | gunzip
}

case ${1:-} in
  save)
    # Internet addresses are deleted after a day, so they must not end up in a copy.
    docker run --rm --network "${DOCKER_NETWORK:-bridge}" --env PGPASSWORD postgres:17 \
      pg_dump --host "$host" --username "$user" --dbname postgres \
      --data-only --schema private --exclude-table-data private.request_counts |
      gzip | "${cipher[@]}" -salt -out "$2"

    # Proof that the file can be opened again and is complete.
    open_file "$2" | awk '
      /^COPY private\.groups / { groups = 1 }
      /^-- PostgreSQL database dump complete/ { complete = 1 }
      END { exit !(groups && complete) }'
    echo "Saved $(wc -c < "$2" | tr -d ' ') bytes."
    ;;
  open)
    open_file "$2"
    ;;
  *)
    sed -n '2,7p' "$0" >&2
    exit 1
    ;;
esac
