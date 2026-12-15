#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
set -eu
: "${BACKUP_EVERY_SECONDS:=86400}"
: "${BACKUP_KEEP_DAYS:=14}"
while true; do
  file="/backups/pautado-$(date -u +%Y%m%dT%H%M%SZ).archive.gz"
  if mongodump --uri="$MONGODB_URI" --archive="$file.partial" --gzip --quiet; then
    mv "$file.partial" "$file"
    echo "backup written: $file"
  else
    rm -f "$file.partial"
    echo "backup failed" >&2
  fi
  find /backups -name 'pautado-*.archive.gz' -mtime +"$BACKUP_KEEP_DAYS" -delete
  sleep "$BACKUP_EVERY_SECONDS"
done
