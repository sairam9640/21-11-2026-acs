#!/bin/sh
# Copies the whole database once a day and keeps the last BACKUP_KEEP_DAYS days.
#   backup.sh        stays running, one copy a day
#   backup.sh once   one copy now
set -eu
KEEP="${BACKUP_KEEP_DAYS:-14}"
umask 077

copy() {
  file="/backups/acs-$(date -u +%Y%m%d-%H%M%S).archive.gz"
  if mongodump --uri="$MONGODB_URI" --archive="$file.part" --gzip --quiet && gzip -t "$file.part"; then
    mv "$file.part" "$file"
    echo "Backup saved: $file ($(du -h "$file" | cut -f1))"
    # Old copies go only after a new one is safely there
    find /backups -name 'acs-*.archive.gz' -mtime "+$KEEP" -delete
  else
    rm -f "$file.part"
    echo "Backup FAILED at $(date -u)" >&2
    return 1
  fi
}

if [ "${1:-}" = "once" ]; then
  copy
  exit
fi

while true; do
  if [ -z "$(find /backups -name 'acs-*.archive.gz' -mmin -1410 | head -n 1)" ]; then
    copy || true
  fi
  sleep 900
done
